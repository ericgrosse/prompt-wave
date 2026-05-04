const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const FFMPEG_CANDIDATES = [
  process.env.FFMPEG_PATH,
  'C:\\Users\\ericg\\Downloads\\Software\\ffmpeg\\bin\\ffmpeg.exe',
  'ffmpeg'
].filter(Boolean);

const FFPROBE_CANDIDATES = [
  process.env.FFPROBE_PATH,
  'C:\\Users\\ericg\\Downloads\\Software\\ffmpeg\\bin\\ffprobe.exe',
  'ffprobe'
].filter(Boolean);

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function findFfmpeg() {
  return FFMPEG_CANDIDATES.find((candidate) => {
    if (candidate === 'ffmpeg') return true;
    return fs.existsSync(candidate);
  }) || null;
}

function findFfprobe() {
  return FFPROBE_CANDIDATES.find((candidate) => {
    if (candidate === 'ffprobe') return true;
    return fs.existsSync(candidate);
  }) || null;
}

function runFfmpeg(args) {
  const ffmpeg = findFfmpeg();
  if (!ffmpeg) {
    throw new Error('FFmpeg is not available. Remix export needs FFmpeg on the backend or a future Web Audio fallback in the browser.');
  }

  return new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, args, { windowsHide: true });
    let stderr = '';

    child.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr.trim() || `FFmpeg exited with code ${code}.`));
    });
  });
}

function runFfprobe(args) {
  const ffprobe = findFfprobe();
  if (!ffprobe) return Promise.resolve(null);

  return new Promise((resolve) => {
    const child = spawn(ffprobe, args, { windowsHide: true });
    let stdout = '';
    child.stdout.on('data', (data) => {
      stdout += data.toString();
    });
    child.on('error', () => resolve(null));
    child.on('close', (code) => resolve(code === 0 ? stdout.trim() : null));
  });
}

function atempoChain(ratio) {
  const parts = [];
  let remaining = clamp(ratio, 0.5, 2);
  while (remaining > 2) {
    parts.push('atempo=2');
    remaining /= 2;
  }
  while (remaining < 0.5) {
    parts.push('atempo=0.5');
    remaining /= 0.5;
  }
  parts.push(`atempo=${remaining.toFixed(4)}`);
  return parts;
}

function remixFilters(settings) {
  const tempo = clamp(Number(settings.tempo || 100), 60, 140) / 100;
  const pitch = clamp(Number(settings.pitch || 0), -12, 12);
  const reverb = clamp(Number(settings.reverb || 0), 0, 100);
  const delay = clamp(Number(settings.delay || 0), 0, 100);
  const stereoWidth = clamp(Number(settings.stereoWidth || 100), 50, 180);
  const danceability = clamp(Number(settings.danceability || 40), 0, 100);
  const warmth = clamp(Number(settings.warmth || 30), 0, 100);
  const energy = clamp(Number(settings.energy || 50), 0, 100);
  const darkness = clamp(Number(settings.darkness || 20), 0, 100);
  const bass = clamp(Number(settings.bass || 0) + darkness / 10 + danceability / 22, -12, 12);
  const treble = clamp(Number(settings.treble || 0) + energy / 18 - darkness / 9 - warmth / 24, -12, 12);
  const compression = clamp(Number(settings.compression || 35) + energy / 4 + danceability / 6, 0, 100);
  const effectiveTempo = clamp(tempo + (energy - 50) / 900 + danceability / 2400, 0.6, 1.4);

  const filters = [];
  filters.push('aresample=48000');

  if (pitch !== 0) {
    const pitchFactor = Math.pow(2, pitch / 12);
    filters.push(`asetrate=${Math.round(48000 * pitchFactor)}`);
    filters.push('aresample=48000');
    filters.push(...atempoChain(1 / pitchFactor));
  }

  filters.push(...atempoChain(effectiveTempo));

  filters.push(`bass=g=${bass.toFixed(2)}:f=95:w=0.65`);
  filters.push(`treble=g=${treble.toFixed(2)}:f=6200:w=0.55`);

  if (warmth > 0) {
    filters.push(`equalizer=f=240:t=q:w=0.9:g=${(warmth / 18).toFixed(2)}`);
    filters.push(`equalizer=f=3200:t=q:w=1.1:g=${(-warmth / 34).toFixed(2)}`);
  }

  if (darkness > 0) {
    filters.push(`lowpass=f=${Math.round(16000 - darkness * 105)}`);
  }

  if (delay > 0) {
    const wet = (delay / 900).toFixed(3);
    filters.push(`aecho=0.72:${wet}:280|420:0.18|0.12`);
  }

  if (reverb > 0) {
    // FFmpeg has no universal simple reverb. A gentle echo-based space is predictable and portable.
    const wet = (reverb / 1100).toFixed(3);
    filters.push(`aecho=0.82:${wet}:70|130|210:0.12|0.08|0.05`);
  }

  if (stereoWidth !== 100) {
    filters.push(`extrastereo=m=${(stereoWidth / 100).toFixed(2)}:c=0`);
  }

  if (compression > 0) {
    const threshold = (-12 - compression / 5).toFixed(1);
    const ratio = (1.5 + compression / 25).toFixed(2);
    filters.push(`acompressor=threshold=${threshold}dB:ratio=${ratio}:attack=18:release=160:makeup=${(1 + energy / 45).toFixed(2)}`);
  }

  if (danceability > 0) {
    filters.push(`equalizer=f=85:t=q:w=1.2:g=${(danceability / 35).toFixed(2)}`);
    filters.push(`equalizer=f=2400:t=q:w=1.4:g=${(danceability / 70).toFixed(2)}`);
  }

  filters.push(`volume=${(0.88 + energy / 420).toFixed(3)}`);
  filters.push('alimiter=limit=0.94:attack=8:release=80');
  return filters.join(',');
}

function promptProfile(prompt) {
  const text = String(prompt || '').toLowerCase();
  if (/dark|ambient|drone|meditation|texture/.test(text)) return 'dark ambient';
  if (/trance|psy|rave|club/.test(text)) return 'trance';
  if (/cinematic|boss|battle|trailer|epic/.test(text)) return 'cinematic';
  if (/lofi|lo-fi|chill|dusty/.test(text)) return 'lo-fi';
  if (/dance|house|groove|disco/.test(text)) return 'dance/house';
  return 'creative remix';
}

function creativeDatasetSettings(settings) {
  const intensity = clamp(Number(settings.remixIntensity ?? 65), 0, 100);
  const profile = promptProfile(settings.prompt);
  const neutral = ['tempo', 'bass', 'treble', 'reverb', 'delay', 'stereoWidth', 'compression', 'warmth', 'energy', 'darkness', 'danceability']
    .every((key) => Math.abs(Number(settings[key] ?? (key === 'tempo' || key === 'stereoWidth' ? 100 : 0)) - (key === 'tempo' || key === 'stereoWidth' ? 100 : 0)) < 8);
  const force = Math.max(intensity, neutral ? 65 : 0);
  const amount = force / 100;

  const next = { ...settings, remixIntensity: force, profile };
  if (profile === 'dark ambient') {
    next.tempo = Math.min(Number(next.tempo || 100), 100 - 14 * amount);
    next.darkness = Math.max(Number(next.darkness || 0), 62 * amount);
    next.reverb = Math.max(Number(next.reverb || 0), 55 * amount);
    next.delay = Math.max(Number(next.delay || 0), 28 * amount);
    next.stereoWidth = Math.max(Number(next.stereoWidth || 100), 118 + 24 * amount);
    next.energy = Math.min(Number(next.energy || 50), 44 + 8 * (1 - amount));
  } else if (profile === 'trance') {
    next.tempo = Math.max(Number(next.tempo || 100), 104 + 10 * amount);
    next.bass = Math.max(Number(next.bass || 0), 4 * amount);
    next.treble = Math.max(Number(next.treble || 0), 3 * amount);
    next.compression = Math.max(Number(next.compression || 30), 50 + 22 * amount);
    next.stereoWidth = Math.max(Number(next.stereoWidth || 100), 118 + 20 * amount);
    next.energy = Math.max(Number(next.energy || 50), 66 + 20 * amount);
  } else if (profile === 'cinematic') {
    next.tempo = Math.min(Number(next.tempo || 100), 98 - 8 * amount);
    next.reverb = Math.max(Number(next.reverb || 0), 45 + 30 * amount);
    next.darkness = Math.max(Number(next.darkness || 0), 28 + 26 * amount);
    next.stereoWidth = Math.max(Number(next.stereoWidth || 100), 120 + 25 * amount);
  } else if (profile === 'lo-fi') {
    next.tempo = Math.min(Number(next.tempo || 100), 96 - 6 * amount);
    next.warmth = Math.max(Number(next.warmth || 0), 60 + 25 * amount);
    next.compression = Math.max(Number(next.compression || 30), 45 + 20 * amount);
    next.darkness = Math.max(Number(next.darkness || 0), 30 + 20 * amount);
  } else if (profile === 'dance/house') {
    next.tempo = Math.max(Number(next.tempo || 100), 101 + 7 * amount);
    next.bass = Math.max(Number(next.bass || 0), 4 + 4 * amount);
    next.compression = Math.max(Number(next.compression || 30), 50 + 25 * amount);
    next.energy = Math.max(Number(next.energy || 50), 68 + 18 * amount);
    next.danceability = Math.max(Number(next.danceability || 40), 70 + 20 * amount);
  } else {
    next.tempo = Number(next.tempo || 100) + (amount >= 0.5 ? 4 : 0);
    next.warmth = Math.max(Number(next.warmth || 0), 35 * amount);
    next.compression = Math.max(Number(next.compression || 30), 40 + 20 * amount);
    next.stereoWidth = Math.max(Number(next.stereoWidth || 100), 108 + 18 * amount);
  }

  return next;
}

function datasetFilters(settings, durationSeconds = 0) {
  const creative = creativeDatasetSettings(settings);
  const intensity = clamp(Number(creative.remixIntensity || 65), 0, 100);
  const tempo = clamp(Number(creative.tempo || 100), 75, 125) / 100;
  const energy = clamp(Number(creative.energy || 50), 0, 100);
  const darkness = clamp(Number(creative.darkness || 20), 0, 100);
  const warmth = clamp(Number(creative.warmth || 30), 0, 100);
  const danceability = clamp(Number(creative.danceability || 40), 0, 100);
  const bass = clamp(Number(creative.bass || 0) + darkness / 12 + danceability / 35 + intensity / 45, -8, 8);
  const treble = clamp(Number(creative.treble || 0) + energy / 28 - darkness / 12 - warmth / 35 + intensity / 80, -8, 8);
  const reverb = clamp(Number(creative.reverb || 0) + intensity / 6, 0, 100);
  const delay = clamp(Number(creative.delay || 0) + (intensity > 55 ? 12 : 0), 0, 100);
  const compression = clamp(Number(creative.compression || 30) + energy / 6 + intensity / 5, 0, 90);
  const stereoWidth = clamp(Number(creative.stereoWidth || 100) + intensity / 6, 80, 180);

  const filters = [
    'aresample=48000',
    ...atempoChain(tempo),
    'afade=t=in:st=0:d=3',
    `bass=g=${bass.toFixed(2)}:f=95:w=0.7`,
    `treble=g=${treble.toFixed(2)}:f=6200:w=0.6`
  ];

  if (warmth > 0) {
    filters.push(`equalizer=f=260:t=q:w=1:g=${(warmth / 28).toFixed(2)}`);
    filters.push(`lowpass=f=${Math.round(18000 - warmth * 55)}`);
  }

  if (compression > 0) {
    filters.push(`acompressor=threshold=-18dB:ratio=${(1.4 + compression / 45).toFixed(2)}:attack=25:release=220:makeup=${(1 + energy / 90).toFixed(2)}`);
  }

  if (stereoWidth !== 100) {
    filters.push(`extrastereo=m=${(stereoWidth / 100).toFixed(2)}:c=0`);
  }

  if (delay > 18) {
    filters.push(`aecho=0.78:${(delay / 1600).toFixed(3)}:320:0.12`);
  }

  if (reverb > 24) {
    filters.push(`aecho=0.86:${(reverb / 1800).toFixed(3)}:90|180:0.08|0.04`);
  }

  if (durationSeconds > 10) {
    const outStart = Math.max(4, durationSeconds / tempo - 6);
    filters.push(`afade=t=out:st=${outStart.toFixed(2)}:d=5`);
  }

  filters.push(`volume=${(0.92 + energy / 700).toFixed(3)}`);
  filters.push('alimiter=limit=0.95:attack=8:release=100');
  return filters.join(',');
}

function transformationSummary(settings) {
  const creative = creativeDatasetSettings(settings);
  const profile = creative.profile || 'creative remix';
  const profileLabel = profile.endsWith('remix') ? profile : `${profile} remix`;
  const parts = [
    profileLabel,
    `${Math.round(Number(creative.remixIntensity || 65))}% intensity`,
    `${Math.round(Number(creative.tempo || 100) - 100)}% tempo`,
    `bass ${Number(creative.bass || 0).toFixed(1)}dB`,
    `treble ${Number(creative.treble || 0).toFixed(1)}dB`,
    `warmth ${Math.round(Number(creative.warmth || 0))}`,
    `reverb ${Math.round(Number(creative.reverb || 0))}`,
    'fade sections'
  ];
  return `Applied ${parts.join(', ')}.`;
}

function analyzeWav(filePath, bucketCount = 180) {
  const buffer = fs.readFileSync(filePath);
  if (buffer.length <= 44 || buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Dataset render did not produce a valid WAV file.');
  }

  let offset = 12;
  let channels = 2;
  let sampleRate = 48000;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString('ascii', offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    if (chunkId === 'fmt ') {
      channels = buffer.readUInt16LE(offset + 10);
      sampleRate = buffer.readUInt32LE(offset + 12);
      bitsPerSample = buffer.readUInt16LE(offset + 22);
    }
    if (chunkId === 'data') {
      dataOffset = offset + 8;
      dataSize = chunkSize;
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0 || bitsPerSample !== 16) {
    throw new Error('Dataset render produced an unsupported WAV format.');
  }

  const frameCount = Math.floor(dataSize / (channels * 2));
  const bucketSize = Math.max(1, Math.floor(frameCount / bucketCount));
  const waveform = [];
  let peak = 0;
  let bucketPeak = 0;
  let bucketFrames = 0;

  for (let frame = 0; frame < frameCount; frame += 1) {
    let framePeak = 0;
    for (let channel = 0; channel < channels; channel += 1) {
      const index = dataOffset + (frame * channels + channel) * 2;
      const value = Math.abs(buffer.readInt16LE(index) / 32768);
      framePeak = Math.max(framePeak, value);
    }
    peak = Math.max(peak, framePeak);
    bucketPeak = Math.max(bucketPeak, framePeak);
    bucketFrames += 1;
    if (bucketFrames >= bucketSize) {
      waveform.push(Number(bucketPeak.toFixed(4)));
      bucketPeak = 0;
      bucketFrames = 0;
    }
  }
  if (bucketFrames > 0) waveform.push(Number(bucketPeak.toFixed(4)));

  return {
    peak,
    waveform: waveform.slice(0, bucketCount),
    durationSeconds: frameCount / sampleRate
  };
}

async function remixUploadedTrack(file, settings) {
  if (!file || !file.path) throw new Error('Upload a WAV or MP3 file before remixing.');

  const id = settings.id;
  const title = settings.title || path.basename(file.originalname || file.filename, path.extname(file.originalname || file.filename));
  const fileName = `${id}.wav`;
  const outputPath = path.join(settings.exportDir, fileName);
  const filters = remixFilters(settings);

  await runFfmpeg([
    '-y',
    '-i', file.path,
    '-vn',
    '-af', filters,
    '-ar', '48000',
    '-ac', '2',
    '-c:a', 'pcm_s16le',
    outputPath
  ]);

  const stats = fs.statSync(outputPath);
  return {
    fileName,
    fileSize: stats.size,
    title: `${title} Remix`,
    engine: 'uploaded-track-remix-ffmpeg',
    filters,
    waveform: []
  };
}

async function remixSourceTrack(sourcePath, settings) {
  return remixUploadedTrack({
    path: sourcePath,
    originalname: settings.title || path.basename(sourcePath)
  }, settings);
}

async function renderDatasetTrack(sourcePath, settings) {
  const ffmpeg = findFfmpeg();
  if (!ffmpeg) {
    throw new Error('FFmpeg is required for dataset MP3 remix export. Install FFmpeg or set FFMPEG_PATH.');
  }
  if (!fs.existsSync(sourcePath)) {
    throw new Error(`Dataset source file does not exist: ${sourcePath}`);
  }
  const sourceStats = fs.statSync(sourcePath);
  if (sourceStats.size <= 0) {
    throw new Error(`Dataset source file is empty: ${sourcePath}`);
  }

  const id = settings.id;
  const fileName = `${id}.wav`;
  const outputPath = path.join(settings.exportDir, fileName);
  const sourceDurationRaw = await runFfprobe([
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    sourcePath
  ]);
  const sourceDuration = Number(sourceDurationRaw) || 0;
  const renderSettings = creativeDatasetSettings(settings);
  const filters = datasetFilters(renderSettings, sourceDuration);
  const secondarySourcePaths = Array.isArray(settings.secondarySourcePaths) ? settings.secondarySourcePaths.filter(Boolean).slice(0, 2) : [];
  const args = ['-y', '-i', sourcePath];

  for (const secondaryPath of secondarySourcePaths) {
    if (fs.existsSync(secondaryPath) && fs.statSync(secondaryPath).size > 0) {
      args.push('-i', secondaryPath);
    }
  }

  const secondaryCount = Math.max(0, args.filter((arg) => arg === '-i').length - 1);
  if (secondaryCount > 0) {
    const chains = [`[0:a]${filters}[main]`];
    const mixInputs = ['[main]'];
    for (let i = 0; i < secondaryCount; i += 1) {
      const label = `sec${i}`;
      const volume = (0.08 + (Number(renderSettings.remixIntensity || 65) / 1000)).toFixed(3);
      chains.push(`[${i + 1}:a]aresample=48000,lowpass=f=5200,highpass=f=80,volume=${volume},afade=t=in:st=0:d=4[${label}]`);
      mixInputs.push(`[${label}]`);
    }
    chains.push(`${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=first:normalize=0,alimiter=limit=0.95:attack=8:release=100[mix]`);
    args.push('-vn', '-filter_complex', chains.join(';'), '-map', '[mix]');
  } else {
    args.push('-vn', '-map', '0:a:0', '-af', filters);
  }

  args.push('-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', outputPath);

  console.log(`[dataset-generate] source path: ${sourcePath}`);
  console.log(`[dataset-generate] output path: ${outputPath}`);
  console.log(`[dataset-generate] ffmpeg command: ${ffmpeg} ${args.map((arg) => `"${arg}"`).join(' ')}`);
  await runFfmpeg(args);

  if (!fs.existsSync(outputPath)) {
    throw new Error('Dataset render failed: output WAV was not created.');
  }
  const stats = fs.statSync(outputPath);
  if (stats.size <= 44) {
    throw new Error('Dataset render failed: output WAV contains no PCM audio.');
  }

  const analysis = analyzeWav(outputPath);
  console.log(`[dataset-generate] output file size: ${stats.size}`);
  console.log(`[dataset-generate] waveform peak: ${analysis.peak.toFixed(6)}`);
  if (analysis.peak <= 0.001) {
    throw new Error('Dataset render produced silent audio.');
  }

  const probedDuration = await runFfprobe([
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    outputPath
  ]);
  const outputDuration = probedDuration ? Number(probedDuration) : analysis.durationSeconds;
  const outputMayBeTooSimilar = Math.abs(outputDuration - sourceDuration) < 2 && Number(renderSettings.remixIntensity || 65) < 50 && secondaryCount === 0;
  if (outputMayBeTooSimilar && !settings._rerenderedForSimilarity) {
    console.log('Output may be too similar to source; increasing remix intensity.');
    fs.unlinkSync(outputPath);
    return renderDatasetTrack(sourcePath, {
      ...settings,
      remixIntensity: 78,
      reverb: Math.max(Number(settings.reverb || 0), 32),
      delay: Math.max(Number(settings.delay || 0), 20),
      stereoWidth: Math.max(Number(settings.stereoWidth || 100), 125),
      _rerenderedForSimilarity: true
    });
  }

  return {
    fileName,
    fileSize: stats.size,
    title: `${settings.title || path.basename(sourcePath, path.extname(sourcePath))} Dataset Remix`,
    engine: 'ffmpeg-dataset-remix',
    filters,
    waveform: analysis.waveform,
    waveformPeak: analysis.peak,
    durationSeconds: outputDuration,
    sourceDurationSeconds: sourceDuration,
    remixIntensity: Number(renderSettings.remixIntensity || 65),
    transformationSummary: transformationSummary(renderSettings),
    outputMayBeTooSimilar
  };
}

module.exports = {
  remixUploadedTrack,
  remixSourceTrack,
  renderDatasetTrack,
  remixFilters,
  datasetFilters,
  transformationSummary,
  creativeDatasetSettings,
  analyzeWav,
  findFfmpeg
};
