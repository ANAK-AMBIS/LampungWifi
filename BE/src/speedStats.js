// Ringkasan speedtest. Angkanya berasal dari perangkat pengguna dan tidak bisa
// dibuktikan server, jadi satu anggota hanya dihitung sekali (hasil terbarunya)
// dan yang dipakai adalah median, bukan rata-rata.

export const SPEED_STATS_DAYS = 30;

function median(values) {
  const sorted = values.filter((value) => value != null).map(Number).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  const value = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return Math.round(value * 10) / 10;
}

/** Nama avg_* dipertahankan supaya klien lama tetap jalan; isinya median per anggota. */
export function summarizeSpeedTests(tests) {
  const latest = new Map();
  for (const test of tests) {
    const member = String(test.tested_by_email ?? "").toLowerCase();
    const known = latest.get(member);
    if (!known || new Date(test.created_at) > new Date(known.created_at)) {
      latest.set(member, test);
    }
  }
  const rows = [...latest.values()];
  return {
    count: tests.length,
    testers: rows.length,
    avg_download: median(rows.map((row) => row.download_mbps)),
    avg_upload: median(rows.map((row) => row.upload_mbps)),
    avg_ping: median(rows.map((row) => row.ping_ms)),
    avg_jitter: median(rows.map((row) => row.jitter_ms)),
  };
}
