const fs = require('fs');
const path = require('path');

const SAMPLE_RATE = 32000;
const CHANNELS = 2;
const TWO_PI = Math.PI * 2;

function hashSeed(input) {
  let h = 2166136261;
  const value = String(input);
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(seed) {
  let state = hashSeed(seed) || 1;
  return () => {
    state = Math.imul(1664525, state) + 1013904223;
    return (state >>> 0) / 4294967296;
  };
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function smoothStep(edge0, edge1, value) {
  const x = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return x * x * (3 - 2 * x);
}

function adsrEnvelope(localTime, attack, decay, sustain, release, duration) {
  if (localTime < 0 || localTime > duration) return 0;
  if (localTime < attack) return smoothStep(0, attack, localTime);
  if (localTime < attack + decay) {
    const decayPosition = smoothStep(attack, attack + decay, localTime);
    return 1 + (sustain - 1) * decayPosition;
  }
  const releaseStart = Math.max(attack + decay, duration - release);
  if (localTime > releaseStart) {
    return sustain * (1 - smoothStep(releaseStart, duration, localTime));
  }
  return sustain;
}

function onePoleLowpass(current, target, coefficient) {
  return current + (target - current) * clamp(coefficient, 0, 1);
}

function softLimiter(value) {
  return Math.tanh(value * 1.15) * 0.86;
}

function midiToHz(note) {
  return 440 * Math.pow(2, (note - 69) / 12);
}

function parseKey(key) {
  const roots = {
    C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6,
    Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11
  };
  const parts = String(key).split(/\s+/);
  const root = roots[parts[0]] ?? 2;
  const hijaz = String(key).toLowerCase().includes('hijaz');
  const minor = String(key).toLowerCase().includes('minor');
  if (hijaz) return { root, scale: [0, 1, 4, 5, 7, 8, 10], mode: 'hijaz' };
  return { root, scale: minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11], mode: minor ? 'minor' : 'major' };
}

function sectionAt(progress) {
  const map = [
    ['intro', 0, 0.12],
    ['build', 0.12, 0.25],
    ['main groove', 0.25, 0.48],
    ['breakdown', 0.48, 0.62],
    ['second build', 0.62, 0.76],
    ['climax', 0.76, 0.91],
    ['outro', 0.91, 1]
  ];
  return map.find(([, start, end]) => progress >= start && progress < end) || map[map.length - 1];
}

function sectionIntensity(name, progress) {
  if (name === 'intro') return clamp(progress / 0.12, 0, 1) * 0.45;
  if (name === 'build') return 0.55 + progress * 0.25;
  if (name === 'main groove') return 0.82;
  if (name === 'breakdown') return 0.38;
  if (name === 'second build') return 0.68 + progress * 0.2;
  if (name === 'climax') return 1;
  return clamp((1 - progress) / 0.09, 0, 1) * 0.55;
}

function styleProfile(style) {
  const profiles = {
    trance: {
      drumLevel: 0.78,
      bassLevel: 0.78,
      padLevel: 0.3,
      leadLevel: 0.48,
      ambienceBase: 0.008,
      hatLevel: 0.015,
      snareLevel: 0.12
    },
    cyber: {
      drumLevel: 0.82,
      bassLevel: 0.7,
      padLevel: 0.24,
      leadLevel: 0.34,
      ambienceBase: 0.012,
      hatLevel: 0.01,
      snareLevel: 0.16
    },
    ambient: {
      drumLevel: 0,
      bassLevel: 0.28,
      padLevel: 0.88,
      leadLevel: 0.04,
      ambienceBase: 0.018,
      hatLevel: 0,
      snareLevel: 0
    },
    fantasy: {
      drumLevel: 0.22,
      bassLevel: 0.32,
      padLevel: 0.66,
      leadLevel: 0.5,
      ambienceBase: 0.006,
      hatLevel: 0,
      snareLevel: 0.04
    },
    jungle: {
      drumLevel: 0.95,
      bassLevel: 0.62,
      padLevel: 0.18,
      leadLevel: 0.3,
      ambienceBase: 0.004,
      hatLevel: 0.018,
      snareLevel: 0.18
    },
    epic: {
      drumLevel: 0.9,
      bassLevel: 0.68,
      padLevel: 0.55,
      leadLevel: 0.42,
      ambienceBase: 0.004,
      hatLevel: 0.006,
      snareLevel: 0.1
    },
    arabian: {
      drumLevel: 0.86,
      bassLevel: 0.66,
      padLevel: 0.34,
      leadLevel: 0.74,
      ambienceBase: 0.006,
      hatLevel: 0.006,
      snareLevel: 0.08
    }
  };
  return profiles[style.primary] || profiles.trance;
}

function envPulse(phase, sharpness) {
  const x = phase - Math.floor(phase);
  return Math.exp(-x * sharpness);
}

function softClip(x) {
  return softLimiter(x);
}

function writeWavHeader(stream, sampleCount) {
  const dataSize = sampleCount * CHANNELS * 2;
  const buffer = Buffer.alloc(44);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(CHANNELS, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * CHANNELS * 2, 28);
  buffer.writeUInt16LE(CHANNELS * 2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);
  stream.write(buffer);
}

function readWav16Mono(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const buffer = fs.readFileSync(filePath);
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') return null;
  const channels = buffer.readUInt16LE(22);
  const sampleRate = buffer.readUInt32LE(24);
  const bitsPerSample = buffer.readUInt16LE(34);
  const dataOffset = buffer.indexOf(Buffer.from('data'));
  if (dataOffset < 0 || bitsPerSample !== 16) return null;
  const dataSize = buffer.readUInt32LE(dataOffset + 4);
  const start = dataOffset + 8;
  const frameCount = Math.floor(dataSize / (channels * 2));
  const output = new Float32Array(Math.floor(frameCount * SAMPLE_RATE / sampleRate));
  for (let i = 0; i < output.length; i += 1) {
    const sourceFrame = Math.floor(i * sampleRate / SAMPLE_RATE);
    let value = 0;
    for (let ch = 0; ch < channels; ch += 1) {
      value += buffer.readInt16LE(start + (sourceFrame * channels + ch) * 2) / 32768;
    }
    output[i] = value / channels;
  }
  return output;
}

function loadSamplePack() {
  const arabianDir = path.join(__dirname, '..', 'samples', 'arabian');
  return {
    darbukaDum: readWav16Mono(path.join(arabianDir, 'darbuka_dum.wav')),
    darbukaTek: readWav16Mono(path.join(arabianDir, 'darbuka_tek.wav')),
    oudPluck: readWav16Mono(path.join(arabianDir, 'oud_pluck.wav'))
  };
}

function sampleAt(sample, localTime, gain) {
  if (!sample) return 0;
  const index = Math.floor(localTime * SAMPLE_RATE);
  if (index < 0 || index >= sample.length) return 0;
  return sample[index] * gain;
}

function inferStyle(prompt) {
  const p = prompt.toLowerCase();
  const cyber = /cyber|industrial|action|neon|dystopian/.test(p);
  const jungle = /jungle|90s|breakbeat|video game/.test(p);
  const epic = /boss|epic|battle|orchestral/.test(p);
  const fantasy = /fantasy|rpg|exploration|forest|castle/.test(p);
  const arabian = /arab|arabian|habibi|belly|desert|oud|darbuka|doumbek|middle eastern|hijaz|sahara|oriental/.test(p);
  const flags = {
    trance: /trance|psy|goa|acid/.test(p),
    ambient: /ambient|drone|meditation|sleep|study/.test(p) && !cyber && !jungle && !epic && !fantasy && !arabian,
    cyber,
    fantasy,
    jungle,
    epic,
    arabian,
    rain: /rain|storm|water|field recording/.test(p)
  };
  const priority = ['arabian', 'jungle', 'epic', 'fantasy', 'trance', 'cyber', 'ambient'];
  const primary = priority.find((name) => flags[name]) || 'trance';
  return { ...flags, primary };
}

function rotate(values, amount) {
  return values.map((value, index) => values[(index + amount) % values.length]);
}

function buildPatterns(settings, rng, style) {
  const { root, scale } = parseKey(settings.key);
  const chordMaps = {
    trance: [0, 5, 3, 6, 4, 1, 5, 2],
    cyber: [0, 1, 0, 5, 3, 1, 6, 5],
    ambient: [0, 3, 5, 1, 0, 4, 2, 5],
    fantasy: [0, 4, 5, 3, 1, 5, 0, 4],
    jungle: [0, 6, 3, 5, 0, 2, 5, 3],
    epic: [0, 5, 6, 3, 0, 4, 5, 1],
    arabian: [0, 3, 1, 0, 4, 3, 1, 0]
  };
  const rotation = Math.floor(rng() * scale.length);
  const chordDegrees = rotate(chordMaps[style.primary] || chordMaps.trance, rotation)
    .map((degree) => degree % scale.length);

  const bassSteps = Array.from({ length: 32 }, (_, i) => {
    if (style.ambient) return scale[(i % 16 < 12 ? 0 : chordDegrees[Math.floor(i / 8) % chordDegrees.length]) % scale.length];
    if (style.fantasy) return scale[[0, 0, 4, 0, 5, 3, 4, 1][i % 8] % scale.length];
    if (style.jungle) return scale[[0, 0, 3, 0, 5, 6, 3, 5][i % 8] % scale.length];
    if (style.epic) return scale[[0, 0, 0, 5, 6, 6, 5, 3][i % 8] % scale.length];
    if (style.arabian) return scale[[0, 0, 0, 3, 0, 4, 3, 1][i % 8] % scale.length];
    const leap = rng() > (style.cyber ? 0.56 : 0.72) ? Math.floor(rng() * 5) : 0;
    return scale[(i + leap + (i % 8 === 0 ? 0 : 2)) % scale.length];
  });

  const melodySteps = Array.from({ length: 64 }, (_, i) => {
    const density = style.ambient ? 0.16 : style.fantasy ? 0.62 : style.jungle ? 0.48 : style.epic ? 0.7 : style.arabian ? 0.78 : settings.melodyComplexity / 115;
    const rest = rng() > density;
    const contour = style.fantasy
      ? [0, 2, 4, 5, 4, 2, 1, 3]
      : style.epic
        ? [0, 0, 4, 5, 6, 5, 4, 2]
        : style.cyber
          ? [0, 1, 5, 1, 6, 1, 3, 1]
          : style.arabian
            ? [0, 1, 2, 1, 0, 3, 4, 3, 1, 0, 5, 4, 3, 1, 0, 2]
            : [0, 2, 3, 5, 4, 2, 6, 3];
    const octave = style.jungle || style.fantasy || style.arabian ? 24 : rng() > 0.55 ? 24 : 12;
    return rest ? null : 60 + root + scale[(contour[i % contour.length] + Math.floor(rng() * 2)) % scale.length] + octave;
  });

  return { root, scale, chordDegrees, bassSteps, melodySteps };
}

async function renderProceduralTrack(settings) {
  // Earlier versions used exponential hard gates (`envPulse`) for nearly every event.
  // That made oscillator amplitude jump too quickly, especially on bright hats/leads,
  // which is why the sketch engine could sound clicky and video-game-like. This path
  // now uses short ADSR envelopes, continuous oscillator phase, and low-pass smoothing,
  // but it remains a procedural sketch engine rather than realistic AI/sample music.
  const sketchSettings = settings.qualitySafeMode
    ? {
      ...settings,
      bpm: Math.min(settings.bpm, 112),
      energy: Math.min(settings.energy, 48),
      bassIntensity: Math.min(settings.bassIntensity, 58),
      melodyComplexity: Math.min(settings.melodyComplexity, 28),
      reverbAmount: Math.max(settings.reverbAmount, 68),
      ambienceAmount: Math.min(settings.ambienceAmount, 18),
      evolutionSpeed: Math.min(settings.evolutionSpeed, 28)
    }
    : settings;

  const rng = makeRng(`${sketchSettings.seed}:${sketchSettings.prompt}:${sketchSettings.key}`);
  const style = inferStyle(sketchSettings.prompt);
  const profile = styleProfile(style);
  const patterns = buildPatterns(sketchSettings, rng, style);
  const samplePack = style.arabian ? loadSamplePack() : {};
  const fileName = `${settings.id}.wav`;
  const filePath = path.join(settings.exportDir, fileName);
  const duration = sketchSettings.durationSeconds;
  const totalSamples = Math.floor(duration * SAMPLE_RATE);
  const beatSeconds = 60 / sketchSettings.bpm;
  const samplesPerBeat = beatSeconds * SAMPLE_RATE;
  const chunkSamples = SAMPLE_RATE;
  const waveform = [];
  const stream = fs.createWriteStream(filePath);
  writeWavHeader(stream, totalSamples);

  let padL = 0;
  let padR = 0;
  let bassPhase = 0;
  let leadPhase = 0;
  let leadFreqSmoothed = 0;
  let subPhase = 0;
  let noiseState = 0;
  let noiseLow = 0;
  let noiseMid = 0;
  let textureL = 0;
  let textureR = 0;
  let lastL = 0;
  let lastR = 0;
  let waveAccum = 0;
  let waveCount = 0;

  for (let start = 0; start < totalSamples; start += chunkSamples) {
    const count = Math.min(chunkSamples, totalSamples - start);
    const buffer = Buffer.alloc(count * CHANNELS * 2);

    for (let i = 0; i < count; i += 1) {
      const sample = start + i;
      const t = sample / SAMPLE_RATE;
      const progress = t / duration;
      const [sectionName] = sectionAt(progress);
      const sectionPower = sectionIntensity(sectionName, progress);
      const beat = t / beatSeconds;
      const step16 = Math.floor(beat * 4);
      const step8 = Math.floor(beat * 2);
      const bar = Math.floor(beat / 4);
      const beatPhase = beat - Math.floor(beat);
      const slowLfo = 0.5 + 0.5 * Math.sin(TWO_PI * (0.015 + sketchSettings.evolutionSpeed / 9000) * t);
      const fadeIn = clamp(t / 8, 0, 1);
      const fadeOut = clamp((duration - t) / 12, 0, 1);
      const masterEnv = fadeIn * fadeOut;
      const evolution = 0.65 + slowLfo * 0.35;

      const chordHold = style.ambient ? 4 : style.fantasy ? 2 : 1;
      const chordDegree = patterns.chordDegrees[Math.floor(bar / chordHold) % patterns.chordDegrees.length];
      const rootMidi = 36 + patterns.root + patterns.scale[chordDegree];
      const chord = style.fantasy
        ? [rootMidi, rootMidi + 7, rootMidi + 14, rootMidi + 19]
        : style.epic
          ? [rootMidi, rootMidi + 7, rootMidi + 12, rootMidi + 15]
          : style.cyber
            ? [rootMidi, rootMidi + 6, rootMidi + 12]
            : style.arabian
              ? [rootMidi, rootMidi + 5, rootMidi + 11, rootMidi + 12]
              : [rootMidi, rootMidi + 7, rootMidi + 12];
      let pad = 0;
      for (let c = 0; c < chord.length; c += 1) {
        const freq = midiToHz(chord[c] + 24);
        pad += Math.sin(TWO_PI * freq * t + c * 0.7) * (0.3 / chord.length);
        pad += Math.sin(TWO_PI * freq * 0.501 * t + c) * (0.16 / chord.length);
      }
      const padCut = (style.ambient ? 0.0028 : 0.006) + sketchSettings.reverbAmount / 32000 + slowLfo * 0.003;
      padL = onePoleLowpass(padL, pad, padCut);
      padR = onePoleLowpass(padR, pad * Math.sin(t * 0.19 + 1.5), padCut);

      const bassMidi = 36 + patterns.root + patterns.bassSteps[step16 % patterns.bassSteps.length];
      const bassFreq = midiToHz(bassMidi);
      bassPhase += bassFreq / SAMPLE_RATE;
      subPhase += (bassFreq / 2) / SAMPLE_RATE;
      const bassRate = style.ambient ? 0.25 : style.jungle ? 4 : style.trance ? 2 : style.arabian ? 1 : 1;
      const bassSharpness = style.ambient ? 1.1 : style.jungle ? 12 : style.arabian ? 6.5 : 8 + sketchSettings.bassIntensity / 8;
      const bassEnv = style.fantasy
        ? adsrEnvelope((beat % 2) * beatSeconds, 0.012, 0.08, 0.5, 0.08, beatSeconds * 1.5)
        : Math.min(envPulse(beat * bassRate, bassSharpness), adsrEnvelope(((beat * bassRate) % 1) * beatSeconds, 0.012, 0.04, 0.7, 0.055, beatSeconds * 0.9));
      const bassColor = style.cyber
        ? Math.sin(TWO_PI * bassPhase * 2.01) * 0.18
        : style.arabian
          ? Math.sin(TWO_PI * bassPhase * 1.5) * 0.08
          : 0;
      const bassWave = (Math.sin(TWO_PI * bassPhase) * 0.52 + Math.sin(TWO_PI * subPhase) * 0.42 + bassColor) * bassEnv;

      const noise = rng() * 2 - 1;
      noiseLow += (noise - noiseLow) * 0.0015;
      noiseMid += (noiseLow - noiseMid) * 0.00035;
      noiseState = noiseState * 0.98 + (noiseLow - noiseMid) * 0.02;
      const softenedNoise = noiseState * 0.18;
      const kickPattern = style.ambient || style.fantasy ? step8 % 8 === 0 : style.jungle ? [0, 3, 6].includes(step16 % 8) : true;
      const snarePattern = style.arabian ? [6, 14].includes(step16 % 16) : style.jungle ? [4, 7, 12].includes(step16 % 16) : step8 % 4 === 2;
      const hatPattern = style.ambient ? false : style.fantasy ? step16 % 8 === 4 : style.arabian ? [2, 5, 8, 11, 13].includes(step16 % 16) : style.jungle ? [0, 2, 3, 6].includes(step16 % 8) : step16 % 4 === 0;
      const sixteenthSeconds = beatSeconds / 4;
      const stepTime = ((beat * 4) % 1) * sixteenthSeconds;
      const kickEnv = kickPattern ? adsrEnvelope((beat % 1) * beatSeconds, 0.006, 0.05, 0.28, 0.09, beatSeconds * 0.72) : 0;
      const kick = kickEnv * Math.sin(TWO_PI * (44 + 74 * envPulse(beat, 14)) * t);
      const snareGate = snarePattern ? adsrEnvelope(stepTime, 0.008, 0.035, 0.25, 0.055, sixteenthSeconds * 0.95) : 0;
      const hatGate = hatPattern ? adsrEnvelope(stepTime, 0.006, 0.018, 0.1, 0.035, sixteenthSeconds * 0.75) : 0;
      const snareTone = (Math.sin(TWO_PI * 185 * t) * 0.55 + Math.sin(TWO_PI * 920 * t) * 0.22) * snareGate * profile.snareLevel;
      const hatTone = (Math.sin(TWO_PI * 2100 * t) + Math.sin(TWO_PI * 3100 * t) * 0.22) * hatGate * profile.hatLevel * 0.55;
      const darbukaDum = style.arabian && [0, 7].includes(step16 % 16)
        ? sampleAt(samplePack.darbukaDum, stepTime, 0.55) || Math.sin(TWO_PI * (115 + 30 * envPulse(beat * 4, 10)) * t) * adsrEnvelope(stepTime, 0.007, 0.04, 0.22, 0.07, sixteenthSeconds) * 0.32
        : 0;
      const darbukaTek = style.arabian && [3, 5, 10, 12, 15].includes(step16 % 16)
        ? sampleAt(samplePack.darbukaTek, stepTime, 0.42) || (Math.sin(TWO_PI * 820 * t) + Math.sin(TWO_PI * 1120 * t) * 0.3) * adsrEnvelope(stepTime, 0.006, 0.025, 0.18, 0.045, sixteenthSeconds * 0.8) * 0.09
        : 0;
      const percussionTone = style.fantasy ? Math.sin(TWO_PI * 720 * t) * envPulse(beat * 2, 18) * 0.08 : 0;
      const drums = kick * 0.72 + snareTone + hatTone + darbukaDum + darbukaTek + softenedNoise * snareGate * 0.025 + percussionTone;

      const leadMidi = patterns.melodySteps[(step16 + Math.floor(slowLfo * 8)) % patterns.melodySteps.length];
      let lead = 0;
      if (leadMidi && sectionName !== 'intro' && sectionName !== 'outro' && !(style.ambient && sectionName !== 'climax')) {
        const targetLeadFreq = midiToHz(leadMidi);
        leadFreqSmoothed = leadFreqSmoothed ? onePoleLowpass(leadFreqSmoothed, targetLeadFreq, 0.004) : targetLeadFreq;
        leadPhase += leadFreqSmoothed / SAMPLE_RATE;
        const leadRate = style.fantasy ? 2 : style.epic ? 2 : style.jungle ? 4 : style.arabian ? 4 : 4;
        const leadEnv = adsrEnvelope(((beat * leadRate) % 1) * beatSeconds, 0.018, 0.08, 0.42, 0.08, beatSeconds * 0.85);
        const ornament = style.arabian ? Math.sin(TWO_PI * 6.2 * t) * 0.012 : 0;
        lead = Math.sin(TWO_PI * leadPhase + ornament) * leadEnv;
        lead += Math.sin(TWO_PI * leadPhase * (style.cyber ? 2.01 : style.arabian ? 1.98 : 2.01)) * leadEnv * (style.cyber ? 0.12 : style.arabian ? 0.1 : 0.08);
      }
      const acid = style.trance
        ? (Math.sin(TWO_PI * bassPhase * 2.01) * 0.34 + Math.sin(TWO_PI * bassPhase * 3.02) * 0.08) * adsrEnvelope(stepTime, 0.014, 0.04, 0.45, 0.06, sixteenthSeconds) * 0.18
        : 0;
      const cyberStab = style.cyber
        ? Math.sin(TWO_PI * midiToHz(rootMidi + 43) * t) * envPulse(beat * 2 + 0.5, 10) * 0.22
        : 0;
      const jungleChip = style.jungle
        ? Math.sin(TWO_PI * midiToHz(rootMidi + 48 + patterns.scale[step16 % patterns.scale.length]) * t) * envPulse(beat * 4, 14) * 0.16
        : 0;
      const fantasyBell = style.fantasy
        ? Math.sin(TWO_PI * midiToHz(rootMidi + 55) * t) * envPulse(beat / 2, 5) * 0.18
        : 0;
      const oudPluck = style.arabian
        ? sampleAt(samplePack.oudPluck, stepTime, 0.4) || (Math.sin(TWO_PI * midiToHz(rootMidi + 36 + patterns.scale[(step16 + 1) % patterns.scale.length]) * t)
          + Math.sin(TWO_PI * midiToHz(rootMidi + 43) * t) * 0.32)
          * envPulse(beat * 4 + 0.25, 9) * 0.22
        : 0;
      const neyLine = style.arabian
        ? Math.sin(TWO_PI * midiToHz(rootMidi + 60 + patterns.scale[Math.floor(bar + slowLfo * 3) % patterns.scale.length]) * t + Math.sin(t * 5) * 0.04)
          * envPulse(beat / 2, 2.8) * 0.1
        : 0;

      const riserPhase = progress * (7 + sketchSettings.evolutionSpeed / 7);
      const transition = Math.pow(Math.max(0, Math.sin(TWO_PI * riserPhase)), 16);
      const riser = transition * Math.sin(TWO_PI * (240 + progress * (style.epic ? 700 : 1100)) * t) * (style.ambient ? 0.055 : 0.13);
      const textureTone = Math.sin(TWO_PI * (style.fantasy ? 96 : style.cyber ? 52 : style.arabian ? 74 : 64) * t + slowLfo * 2) * 0.22
        + Math.sin(TWO_PI * (style.ambient ? 37 : 121) * t + progress * 11) * 0.12;
      const textureTarget = textureTone + softenedNoise;
      textureL += (textureTarget - textureL) * (style.ambient ? 0.0012 : 0.0025);
      textureR += ((textureTarget * Math.sin(t * 0.11 + 1.2)) - textureR) * (style.ambient ? 0.001 : 0.002);
      const ambience = (sketchSettings.ambienceAmount / 100) * profile.ambienceBase;
      const sidechain = 1 - envPulse(beat, 20) * 0.28 * sectionPower;
      const pan = Math.sin(t * 0.08 + slowLfo) * 0.22;

      let left = 0;
      let right = 0;
      left += drums * sectionPower * profile.drumLevel;
      right += drums * sectionPower * profile.drumLevel;
      left += bassWave * (sketchSettings.bassIntensity / 100) * sectionPower * profile.bassLevel;
      right += bassWave * (sketchSettings.bassIntensity / 100) * sectionPower * profile.bassLevel * 0.94;
      left += padL * sidechain * evolution * (profile.padLevel + sketchSettings.reverbAmount / 460);
      right += padR * sidechain * evolution * (profile.padLevel + sketchSettings.reverbAmount / 460);
      left += (lead + acid + cyberStab + jungleChip + fantasyBell + oudPluck + neyLine) * (1 - pan) * (sketchSettings.melodyComplexity / 100) * sectionPower * profile.leadLevel;
      right += (lead + acid - cyberStab * 0.4 + jungleChip * 0.65 + fantasyBell * 1.2 + oudPluck * 0.72 - neyLine * 0.55) * (1 + pan) * (sketchSettings.melodyComplexity / 100) * sectionPower * profile.leadLevel;
      left += textureL * ambience + riser;
      right += textureR * ambience - riser * 0.35;

      if (style.epic) {
        const brass = Math.sin(TWO_PI * midiToHz(rootMidi + 31) * t) * envPulse(beat / 4, 4) * sectionPower * 0.12;
        left += brass;
        right += brass * 0.9;
      }

      const drive = 0.9 + sketchSettings.energy / 240;
      left = softClip((left * drive + lastL * 0.05) * masterEnv);
      right = softClip((right * drive + lastR * 0.05) * masterEnv);
      lastL = left;
      lastR = right;

      buffer.writeInt16LE(Math.round(clamp(left, -1, 1) * 32767), i * 4);
      buffer.writeInt16LE(Math.round(clamp(right, -1, 1) * 32767), i * 4 + 2);

      waveAccum += Math.abs((left + right) * 0.5);
      waveCount += 1;
      if (waveCount >= Math.max(1, Math.floor(totalSamples / 180))) {
        waveform.push(Number(clamp(waveAccum / waveCount, 0, 1).toFixed(4)));
        waveAccum = 0;
        waveCount = 0;
      }
    }

    stream.write(buffer);
    await new Promise((resolve) => setImmediate(resolve));
  }

  await new Promise((resolve, reject) => {
    stream.end(resolve);
    stream.on('error', reject);
  });

  const fileSize = fs.statSync(filePath).size;
  const title = titleFromPrompt(settings.prompt);
  return {
    fileName,
    fileSize,
    title,
    waveform,
    engine: settings.qualitySafeMode ? 'procedural-sketch-safe-v4' : 'procedural-sketch-v4',
    samplePack: {
      arabianDarbukaDum: Boolean(samplePack.darbukaDum),
      arabianDarbukaTek: Boolean(samplePack.darbukaTek),
      arabianOudPluck: Boolean(samplePack.oudPluck)
    },
    sections: ['intro', 'build', 'main groove', 'breakdown', 'second build', 'climax', 'outro']
  };
}

function titleFromPrompt(prompt) {
  const words = prompt
    .replace(/[^a-z0-9\s-]/gi, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6);
  return words.length ? words.map((word) => word[0].toUpperCase() + word.slice(1)).join(' ') : 'Generated Longform Track';
}

module.exports = {
  renderProceduralTrack,
  hashSeed,
  makeRng
};
