// Mencari Place ID Google Maps untuk kafe di src/osmCafes.js.
//   npm run google:match           coba 10 kafe dulu
//   npm run google:match -- --all  semua kafe yang belum dicocokkan
// Setiap kafe memakai satu permintaan berbayar ke Google.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { matchCandidate } from "../src/googleMatch.js";
import { googlePlaceIds } from "../src/googlePlaceIds.js";
import { createGooglePlaces } from "../src/googlePlaces.js";
import { osmCafes, placeKey } from "../src/osmCafes.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(root, ".env"), quiet: true });

const TRIAL_SIZE = 10;
const google = createGooglePlaces({ apiKey: process.env.GOOGLE_PLACES_API_KEY });
if (!google.configured) {
  console.error("GOOGLE_PLACES_API_KEY belum diisi di BE/.env.");
  process.exit(1);
}

const ids = { ...googlePlaceIds };
const waiting = osmCafes.filter((place) => ids[placeKey(place)] === undefined);
const queue = process.argv.includes("--all") ? waiting : waiting.slice(0, TRIAL_SIZE);
const skipped = [];
let matched = 0;

for (const place of queue) {
  let candidates;
  try {
    candidates = await google.searchCandidates(place);
  } catch (error) {
    console.error(`Berhenti di ${place.name}: ${error.message}. Cek API key, billing, dan kuota.`);
    process.exitCode = 1;
    break;
  }
  const { match, reason } = matchCandidate(place, candidates);
  if (!match) {
    skipped.push(`${place.name}: ${reason}`);
    continue;
  }
  const usedBy = Object.keys(ids).find((key) => ids[key] === match.id);
  if (usedBy) {
    skipped.push(`${place.name}: sudah dipakai ${usedBy.split("|")[0]}`);
    continue;
  }
  ids[placeKey(place)] = match.id;
  matched += 1;
  const link = new URLSearchParams({ api: "1", query: match.name, query_place_id: match.id });
  console.log(`COCOK  ${place.name} -> ${match.name} (${match.distance} m)\n       https://www.google.com/maps/search/?${link}`);
}

if (matched) {
  writeFileSync(
    path.join(root, "src", "googlePlaceIds.js"),
    `// Diisi oleh \`npm run google:match\`. Hanya Place ID yang boleh disimpan.
// Ganti ID dengan null kalau fotonya tidak sesuai: kafe itu tidak akan dicocokkan lagi.
export const googlePlaceIds = ${JSON.stringify(ids, null, 2)};
`,
  );
}
for (const line of skipped) console.log(`LEWAT  ${line}`);
console.log(`\n${matched} cocok, ${skipped.length} dilewati, dari ${queue.length} kafe. Belum dicoba: ${waiting.length - queue.length}.`);
