const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');

const DATASET_DIR = path.join(__dirname, 'demo-dataset');
const MANIFEST_PATH = path.join(DATASET_DIR, 'tracks.json');
const RECENT_PATH = path.join(DATASET_DIR, 'recent-selections.json');
const RECENT_LIMIT = 6;

const KEYWORD_MAP = [
  { genre: 'Middle Eastern Arabian', terms: ['arabian', 'arabic', 'desert', 'habibi', 'oud', 'hijaz', 'middle eastern', 'belly', 'darbuka', 'sahara', 'oriental'] },
  { genre: 'Blues', terms: ['blues', 'guitar', 'smoky', 'smokey', 'delta', 'mississippi', 'srv', 'slow blues'] },
  { genre: 'Trance', terms: ['trance', 'psytrance', 'psychedelic', 'psy', 'club', 'rave', 'uplifting'] },
  { genre: 'House', terms: ['house', 'club', 'dance', 'deep house', 'groove'] },
  { genre: 'Techno', terms: ['techno'] },
  { genre: 'Drum & Bass', terms: ['drum and bass', 'drum & bass', 'dnb', 'jungle', 'breakbeat'] },
  { genre: 'Cinematic', terms: ['cinematic', 'boss battle', 'battle', 'trailer', 'epic', 'film', 'score'] },
  { genre: 'Ambient', terms: ['ambient', 'drone', 'meditation', 'chill', 'sleep', 'study'] },
  { genre: 'Jazz', terms: ['jazz', 'sax', 'saxophone', 'jazz hop', 'nighttime'] },
  { genre: 'Hip Hop', terms: ['hip hop', 'hip-hop', 'rap', 'beats', 'trap', 'beat'] },
  { genre: 'Classical', terms: ['classical', 'orchestra', 'symphony', 'orchestral', 'piano'] },
  { genre: 'Rock', terms: ['rock', 'guitar', 'band', 'trailer rock'] },
  { genre: 'Latin', terms: ['latin', 'salsa', 'reggaeton'] },
  { genre: 'Indian', terms: ['indian', 'sitar', 'tabla', 'bollywood', 'humsafar'] },
  { genre: 'African', terms: ['african', 'afrobeat', 'afro', 'drums'] },
  { genre: 'Folk', terms: ['folk', 'acoustic', 'rpg', 'villagers'] },
  { genre: 'Pop', terms: ['pop'] },
  { genre: 'Indie', terms: ['indie'] },
  { genre: 'World', terms: ['world'] },
  { genre: 'Metal', terms: ['metal'] },
  { genre: 'Electronic', terms: ['electronic', 'synth', 'edm'] },
  { genre: 'Pop', terms: ['funk'] },
  { genre: 'World', terms: ['native', 'nomad'] }
];

function stableId(fileName) {
  return createHash('sha1').update(fileName).digest('hex').slice(0, 12);
}

function hashToIndex(value, length) {
  const hash = createHash('sha1').update(String(value)).digest('hex');
  return parseInt(hash.slice(0, 8), 16) % length;
}

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[-_/|]+/g, ' ')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function genreMatchesTarget(trackGenre, targetGenre) {
  const a = normalizeText(trackGenre);
  const b = normalizeText(targetGenre);
  if (!a || !b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  const aWords = new Set(a.split(' '));
  return b.split(' ').some((word) => word.length > 2 && aWords.has(word));
}

function termHits(text, terms) {
  return terms.filter((term) => text.includes(normalizeText(term)));
}

function parseDatasetFile(fileName) {
  const match = fileName.match(/^\[([^\]]+)\]\s*(.+)\.mp3$/i);
  if (!match) return null;
  return {
    id: stableId(fileName),
    file: fileName,
    title: match[2].trim(),
    genre: match[1].trim(),
    source: 'local-demo-dataset',
    remixAllowed: true
  };
}

function scanDemoDataset() {
  fs.mkdirSync(DATASET_DIR, { recursive: true });
  const files = fs.readdirSync(DATASET_DIR);
  console.log(`[dataset] Scanning ${DATASET_DIR}`);

  const tracks = files
    .filter((file) => file.toLowerCase().endsWith('.mp3'))
    .map(parseDatasetFile)
    .filter(Boolean)
    .sort((a, b) => a.genre.localeCompare(b.genre) || a.title.localeCompare(b.title));

  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(tracks, null, 2));
  console.log(`[dataset] Found ${tracks.length} MP3 track(s). Manifest updated: ${MANIFEST_PATH}`);
  return tracks;
}

function readDemoDataset() {
  if (!fs.existsSync(MANIFEST_PATH)) return scanDemoDataset();
  try {
    return JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  } catch (error) {
    console.warn('[dataset] Manifest unreadable. Re-scanning dataset.', error.message);
    return scanDemoDataset();
  }
}

function genreScore(prompt, genre) {
  const text = normalizeText(prompt);
  const normalizedGenre = normalizeText(genre);
  let score = normalizedGenre.split(/\s+/).filter((part) => part.length > 2 && text.includes(part)).length * 3;

  for (const entry of KEYWORD_MAP) {
    if (genreMatchesTarget(genre, entry.genre)) {
      score += entry.terms.reduce((total, term) => total + (text.includes(normalizeText(term)) ? 6 : 0), 0);
    }
  }

  return score;
}

function scoreDatasetTrack(prompt, track) {
  const text = normalizeText(prompt);
  const genre = normalizeText(track.genre);
  const title = normalizeText(track.title);
  const scoreParts = {
    genre: 0,
    mood: 0,
    energy: 0,
    instrument: 0,
    title: 0
  };

  const genreWords = genre.split(' ').filter((word) => word.length > 2);
  scoreParts.genre += genreWords.filter((word) => text.includes(word)).length * 4;

  for (const entry of KEYWORD_MAP) {
    if (genreMatchesTarget(track.genre, entry.genre)) {
      scoreParts.genre += termHits(text, entry.terms).length * 7;
    }
  }

  const moodTerms = {
    dark: ['dark', 'noir', 'shadow', 'moody', 'smoky', 'smokey'],
    bright: ['bright', 'happy', 'uplifting', 'sunny', 'day'],
    cinematic: ['cinematic', 'epic', 'trailer', 'boss battle'],
    chill: ['chill', 'ambient', 'meditation', 'soft', 'dreamy']
  };
  scoreParts.mood += termHits(text, moodTerms.dark).length * (genre.includes('blues') || genre.includes('cinematic') || genre.includes('ambient') ? 3 : 1);
  scoreParts.mood += termHits(text, moodTerms.bright).length * (genre.includes('pop') || genre.includes('house') || genre.includes('latin') ? 3 : 1);
  scoreParts.mood += termHits(text, moodTerms.cinematic).length * (genre.includes('cinematic') ? 5 : 1);
  scoreParts.mood += termHits(text, moodTerms.chill).length * (genre.includes('ambient') || genre.includes('jazz') ? 4 : 1);

  const highEnergy = ['fast', 'energetic', 'dance', 'club', 'rave', 'driving', 'intense'];
  const lowEnergy = ['slow', 'soft', 'calm', 'sleep', 'meditation', 'relaxing'];
  scoreParts.energy += termHits(text, highEnergy).length * (/(trance|house|drum|rock|latin|pop)/.test(genre) ? 4 : 1);
  scoreParts.energy += termHits(text, lowEnergy).length * (/(ambient|blues|jazz|classical|folk)/.test(genre) ? 4 : 1);

  const instrumentTerms = {
    guitar: ['guitar', 'riff', 'band'],
    sax: ['sax', 'saxophone', 'jazz'],
    drums: ['drums', 'percussion', 'beat', 'groove'],
    arabian: ['oud', 'darbuka', 'tabla', 'sitar', 'hijaz']
  };
  scoreParts.instrument += termHits(text, instrumentTerms.guitar).length * (/(blues|rock|folk)/.test(genre) ? 5 : 1);
  scoreParts.instrument += termHits(text, instrumentTerms.sax).length * (genre.includes('jazz') ? 5 : 1);
  scoreParts.instrument += termHits(text, instrumentTerms.drums).length * (/(african|drum|hip hop|latin|house)/.test(genre) ? 4 : 1);
  scoreParts.instrument += termHits(text, instrumentTerms.arabian).length * (/(middle eastern|arabian|indian)/.test(genre) ? 5 : 1);

  const titleWords = title.split(' ').filter((word) => word.length > 3);
  scoreParts.title += titleWords.filter((word) => text.includes(word)).length * 2;

  return {
    track,
    scoreParts,
    score: Object.values(scoreParts).reduce((sum, value) => sum + value, 0)
  };
}

function readRecentSelections() {
  if (!fs.existsSync(RECENT_PATH)) return [];
  try {
    const value = JSON.parse(fs.readFileSync(RECENT_PATH, 'utf8'));
    return Array.isArray(value) ? value.slice(0, RECENT_LIMIT) : [];
  } catch {
    return [];
  }
}

function rememberSelection(trackId) {
  if (!trackId) return;
  const recent = readRecentSelections().filter((id) => id !== trackId);
  recent.unshift(trackId);
  fs.writeFileSync(RECENT_PATH, JSON.stringify(recent.slice(0, RECENT_LIMIT), null, 2));
}

function chooseSecondaryTracks(prompt, tracks, primaryTrack, seed, settings) {
  const text = normalizeText(prompt);
  const wanted = [];
  if (/(ambient|dark|texture|cinematic)/.test(text)) wanted.push('Ambient', 'Cinematic', 'World');
  if (/(trance|groove|drums|dance|club|rhythm)/.test(text)) wanted.push('House', 'Drum & Bass', 'African', 'Latin');
  if (/(arabian|desert|world|oud|hijaz)/.test(text)) wanted.push('World', 'Middle Eastern Arabian', 'Indian');
  if (!wanted.length) return [];

  const candidates = tracks
    .filter((track) => track.id !== primaryTrack.id)
    .map((track) => {
      const wantedScore = wanted.some((genre) => genreMatchesTarget(track.genre, genre)) ? 10 : 0;
      return {
        track,
        score: wantedScore + scoreDatasetTrack(prompt, track).score
      };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.track.title.localeCompare(b.track.title));

  if (!candidates.length) return [];
  const count = /texture|ambient|cinematic|layer|rich/.test(text) ? 2 : 1;
  const rotated = hashToIndex(`${prompt}:${seed}:${JSON.stringify(settings)}:secondary`, candidates.length);
  return Array.from({ length: Math.min(count, candidates.length) }, (_, index) => candidates[(rotated + index) % candidates.length].track);
}

function matchDatasetTrack(prompt, tracks, seed = '', settings = {}) {
  if (!tracks.length) return { track: null, reason: 'empty-dataset' };

  const scored = tracks
    .map((track) => scoreDatasetTrack(prompt, track))
    .sort((a, b) => b.score - a.score || a.track.title.localeCompare(b.track.title));

  if (scored[0].score > 0) {
    const topScore = scored[0].score;
    const recent = readRecentSelections();
    const strongCandidates = scored.filter((item) => item.score >= Math.max(1, topScore * 0.72));
    const ordered = strongCandidates.length ? strongCandidates : scored.filter((item) => item.score > 0);
    const start = hashToIndex(`${prompt}:${seed}:${JSON.stringify(settings)}:${topScore}`, ordered.length);
    const rotated = ordered.map((_, index) => ordered[(start + index) % ordered.length]);
    const selected = rotated.find((item) => !recent.includes(item.track.id)) || rotated[0];
    const secondaries = chooseSecondaryTracks(prompt, tracks, selected.track, seed, settings);
    return {
      track: selected.track,
      secondaryTracks: secondaries,
      reason: 'prompt-genre',
      score: selected.score,
      matchedGenre: selected.track.genre,
      candidates: scored.slice(0, 8).map((item) => ({
        id: item.track.id,
        genre: item.track.genre,
        title: item.track.title,
        score: item.score,
        scoreParts: item.scoreParts,
        recent: recent.includes(item.track.id)
      })),
      reasonSelected: recent.includes(scored[0].track.id) && selected.track.id !== scored[0].track.id
        ? 'top-match-was-recently-used'
        : 'best-deterministic-prompt-score'
    };
  }

  const recent = readRecentSelections();
  const index = hashToIndex(`${prompt}:${seed}`, tracks.length);
  const rotated = tracks.map((_, offset) => tracks[(index + offset) % tracks.length]);
  const selected = rotated.find((track) => !recent.includes(track.id)) || rotated[0];
  const secondaries = chooseSecondaryTracks(prompt, tracks, selected, seed, settings);
  return {
    track: selected,
    secondaryTracks: secondaries,
    reason: 'prompt-random-fallback',
    score: 0,
    matchedGenre: selected.genre,
    candidates: rotated.slice(0, 8).map((track) => ({
      id: track.id,
      genre: track.genre,
      title: track.title,
      score: 0,
      scoreParts: { genre: 0, mood: 0, energy: 0, instrument: 0, title: 0 },
      recent: recent.includes(track.id)
    })),
    reasonSelected: 'deterministic-random-fallback'
  };
}

function matchTrackForPrompt(prompt, tracks, requestedTrackId, seed = '', settings = {}) {
  if (!tracks.length) return { track: null, reason: 'empty-dataset' };
  if (requestedTrackId) {
    const selected = tracks.find((track) => track.id === requestedTrackId);
    if (selected) {
      return {
        track: selected,
        secondaryTracks: chooseSecondaryTracks(prompt, tracks, selected, seed, settings),
        reason: 'manual-selection',
        score: scoreDatasetTrack(prompt, selected).score,
        matchedGenre: selected.genre,
        candidates: [{ id: selected.id, genre: selected.genre, title: selected.title, score: scoreDatasetTrack(prompt, selected).score, scoreParts: scoreDatasetTrack(prompt, selected).scoreParts, recent: readRecentSelections().includes(selected.id) }],
        reasonSelected: 'manual-selection'
      };
    }
  }
  return matchDatasetTrack(prompt, tracks, seed, settings);
}

function datasetTrackPath(track) {
  const manifestPath = path.join(DATASET_DIR, track.file);
  if (fs.existsSync(manifestPath)) return manifestPath;

  const actualFile = fs.readdirSync(DATASET_DIR)
    .find((file) => {
      if (!file.toLowerCase().endsWith('.mp3')) return false;
      if (stableId(file) === track.id) return true;
      const parsed = parseDatasetFile(file);
      return parsed
        && normalizeText(parsed.genre) === normalizeText(track.genre)
        && normalizeText(parsed.title) === normalizeText(track.title);
    });
  if (actualFile) return path.join(DATASET_DIR, actualFile);

  return manifestPath;
}

module.exports = {
  DATASET_DIR,
  MANIFEST_PATH,
  scanDemoDataset,
  readDemoDataset,
  matchDatasetTrack,
  matchTrackForPrompt,
  rememberSelection,
  scoreDatasetTrack,
  datasetTrackPath
};
