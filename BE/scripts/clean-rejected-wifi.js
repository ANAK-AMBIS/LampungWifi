// Bersihkan WiFi yang sudah ditolak tapi masih tampil di halaman tempat.
// Tanpa opsi hanya menampilkan daftarnya. Tambahkan --apply untuk mengubah data.
import dotenv from "dotenv";
import pg from "pg";
import { databaseConfig } from "../src/databaseConfig.js";

dotenv.config();
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL belum diisi di .env");

const STALE = `
  FROM places p
  WHERE EXISTS (
      SELECT 1 FROM wifi_credentials r
      WHERE r.place_id = p.id AND r.status = 'rejected'
        AND r.ssid = p.wifi_ssid AND r.password IS NOT DISTINCT FROM p.wifi_password
    )
    AND NOT EXISTS (
      SELECT 1 FROM wifi_credentials a
      WHERE a.place_id = p.id AND a.status = 'approved'
        AND a.ssid = p.wifi_ssid AND a.password IS NOT DISTINCT FROM p.wifi_password
    )`;

const pool = new pg.Pool(
  databaseConfig(process.env.DATABASE_URL, { caFile: process.env.DATABASE_CA_FILE }),
);
try {
  const { rows } = await pool.query(`SELECT p.id, p.name, p.wifi_ssid ${STALE} ORDER BY p.id`);
  console.table(rows);
  if (!rows.length) {
    console.log("Tidak ada data yang perlu dibersihkan.");
  } else if (!process.argv.includes("--apply")) {
    console.log("Belum ada yang diubah. Jalankan lagi dengan --apply untuk membersihkan.");
  } else {
    const result = await pool.query(
      `UPDATE places t
       SET wifi_ssid = n.ssid, wifi_password = n.password, password_source = n.password_source,
           wifi_band = n.band, updated_at = NOW()
       FROM unnest($1::int[]) AS stale(id)
       LEFT JOIN LATERAL (
         SELECT ssid, password, password_source, band FROM wifi_credentials
         WHERE place_id = stale.id AND status = 'approved'
         ORDER BY created_at DESC, id DESC LIMIT 1
       ) n ON TRUE
       WHERE t.id = stale.id`,
      [rows.map((row) => row.id)],
    );
    console.log(`${result.rowCount} tempat dibersihkan.`);
  }
} finally {
  await pool.end();
}
