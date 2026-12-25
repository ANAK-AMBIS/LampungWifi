// Penyaring respons untuk endpoint yang bisa diakses publik.
// Dipakai bersama oleh Express (src/index.js) dan Worker (worker/index.ts).

import { linkInlineImage } from "./images.js";

const PRIVATE_KEYS = new Set([
  "submitter_email",
  "author_email",
  "submitted_by_email",
  "rater_email",
  "tested_by_email",
  "ip_hash",
  "user_latitude",
  "user_longitude",
  "accuracy_m",
  "raw_summary",
]);

const MASKED_SSID = "•••• Login untuk lihat";

function isPlainObject(value) {
  if (value === null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Buang email, hash IP, dan koordinat pengguna, termasuk di data bersarang. */
export function stripPrivate(value) {
  if (Array.isArray(value)) return value.map(stripPrivate);
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !PRIVATE_KEYS.has(key))
      .map(([key, item]) => [key, stripPrivate(item)]),
  );
}

/** Ringkasan tempat untuk daftar. Password hanya tersedia di halaman detail. */
export function publicPlaceSummary(place, { isAuthenticated = false } = {}) {
  const summary = linkInlineImage(stripPrivate(place), "/api/places");
  delete summary.wifi_password;
  if (summary.is_hype && !isAuthenticated && summary.wifi_ssid) {
    summary.wifi_ssid = MASKED_SSID;
  }
  return summary;
}

/** Ulasan. Foto yang tersimpan sebagai data: diganti alamat endpoint-nya. */
export function publicReviews(reviews) {
  return (reviews ?? []).map((review) => linkInlineImage(stripPrivate(review), "/api/reviews"));
}

/** Hasil speedtest. SSID tempat hype hanya untuk pengguna yang login. */
export function publicSpeedTests(tests, { isHype = false, isAuthenticated = false } = {}) {
  const cleaned = stripPrivate(tests ?? []);
  if (!isHype || isAuthenticated) return cleaned;
  return cleaned.map((test) => ({ ...test, claimed_ssid: null }));
}

/** Detail tempat. Password dan SSID utama sudah di-mask oleh store untuk tempat hype. */
export function publicPlaceDetail(place, { isAuthenticated = false } = {}) {
  return {
    ...linkInlineImage(stripPrivate(place), "/api/places"),
    reviews: publicReviews(place.reviews),
    speed_tests: publicSpeedTests(place.speed_tests, {
      isHype: Boolean(place.is_hype),
      isAuthenticated,
    }),
    related_places: (place.related_places ?? []).map((item) =>
      publicPlaceSummary(item, { isAuthenticated }),
    ),
  };
}

/** Ulasan untuk admin: email penulis tetap ada, isi gambar diganti alamatnya. */
export function adminReviews(reviews) {
  return reviews.map((review) => linkInlineImage(review, "/api/reviews"));
}

/** Antrean moderasi: kontak pengirim tetap ada untuk admin, isi gambar diganti alamatnya. */
export function adminSubmissions({ stats, submissions }) {
  return { stats, submissions: submissions.map((place) => linkInlineImage(place, "/api/places")) };
}
