# BalamWiFi

BalamWiFi is a public WiFi directory for Bandar Lampung. It lists cafes, libraries, campus lounges, coworking spaces, restaurants, and rest areas with public WiFi details, speed reports, power outlet info, reviews, and a moderation flow.

Production: <https://balamwifi.my.id>

## Table of Contents

- [Struktur Repo](#struktur-repo)
- [Tech Stack](#tech-stack)
- [Requirements](#requirements)
- [Quick Start](#quick-start)
- [Environment Variables](#environment-variables)
- [Scripts](#scripts)
- [Mobile (KMP)](#mobile-kmp)
- [API](#api)
- [Database](#database)
- [Security Notes](#security-notes)
- [Deploy](#deploy)
- [Panduan Kerjasama](#panduan-kerjasama-branch--kolaborasi)

## Struktur Repo

```
LampungWifi/
├── FE/        Next.js (web). Semua request /api/* diteruskan ke BE.
├── BE/        API Express + store (memori, PostgreSQL, atau D1).
├── Mobile/    Aplikasi Kotlin Multiplatform (Android + iOS), memakai API BE.
├── package.json        npm workspaces untuk FE dan BE
└── docker-compose.yml  fe + be (+ postgres dengan profile "full")
```

FE dan BE hanya terhubung lewat HTTP (`API_SERVER_URL`), jadi keduanya bisa dijalankan dan di-deploy terpisah. Mobile memakai API yang sama.

## Tech Stack

| Bagian | Teknologi | Lokasi |
|---|---|---|
| FE | Next.js 16 + React 19, Leaflet, `@cloudflare/speedtest` | `FE/` |
| BE | Express 5, Zod, login Google (OAuth), rate limit, Helmet | `BE/src/index.js` |
| Database | PostgreSQL via `pg` (`DATABASE_URL`), atau data contoh di memori bila kosong | `BE/src/db.js`, `BE/db/schema.sql` |
| Worker API (opsional) | Hono + Cloudflare D1 | `BE/worker/index.ts`, `BE/wrangler.jsonc` |
| Mobile | Kotlin Multiplatform, Compose Multiplatform, Ktor | `Mobile/` |

## Requirements

- Node.js 22 atau lebih baru, npm
- PostgreSQL (opsional, hanya untuk data persisten)
- Untuk Mobile: JDK 17+ (JDK bawaan Android Studio sudah cukup) dan Android SDK. Build iOS butuh macOS + Xcode.

## Quick Start

```bash
npm install
cp BE/.env.example BE/.env
cp FE/.env.example FE/.env
npm run dev
```

| Service | URL |
|---|---|
| FE (web) | `http://localhost:3000` |
| BE (API) | `http://localhost:8787` |

Tanpa `DATABASE_URL`, BE memakai data contoh di memori yang hilang setiap restart.

## Environment Variables

**BE** (`BE/.env`):

| Variable | Keterangan |
|---|---|
| `PORT` | Port API, default `8787`. |
| `CORS_ORIGIN` | Origin yang diizinkan (dipisah koma). Wajib di production. |
| `DATABASE_URL` | Opsional. Tanpa ini, BE memakai data contoh di memori. |
| `DB_SCHEMA_SYNC` | Set `false` di production setelah migrasi diterapkan. |
| `ADMIN_TOKEN` | Melindungi endpoint moderasi. Kosong = admin nonaktif (`503`). Nilai contoh ditolak di production. |
| `SESSION_SECRET` | Kunci tanda tangan cookie session. Wajib di production (minimal 32 karakter acak). Kosong = kunci acak, semua login hilang setiap restart. |
| `INTERNAL_API_KEY` | Kunci acak antara server FE dan BE, nilainya sama di keduanya. **Wajib di production**, supaya batas permintaan dihitung per pengunjung. |
| `RATE_LIMIT_MAX` | Batas permintaan per pengunjung tiap 15 menit, default `300`. |
| `TRUST_PROXY_HOPS` | Isi `1` hanya kalau BE berada tepat di belakang reverse proxy. Default `0`. |
| `DATABASE_CA_FILE` | Alamat file sertifikat CA database, untuk penyedia yang memakai CA sendiri. |
| `IMAGE_REMOTE_HOSTS` | Host tautan foto yang diterima. Samakan dengan `NEXT_IMAGE_REMOTE_HOSTS`. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Login Google. |
| `NEXT_PUBLIC_SITE_URL` | Alamat web, dipakai untuk redirect OAuth. |
| `GOOGLE_PLACES_API_KEY` | Opsional. API key Places API (New) untuk foto Google Maps di halaman detail. Kosong = ikon kategori. |
| `GOOGLE_PHOTOS_DAILY_LIMIT` | Batas foto Google per hari untuk tiap proses server (default `30`). |
| `SPEEDTEST_MAX_DISTANCE_M` | Jarak maksimal dari lokasi untuk speedtest. |

**FE** (`FE/.env`):

| Variable | Keterangan |
|---|---|
| `API_SERVER_URL` | Alamat BE yang dipanggil server Next (proxy `/api/*`, SSR, sitemap). |
| `INTERNAL_API_KEY` | Sama dengan di BE. **Wajib di production.** |
| `TRUSTED_PROXY_HOPS` | Jumlah reverse proxy di depan FE: `0` kalau pengunjung terhubung langsung, `1` di belakang nginx, Caddy, atau Cloudflare Tunnel. **Wajib di production.** |
| `NEXT_PUBLIC_API_BASE` | Base path API di browser, default `/api`. |
| `NEXT_PUBLIC_SITE_URL` | Alamat web untuk metadata dan sitemap. |
| `NEXT_IMAGE_REMOTE_HOSTS` | Allowlist host gambar `next/image` (dipisah koma). |
| `NEXT_PUBLIC_SPEEDTEST_MAX_DISTANCE_M` | Jarak speedtest yang ditampilkan di UI. |

Autentikasi admin memakai header:

```http
Authorization: Bearer <ADMIN_TOKEN>
```

## Scripts

Dari root repo:

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Jalankan BE (8787) dan FE (3000) bersamaan |
| `npm run dev:fe` / `npm run dev:be` | Jalankan salah satunya saja |
| `npm run build` | Build FE |
| `npm run start` | Start BE dan FE hasil build |
| `npm run lint` | ESLint di FE dan BE |
| `npm run test` | Vitest di FE dan BE |
| `npm run db:seed` | Seed PostgreSQL |
| `npm run db:clean-wifi -w BE` | Tampilkan WiFi yang sudah ditolak tapi masih terpasang di tempatnya. Tambahkan `-- --apply` untuk membersihkan. |
| `npm run google:match -w BE` | Cari Place ID Google Maps untuk kafe (10 dulu; tambahkan `-- --all` untuk semua). Butuh `GOOGLE_PLACES_API_KEY`. |
| `npm run mobile:build` | Build APK debug Android (Windows) |
| `npm run mobile:install` | Pasang APK debug ke emulator/HP yang terhubung (Windows) |

Script per folder ada di `FE/package.json` dan `BE/package.json` (contoh: `npm run d1:seed:local -w BE`).

## Mobile (KMP)

Detail lengkap ada di [Mobile/README.md](Mobile/README.md). Ringkasnya:

1. Jalankan BE: `npm run dev:be`.
2. Buka folder `Mobile/` di Android Studio, lalu Run `androidApp` ke emulator. Emulator memanggil BE lewat `http://10.0.2.2:8787`.
3. Untuk HP asli, isi `balamwifi.apiBaseUrl=http://<IP-laptop>:8787` di `Mobile/local.properties`.

## API

| Method | Endpoint |
|---|---|
| `GET` | `/api/health` |
| `GET` | `/api/places` |
| `GET` | `/api/places/:id` |
| `POST` | `/api/places` |
| `GET` | `/api/places/:id/reviews` |
| `POST` | `/api/reviews` |
| `GET` | `/api/admin/submissions` |
| `PATCH` | `/api/admin/submissions/:id` |
| `GET` | `/api/admin/reviews` |
| `DELETE` | `/api/admin/reviews/:id` |

### Filter Places

| Parameter | Nilai |
|---|---|
| `q` | Pencarian teks berdasarkan nama, alamat, kecamatan, atau kategori |
| `category` | Kategori (exact match) |
| `accessType` | Tipe akses WiFi (exact match) |
| `speed` | `steady`, `fast`, atau `ultra` |
| `outlets` | `true` atau `false` |
| `open24` | `true` atau `false` |
| `wifi` | `true` atau `false` |
| `status` | `approved`, `pending`, `rejected`, atau `all`. Selain `approved` hanya berlaku untuk admin |
| `limit` | 1 sampai 100, default 100 |

## Database

Schema ada di `BE/db/schema.sql` dan diterapkan saat PostgreSQL store diinisialisasi. Metrik rating tempat disimpan di `place_metrics` dan diperbarui secara incremental untuk tempat yang berubah setelah penulisan review atau submission.

Seed data:

```bash
npm run db:seed
```

## Security Notes

- Hanya daftarkan WiFi publik atau akses yang disetujui pemiliknya.
- Entri dengan password wajib menyertakan bukti sumber sebelum disetujui.
- `POST /api/places` dan `POST /api/reviews` membutuhkan cookie session, yang didapat setelah login lewat `/api/auth/google`.
- Endpoint publik tidak mengirim email, hash IP, atau koordinat pengguna. Kolom pribadi baru wajib ditambahkan ke `BE/src/publicView.js`.
- Jangan deploy moderasi admin tanpa `ADMIN_TOKEN`.
- Server production tidak mau jalan kalau `INTERNAL_API_KEY` kosong atau rahasianya masih nilai contoh.
- Sertifikat database selalu diperiksa. Untuk database lokal tanpa TLS di luar `localhost` (mis. service `db` di Docker Compose), tambahkan `?sslmode=disable` di `DATABASE_URL`.
- Satu anggota hanya punya satu ulasan per tempat. Ulasan ganda yang lama dipindah ke tabel `reviews_archive` saat schema diterapkan.
- Port 8787 di Docker Compose hanya terbuka untuk komputer itu sendiri. Kalau aplikasi mobile perlu memanggil BE, pasang reverse proxy lalu isi `TRUST_PROXY_HOPS=1`.
- Set `CORS_ORIGIN` di production. Tanpa ini, production menolak semua browser origin secara default.

## Deploy

Cara paling sederhana adalah Docker Compose dari root repo:

```bash
docker compose up --build            # fe (3000) + be (8787)
docker compose --profile full up     # tambah PostgreSQL lokal
```

FE dan BE juga bisa di-deploy terpisah: jalankan BE di mana saja yang bisa menjalankan Node, lalu arahkan `API_SERVER_URL` di FE ke alamat BE tersebut, dan isi `CORS_ORIGIN` di BE dengan domain FE.

Setelah domain berubah, perbarui Authorized redirect di Google Cloud Console: `https://<domain>/api/auth/google/callback`.

> Deploy Cloudflare Workers (OpenNext) sudah dilepas dari FE. File `BE/wrangler.jsonc` dan `BE/worker/` tetap disimpan untuk menjalankan API sebagai Worker + D1 bila dibutuhkan (`npm run dev:worker -w BE`). Worker belum punya rute login Google dan butuh `SESSION_SECRET` yang sama dengan server Express.

## Panduan Kerjasama (Branch & Kolaborasi)

Panduan ini wajib diikuti semua kontributor agar riwayat git tetap rapi dan review mudah.

### 1. Format Branch

```
<type>/<nama>/<pekerjaan>
```

| Bagian | Aturan | Contoh |
|---|---|---|
| `<type>` | Jenis pekerjaan, pilih dari daftar di bawah | `feat`, `fix`, `chore` |
| `<nama>` | Nama panggilan atau username GitHub, huruf kecil, tanpa spasi, kebab-case | `jeremi`, `budi` |
| `<pekerjaan>` | Deskripsi singkat, kebab-case, 2 sampai 4 kata, tanpa spasi | `filter-kategori`, `perbaiki-proxy-api` |

**Daftar `<type>` yang diizinkan:**

| Type | Kegunaan |
|---|---|
| `feat` / `feature` | Fitur baru |
| `fix` | Perbaikan bug |
| `chore` | Tooling, deps, config, build |
| `docs` | Dokumentasi |
| `refactor` | Refactor tanpa mengubah behavior |
| `style` | Styling/UI saja |
| `test` | Tambah atau perbaiki test |

**Contoh benar:**

```
feat/jeremi/filter-kategori
feat/budi/tambah-rating
fix/andi/proxy-api-error
chore/jeremi/update-deps
docs/sinta/panduan-branch
refactor/budi/optimasi-query
```

**Contoh salah:**

```
Feat/Jeremi/Filter Kategori   # jangan pakai huruf besar dan spasi
feature-jeremi-filter         # harus pakai slash /
feat/jeremi/                  # pekerjaan tidak boleh kosong
```

### 2. Alur Kerja (Workflow)

```bash
# 1. Sync main terbaru
git checkout main
git pull origin main

# 2. Buat branch baru sesuai format
git checkout -b feat/jeremi/nama-pekerjaan

# 3. Kerjakan, lalu commit dengan pesan jelas
git add .
git commit -m "feat: tambah filter kategori wifi"

# 4. Push branch ke remote
git push -u origin feat/jeremi/nama-pekerjaan
```

Lanjutkan di GitHub:

1. Buka Pull Request: base = `main`, compare = branch kamu.
2. Tunggu CI lolos (lint, test, build) dan minta 1 review.
3. Setelah di-approve, gunakan **Squash and merge**, lalu hapus branch.

**Aturan penting:**

- Selalu branch dari `main` terbaru. Jangan branch dari branch orang lain tanpa koordinasi.
- Satu branch = satu pekerjaan/fitur. Jangan campur banyak fitur dalam satu branch.
- Jangan push langsung ke `main`. Semua perubahan wajib lewat PR.
- Jalankan `git pull --rebase origin main` jika `main` sudah maju saat kamu masih mengerjakan branch.
- Hapus branch setelah PR di-merge (`git branch -d feat/jeremi/nama-pekerjaan`).

### 3. Aturan Commit & Pull Request

**Commit message** (disarankan Conventional Commits):

```
feat: tambah filter kategori wifi
fix: perbaiki proxy /api di production
chore: update deps Next 16
docs: tambah panduan kerjasama di README
```

**Judul PR:** jelas dan memakai prefix yang sama, contoh `feat(jeremi): filter kategori wifi`.

**Deskripsi PR wajib berisi:**

- Apa yang diubah (what)
- Kenapa diubah (why)
- Cara test manual (jika perlu)
- Screenshot (untuk perubahan UI)

**Checklist sebelum minta review:**

- [ ] `npm run lint` lolos
- [ ] `npm run test` lolos (jika ada test)
- [ ] `npm run build` berhasil
- [ ] Tidak ada `console.log` tertinggal
- [ ] Sudah test manual di `http://localhost:3000`

### 4. Review & Merge

- Minimal 1 approval sebelum merge.
- CI di `.github/workflows/ci.yml` wajib hijau (lint, test, build).
- Merge strategy: **Squash and merge** agar riwayat `main` tetap bersih.
- Konflik? Rebase dari `main` dulu, jangan merge `main` ke branch kamu.

### 5. Penamaan Lain

- **Issue branch (opsional):** boleh menambahkan nomor issue di bagian pekerjaan jika memakai GitHub Issues, contoh `feat/jeremi/12-filter-kategori`.
- **Hotfix urgent:** `fix/nama/hotfix-nama-bug`, lalu buka PR langsung dengan label `urgent`.
