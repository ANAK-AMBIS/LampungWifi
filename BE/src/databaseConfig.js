import { readFileSync } from "node:fs";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/**
 * Pengaturan koneksi pg dari DATABASE_URL. Sertifikat server selalu diperiksa,
 * kecuali database di komputer yang sama atau sslmode=disable ditulis jelas.
 */
export function databaseConfig(databaseUrl, { caFile } = {}) {
  const url = new URL(databaseUrl);
  const sslmode = url.searchParams.get("sslmode");
  const caPath = url.searchParams.get("sslrootcert") || caFile;
  // pg mengganti objek ssl di bawah kalau parameter ini masih ada di URL.
  for (const name of ["sslmode", "sslrootcert", "ssl", "uselibpqcompat"]) {
    url.searchParams.delete(name);
  }

  const plain = sslmode ? sslmode === "disable" : LOCAL_HOSTS.has(url.hostname);
  return {
    connectionString: url.href,
    ssl: plain
      ? false
      : {
          rejectUnauthorized: true,
          ...(caPath ? { ca: readFileSync(caPath, "utf8") } : {}),
        },
  };
}
