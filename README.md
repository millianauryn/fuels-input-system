# Catat BBM

Aplikasi pencatatan konsumsi BBM armada. Driver mencatat pengisian lewat aplikasi
mobile (tetap jalan offline), super admin memantau dan mengelola lewat dashboard web.

Monorepo Bun workspaces:

```
apps/
  server/   # API: Bun + Elysia + Drizzle + MariaDB
  web/      # Dashboard: React + Vite + Tailwind
  mobile/   # App driver: Expo (React Native) + expo-router + SQLite
packages/
  shared/   # Schema zod + tipe bersama
uploads/    # Foto pengisian, APK, dan rilis OTA (gitignored)
```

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

## Rilis OTA (update JS tanpa APK baru)

`expo-updates` menunjuk ke `{EXPO_PUBLIC_API_URL}/ota`; server menyajikan
`uploads/ota/manifest.json` (Expo Updates Protocol v0) plus file statis di bawah
`uploads/ota/` lewat `/ota/assets/*`. Script `apps/mobile/scripts/release-ota.mjs`
menghasilkan paket lengkap (`launchAsset`, `assets`, `metadata`, `runtimeVersion`)
dari `expo export`. Sudah diverifikasi server-side; verifikasi di perangkat saat
release pertama.

Cara rilis (di mesin pengembang, `SERVER_URL` = URL server):

```sh
cd apps/mobile
npx expo export --platform android
SERVER_URL=https://bbm.example.com node scripts/release-ota.mjs
```

Paket di `uploads/ota/` pada repo server (atau atur `UPLOADS_DIR`, lalu
salin `uploads/ota/` ke folder `uploads/ota/` di server).

Catatan: OTA hanya masuk ke build dengan `runtimeVersion` sama (`version`
aplikasi). Bump native `versionCode` + bump `version` hanya untuk rilis native;
lihat seksi Update Wajib. 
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
`npx expo export --platform android`, lalu
`SERVER_URL=... node scripts/release-ota.mjs`. Tidak naikkan `versionCode`, tidak
reinstall APK, tidak perlu kabel. Saat app terbuka atau kembali aktif, `Update
tersedia` muncul; driver tekan `Muat Ulang`. Update ini hanya berlaku kalau
`runtimeVersion` (= `version` aplikasi) sama. Lihat **Rilis OTA**.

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

## Deployment satu VPS (Docker Compose)

Compose menjalankan MariaDB + server Bun, menjalankan migrasi dan seed saat
start, lalu menyajikan API di port 3000. Hanya server yang membuka port host,
jadi tidak bentrok dengan MariaDB dev di 3306.

```sh
cp .env.example .env
# isi JWT_SECRET, SUPERADMIN_USERNAME, SUPERADMIN_PASSWORD
# opsional: MARIADB_ROOT_PASSWORD (default root)
mkdir -p uploads/apk uploads/ota
docker compose up -d --build
docker compose ps
curl http://localhost:3000/config
```

Uploads di-bind ke `./uploads` supaya APK/OTA bisa disalin langsung dari host.
Foto pengisian disimpan di SeaweedFS (service `seaweedfs`, bucket dibuat oleh
`seaweedfs-init`) dan dilayani lewat `/uploads/*` yang sama. File lama di
`./uploads` tetap terbaca. Data MariaDB disimpan di volume `mariadb_data`,
object storage di `seaweedfs_data`.

TLS: taruh reverse proxy di depan port 3000, misalnya Caddy:

```
bbm.example.com {
  reverse_proxy localhost:3000
}
```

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
  naik hanya setelah `apkUrl` APK baru siap; OTA runtime match.
- Backup scheduling + restore test + monitoring logs + `DB_ERROR` sanitized
  (query params tidak di-print); process `restart: unless-stopped`.
- No real-device verification in docs means no real-device verification on your
  release; test Android device/emulator + photo + offline + update in staging.

## Uji

```sh
bun test        # dari root; butuh MariaDB dev + .env
```

CI (`.github/workflows/ci.yml`) menjalankan test dengan service MariaDB,
typecheck server/shared/mobile, dan build web.
