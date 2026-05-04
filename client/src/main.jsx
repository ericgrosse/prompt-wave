import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const presets = [
  'Quality safe sketch',
  'Arabian deep house',
  'Psychedelic trance',
  'Dark ambient',
  'Cyberpunk action music',
  'Meditation drone',
  'Fantasy RPG exploration',
  '90s video game jungle',
  'Epic boss battle'
];

const presetPrompts = {
  'Quality safe sketch': 'Warm slow instrumental sketch with soft pads, low percussion, gentle bass, and no bright lead sounds',
  'Arabian deep house': 'Desert Habibi Arabic Dance and Arabian Deep House 2026 with desert day vibes, belly dance percussion, oud-like plucks, Hijaz melodies, warm bass, and sunlit groove',
  'Psychedelic trance': '1 hour of psychedelic trance with evolving acid basslines, shimmering leads, tribal percussion, and cosmic atmospheres',
  'Dark ambient': '30 minutes of dark ambient drones with deep sub pulses, metallic echoes, distant storms, and slow cinematic evolution',
  'Cyberpunk action music': '15 minutes of dark cyberpunk action music with distorted bass, driving drums, neon synth leads, and rain ambience',
  'Meditation drone': '60 minutes of warm meditation drone with soft harmonic movement, breath-like ambience, and gentle low frequencies',
  'Fantasy RPG exploration': '30 minutes of fantasy RPG exploration music with mystical pads, light percussion, modal melodies, and forest ambience',
  '90s video game jungle': '15 minutes of 90s video game jungle with breakbeats, rubbery bass, bright synth stabs, and arcade energy',
  'Epic boss battle': '5 minutes of epic boss battle music with huge drums, tense ostinatos, dark brass-like synths, and a final climax'
};

const presetSettings = {
  'Quality safe sketch': { durationSeconds: 300, bpm: 96, key: 'D minor', energy: 38, bassIntensity: 46, melodyComplexity: 18, reverbAmount: 78, ambienceAmount: 10, evolutionSpeed: 18, qualitySafeMode: true },
  'Arabian deep house': { durationSeconds: 1800, bpm: 122, key: 'D Hijaz', energy: 78, bassIntensity: 72, melodyComplexity: 82, reverbAmount: 42, ambienceAmount: 18, evolutionSpeed: 56, qualitySafeMode: false },
  'Psychedelic trance': { durationSeconds: 900, bpm: 144, key: 'D minor', energy: 86, bassIntensity: 88, melodyComplexity: 74, reverbAmount: 46, ambienceAmount: 28, evolutionSpeed: 68, qualitySafeMode: false },
  'Dark ambient': { durationSeconds: 1800, bpm: 72, key: 'C# minor', energy: 34, bassIntensity: 48, melodyComplexity: 16, reverbAmount: 84, ambienceAmount: 42, evolutionSpeed: 24, qualitySafeMode: true },
  'Cyberpunk action music': { durationSeconds: 900, bpm: 132, key: 'D minor', energy: 82, bassIntensity: 82, melodyComplexity: 50, reverbAmount: 50, ambienceAmount: 34, evolutionSpeed: 62, qualitySafeMode: false },
  'Meditation drone': { durationSeconds: 3600, bpm: 60, key: 'C major', energy: 20, bassIntensity: 36, melodyComplexity: 10, reverbAmount: 88, ambienceAmount: 30, evolutionSpeed: 12, qualitySafeMode: true },
  'Fantasy RPG exploration': { durationSeconds: 1800, bpm: 92, key: 'Bb major', energy: 42, bassIntensity: 44, melodyComplexity: 62, reverbAmount: 68, ambienceAmount: 24, evolutionSpeed: 38, qualitySafeMode: false },
  '90s video game jungle': { durationSeconds: 900, bpm: 165, key: 'E minor', energy: 84, bassIntensity: 76, melodyComplexity: 58, reverbAmount: 36, ambienceAmount: 16, evolutionSpeed: 72, qualitySafeMode: false },
  'Epic boss battle': { durationSeconds: 300, bpm: 150, key: 'F minor', energy: 94, bassIntensity: 84, melodyComplexity: 68, reverbAmount: 62, ambienceAmount: 18, evolutionSpeed: 76, qualitySafeMode: false }
};

const durations = [
  { label: '5 minutes', value: 300 },
  { label: '15 minutes', value: 900 },
  { label: '30 minutes', value: 1800 },
  { label: '60 minutes', value: 3600 }
];

const keys = ['C major', 'D minor', 'D Hijaz', 'E Hijaz', 'E minor', 'F minor', 'G minor', 'A minor', 'Bb major', 'C# minor'];

const remixDefaults = {
  tempo: 100,
  pitch: 0,
  bass: 2,
  treble: 0,
  reverb: 18,
  delay: 8,
  stereoWidth: 115,
  compression: 42,
  warmth: 38,
  energy: 54,
  darkness: 16,
  danceability: 50,
  remixIntensity: 65
};

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds === null) return '--:--';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hrs > 0
    ? `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : `${mins}:${String(secs).padStart(2, '0')}`;
}

function App() {
  const [mode, setMode] = useState('dataset');
  const [provider, setProvider] = useState('dataset');
  const [prompt, setPrompt] = useState(presetPrompts['Arabian deep house']);
  const [settings, setSettings] = useState(presetSettings['Arabian deep house']);
  const [remixSettings, setRemixSettings] = useState(remixDefaults);
  const [uploadFile, setUploadFile] = useState(null);
  const [dataset, setDataset] = useState([]);
  const [genreFilter, setGenreFilter] = useState('All');
  const [selectedDatasetId, setSelectedDatasetId] = useState('');
  const [datasetSeed, setDatasetSeed] = useState('20260503');
  const [tracks, setTracks] = useState([]);
  const [activeTrack, setActiveTrack] = useState(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.82);
  const audioRef = useRef(null);
  const canvasRef = useRef(null);
  const rafRef = useRef(0);

  useEffect(() => {
    loadTracks();
    loadDataset();
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return undefined;
    audio.volume = volume;
    const update = () => {
      setTime(audio.currentTime || 0);
      setDuration(audio.duration || activeTrack?.durationSeconds || 0);
      drawVisualizer();
    };
    const ended = () => setIsPlaying(false);
    audio.addEventListener('timeupdate', update);
    audio.addEventListener('loadedmetadata', update);
    audio.addEventListener('ended', ended);
    return () => {
      audio.removeEventListener('timeupdate', update);
      audio.removeEventListener('loadedmetadata', update);
      audio.removeEventListener('ended', ended);
    };
  }, [activeTrack, volume]);

  useEffect(() => {
    if (!isPlaying) {
      cancelAnimationFrame(rafRef.current);
      drawVisualizer();
      return undefined;
    }
    const tick = () => {
      drawVisualizer();
      rafRef.current = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(rafRef.current);
  }, [isPlaying, activeTrack, time]);

  const generatedUrl = useMemo(() => activeTrack ? `/exports/${activeTrack.fileName}` : '', [activeTrack]);

  async function loadTracks() {
    const response = await fetch('/api/tracks');
    if (response.ok) {
      const data = await response.json();
      setTracks(data);
      if (!activeTrack && data.length) setActiveTrack(data[0]);
    }
  }

  async function loadDataset(scan = false) {
    const response = await fetch(scan ? '/api/demo-dataset/scan' : '/api/demo-dataset', { method: scan ? 'POST' : 'GET' });
    if (response.ok) {
      const data = await response.json();
      setDataset(data);
    }
  }

  function applyPreset(preset) {
    setPrompt(presetPrompts[preset]);
    setSettings((current) => ({ ...current, ...presetSettings[preset] }));
  }

  function startProgress() {
    setProgress(8);
    return window.setInterval(() => {
      setProgress((value) => Math.min(94, value + Math.max(1, (100 - value) * 0.045)));
    }, 700);
  }

  async function generateTrack() {
    setError('');
    if (provider === 'external') {
      setError('External AI Provider is not configured. Connect a real API before using it.');
      return;
    }
    setBusy(true);
    const timer = startProgress();
    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, ...settings, provider: 'procedural' })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Generation failed.');
      setProgress(100);
      setTracks((current) => [data, ...current]);
      setActiveTrack(data);
      setIsPlaying(false);
    } catch (err) {
      setError(err.message);
    } finally {
      window.clearInterval(timer);
      window.setTimeout(() => {
        setBusy(false);
        setProgress(0);
      }, 500);
    }
  }

  async function remixTrack() {
    setError('');
    if (!uploadFile) {
      setError('Choose an MP3 or WAV file first.');
      return;
    }
    setBusy(true);
    const timer = startProgress();
    try {
      const formData = new FormData();
      formData.append('audio', uploadFile);
      Object.entries(remixSettings).forEach(([key, value]) => formData.append(key, value));
      const response = await fetch('/api/remix', { method: 'POST', body: formData });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Remix failed.');
      setProgress(100);
      setTracks((current) => [data, ...current]);
      setActiveTrack(data);
      setIsPlaying(false);
    } catch (err) {
      setError(err.message);
    } finally {
      window.clearInterval(timer);
      window.setTimeout(() => {
        setBusy(false);
        setProgress(0);
      }, 500);
    }
  }

  async function generateFromDataset() {
    setError('');
    if (!dataset.length) {
      setError('No demo dataset songs found. Add MP3 files to server/audio/demo-dataset.');
      return;
    }
    setBusy(true);
    const timer = startProgress();
    try {
      const response = await fetch('/api/dataset-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          sourceTrackId: selectedDatasetId,
          seed: datasetSeed || String(Date.now()),
          ...remixSettings
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Dataset generation failed.');
      setProgress(100);
      setTracks((current) => [data, ...current]);
      setActiveTrack(data);
      setIsPlaying(false);
    } catch (err) {
      setError(err.message);
    } finally {
      window.clearInterval(timer);
      window.setTimeout(() => {
        setBusy(false);
        setProgress(0);
      }, 500);
    }
  }

  async function deleteTrack(id) {
    const response = await fetch(`/api/tracks/${id}`, { method: 'DELETE' });
    if (!response.ok) return;
    const next = tracks.filter((track) => track.id !== id);
    setTracks(next);
    if (activeTrack?.id === id) {
      setActiveTrack(next[0] || null);
      setIsPlaying(false);
    }
  }

  function togglePlayback() {
    const audio = audioRef.current;
    if (!audio || !activeTrack) return;
    if (audio.paused) {
      audio.play();
      setIsPlaying(true);
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }

  function seek(value) {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = Number(value);
    setTime(Number(value));
  }

  function drawVisualizer() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;
    const bars = activeTrack?.waveform?.length ? activeTrack.waveform : Array.from({ length: 120 }, (_, i) => Math.abs(Math.sin(i * 0.19)) * 0.38);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#071012';
    ctx.fillRect(0, 0, width, height);
    const active = duration ? time / duration : 0;
    const barWidth = width / bars.length;
    for (let i = 0; i < bars.length; i += 1) {
      const amp = bars[i] * (isPlaying ? 0.85 + Math.sin(Date.now() / 120 + i) * 0.08 : 0.78);
      const h = Math.max(3, amp * height * 1.55);
      ctx.fillStyle = i / bars.length <= active ? '#45f5c8' : '#24464d';
      ctx.fillRect(i * barWidth + 1, (height - h) / 2, Math.max(1, barWidth - 2), h);
    }
  }

  const genres = ['All', ...Array.from(new Set(dataset.map((track) => track.genre))).sort()];
  const filteredDataset = dataset.filter((track) => genreFilter === 'All' || track.genre === genreFilter);

  return (
    <div className="appShell">
      <aside className="library">
        <div className="brand">
          <span className="brandMark">LMG</span>
          <div>
            <h1>Longform Music Generator</h1>
            <p>Remix first. Sketch honestly.</p>
          </div>
        </div>

        <ControlGroup label="Provider">
          <select
            value={provider}
            onChange={(event) => {
              const next = event.target.value;
              setProvider(next);
              if (next === 'dataset') setMode('dataset');
              if (next === 'remix') setMode('remix');
              if (next === 'procedural') setMode('generate');
            }}
          >
            <option value="dataset">Generate from Demo Dataset</option>
            <option value="procedural">Procedural Sketch</option>
            <option value="remix">Uploaded Track Remix</option>
            <option value="external">External AI Provider: Not configured</option>
          </select>
        </ControlGroup>

        <div className="libraryHeader">
          <h2>Track Library</h2>
          <button onClick={loadTracks}>Refresh</button>
        </div>
        <div className="trackList">
          {tracks.length === 0 && <p className="empty">Generated and remixed tracks will appear here.</p>}
          {tracks.map((track) => (
            <button
              className={`trackItem ${activeTrack?.id === track.id ? 'active' : ''}`}
              key={track.id}
              onClick={() => {
                setActiveTrack(track);
                setIsPlaying(false);
              }}
            >
              <strong>{track.title}</strong>
              <span>{track.mode || 'track'} / {track.engine}</span>
            </button>
          ))}
        </div>
      </aside>

      <main className="workspace">
        <section className="modeTabs">
          <button className={mode === 'dataset' ? 'selected' : ''} onClick={() => { setMode('dataset'); setProvider('dataset'); }}>Generate from Demo Dataset</button>
          <button className={mode === 'remix' ? 'selected' : ''} onClick={() => { setMode('remix'); setProvider('remix'); }}>Upload Remix</button>
          <button className={mode === 'generate' ? 'selected' : ''} onClick={() => { setMode('generate'); setProvider('procedural'); }}>Generate Tab</button>
        </section>

        {mode === 'dataset' ? (
          <section className="promptPanel">
            <div className="sectionTitle">
              <span>Generate from Demo Dataset Recommended</span>
              <small>Sample-based generation / remix generation from real local songs</small>
            </div>
            <div className="notice good">For better audio quality, this app uses real demo songs as source material. Procedural mode is experimental and may sound synthetic.</div>
            <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} />
            <section className="datasetPanel">
              <div className="libraryHeader">
                <h2>Demo Dataset</h2>
                <button onClick={() => loadDataset(true)}>Scan</button>
              </div>
              <ControlGroup label="Genre filter">
                <select value={genreFilter} onChange={(event) => setGenreFilter(event.target.value)}>
                  {genres.map((genre) => <option key={genre}>{genre}</option>)}
                </select>
              </ControlGroup>
              <ControlGroup label="Dataset seed">
                <input value={datasetSeed} onChange={(event) => setDatasetSeed(event.target.value)} />
              </ControlGroup>
              <button className="secondaryAction" onClick={() => setSelectedDatasetId('')}>Auto prompt match</button>
              {!dataset.length && <p className="empty">No dataset songs found. Add MP3 files to server/audio/demo-dataset using [Genre] Song Title.mp3.</p>}
              {dataset.length > 0 && !selectedDatasetId && <p className="empty">No source selected. The prompt matcher will choose the closest genre automatically.</p>}
              <div className="datasetList">
                {filteredDataset.map((track) => (
                  <button className={`trackItem ${selectedDatasetId === track.id ? 'active' : ''}`} key={track.id} onClick={() => setSelectedDatasetId(track.id)}>
                    <strong>{track.title}</strong>
                    <span>{track.genre}</span>
                  </button>
                ))}
              </div>
            </section>
            <section className="controlsGrid">
              <RemixSlider label="Tempo" value={remixSettings.tempo} min={60} max={140} suffix="%" onChange={(value) => setRemixSettings((s) => ({ ...s, tempo: value }))} />
              <RemixSlider label="Pitch" value={remixSettings.pitch} min={-12} max={12} suffix=" st" onChange={(value) => setRemixSettings((s) => ({ ...s, pitch: value }))} />
              <RemixSlider label="Bass" value={remixSettings.bass} min={-12} max={12} suffix=" dB" onChange={(value) => setRemixSettings((s) => ({ ...s, bass: value }))} />
              <RemixSlider label="Treble" value={remixSettings.treble} min={-12} max={12} suffix=" dB" onChange={(value) => setRemixSettings((s) => ({ ...s, treble: value }))} />
              <RemixSlider label="Reverb" value={remixSettings.reverb} onChange={(value) => setRemixSettings((s) => ({ ...s, reverb: value }))} />
              <RemixSlider label="Delay" value={remixSettings.delay} onChange={(value) => setRemixSettings((s) => ({ ...s, delay: value }))} />
              <RemixSlider label="Stereo width" value={remixSettings.stereoWidth} min={50} max={180} suffix="%" onChange={(value) => setRemixSettings((s) => ({ ...s, stereoWidth: value }))} />
              <RemixSlider label="Compression" value={remixSettings.compression} onChange={(value) => setRemixSettings((s) => ({ ...s, compression: value }))} />
              <RemixSlider label="Warmth" value={remixSettings.warmth} onChange={(value) => setRemixSettings((s) => ({ ...s, warmth: value }))} />
              <RemixSlider label="Energy" value={remixSettings.energy} onChange={(value) => setRemixSettings((s) => ({ ...s, energy: value }))} />
              <RemixSlider label="Darkness" value={remixSettings.darkness} onChange={(value) => setRemixSettings((s) => ({ ...s, darkness: value }))} />
              <RemixSlider label="Danceability" value={remixSettings.danceability} onChange={(value) => setRemixSettings((s) => ({ ...s, danceability: value }))} />
              <RemixSlider label="Remix Intensity" value={remixSettings.remixIntensity} onChange={(value) => setRemixSettings((s) => ({ ...s, remixIntensity: value }))} />
            </section>
            <ActionRow busy={busy} progress={progress} error={error} label={busy ? 'Generating from dataset...' : 'Generate Dataset Remix WAV'} onClick={generateFromDataset} disabled={!dataset.length} />
          </section>
        ) : mode === 'remix' ? (
          <section className="promptPanel">
            <div className="sectionTitle">
              <span>Remix Mode Recommended</span>
              <small>Processes real audio, so it sounds better than procedural oscillator sketches</small>
            </div>
            <div className="notice good">Upload an MP3 or WAV, shape it with mastering-style controls, then export a processed WAV.</div>
            <input type="file" accept="audio/mpeg,audio/mp3,audio/wav,.mp3,.wav" onChange={(event) => setUploadFile(event.target.files?.[0] || null)} />
            {uploadFile && <p className="fileName">{uploadFile.name}</p>}
            <section className="controlsGrid">
              <RemixSlider label="Tempo" value={remixSettings.tempo} min={60} max={140} suffix="%" onChange={(value) => setRemixSettings((s) => ({ ...s, tempo: value }))} />
              <RemixSlider label="Pitch" value={remixSettings.pitch} min={-12} max={12} suffix=" st" onChange={(value) => setRemixSettings((s) => ({ ...s, pitch: value }))} />
              <RemixSlider label="Bass" value={remixSettings.bass} min={-12} max={12} suffix=" dB" onChange={(value) => setRemixSettings((s) => ({ ...s, bass: value }))} />
              <RemixSlider label="Treble" value={remixSettings.treble} min={-12} max={12} suffix=" dB" onChange={(value) => setRemixSettings((s) => ({ ...s, treble: value }))} />
              <RemixSlider label="Reverb" value={remixSettings.reverb} onChange={(value) => setRemixSettings((s) => ({ ...s, reverb: value }))} />
              <RemixSlider label="Delay" value={remixSettings.delay} onChange={(value) => setRemixSettings((s) => ({ ...s, delay: value }))} />
              <RemixSlider label="Stereo width" value={remixSettings.stereoWidth} min={50} max={180} suffix="%" onChange={(value) => setRemixSettings((s) => ({ ...s, stereoWidth: value }))} />
              <RemixSlider label="Compression" value={remixSettings.compression} onChange={(value) => setRemixSettings((s) => ({ ...s, compression: value }))} />
              <RemixSlider label="Warmth" value={remixSettings.warmth} onChange={(value) => setRemixSettings((s) => ({ ...s, warmth: value }))} />
              <RemixSlider label="Energy" value={remixSettings.energy} onChange={(value) => setRemixSettings((s) => ({ ...s, energy: value }))} />
              <RemixSlider label="Darkness" value={remixSettings.darkness} onChange={(value) => setRemixSettings((s) => ({ ...s, darkness: value }))} />
              <RemixSlider label="Danceability" value={remixSettings.danceability} onChange={(value) => setRemixSettings((s) => ({ ...s, danceability: value }))} />
              <RemixSlider label="Remix Intensity" value={remixSettings.remixIntensity} onChange={(value) => setRemixSettings((s) => ({ ...s, remixIntensity: value }))} />
            </section>
            <ActionRow busy={busy} progress={progress} error={error} label={busy ? 'Processing remix...' : 'Export Remix WAV'} onClick={remixTrack} disabled={!uploadFile} />
          </section>
        ) : (
          <section className="promptPanel">
            <div className="sectionTitle">
              <span>Procedural Sketch Mode / Experimental</span>
              <small>Useful for rough ideas, not finished songs</small>
            </div>
            <div className="notice">Prompt-based generation without an AI model will be limited. For professional results, connect an external AI music API.</div>
            <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} />
            <div className="presetGrid">
              {presets.map((preset) => <button key={preset} onClick={() => applyPreset(preset)}>{preset}</button>)}
            </div>
            <section className="controlsGrid">
              <ControlGroup label="Duration">
                <div className="segmented">
                  {durations.map((item) => <button key={item.value} className={settings.durationSeconds === item.value ? 'selected' : ''} onClick={() => setSettings((s) => ({ ...s, durationSeconds: item.value }))}>{item.label}</button>)}
                </div>
              </ControlGroup>
              <ControlGroup label="Tempo/BPM"><NumberInput value={settings.bpm} min={50} max={190} onChange={(value) => setSettings((s) => ({ ...s, bpm: value }))} /></ControlGroup>
              <ControlGroup label="Key"><select value={settings.key} onChange={(event) => setSettings((s) => ({ ...s, key: event.target.value }))}>{keys.map((key) => <option key={key}>{key}</option>)}</select></ControlGroup>
              <ControlGroup label="Seed"><input value={settings.seed || '20260503'} onChange={(event) => setSettings((s) => ({ ...s, seed: event.target.value }))} /></ControlGroup>
              <Slider label="Energy level" value={settings.energy} onChange={(value) => setSettings((s) => ({ ...s, energy: value }))} />
              <Slider label="Bass intensity" value={settings.bassIntensity} onChange={(value) => setSettings((s) => ({ ...s, bassIntensity: value }))} />
              <Slider label="Melody complexity" value={settings.melodyComplexity} onChange={(value) => setSettings((s) => ({ ...s, melodyComplexity: value }))} />
              <Slider label="Reverb amount" value={settings.reverbAmount} onChange={(value) => setSettings((s) => ({ ...s, reverbAmount: value }))} />
              <Slider label="Ambience/noise" value={settings.ambienceAmount} onChange={(value) => setSettings((s) => ({ ...s, ambienceAmount: value }))} />
              <Slider label="Evolution speed" value={settings.evolutionSpeed} onChange={(value) => setSettings((s) => ({ ...s, evolutionSpeed: value }))} />
              <label className="toggleControl"><input type="checkbox" checked={Boolean(settings.qualitySafeMode)} onChange={(event) => setSettings((s) => ({ ...s, qualitySafeMode: event.target.checked }))} /> Quality safe mode</label>
            </section>
            <ActionRow busy={busy} progress={progress} error={error} label={busy ? 'Rendering sketch...' : 'Generate Procedural Sketch'} onClick={generateTrack} disabled={!prompt.trim()} />
          </section>
        )}

        <section className="transport">
          <canvas ref={canvasRef} width="1100" height="180" className="visualizer" />
          <audio ref={audioRef} src={generatedUrl} preload="metadata" />
          <div className="playerBar">
            <button className="playButton" disabled={!activeTrack} onClick={togglePlayback}>{isPlaying ? 'Pause' : 'Play'}</button>
            <span>{formatTime(time)}</span>
            <input className="seek" type="range" min="0" max={duration || activeTrack?.durationSeconds || 0} value={time} onChange={(event) => seek(event.target.value)} />
            <span>{formatTime(duration || activeTrack?.durationSeconds || 0)}</span>
            <label className="volume">Vol<input type="range" min="0" max="1" step="0.01" value={volume} onChange={(event) => setVolume(Number(event.target.value))} /></label>
          </div>
          {activeTrack && (
            <div className="metadata">
              <div><span>Source</span><p>{activeTrack.mode || 'track'}</p></div>
              <div><span>Created</span><p>{new Date(activeTrack.dateCreated).toLocaleString()}</p></div>
              <div><span>Engine</span><p>{activeTrack.engine}</p></div>
              <div><span>File</span><p>{Math.round((activeTrack.fileSize || 0) / 1024 / 1024)} MB</p></div>
              <div className="exportActions">
                <a href={`/api/tracks/${activeTrack.id}/download`}>Export WAV</a>
                <button title="MP3 export will be wired through FFmpeg in the export adapter." disabled>MP3 soon</button>
                <button onClick={() => deleteTrack(activeTrack.id)}>Delete</button>
              </div>
              {activeTrack.transformationSummary && (
                <div className="wideMeta">
                  <span>Dataset Remix</span>
                  <p>Used [{activeTrack.sourceGenre}] {activeTrack.sourceTitle} as source. {activeTrack.transformationSummary}</p>
                </div>
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

function ActionRow({ busy, progress, error, label, onClick, disabled }) {
  return (
    <div className="generateRow">
      <button className="generateButton" disabled={busy || disabled} onClick={onClick}>{label}</button>
      {error && <span className="error">{error}</span>}
      {busy && <div className="progressShell"><span style={{ width: `${progress}%` }} /></div>}
    </div>
  );
}

function ControlGroup({ label, children }) {
  return <label className="controlGroup"><span>{label}</span>{children}</label>;
}

function Slider({ label, value, onChange }) {
  return <label className="sliderControl"><span>{label}<strong>{value}</strong></span><input type="range" min="0" max="100" value={value} onChange={(event) => onChange(Number(event.target.value))} /></label>;
}

function RemixSlider({ label, value, min = 0, max = 100, suffix = '', onChange }) {
  return <label className="sliderControl"><span>{label}<strong>{value}{suffix}</strong></span><input type="range" min={min} max={max} value={value} onChange={(event) => onChange(Number(event.target.value))} /></label>;
}

function NumberInput({ value, min, max, onChange }) {
  return <input type="number" min={min} max={max} value={value} onChange={(event) => onChange(Number(event.target.value))} />;
}

createRoot(document.getElementById('root')).render(<App />);
