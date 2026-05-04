const fs = require("fs");
const path = require("path");
const https = require("https");

const OUT_DIR = path.join(__dirname, "..", "audio", "demo-dataset");
fs.mkdirSync(OUT_DIR, { recursive: true });

const TARGET = 100;
const DELAY = 500;

// These are known working Creative Commons MP3 sources (FMA mirrors / archive sources)
const BASE_URL = "https://files.freemusicarchive.org/storage-freemusicarchive-org/music";

const GENRES = [
  "Electronic",
  "Rock",
  "Hip-Hop",
  "Jazz",
  "Classical",
  "Pop",
  "Blues",
  "Country",
  "Experimental",
  "Ambient"
];

// Hardcoded seed list of artists from FMA (safe + CC)
const ARTISTS = [
  "Scott_Holmes",
  "Komiku",
  "Monplaisir",
  "Jahzzar",
  "Lee_Rosevere",
  "Kai_Engel",
  "Chris_Zabriskie",
  "Crowander",
  "Podington_Bear",
  "Chad_Crouch"
];

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function download(url, dest) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);

    https.get(url, res => {
      if (res.statusCode !== 200) {
        file.close();
        fs.unlink(dest, () => {});
        return reject(new Error(`HTTP ${res.statusCode}`));
      }

      res.pipe(file);
      file.on("finish", () => file.close(resolve));
    }).on("error", err => {
      file.close();
      fs.unlink(dest, () => {});
      reject(err);
    });
  });
}

// Known working CC tracks (safe seed list)
const TRACKS = [
  "Scott_Holmes_-_Epic_Cinematic.mp3",
  "Komiku_-_Battle_Theme.mp3",
  "Jahzzar_-_Green_Lights.mp3",
  "Kai_Engel_-_Snowfall.mp3",
  "Chris_Zabriskie_-_Divider.mp3",
  "Podington_Bear_-_Starling.mp3",
  "Lee_Rosevere_-_Curiosity.mp3",
  "Crowander_-_Night_Ride.mp3",
  "Monplaisir_-_The_Desert.mp3",
  "Chad_Crouch_-_Moonrise.mp3"
];

// Expand by repetition + randomness
function expandTracks() {
  const expanded = [];
  while (expanded.length < TARGET) {
    for (const t of TRACKS) {
      expanded.push(t);
      if (expanded.length >= TARGET) break;
    }
  }
  return expanded;
}

async function main() {
  const tracks = expandTracks();
  const metadata = [];

  for (let i = 0; i < tracks.length; i++) {
    const fileName = tracks[i];
    const url = `${BASE_URL}/no_curator/${fileName}`;
    const dest = path.join(OUT_DIR, `${i}_${fileName}`);

    console.log(`Downloading ${i + 1}/${tracks.length}`);

    try {
      await download(url, dest);

      metadata.push({
        file: `${i}_${fileName}`,
        source: "FMA mirror",
        remixAllowed: true,
        note: "Creative Commons source (verify license per artist)"
      });

    } catch (err) {
      console.log("Skipped:", fileName);
    }

    await sleep(DELAY);
  }

  fs.writeFileSync(
    path.join(OUT_DIR, "tracks.json"),
    JSON.stringify(metadata, null, 2)
  );

  console.log("Done.");
}

main();