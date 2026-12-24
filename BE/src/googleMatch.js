// Mencocokkan kafe kita dengan tempat di Google Maps. Sengaja ketat: foto kafe
// yang salah lebih merugikan daripada tidak ada foto.

const MAX_DISTANCE_M = 150;

// Kata yang dipakai banyak kafe, jadi tidak membuktikan tempatnya sama.
const GENERIC_WORDS = new Set([
  "cafe", "kafe", "caffe", "coffee", "coffe", "koffie", "kopi", "coffeeshop", "kedai", "warung",
  "warkop", "waroenk", "resto", "restaurant", "restoran", "shop", "store", "house", "rumah",
  "dan", "and", "the", "bandar", "lampung", "bandarlampung", "eatery", "kitchen",
]);

const FOOD_TYPES = /cafe|coffee|restaurant|bakery|bar|food|tea_house|dessert/;

export function nameWords(name) {
  return String(name ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['\u2019`]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function distinctiveWords(name) {
  return nameWords(name).filter((word) => !GENERIC_WORDS.has(word));
}

/** Semua kata khas nama kita ada di nama yang dibandingkan. */
export function isSameName(ours, theirs) {
  const words = distinctiveWords(ours);
  const other = new Set(nameWords(theirs));
  return words.length > 0 && words.every((word) => other.has(word));
}

function distanceMeters(a, b) {
  const rad = Math.PI / 180;
  const x = (b.longitude - a.longitude) * rad * Math.cos(((a.latitude + b.latitude) / 2) * rad);
  const y = (b.latitude - a.latitude) * rad;
  return Math.hypot(x, y) * 6371000;
}

/** Satu-satunya calon yang pasti cocok, atau alasan kenapa dilewati. */
export function matchCandidate(place, candidates) {
  const sameName = candidates.filter((item) => isSameName(place.name, item.name));
  if (!sameName.length) return { match: null, reason: "nama tidak cocok" };

  const nearby = sameName
    .filter((item) => item.location)
    .map((item) => ({ ...item, distance: Math.round(distanceMeters(place, item.location)) }))
    .filter((item) => item.distance <= MAX_DISTANCE_M);
  if (!nearby.length) return { match: null, reason: `lebih dari ${MAX_DISTANCE_M} m` };

  const open = nearby.filter((item) => !item.businessStatus || item.businessStatus === "OPERATIONAL");
  if (!open.length) return { match: null, reason: "tercatat tutup di Google Maps" };

  const food = open.filter((item) => item.types?.some((type) => FOOD_TYPES.test(type)));
  if (!food.length) return { match: null, reason: "bukan tempat makan atau minum" };
  if (food.length > 1) return { match: null, reason: "lebih dari satu calon" };
  return { match: food[0], reason: null };
}
