# BalamWiFi Mobile (KMP)

Aplikasi Android dan iOS untuk BalamWiFi, dibangun dengan Kotlin Multiplatform dan Compose Multiplatform. Semua UI dan logika ada di modul `shared`, dan data diambil dari API BE (`/api/places`, `/api/places/:id`).

## Struktur

```
Mobile/
├── shared/       UI (Compose), ViewModel, klien API (Ktor), model data, tes
│   └── src/
│       ├── commonMain/kotlin/com/balamwifi/
│       │   ├── App.kt              navigasi + bottom bar
│       │   ├── data/               BalamApi, Models, PlaceFilters, Labels
│       │   └── ui/                 Home, Places, PlaceDetail, Components, theme/
│       ├── commonTest/             tes filter, format, dan API (MockEngine)
│       └── iosMain/                MainViewController untuk iOS
├── androidApp/   MainActivity + manifest Android
└── iosApp/       proyek Xcode yang memuat framework `Shared`
```

## Fitur

- Beranda: cari tempat, filter cepat (WiFi tercepat, Ada colokan, Buka 24 jam, Dekat kampus), jenis tempat, dan daftar tempat paling kencang.
- Cari WiFi: pencarian dengan debounce, filter kecepatan, colokan, 24 jam, dan kategori.
- Detail tempat: kecepatan unduh, unggah, dan ping, tombol "Buka di Google Maps", akses WiFi, ulasan, dan rekomendasi terdekat.
- Setiap layar punya state loading, error (dengan tombol "Coba lagi"), dan kosong.

Data akses WiFi untuk tempat "hype" tidak ditampilkan di aplikasi. Data itu hanya tersedia untuk pengguna yang login di web.

## Menjalankan di Android

Syarat: Android Studio (JDK bawaannya sudah cukup) dan Android SDK.

1. Jalankan BE dari root repo:

   ```bash
   npm run dev:be
   ```

2. Buka folder `Mobile/` di Android Studio, tunggu Gradle sync, lalu Run konfigurasi `androidApp` ke emulator.

Atau lewat terminal (Windows):

```powershell
.\gradlew.bat :androidApp:installDebug
```

### Alamat API

| Build | Default | Ganti lewat `Mobile/local.properties` |
|---|---|---|
| debug | `http://10.0.2.2:8787` (localhost laptop dari emulator) | `balamwifi.apiBaseUrl=http://192.168.1.10:8787` |
| release | `https://balamwifi.my.id` | `balamwifi.releaseApiBaseUrl=https://...` |

Untuk HP asli, isi `balamwifi.apiBaseUrl` dengan IP laptop di jaringan yang sama (cek dengan `ipconfig`). Build debug mengizinkan http ke alamat mana pun (`androidApp/src/debug/res/xml/network_security_config.xml`), sedangkan build release hanya https.

Kalau emulator menampilkan "Tidak bisa terhubung ke server BalamWiFi (http://10.0.2.2:8787)" padahal BE sudah jalan, sebagian image emulator baru memang tidak meneruskan 10.0.2.2 untuk aplikasi. Pakai IP laptop juga untuk emulator:

```properties
balamwifi.apiBaseUrl=http://192.168.1.10:8787
```

Tulis path di `local.properties` dengan garis miring biasa (`sdk.dir=C:/Users/...`). Backslash dibaca sebagai karakter escape dan membuat Gradle gagal dengan error `Invalid file path`.

## Menjalankan di iOS

Butuh macOS dan Xcode. Buka `iosApp/iosApp.xcodeproj`, lalu Run. Alamat API diatur di `iosApp/iosApp/ContentView.swift` (default `http://localhost:8787`, cocok untuk simulator).

## Tes

```powershell
.\gradlew.bat :shared:testAndroidHostTest
```

## Belum ada

- Ikon aplikasi. Manifest belum memakai ikon custom karena logo resmi BalamWiFi belum tersedia. Tambahkan di `androidApp/src/main/res/mipmap-*` dan `iosApp/iosApp/Assets.xcassets/AppIcon.appiconset` setelah logonya ada.
- Login Google, kirim tempat, ulasan, dan speedtest masih hanya di web.
