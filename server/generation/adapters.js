const { renderProceduralTrack } = require('./engine');
const { remixUploadedTrack: remixWithFfmpeg, renderDatasetTrack } = require('./remix');

async function generateTrack(settings) {
  if (settings.provider && settings.provider !== 'procedural') {
    throw new Error(`Provider "${settings.provider}" is not configured for generation.`);
  }
  return generateWithProceduralEngine(settings);
}

async function generateWithProceduralEngine(settings) {
  return renderProceduralTrack(settings);
}

async function remixUploadedTrack(file, settings) {
  return remixWithFfmpeg(file, settings);
}

async function generateFromDataset(sourcePath, settings) {
  return renderDatasetTrack(sourcePath, settings);
}

async function exportTrack(track, format) {
  if (format !== 'wav') {
    throw new Error(`${format.toUpperCase()} export is not configured yet. WAV export is available.`);
  }
  return track;
}

async function generateWithExternalApi(settings, provider) {
  throw new Error(`External provider "${provider}" is not configured yet.`);
}

async function extendTrack(track, settings) {
  throw new Error(`Track extension is not implemented yet for ${track && track.id ? track.id : 'unknown track'}.`);
}

async function stitchSections(sections, settings) {
  throw new Error(`Section stitching is not implemented yet for ${sections.length} sections.`);
}

async function masterTrack(inputPath, settings) {
  return {
    inputPath,
    outputPath: inputPath,
    settings,
    note: 'Procedural prototype includes light master limiting during render.'
  };
}

module.exports = {
  generateTrack,
  generateWithProceduralEngine,
  remixUploadedTrack,
  generateFromDataset,
  exportTrack,
  generateWithExternalApi,
  extendTrack,
  stitchSections,
  masterTrack
};
