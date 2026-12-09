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

   `DATABASE_URL`, `JWT_SECRET`, `SUPERADMIN_PHONE`, dan `SUPERADMIN_PASSWORD` wajib.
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
`apps/mobile/.env` menunjuk server yang dipakai build ini:

```sh
cd apps/mobile
bunx expo prebuild -p android
cd android
./gradlew assembleRelease       # Windows: gradlew.bat assembleRelease
```

Hasil: `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`.

Butuh Android SDK (`ANDROID_HOME`) dan JDK 17+. Folder `android/` dihasilkan
ulang oleh `prebuild` dan gitignored. Template Expo menandatangani build
`release` dengan debug keystore, jadi APK bisa langsung di-install untuk
distribusi internal, tapi **bukan** untuk Play Store. Untuk keystore produksi,
atur `signingConfig` di `android/app/build.gradle` dan simpan keystore di luar repo.

Naikkan versi di `apps/mobile/app.json` sebelum build baru:

- `android.versionCode` — nomor build native, dipakai gate update wajib.
- `version` — versi aplikasi (semver), dipakai `runtimeVersion` OTA.

## Rilis OTA (update JS tanpa APK baru)

`expo-updates` menunjuk ke `{EXPO_PUBLIC_API_URL}/ota`, dan server menyajikan
`uploads/ota/manifest.json` (Expo Updates Protocol v0) plus file statis di bawah
`uploads/ota/` lewat `/ota/assets/*`.

```sh
cd apps/mobile
EXPO_PUBLIC_API_URL=https://bbm.example.com bunx expo export --platform android
```

Di server/VPS:

```sh
mkdir -p uploads/ota
cp -r apps/mobile/dist/_expo uploads/ota/
cp -r apps/mobile/dist/assets uploads/ota/ 2>/dev/null || true
```

Tulis `uploads/ota/manifest.json` (id uuid unik, `runtimeVersion` = `version`
aplikasi, URL absolut yang bisa dijangkau perangkat):

```json
{
  "id": "6b0c3d1e-0000-4000-8000-000000000000",
  "createdAt": "2026-12-09T00:00:00.000Z",
  "runtimeVersion": "1.0.0",
  "launchAsset": {
    "key": "bundle",
    "contentType": "application/javascript",
    "url": "https://bbm.example.com/ota/assets/_expo/static/js/android/entry-<hash>.hbc"
  },
  "assets": [],
  "metadata": {}
}
```

Catatan: OTA hanya masuk ke build dengan `runtimeVersion` sama. Resep ini
cukup untuk perubahan JS; aset baru (gambar/font) harus didaftarkan di
`assets` dan diuji di perangkat.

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
# isi JWT_SECRET, SUPERADMIN_PHONE, SUPERADMIN_PASSWORD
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
Backup: dump MariaDB (`docker compose exec mariadb mariadb-dump -uroot -p... catatbbm`)
dan salin folder `uploads/`.

## Uji

```sh
bun test        # dari root; butuh MariaDB dev + .env
```

CI (`.github/workflows/ci.yml`) menjalankan test dengan service MariaDB,
typecheck server/shared/mobile, dan build web.
