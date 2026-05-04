# Future AI Music API Integration

Longform Music Generator now separates **Uploaded Track Remix** from **Procedural Sketch Mode**. Remix Mode is the recommended quality path because it transforms real audio. Procedural Sketch Mode remains available for rough ideas only and does not pretend to be AI generation.

The integration boundary is `server/generation/adapters.js`.

## Adapter Functions

- `generateWithProceduralEngine(settings)`
  - Current implementation.
  - Converts prompt/settings into deterministic procedural sketch layers and exports a WAV file.

- `generateTrack(settings)`
  - Provider-neutral generation entry point.
  - Currently routes to procedural sketch generation unless a real external provider is configured.

- `remixUploadedTrack(file, settings)`
  - Provider-neutral remix entry point.
  - Currently routes to the FFmpeg uploaded-track remix provider.

- `exportTrack(track, format)`
  - Provider-neutral export entry point.
  - WAV is currently supported.

- `generateWithExternalApi(settings, provider)`
  - Future entry point for APIs such as Stable Audio, Suno, Udio, MusicGen-style services, or private model endpoints.
  - Should normalize provider-specific request/response formats into the app's track metadata shape.

- `extendTrack(track, settings)`
  - Future function for generating continuation sections from a prior result.
  - Useful for APIs with max-duration limits.

- `stitchSections(sections, settings)`
  - Future function for combining intro/build/drop/breakdown/climax/outro renders into a continuous longform track.
  - Can use FFmpeg crossfades, loudness normalization, and gapless joins.

- `masterTrack(inputPath, settings)`
  - Future mastering stage.
  - Can apply loudness targets, true-peak limiting, EQ, multiband compression, stereo widening, and final format conversion.

## Provider Ideas

### Stable Audio

Likely integration style:

1. Send prompt, duration, seed, and style controls.
2. Receive generated audio or a job id.
3. Poll for completion.
4. Download the result.
5. Store metadata using the existing track model.

### Suno

Suno-style services may be better for song sections than hour-long mixes. Use `extendTrack()` and `stitchSections()` to build longform output from generated segments.

### Udio

Udio-style flows often support iterative extension. Map app sections to a chain of extension calls, then master the final stitched file.

### MusicGen-Style Local Models

For a local Python model server:

1. Start a separate inference service.
2. Keep Express as the orchestration API.
3. Send normalized settings to the model service.
4. Receive WAV/FLAC sections.
5. Stitch and master in Node/FFmpeg.

### Custom Diffusion/Transformer Audio Models

Recommended architecture:

- Keep model inference outside the Express process.
- Use a queue for long jobs.
- Persist job state and progress.
- Generate in sections for hour-long tracks.
- Run `masterTrack()` as the final deterministic post-processing step.

## Suggested Production Enhancements

- Add background job queue for long renders.
- Store generated assets in object storage.
- Use a database for track metadata.
- Add authenticated user libraries.
- Add provider-specific cost/time estimates.
- Add websocket or server-sent-event progress updates.
- Use FFmpeg for MP3/AAC exports and loudness-normalized masters.
