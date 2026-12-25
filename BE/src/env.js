// Pemeriksaan pengaturan saat server mulai.

const PLACEHOLDER = /^(change[-_ ]?|ganti[-_ ]|your[-_ ]|example|placeholder|xxx)/i;

export function isPlaceholderSecret(value) {
  return PLACEHOLDER.test(value?.trim() ?? "");
}

/** Angka positif dari env, atau nilai bawaan kalau kosong atau bukan angka. */
export function positiveNumber(value, fallback) {
  const parsed = Number(value);
  return value !== undefined && value !== "" && Number.isFinite(parsed) && parsed >= 0
    ? parsed
    : fallback;
}

/** fatal = server tidak boleh jalan, errors = fitur mati, warnings = perlu dicek. */
export function checkEnv(env) {
  const isProduction = env.NODE_ENV === "production";
  const fatal = [];
  const errors = [];
  const warnings = [];

  if (isProduction) {
    for (const name of ["ADMIN_TOKEN", "SESSION_SECRET", "INTERNAL_API_KEY"]) {
      if (isPlaceholderSecret(env[name])) {
        fatal.push(`${name} masih memakai nilai contoh dari .env.example, ganti dengan nilai acak`);
      }
    }
    if (!env.INTERNAL_API_KEY?.trim()) {
      fatal.push(
        "INTERNAL_API_KEY belum diisi. Isi nilai acak yang sama di BE dan FE, supaya batas permintaan dihitung per pengunjung",
      );
    }
    if (!env.DATABASE_URL) {
      warnings.push("DATABASE_URL tidak diset, data hanya disimpan di memori");
    }
    if (env.CORS_ORIGIN === "true") {
      warnings.push("CORS_ORIGIN=true bukan alamat, isi dengan domain web");
    }
  }

  if (!env.ADMIN_TOKEN?.trim()) {
    (isProduction ? errors : warnings).push("ADMIN_TOKEN tidak diset, halaman admin nonaktif");
  }
  if (!env.SESSION_SECRET?.trim()) {
    (isProduction ? errors : warnings).push(
      "SESSION_SECRET tidak diset, memakai kunci acak dan semua login hilang setiap restart",
    );
  }
  if (!env.GOOGLE_CLIENT_ID?.trim() && !env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim()) {
    warnings.push("GOOGLE_CLIENT_ID tidak diset, login Google nonaktif");
  }
  for (const name of ["GOOGLE_PHOTOS_DAILY_LIMIT", "SPEEDTEST_MAX_DISTANCE_M", "RATE_LIMIT_MAX"]) {
    if (env[name] && positiveNumber(env[name], null) === null) {
      warnings.push(`${name} bukan angka, memakai nilai bawaan`);
    }
  }
  return { fatal, errors, warnings };
}
