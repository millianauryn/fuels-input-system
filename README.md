# Catat BBM

Aplikasi pencatatan konsumsi BBM armada. Driver mencatat pengisian lewat aplikasi
mobile (tetap jalan offline), super admin mengelola dan memantau lewat dashboard
web, observer hanya membaca ringkasan dan riwayat.

Monorepo Bun workspaces:

```
apps/
  server/   # API: Bun + Elysia + Drizzle + MariaDB
  web/      # Dashboard: React + Vite + Tailwind
  mobile/   # App driver: Expo (React Native) + expo-router + SQLite
packages/
  shared/   # Schema zod + tipe bersama
uploads/    # Foto pengisian, APK, dan rilis OTA (gitignored)
scripts/    # Supervisor dev (dev:all) dan autostart Windows
docs/       # Desain, rencana, dan catatan implementasi
```

## Fitur

- **Mobile driver (offline-first)**: input pengisian BBM (KM awal/akhir, liter,
  biaya, 3 foto wajib), preview foto, lokasi GPS opsional, antrean lokal SQLite
  yang disinkronkan otomatis saat online, riwayat, profil kendaraan, kode edit
  profil, ganti kata sandi.
- **Dashboard web**:
  - Ringkasan Armada: KPI bulan berjalan, tabel per driver/kendaraan, filter
    area/cabang/cari driver.
  - Riwayat Transaksi BBM: filter kendaraan, tanggal, area, cabang, cari driver;
    detail transaksi (termasuk peta lokasi dan foto ukuran penuh + zoom scroll);
    koreksi angka dan tanggal oleh super admin; arsip transaksi (bukan hapus
    fisik, bisa diaktifkan kembali).
  - Data Master Kendaraan, Manajemen Driver/User, Log Audit Profil dan
    Transaksi, Pengaturan Update.
- **Update aplikasi**: gate versi native (`/config`), update JS lewat EAS
  Update, unduh + install APK dari dalam aplikasi.
- **Keamanan**: JWT 7 hari, rate limit login dan kode profil, audit log
  before/after, role dicek ulang dari DB setiap request.

## Role dan akses

| Role | Akses |
|------|-------|
| `driver` | Aplikasi mobile: kendaraannya sendiri, input/riwayat/photo. Tidak bisa memakai dashboard web. |
| `superadmin` | Dashboard web penuh: semua data, kelola user/kendaraan, edit transaksi, log audit, pengaturan update. |
| `observer` | Dashboard web read-only: Ringkasan Armada + Riwayat Transaksi BBM, dibatasi cabang yang ditugaskan (satu, beberapa, atau semua). Tidak bisa menulis apa pun. |

Observer dibuat di **Manajemen Driver**: pilih role `Observer`, centang cabangnya
(dikelompokkan per area) atau **Semua cabang**. Scope cabang dibaca dari database
setiap request, jadi pencabutan langsung berlaku. Observer tetap bisa melihat
detail per driver, foto, dan lokasi untuk cabangnya; server yang menegakkan
batas, bukan hanya menu.


## Persiapan lokal

Prasyarat: [Bun](https://bun.sh) 1.4+, Docker (untuk MariaDB), dan Android SDK
hanya jika ingin build APK.

1. Install dependency dari root repo:

   ```sh
   bun install
   ```

2. Salin env server lalu isi nilainya:

   ```sh
   cp .env.example .env
   ```

   `DATABASE_URL`, `JWT_SECRET`, `SUPERADMIN_USERNAME`, dan `SUPERADMIN_PASSWORD` wajib.
   Superadmin pertama dibuat dari `SUPERADMIN_*` saat seed.

3. Jalankan MariaDB dev (sekali saja):

   ```sh
   docker run -d --name catat-mariadb -p 3306:3306 \
     -e MARIADB_ROOT_PASSWORD=root -e MARIADB_DATABASE=catatbbm mariadb:11
   ```

4. Migrasi + seed, lalu jalankan API:

   ```sh
   cd apps/server
   bun run db:migrate
   bun run seed
   bun run dev
   ```

   API di `http://localhost:3000`. Skrip lain: `db:generate` (buat migrasi dari
   schema), `db:push` (prototipe cepat; jangan dipakai di DB berisi data),
   `verify-db`, dan `test`.

5. Web dashboard (terminal lain):

   ```sh
   cd apps/web
   cp .env.example .env    # VITE_API_URL=http://localhost:3000
   bun run dev
   ```

6. App mobile (terminal lain):

   ```sh
   cd apps/mobile
   cp .env.example .env
   bunx expo start
   ```

   Isi `EXPO_PUBLIC_API_URL` sesuai target: emulator Android
   `http://10.0.2.2:3000`, iOS simulator `http://localhost:3000`, atau IP LAN
   mesin ini untuk perangkat fisik.

   Untuk perangkat fisik lewat USB (tanpa IP LAN): jalankan API di 3003 lalu
   `adb reverse tcp:3000 tcp:3003`, sehingga `http://localhost:3000` di HP
   menuju server laptop. `adb reverse` hilang saat kabel dicabut.

   **Alamat server runtime (build trial):** build dengan
   `EXPO_PUBLIC_ALLOW_SERVER_CONFIG=1` menampilkan **Pengaturan Server** di
   layar login dan menu akun Profil. URL disimpan di SecureStore dan dipakai
   semua panggilan API, jadi satu APK bisa menunjuk tunnel/LAN/domain tanpa
   rebuild. Build produksi tidak menampilkan pengaturan ini. Lihat
   `docs/superpowers/specs/2026-12-15-mobile-remote-server-trial-design.md`.


### Menjalankan semua service sekaligus

Dari root repo:

```sh
bun run dev:all    # API server (auto-restart) + web Vite (auto-restart)
```

Supervisor memantau folder `apps/server` dan `apps/web`: perubahan file memicu
restart, proses yang crash/berhenti juga dijalankan ulang. Satu instance saja
(dijaga `.dev-all.lock`). Ctrl+C menghentikan semuanya.

Untuk autostart saat login Windows (dipakai di mesin dev):

```sh
bun run autostart  # Kiri engine + MariaDB + SeaweedFS, tunggu port, lalu dev:all
```

Entri Startup: `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\catat-bbm-dev.vbs`
(menjalankan `bun run autostart` tersembunyi, log di `.logs\dev-all.log`).

Database dev berjalan di container Docker lewat Kiri:

```powershell
kiri engine start          # backend Docker
kiri start catat-mariadb   # MariaDB 3306
kiri start catat-seaweed   # SeaweedFS 8333 (object storage foto)
```

### Buat akun web → masuk di mobile

1. Superadmin login di dashboard web, buka **Manajemen Driver**, pilih
   **+ Tambah User**. Isi `name`, `username`, `password`, role `driver`, dan
   simpan. Password minimal 6 karakter. `username` tidak pakai nomor telepon;
   `password` **tidak** pernah ditampilkan di web/mobile.
2. Opsional: buka **Data Master Kendaraan**, buat kendaraan dan assign ke
   `driverId` user itu, supaya `/me` di mobile mengembalikan kendaraan.
3. Pastikan `VITE_API_URL` web + `EXPO_PUBLIC_API_URL` mobile + server
   `DATABASE_URL` menunjuk server yang sama; API server + web + mobile harus
   reachable. `WEB_ORIGINS` server harus memuat origin web. Android/iOS device
   fisik pakai IP LAN atau URL HTTPS production, bukan `localhost`.
4. Di mobile, login `username` + `password`. Username `fixed uppercase` saat
   mengetik dan di-check case-insensitive server; password tetap case-sensitive.
   Akun `active`, `role=driver`, dan kendaraan `active` + ter-assign menentukan
   apa yang bisa diakses. Role `observer` hanya untuk dashboard web: pilih
   cabangnya (satu/beberapa) atau centang **Semua cabang**; observer tidak bisa
   masuk aplikasi mobile.
5. Superadmin tidak perlu dibuat manual jika `SUPERADMIN_USERNAME` +
   `SUPERADMIN_PASSWORD` diisi sebelum `bun run seed`.

## Build APK Android

Tanpa akun Expo, build native lokal. Pastikan `EXPO_PUBLIC_API_URL` di
`apps/mobile/.env` menunjuk server yang dipakai build ini.

Butuh Android SDK (`ANDROID_HOME`) dan JDK 17+. Folder `android/` dihasilkan
ulang oleh `prebuild` dan gitignored.

### Build internal (debug keystore)

```sh
cd apps/mobile
bunx expo prebuild -p android
cd android
./gradlew assembleRelease       # Windows: gradlew.bat assembleRelease
```

Hasil: `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`.
Tanpa keystore produksi, release memakai debug keystore — cukup install internal,
**bukan** untuk Play Store atau rilis update.

### Build production (keystore sendiri)

Buat keystore sekali saja di luar repo, simpan password di secret manager, dan
**backup keystore itu selamanya**. Jika key hilang atau diganti, driver harus
uninstall APK lama. Uninstall menghapus SQLite pengisian yang belum tersinkron;
minta driver selesaikan sync dulu.

```sh
keytool -genkeypair -v \
  -keystore /absolute/path/to/release.keystore \
  -alias catatbbm -keyalg RSA -keysize 2048 -validity 10000
```

Plugin `apps/mobile/plugins/withReleaseSigning.js` menambah `release`
`signingConfigs`. Saat `prebuild`, set `CATAT_RELEASE_STORE_FILE`; saat
Gradle build, beri property `catatReleaseStoreFile`,
`catatReleaseStorePassword`, `catatReleaseKeyAlias`, `catatReleaseKeyPassword`:

```sh
cd apps/mobile
CATAT_RELEASE_STORE_FILE=/absolute/path/to/release.keystore bunx expo prebuild -p android
cd android
./gradlew assembleRelease \
  -PcatatReleaseStoreFile=/absolute/path/to/release.keystore \
  -PcatatReleaseStorePassword="$CATAT_RELEASE_STORE_PASSWORD" \
  -PcatatReleaseKeyAlias="$CATAT_RELEASE_KEY_ALIAS" \
  -PcatatReleaseKeyPassword="$CATAT_RELEASE_KEY_PASSWORD" \
  -PreactNativeArchitectures=arm64-v8a,armeabi-v7a,x86,x86_64
```

(Di Windows/PowerShell, sesuaikan sintaks environment + line-continuation.)

Verifikasi signature:
```sh
$ANDROID_HOME/build-tools/37.0.0/apksigner verify app-release.apk
```

Naikkan versi di `apps/mobile/app.json` sebelum build baru:

- `android.versionCode` — nomor build native, dipakai gate update wajib.
- `version` — versi aplikasi (semver), dipakai `runtimeVersion` OTA.

## Update JS (EAS Update, tanpa APK baru)

Update bundle memakai **EAS Update**:

- Project: `catat-bbm` (`069f30ea-b24f-453c-b011-44bbeef23b6a`)
- URL: `https://u.expo.dev/069f30ea-b24f-453c-b011-44bbeef23b6a`
- Channel `production` → branch `production`
- `runtimeVersion` = `appVersion` (`apps/mobile/app.json` `version`)

Rilis update (butuh `eas-cli` dan login akun Expo pemilik project):

```sh
cd apps/mobile
eas update --branch production --environment production --message "deskripsi perubahan"
```

APK hanya perlu dibuild ulang sekali dengan konfigurasi ini. Setelah itu update JS diunduh di latar belakang dan dipakai saat aplikasi dibuka ulang (tutup-buka app) — tidak perlu `versionCode` naik dan tidak perlu kabel. Update hanya diterima build dengan `runtimeVersion` sama.

`version` dinaikkan hanya untuk rilis native; APK baru tetap memakai gate update wajib (lihat seksi berikut).

Server juga masih mendukung OTA self-hosted lama (`/ota`, protocol v0 JSON dan v1 multipart; `apps/mobile/scripts/release-ota.mjs`) sebagai cadangan, tetapi EAS Update adalah jalur utama.

## Update wajib (gate versi native)

Dipakai saat native berubah (dependency/permission baru). APK lama diblokir
sampai driver memasang APK baru; `latestNativeVersion` dipakai untuk popup
opsional ketika versi baru ada, `minNativeVersion` untuk update wajib.

1. Naikkan `android.versionCode` (dan `version`) di `apps/mobile/app.json`, lalu
   build APK baru.
2. Salin APK ke `uploads/apk/catat-bbm-1.1.0.apk` di server.
3. Superadmin memperbarui konfigurasi (butuh bearer token login):

   ```sh
   curl -X PATCH https://bbm.example.com/admin/app-config \
     -H "Authorization: Bearer <token>" \
     -H "Content-Type: application/json" \
     -d '{"minNativeVersion":2,"latestNativeVersion":2,"apkUrl":"https://bbm.example.com/public/apk/catat-bbm-1.1.0.apk"}'
   ```

`minNativeVersion` adalah **`android.versionCode`**, bukan `version` semver.
`apkUrl` memakai `/public/apk/<file>` (tanpa auth); `/uploads/*` butuh bearer.

### Pembaruan lokal / otomatis tanpa kabel + tanpa reinstall dari nol

**Update JS saja (paling mudah):** di `apps/mobile`, jalankan
`eas update --branch production --environment production --message "..."`.
Tidak naikkan `versionCode`, tidak reinstall APK, tidak perlu kabel. Update
dipakai saat app dibuka ulang. Update ini hanya berlaku kalau `runtimeVersion`
(= `version` aplikasi) sama. Lihat **Update JS (EAS Update)**.

**Update native / APK baru (mis. dependency baru, permission baru, atau versi
native berubah):**
1. **Pakai keystore release yang SAMA.** Jika keystore berubah, Android wajib
   uninstall APK lama; pastikan semua `Sync` selesai karena uninstall menghapus
   SQLite pengisian yang belum tersinkron.
2. Naikkan `android.versionCode`, build APK baru dengan signing production, salin
   ke `uploads/apk/`, atur `apkUrl`.
3. Set `latestNativeVersion` = `versionCode` baru. Update wajib:
   `minNativeVersion` = `versionCode` baru; update opsional: `minNativeVersion`
   tetap versi lama.
4. Saat app membuka atau kembali aktif, app menampilkan popup
   `Pembaruan aplikasi tersedia` / `Harus update untuk melanjutkan`.
   Tombol `Perbarui` / `Unduh Pembaruan` **mengunduh APK di dalam aplikasi**,
   lalu membuka konfirmasi **Install** bawaan Android. Tidak perlu kabel,
   `adb`, reinstall, atau download lewat browser.
5. Android membutuhkan izin `REQUEST_INSTALL_PACKAGES`. Kalau diminta, pilih
   **Buka Pengaturan Izin** di app lalu aktifkan "pasang aplikasi tak dikenal"
   untuk **Catat BBM**; kembali ke app dan tekan perbarui. Tombol instalasi di
   halaman konfirmasi Android tetap harus dikonfirmasi pengguna.

**Android TIDAK mengizinkan pemasangan APK diam-diam** (tanpa konfirmasi
pengguna) untuk aplikasi biasa. Agar update seluruhnya tanpa satu ketukan
konfirmasi Android, app harus jadi app sistem/enterprise dengan `INSTALL_PACKAGES`
/ Device Owner di luar rilis normal. "Tidak reinstall, tidak kabel" sudah
terpenuhi untuk aplikasi Android biasa, tapi **satu ketukan `Install`** di
konfirmasi sistem tetap diperlukan. iOS punya aturan berbeda; di luar target ini.

`adb install -r app-release.apk` hanya untuk install awal/development, bukan
mekanisme update production. `adb uninstall` hanya jika keystore sama-sama boleh
diganti + data pengisian sudah tersinkron + user setuju hapus data lokal.

## Object storage (SeaweedFS)

Foto pengisian bisa disimpan di SeaweedFS (S3 API) alih-alih folder lokal.
Tanpa env di bawah, server memakai `uploads/` seperti biasa; file lama di disk
tetap dilayani.

```sh
# lokal (Docker/Kiri)
docker run -d --name catat-seaweed -p 8333:8333 -v catat-seaweed-data:/data \
  chrislusf/seaweedfs server -s3 -dir=/data
curl -X PUT http://localhost:8333/catat-bbm   # bucket sekali saja
```

Isi `.env`:

```sh
S3_ENDPOINT=http://localhost:8333
S3_BUCKET=catat-bbm
S3_ACCESS_KEY_ID=catat
S3_SECRET_ACCESS_KEY=catat-secret
```

Server menulis unggahan baru ke bucket dan menyajikan `/uploads/*` dari bucket
dulu, lalu jatuh ke file disk. SeaweedFS tidak membuat bucket otomatis.

### Retensi foto 2 tahun

Foto server yang waktu pengisiannya lebih dari 2 tahun dihapus otomatis dari
object storage/disk. Baris transaksi tetap tampil; path fotonya dikosongkan
dan penghapusan dicatat di audit log. Salinan lokal di HP driver tidak ikut
dihapus. Pembersihan berjalan harian di dalam proses server, atau manual:

```sh
cd apps/server
bun run photos:cleanup
```

## Deployment satu VPS (Docker Compose)

Compose menjalankan MariaDB + server Bun + dashboard web (nginx di port 8080),
menjalankan migrasi dan seed saat start, lalu menyajikan API di port 3000.
Hanya server/web yang membuka port host, jadi tidak bentrok dengan MariaDB dev
di 3306.

```sh
cp .env.example .env
# wajib: JWT_SECRET, SUPERADMIN_USERNAME, SUPERADMIN_PASSWORD,
#        S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY
# disarankan: MARIADB_USER, MARIADB_PASSWORD, MARIADB_ROOT_PASSWORD,
#             VITE_API_URL (URL API yang dipanggil browser)
mkdir -p uploads/apk uploads/ota
docker compose up -d --build
docker compose ps
curl http://localhost:3000/config
```

Aplikasi memakai user database non-root (`MARIADB_USER`), bukan root. Uploads
di-bind ke `./uploads` supaya APK/OTA bisa disalin langsung dari host. Foto
pengisian disimpan di SeaweedFS (service `seaweedfs`, bucket dibuat oleh
`seaweedfs-init`) dan dilayani lewat `/uploads/*` yang sama. File lama di
`./uploads` tetap terbaca. Data MariaDB disimpan di volume `mariadb_data`,
object storage di `seaweedfs_data`.

TLS: taruh reverse proxy di depan API (3000) dan web (8080), misalnya Caddy:

```
app.example.com {
  reverse_proxy localhost:8080   # dashboard web
}
api.example.com {
  reverse_proxy localhost:3000   # API
}
```

`VITE_API_URL` harus diisi dengan URL API publik (mis. `https://api.example.com`)
saat build web; `WEB_ORIGINS` berisi origin web (mis. `https://app.example.com`).

Perbarui deployment: `git pull && docker compose up -d --build`.

### Backup + restore + scheduling

Backup wajib tiga lapis: **dump MariaDB + salin folder `uploads/` + volume
`seaweedfs_data`**, ditambah
`apps/mobile` tidak di server. `.env`, `JWT_SECRET`, `SUPERADMIN_*`, dan keystore
APK disimpan di secret manager; backup `.env`/keystore terenkripsi. Retention
mis. daily 14 + weekly 8 + monthly 12; simpan minimal satu backup off-site.
Jangan pakai `docker compose down -v` tanpa backup (menghapus volume `mariadb_data`).

Contoh cron harian (03:00; ganti `MARIADB_ROOT_PASSWORD`, path `BACKUP_DIR`,
`DATABASE_URL` tidak perlu di server karena dump di dalam container):

```sh
0 3 * * * root cd /path/to/catat-bbm && \
  docker compose exec -T mariadb mariadb-dump -uroot -p"${MARIADB_ROOT_PASSWORD}" catatbbm > "$BACKUP_DIR/catatbbm-$(date +\%F).sql" && \
  tar -czf "$BACKUP_DIR/uploads-$(date +\%F).tar.gz" uploads && \
  docker run --rm -v catat-bbm_seaweedfs_data:/data -v "$BACKUP_DIR":/backup alpine \
    tar -czf /backup/seaweedfs-$(date +\%F).tar.gz -C / data && \
  find "$BACKUP_DIR" -type f -mtime +14 -delete
```

**Uji restore, bukan hanya backup:** restore dump + `uploads/` + volume
SeaweedFS ke container/VM
terpisah; jalankan `docker compose up -d`; `GET /config` + login superadmin;
buka foto refuel; `bun run verify-db` di repo server bila perlu. Simpan hasil
uji restore bulanan. Backup DB saja tanpa `uploads/` berarti foto hilang.

## Production checklist

- `DATABASE_URL`, `JWT_SECRET`, `SUPERADMIN_USERNAME`, `SUPERADMIN_PASSWORD`,
  `MARIADB_ROOT_PASSWORD`, `PORT`, `EXPO_PUBLIC_API_URL`, `VITE_API_URL` di-set;
  secrets di secret manager, `.env` tidak di-commit.
- `bun run db:migrate` + `bun run seed`; `bun test`; `bun run verify-db`;
  web `bun run build`; mobile typecheck + `expo export`.
- Reverse proxy TLS (Caddy contoh di atas); HTTPS only; `EXPO_PUBLIC_API_URL`
  production `https://...`; no `localhost`. `WEB_ORIGINS` = origin dashboard web
  (production `https://app.example.com`, pisah koma kalau lebih dari satu);
  mobile tidak memerlukan CORS.
- Rate limiting login + kode edit profil aktif; restart membersihkan counter
  in-memory. Untuk banyak instance server, pindahkan rate limit ke Redis/shared.
- Release keystore backup permanent; `versionCode` naik per APK; `minNativeVersion`
  naik hanya setelah `apkUrl` APK baru siap; EAS Update channel `production`
  terhubung ke branch `production` dan `runtimeVersion` cocok.
- Backup scheduling + restore test + monitoring logs + `DB_ERROR` sanitized
  (query params tidak di-print); process `restart: unless-stopped`.
- No real-device verification in docs means no real-device verification on your
  release; test Android device/emulator + photo + offline + update in staging.

## Ringkasan API

Semua butuh header `Authorization: Bearer <token>` kecuali yang publik.

- **Publik**: `POST /auth/login`, `GET /config`, `GET /ota` dan
  `GET /ota/manifest` (legacy self-hosted), `GET /ota/assets/*`,
  `GET /public/apk/:file`.
- **Driver**: `GET /me`, `POST /me/password`, `POST /refuels`,
  `POST /refuels/:id/photos/:slot`, `GET /refuels`,
  `GET /vehicles/:id/last-refuel`, `PATCH /vehicles/:id`,
  `POST /profile-codes/validate`.
- **Dashboard baca (superadmin + observer)**: `GET /admin/overview`,
  `GET /refuels`, `GET /admin/users`, `GET /admin/vehicles`, `GET /uploads/*`
  (observer dibatasi cabangnya).
- **Superadmin saja**: `POST/PATCH /admin/users`, `POST/PATCH /admin/vehicles`,
  `POST /admin/drivers`, `POST /admin/profile-codes`,
  `PATCH /admin/refuels/:id/status`, `PATCH /admin/refuels/:id`,
  `GET /admin/audit-logs`, `PATCH /admin/app-config`.

## Model data

- `users` — id, role (`superadmin`/`driver`/`observer`), nama, username, hash
  sandi, cabang, area, `all_branches`, aktif.
- `user_branches` — penugasan observer ke cabang (unik per user+cabang).
- `vehicles` — nomor polisi, merek, tahun, rangka, jenis, transmisi, catatan,
  KM awal, driver (unik), aktif.
- `refuels` — kendaraan, driver, KM awal/akhir, liter, biaya, tanggal isi,
  path 3 foto, lintang/bujur, status, waktu arsip, waktu dibuat.
- `profile_edit_codes` — kode 6 digit sekali pakai (kendaraan opsional = global),
  penerbit, kedaluwarsa, waktu dipakai.
- `audit_logs` — aktor, entitas (`user`/`vehicle`/`refuel`), aksi, perubahan
  before/after.
- `app_config` — `minNativeVersion`, `latestNativeVersion`, `apkUrl`.

## Troubleshooting

- **HP tidak bisa konek ke API**: cek `adb reverse --list` (USB), atau isi
  alamat server di Pengaturan Server; pastikan HP dan PC satu jaringan dan
  firewall mengizinkan port 3003/3000.
- **"Menunggu sinkron" lama**: lihat `adb logcat -s ReactNativeJS` untuk
  `[sync]`/`[api]`; tarik ke bawah di Beranda untuk memicu ulang; data tidak
  pernah dihapus saat gagal.
- **MariaDB/SeaweedFS mati**: `kiri engine start`, lalu
  `kiri start catat-mariadb` dan `kiri start catat-seaweed`.
- **Dua supervisor dev:all**: lock `.dev-all.lock` membuat instance kedua
  keluar sendiri.
- **Test gagal karena DB**: pastikan `DATABASE_URL` di `.env`, jalankan
  `bun run db:migrate` + `bun run seed`, dan jangan pakai DB yang berisi data
  produksi.

## Catatan operasional penting

- **Quick tunnel berubah URL** setiap cloudflared dijalankan ulang dan tidak
  punya jaminan uptime. URL aktif ada di `.logs/tunnel-url.txt`; untuk jangka
  panjang pakai named tunnel/domain atau deployment VPS.
- **HP fisik lewat USB**: build yang memakai `localhost` butuh
  `adb reverse tcp:3000 tcp:3003`. Tanpa itu semua request gagal
  `NETWORK_ERROR`, walaupun server lokal sehat.
- **EAS Update** hanya berlaku untuk build dengan `runtimeVersion` sama; update
  diunduh di latar belakang dan dipakai saat aplikasi dibuka ulang. Channel
  `production` harus terhubung ke branch `production`.
- **Update APK** tetap butuh satu ketukan **Install** dari Android dan keystore
  yang sama. Nomor gate update adalah `versionCode`, bukan `1.0.0`.
- **Arsip transaksi** menyembunyikan record dari daftar default dan KPI, tetapi
  data, foto, dan audit tetap tersimpan dan bisa diaktifkan kembali.
- **Retensi foto 2 tahun** hanya menghapus foto di server (berdasarkan waktu
  pengisian). Riwayat dan foto lokal di HP driver tidak dihapus.
- **Riwayat mobile tidak pernah dihapus**; Beranda menampilkan 5 record per
  halaman.

## Perintah cepat

**Mobile (`apps/mobile`)**

```powershell
# Update JS tanpa APK baru (lalu tutup-buka app di HP)
eas update --branch production --environment production --message "deskripsi"

# Build APK trial/production
$env:EXPO_PUBLIC_API_URL="https://api.domain-anda"
$env:JAVA_HOME="C:\Program Files\Android\Android Studio\jbr"
cd android
.\gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a

# Pasang ke HP
adb install -r android\app\build\outputs\apk\release\app-release.apk
bun run install:android

# Log aplikasi di HP (USB)
adb logcat -s ReactNativeJS
adb reverse tcp:3000 tcp:3003

# Typecheck + test
bunx tsc -p tsconfig.json --noEmit
bun test
```

**Server + database (root atau `apps/server`)**

```powershell
bun run dev:all            # API + web, auto-restart
bun run autostart          # Kiri + MariaDB + SeaweedFS + tunnel + dev:all

kiri engine start
kiri start catat-mariadb
kiri start catat-seaweed

cd apps/server
bun run db:migrate
bun run seed
bun run seed:demo
bun run verify-db
bun run photos:cleanup
bun test --env-file=../../.env
```

**Web (`apps/web`)**

```powershell
bun run dev
bun run build
bun run preview
bun test
```

**Log dan tunnel**

```powershell
Get-Content .logs\dev-all.log -Tail 50        # server + web supervisor
Get-Content .logs\tunnel.log -Tail 50         # cloudflared
Get-Content .logs\tunnel-url.txt              # URL tunnel aktif
curl.exe https://<url-tunnel>/config          # cek tunnel hidup

adb logcat -s ReactNativeJS                  # HP: [api], [sync], [update]
docker logs catat-mariadb                    # log database
```

## Uji

```sh
bun test        # dari root; butuh MariaDB dev + .env
```

Per aplikasi:

```sh
cd apps/server && bun test --env-file=../../.env
cd apps/web && bun test
cd apps/mobile && bun test

# typecheck
cd apps/server && bunx tsc --noEmit
cd apps/web && bunx tsc --noEmit
cd apps/mobile && bunx tsc -p tsconfig.json --noEmit
```

CI (`.github/workflows/ci.yml`) menjalankan test dengan service MariaDB,
typecheck server/shared/mobile, dan build web.
