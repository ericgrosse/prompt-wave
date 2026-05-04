const { readDemoDataset, matchDatasetTrack } = require('../audio/dataset');

const dataset = readDemoDataset();
const prompts = [
  'Arabian desert oud dance',
  'smoky blues guitar',
  'fast trance club',
  'cinematic boss battle'
];

for (const prompt of prompts) {
  const match = matchDatasetTrack(prompt, dataset, 'manual-verification', { tempo: 100, energy: 50 });
  console.log(`${prompt} -> ${match.track ? `${match.track.genre} / ${match.track.title} / ${match.track.id} / ${match.reason}` : 'no match'}`);
}
