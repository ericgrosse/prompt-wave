const express = require('express');
const cors = require('cors');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { generateTrack, remixUploadedTrack, generateFromDataset } = require('./generation/adapters');
const { findFfmpeg } = require('./generation/remix');
const { scanDemoDataset, readDemoDataset, matchTrackForPrompt, rememberSelection, datasetTrackPath } = require('./audio/dataset');

const app = express();
const PORT = process.env.PORT || 3001;
const EXPORT_DIR = path.join(__dirname, 'exports');
const UPLOAD_DIR = path.join(__dirname, 'uploads');
const DB_PATH = path.join(EXPORT_DIR, 'tracks.json');

fs.mkdirSync(EXPORT_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
scanDemoDataset();

const upload = multer({
  dest: UPLOAD_DIR,
  limits: { fileSize: 250 * 1024 * 1024 },
  fileFilter(req, file, cb) {
    const ok = /\.(mp3|wav)$/i.test(file.originalname) || ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav'].includes(file.mimetype);
    cb(ok ? null : new Error('Only MP3 and WAV uploads are supported.'), ok);
  }
});

app.use(cors());
app.use(express.json({ limit: '1mb' }));

function readTracks() {
  if (!fs.existsSync(DB_PATH)) return [];
  try {
    return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
  } catch (error) {
    console.error('Failed to read track database:', error);
    return [];
  }
}

function writeTracks(tracks) {
  fs.writeFileSync(DB_PATH, JSON.stringify(tracks, null, 2));
}

function sanitizeSettings(body) {
  const durationSeconds = Number(body.durationSeconds || 300);
  return {
    prompt: String(body.prompt || '').trim().slice(0, 1000),
    durationSeconds: Math.min(Math.max(durationSeconds, 30), 3600),
    bpm: Math.min(Math.max(Number(body.bpm || 128), 50), 190),
    key: String(body.key || 'D minor'),
    energy: Math.min(Math.max(Number(body.energy || 70), 0), 100),
    bassIntensity: Math.min(Math.max(Number(body.bassIntensity || 75), 0), 100),
    melodyComplexity: Math.min(Math.max(Number(body.melodyComplexity || 55), 0), 100),
    reverbAmount: Math.min(Math.max(Number(body.reverbAmount || 55), 0), 100),
    ambienceAmount: Math.min(Math.max(Number(body.ambienceAmount || 45), 0), 100),
    evolutionSpeed: Math.min(Math.max(Number(body.evolutionSpeed || 50), 0), 100),
    qualitySafeMode: Boolean(body.qualitySafeMode),
    provider: String(body.provider || 'procedural'),
    seed: String(body.seed || Math.floor(Math.random() * 999999)).slice(0, 64)
  };
}

function sanitizeRemixSettings(body) {
  return {
    tempo: Math.min(Math.max(Number(body.tempo || 100), 60), 140),
    pitch: Math.min(Math.max(Number(body.pitch || 0), -12), 12),
    bass: Math.min(Math.max(Number(body.bass || 0), -12), 12),
    treble: Math.min(Math.max(Number(body.treble || 0), -12), 12),
    reverb: Math.min(Math.max(Number(body.reverb || 0), 0), 100),
    delay: Math.min(Math.max(Number(body.delay || 0), 0), 100),
    stereoWidth: Math.min(Math.max(Number(body.stereoWidth || 100), 50), 180),
    compression: Math.min(Math.max(Number(body.compression || 35), 0), 100),
    warmth: Math.min(Math.max(Number(body.warmth || 30), 0), 100),
    energy: Math.min(Math.max(Number(body.energy || 50), 0), 100),
    darkness: Math.min(Math.max(Number(body.darkness || 20), 0), 100),
    danceability: Math.min(Math.max(Number(body.danceability || 40), 0), 100),
    remixIntensity: Math.min(Math.max(Number(body.remixIntensity ?? 65), 0), 100)
  };
}

function saveTrack(track) {
  const tracks = readTracks();
  tracks.unshift(track);
  writeTracks(tracks);
}

app.post('/api/generate', async (req, res) => {
  const id = randomUUID();
  const settings = sanitizeSettings(req.body);

  if (!settings.prompt) {
    return res.status(400).json({ error: 'Prompt is required.' });
  }

  try {
    const createdAt = new Date().toISOString();
    if (settings.provider === 'external') {
      return res.status(400).json({ error: 'External AI Provider is not configured. Connect a real provider before using this option.' });
    }

    const result = await generateTrack({
      id,
      exportDir: EXPORT_DIR,
      createdAt,
      ...settings
    });

    const track = {
      id,
      title: result.title,
      prompt: settings.prompt,
      durationSeconds: settings.durationSeconds,
      bpm: settings.bpm,
      key: settings.key,
      seed: settings.seed,
      dateCreated: createdAt,
      fileName: result.fileName,
      fileSize: result.fileSize,
      engine: result.engine,
      mode: 'procedural-sketch',
      samplePack: result.samplePack,
      sections: result.sections,
      waveform: result.waveform
    };

    saveTrack(track);
    res.status(201).json(track);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Generation failed. Try a shorter duration or different settings.' });
  }
});

app.post('/api/upload', upload.single('audio'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Upload an MP3 or WAV file.' });
  res.status(201).json({
    id: req.file.filename,
    originalName: req.file.originalname,
    fileName: req.file.filename,
    size: req.file.size,
    mimeType: req.file.mimetype
  });
});

app.post('/api/remix', upload.single('audio'), async (req, res) => {
  const id = randomUUID();
  const settings = sanitizeRemixSettings(req.body);

  if (!findFfmpeg()) {
    return res.status(500).json({
      error: 'FFmpeg is not available on the backend. Install FFmpeg or add the future browser Web Audio fallback before remixing.'
    });
  }

  try {
    const createdAt = new Date().toISOString();
    const result = await remixUploadedTrack(req.file, {
      id,
      exportDir: EXPORT_DIR,
      title: req.file ? path.basename(req.file.originalname, path.extname(req.file.originalname)) : 'Uploaded Track',
      ...settings
    });

    const track = {
      id,
      title: result.title,
      prompt: 'Uploaded Track Remix',
      durationSeconds: null,
      bpm: null,
      key: null,
      seed: null,
      dateCreated: createdAt,
      fileName: result.fileName,
      fileSize: result.fileSize,
      engine: result.engine,
      mode: 'remix',
      remixSettings: settings,
      filters: result.filters,
      waveform: result.waveform
    };

    saveTrack(track);
    res.status(201).json(track);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message || 'Remix failed. Check the file format and settings.' });
  }
});

app.get('/api/demo-dataset', (req, res) => {
  res.json(readDemoDataset());
});

app.post('/api/demo-dataset/scan', (req, res) => {
  res.json(scanDemoDataset());
});

app.post('/api/dataset-generate', async (req, res) => {
  const id = randomUUID();
  const settings = sanitizeRemixSettings(req.body);
  const prompt = String(req.body.prompt || '').trim().slice(0, 1000);
  const sourceTrackId = String(req.body.sourceTrackId || '');
  const seed = String(req.body.seed || Date.now()).slice(0, 64);
  const dataset = readDemoDataset();
  const match = matchTrackForPrompt(prompt, dataset, sourceTrackId, seed, settings);
  console.log(`[dataset-generate] dataset size: ${dataset.length}`);
  console.log(`[dataset-generate] prompt: ${prompt}`);
  console.log(`[dataset-generate] selectedDatasetId/sourceTrackId: ${sourceTrackId || '(empty)'}`);

  if (!dataset.length) {
    return res.status(404).json({ error: 'No demo dataset songs found. Add MP3 files to server/audio/demo-dataset using [Genre] Song Title.mp3.' });
  }
  if (!match.track) {
    return res.status(404).json({ error: 'No matching demo dataset song was found. Select a source track manually.' });
  }
  if (!findFfmpeg()) {
    return res.status(500).json({ error: 'FFmpeg is not available on the backend. Dataset generation needs FFmpeg for WAV export.' });
  }

  try {
    const createdAt = new Date().toISOString();
    let selectedTrack = match.track;
    let sourcePath = datasetTrackPath(selectedTrack);
    let selectedBecause = match.reasonSelected || match.reason;
    if (!fs.existsSync(sourcePath)) {
      console.log(`[dataset-generate] matched source path is not readable, searching next candidate: ${sourcePath}`);
      const fallbackIds = (match.candidates || []).map((candidate) => candidate.id).filter((id) => id !== selectedTrack.id);
      const fallbackTrack = fallbackIds
        .map((id) => dataset.find((track) => track.id === id))
        .filter(Boolean)
        .find((track) => fs.existsSync(datasetTrackPath(track)));
      if (fallbackTrack) {
        selectedTrack = fallbackTrack;
        sourcePath = datasetTrackPath(selectedTrack);
        selectedBecause = 'matched-file-unreadable-used-next-candidate';
      }
    }
    const secondaryTracks = Array.isArray(match.secondaryTracks) ? match.secondaryTracks : [];
    const secondarySourcePaths = secondaryTracks.map(datasetTrackPath);
    console.log(`[dataset-generate] matched genre: ${match.matchedGenre || selectedTrack.genre}`);
    console.log(`[dataset-generate] candidate tracks: ${JSON.stringify(match.candidates || [], null, 2)}`);
    console.log(`[dataset-generate] selected because: ${selectedBecause}`);
    console.log(`[dataset-generate] selected track id: ${selectedTrack.id}`);
    console.log(`[dataset-generate] selected track title: ${selectedTrack.title}`);
    console.log(`[dataset-generate] selected track: ${selectedTrack.genre} / ${selectedTrack.title} (${match.reason})`);
    console.log(`[dataset-generate] selected source file path: ${sourcePath}`);
    if (secondaryTracks.length) {
      console.log(`[dataset-generate] secondary source tracks: ${secondaryTracks.map((track) => `${track.genre}/${track.title}`).join(' | ')}`);
    }
    const result = await generateFromDataset(sourcePath, {
      id,
      exportDir: EXPORT_DIR,
      title: selectedTrack.title,
      prompt,
      secondarySourcePaths,
      ...settings
    });

    if (result.outputMayBeTooSimilar) {
      console.log('Output may be too similar to source; increasing remix intensity.');
    }

    const track = {
      id,
      title: `${selectedTrack.genre} Dataset Remix - ${selectedTrack.title}`,
      mode: 'dataset-remix',
      engine: result.engine,
      sourceTrackId: selectedTrack.id,
      sourceFile: selectedTrack.file,
      sourceGenre: selectedTrack.genre,
      sourceTitle: selectedTrack.title,
      prompt,
      seed,
      matchedBy: match.reason,
      selectedBecause,
      remixIntensity: result.remixIntensity,
      promptMatchScore: match.score || 0,
      secondarySourceTrackIds: secondaryTracks.map((track) => track.id),
      transformationSummary: result.transformationSummary,
      fileName: result.fileName,
      fileSize: result.fileSize,
      durationSeconds: result.durationSeconds,
      waveform: result.waveform,
      dateCreated: createdAt,
      bpm: null,
      key: null,
      generationMode: 'sample-based generation / remix generation',
      sourceTrack: {
        id: selectedTrack.id,
        file: selectedTrack.file,
        title: selectedTrack.title,
        genre: selectedTrack.genre,
        source: selectedTrack.source,
        matchReason: match.reason
      },
      remixSettings: settings,
      filters: result.filters,
      waveformPeak: result.waveformPeak
    };

    rememberSelection(selectedTrack.id);
    saveTrack(track);
    res.status(201).json(track);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message || 'Dataset generation failed.' });
  }
});

app.get('/api/tracks', (req, res) => {
  res.json(readTracks());
});

app.get('/api/tracks/:id', (req, res) => {
  const track = readTracks().find((item) => item.id === req.params.id);
  if (!track) return res.status(404).json({ error: 'Track not found.' });
  res.json(track);
});

app.get('/api/tracks/:id/download', (req, res) => {
  const track = readTracks().find((item) => item.id === req.params.id);
  if (!track) return res.status(404).json({ error: 'Track not found.' });

  const filePath = path.join(EXPORT_DIR, track.fileName);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Audio file not found.' });

  res.download(filePath, `${track.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.wav`);
});

app.delete('/api/tracks/:id', (req, res) => {
  const tracks = readTracks();
  const track = tracks.find((item) => item.id === req.params.id);
  if (!track) return res.status(404).json({ error: 'Track not found.' });

  const nextTracks = tracks.filter((item) => item.id !== req.params.id);
  const filePath = path.join(EXPORT_DIR, track.fileName);
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  writeTracks(nextTracks);
  res.status(204).send();
});

app.use('/exports', express.static(EXPORT_DIR));
app.use('/uploads', express.static(UPLOAD_DIR));

const clientDist = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

app.listen(PORT, () => {
  console.log(`Longform Music Generator API listening on http://localhost:${PORT}`);
});
