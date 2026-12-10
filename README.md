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
sampai driver mengunduh APK baru.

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
Data MariaDB disimpan di volume `mariadb_data`.

TLS: taruh reverse proxy di depan port 3000, misalnya Caddy:

```
bbm.example.com {
  reverse_proxy localhost:3000
}
```

Perbarui deployment: `git pull && docker compose up -d --build`.

### Backup + restore + scheduling

Backup wajib dua lapis: **dump MariaDB + salin folder `uploads/`**, ditambah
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
  find "$BACKUP_DIR" -type f -mtime +14 -delete
```

**Uji restore, bukan hanya backup:** restore dump + `uploads/` ke container/VM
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
  production `https://...`; no `localhost`.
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
