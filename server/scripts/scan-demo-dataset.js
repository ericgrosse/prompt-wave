const { scanDemoDataset } = require('../audio/dataset');

const tracks = scanDemoDataset();
console.log(`Demo dataset scan complete: ${tracks.length} track(s).`);
