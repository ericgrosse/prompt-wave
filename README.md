# Longform Music Generator

A full-stack audio tool with three honest modes:

1. **Generate from Demo Dataset**: recommended default. Uses local demo MP3 songs as source material, matches prompts to genres, applies remix transformations, and exports WAV.
2. **Remix Mode**: upload your own MP3/WAV and process it with FFmpeg using tempo, pitch, EQ, width, compression, warmth, darkness, danceability, delay, and reverb controls.
3. **Procedural Sketch Mode / Experimental**: a local oscillator-based idea sketcher. It is not AI music generation and should not be expected to produce finished songs.

Prompt-based generation without an AI model is limited. For professional prompt-to-music results, connect a real external provider such as Stable Audio, Suno, Udio, MusicGen, or a local model server.

## Setup

```bash
npm install
npm start
```

Open:

```text
http://localhost:5217
```

Backend:

```text
http://localhost:3001
```

## Demo Dataset

Place MP3 files here:

```text
server/audio/demo-dataset/
```

Filename format:

```text
[Genre] Song Title.mp3
```

Examples:

```text
[Blues] Mississippi River.mp3
[Trance] Fast Club Track.mp3
[Middle Eastern Arabian] Desert Dance.mp3
```

The scanner parses the genre from the square brackets and the title from the rest of the filename. It skips non-MP3 files, supports spaces, dashes, apostrophes, parentheses, slashes, and hyphens in genres, and writes:

```text
server/audio/demo-dataset/tracks.json
```

Each manifest entry includes `id`, `file`, `title`, `genre`, `source: "local-demo-dataset"`, and `remixAllowed: true`.

Run the scanner manually:

```bash
npm run scan:dataset
```

The server also scans automatically on startup and logs how many MP3 files it found.

## Prompt Matching

Generate from Demo Dataset detects genre keywords in the prompt and picks a matching local source track.

Examples:

- `Arabian desert dance music` -> `Middle Eastern Arabian`
- `dark blues guitar` -> `Blues`
- `fast trance club track` -> `Trance`
- `cinematic boss battle` -> `Cinematic`

If no genre is detected, the backend chooses a deterministic random fallback track. In the UI, you can also select a source track manually from the Demo Dataset panel.

## API

- `GET /api/demo-dataset`
  - Reads `server/audio/demo-dataset/tracks.json`, scanning automatically if needed.
- `POST /api/demo-dataset/scan`
  - Re-scans the local MP3 folder and updates `tracks.json`.
- `POST /api/dataset-generate`
  - Prompt plus remix sliders.
  - Selects a matching demo track by genre or uses `sourceTrackId` if manually selected.
  - Exports WAV to `server/exports`.
- `POST /api/upload`
  - Upload an MP3/WAV. Current remix flow also accepts the file directly through `/api/remix`.
- `POST /api/remix`
  - Multipart form field `audio`
  - Sliders: `tempo`, `pitch`, `bass`, `treble`, `reverb`, `delay`, `stereoWidth`, `compression`, `warmth`, `energy`, `darkness`, `danceability`
  - Exports WAV to `server/exports`
- `POST /api/generate`
  - Procedural Sketch Mode only
- `GET /api/tracks`
- `GET /api/tracks/:id`
- `GET /api/tracks/:id/download`
- `DELETE /api/tracks/:id`

## Architecture

Backend provider boundaries live in:

```text
server/generation/adapters.js
```

Main abstractions:

- `generateTrack(settings)`
- `generateFromDataset(sourcePath, settings)`
- `remixUploadedTrack(file, settings)`
- `exportTrack(track, format)`

Current providers:

- `server/generation/remix.js`: FFmpeg-backed upload and demo-dataset remix provider
- `server/audio/dataset.js`: demo dataset scanner and prompt matcher
- `server/generation/engine.js`: procedural sketch provider

Future providers should plug in beside these rather than replacing the UI/API contract.

## Folders

```text
client/                  React app
server/                  Express API
server/generation/       Provider adapters and engines
server/audio/demo-dataset/ Local source MP3 dataset
server/uploads/          Uploaded source audio
server/exports/          Rendered/exported WAV files
server/samples/arabian/  Optional sample pack hooks
```

## Dataset Generation

Use the **Generate from Demo Dataset** tab. Enter a prompt, optionally choose a source track, adjust remix sliders, and export a WAV. This is sample-based generation / remix generation. It does not claim to generate new music from scratch.

## Why The Old Procedural Output Sounded Clicky

The original engine was a hand-coded oscillator renderer. It used very fast exponential gates for percussion and melody, which caused near-instant amplitude changes. Instant amplitude changes produce clicks. It also leaned on bright chip-like harmonics, high-pitched lead patterns, and synthetic noise bursts, so many prompts collapsed into a video-game/Tetris-like sound.

The current sketch engine adds ADSR-style envelopes, short nonzero attacks, release tails, continuous oscillator phase, low-pass smoothing, lower lead volume, reduced high harmonics, and a quality safe mode. It is still only a sketch engine.

## Known Limitations

- Dataset and Remix Mode quality depend on the source audio.
- Backend remix currently requires FFmpeg.
- Browser Web Audio fallback is planned but not implemented.
- MP3 export is intentionally marked as future work.
- Procedural Sketch Mode is not a real AI generator.
- External AI Provider is not configured and will not fake generation.

## Troubleshooting Silent Dataset Output

Generate from Demo Dataset uses FFmpeg to decode the selected MP3 and transcode it to a WAV in `server/exports`. If output is silent:

- Confirm FFmpeg is installed or set `FFMPEG_PATH`.
- Confirm MP3 files exist in `server/audio/demo-dataset`.
- Confirm filenames follow `[Genre] Song Title.mp3`.
- Run `npm run scan:dataset` and check `server/audio/demo-dataset/tracks.json`.
- Watch the server logs for dataset size, selected track, source path, output path, FFmpeg command, output file size, and waveform peak.

The backend validates the rendered WAV and fails with `Dataset render produced silent audio.` if the output peak is near zero.
