# Catat BBM — Dokumen Desain

Tanggal: 2026-12-08
Status: disetujui (user, 2026-12-08, dengan tambahan fitur update aplikasi)

## Intent dan Alasan

Aplikasi pencatatan konsumsi BBM armada. Driver mencatat pengisian lewat aplikasi mobile (termasuk saat jaringan buruk), super admin memantau dan mengelola lewat dashboard web. Tujuan bisnis: data pengisian jujur dan terlacak — KM awal tidak bisa direkayasa karena otomatis diambil dari pengisian sebelumnya, setiap pengisian ada bukti foto, dan perubahan profil mobil hanya bisa dilakukan dengan kode dari super admin.

## Goals

- Driver mencatat pengisian: KM awal (otomatis, read-only), KM akhir, jumlah liter, total biaya.
- Upload 3 foto per pengisian (odometer awal, odometer saat pengisian, struk BBM) via kamera atau file.
- Aplikasi tetap berfungsi tanpa jaringan; data tersimpan lokal (SQLite) dan sinkron saat online.
- Profil mobil (merk, tahun, nopol, driver, no rangka, jenis kendaraan, transmisi, keterangan) hanya bisa diedit dengan kode sekali-pakai dari super admin, atau langsung oleh super admin di web.
- Web dashboard: ringkasan armada (total pengeluaran, liter, efisiensi km/L), detail per driver/kendaraan, data master kendaraan, manajemen pengguna, log audit profil, riwayat transaksi BBM dengan flag anomali ("Perlu Cek").

## Non-goals

- Tidak ada integrasi pembayaran/SPBU, GPS tracking, notifikasi push, atau ekspor akuntansi pada versi pertama.
- Tidak ada multi-perusahaan/tenant. Satu instalasi = satu armada.
- Tidak ada aplikasi iOS khusus — Expo target Android dulu (iOS menyusul karena sama-sama Expo, tanpa perubahan kode).
- Flag "Perlu Cek" hanya manual: super admin menandai transaksi lewat web. Deteksi anomali otomatis (rules engine) tidak ada di versi pertama.

## Anti-goals

- Driver bisa mengubah KM awal atau profil mobil tanpa kode = gagal.
- Data pengisian hilang saat offline = gagal.
- UI yang menyimpang dari desain Stitch (Catat BBM / FleetFuel Monitor).

## Constraints

- Stack sudah dipilih user, tidak dinegosiasi:
  - Mobile: React Native Expo + NativeWind, TanStack Query, Zustand, expo-sqlite (data lokal).
  - Backend: Bun + ElysiaJS + Drizzle ORM + MariaDB.
  - Web: React + Vite + Tailwind CSS.
- Kodebase harus ringan dan minim perawatan: sedikit dependensi, sedikit abstraksi, satu monorepo Bun workspaces.
- Bahasa UI: Indonesia. Format angka Indonesia (`45.210 km`, `32,15`, `Rp 321.500`).
- Desain UI mengikuti design system Stitch yang sudah ada (mobile: `Catat BBM`, web: `FleetFuel Monitor`) — warna, tipografi, dan komponen dipakai dari sana.
- Sumber desain ada di repo: `docs/design/mobile/` (5 layar + design system) dan `docs/design/web/` (6 layar + design system). Semua token Tailwind diambil dari dua file design system ini; HTML per layar adalah referensi tata letak.

## Approaches (dipilih)

Stack backend yang dipertimbangkan:

1. **Elysia + Bun + Drizzle + MariaDB (dipilih)** — pilihan user. Ringan, cepat, Drizzle memberi type-safety tanpa runtime berat.
2. Supabase (dibuang) — paling cepat jadi, tapi menambah vendor lock-in dan bertentangan dengan stack yang sudah ditetapkan user.
3. Node + Express (dibuang) — lebih banyak boilerplate dari Elysia, tidak ada keuntungan.

Web framework yang dipertimbangkan:

1. **React + Vite (dipilih)** — ekosistem terbesar, type bisa dishare dengan backend lewat satu monorepo. SolidJS lebih ringan tapi ekosistem kecil dan user menulis "ReactJs / SolidJS" — React diambil untuk kemudahan perawatan.
2. SolidJS (dibuang) — performa bagus, tapi komponen/library pihak ketiga terbatas; bertabrakan dengan tujuan minim perawatan.

## Struktur Repo

Monorepo Bun workspaces:

```
catat-bbm/
  apps/
    mobile/     # Expo (React Native + NativeWind)
    web/        # React + Vite + Tailwind
    server/     # Elysia + Drizzle (Bun)
  packages/
    shared/     # tipe & konstanta bersama (zod schemas dipakai server + web + mobile)
  uploads/      # foto (gitignored)
```

## Model Data (MariaDB, Drizzle)

**users**
- id (uuid), role (`superadmin` | `driver`), name, username (unique), password_hash, active (bool), created_at, updated_at
- Login: username + password. Driver: no email, no reset flow versi pertama (super admin reset password lewat web).

**vehicles**
- id (uuid), plate_number (unique), brand, year, chassis_number, vehicle_type, transmission (`manual` | `matic`), notes, initial_km (km odometer saat kendaraan didaftarkan — diisi super admin, menjadi KM awal pengisian pertama), driver_id (FK users, nullable — kendaraan bisa belum punya driver), active (bool), created_at, updated_at
- Relasi driver↔mobil: satu mobil satu driver yang ditugaskan (diputuskan user). Driver hanya mencatat pengisian untuk mobil yang ditugaskan kepadanya. Tidak ada pemilih mobil di aplikasi mobile.

**refuels**
- id (uuid, dibuat di client untuk idempoten sinkronisasi), vehicle_id (FK), driver_id (FK), km_start, km_end, liters (decimal 10,2), cost (decimal 12,0), photo_start, photo_end, photo_receipt (path file di server; nullable — record tiba lebih dulu, foto menyusul), refuel_at (timestamp, diambil dari jam client saat input), status (`normal` | `perlu_cek`), created_at
- Jarak tempuh & efisiensi dihitung, tidak disimpan: `km_end - km_start`, `(km_end - km_start) / liters`.
- Validasi server: km_end > km_start, liters > 0, cost >= 0.
- Pengisian pertama sebuah kendaraan: km_start = `vehicles.initial_km`. Setelah itu km_start pengisian berikutnya = km_end pengisian sebelumnya.
- Semua 3 foto wajib sebelum driver bisa submit di aplikasi. Tapi record dan foto dikirim terpisah saat sinkronisasi (lihat bagian Sinkronisasi Offline), jadi foto yang gagal diunggah tidak menghalangi data pengisian tersimpan. Web menampilkan badge "foto belum lengkap" untuk record yang fotonya belum lengkap.

**profile_edit_codes**
- id, vehicle_id (FK), code (6 digit), issued_by (FK users), expires_at (default 15 menit), used_at (nullable)
- Sekali pakai. Super admin membuat kode di web; driver memasukkan kode di aplikasi untuk membuka form edit profil mobil; setelah disimpan, kode hangus dan perubahan masuk log audit.

**audit_logs**
- id, actor_id (FK users), actor_role, entity (`vehicle` | `user` | `refuel`), entity_id, action (`create` | `update` | `delete` | `unlock_profile` | `flag`), changes (JSON: {field: {before, after}}), created_at
- Setiap perubahan profil mobil (via kode maupun via web) dan setiap flag anomali tercatat di sini. Ini yang dirender di dua layar log audit web.

## Auth

- JWT (access token, expiry 7 hari, disimpan di secure store di mobile dan localStorage di web). Tanpa refresh token di versi pertama — user login ulang seminggu sekali; ringan dan cukup.
- Password di-hash dengan bcrypt.
- Endpoint mobile dan web sama-sama pakai bearer token; role dicek per-endpoint.

## Upload Foto

- Mobile: `expo-image-picker` (kamera atau galeri). Foto dikompres di client sebelum kirim (resize sisi panjang max ~1600px, JPEG quality ~0.7) supaya upload ringan di jaringan buruk.
- Server: endpoint multipart Elysia, file disimpan ke `uploads/` di disk, path disimpan di kolom. Disajikan statis lewat Elysia dengan auth bearer. (Panggilan desain: tanpa S3/CDN — satu server, minim perawatan. Naikkan ke object storage hanya jika armada membesar.)

## Sinkronisasi Offline (mobile)

- SQLite (`expo-sqlite`) adalah sumber utama untuk data pengisian di mobile. Driver input → tersimpan lokal dengan status `pending` → sinkron saat online.
- Struktur lokal: tabel `refuels` (kolom sama + kolom sync_status: `pending` | `synced` | `failed`), tabel `outbox_photos` (local_uri per foto, diproses FIFO), tabel `vehicles` dan `last_sync_at` (cache untuk tampilan).
- Sinkronisasi: saat app aktif dan jaringan ada, background loop memproses antrian per kendaraan. Record dikirim dulu (JSON kecil, idempoten via uuid — data pengisian aman lebih dulu), lalu setiap foto dikirim satu per satu ke endpoint foto dengan retry sendiri. Foto yang gagal tidak mengulang record; record yang sukses tidak diulang.
- Client-generated uuid membuat pengiriman ulang aman (idempoten).
- Konflik tidak terjadi secara desain: hanya driver yang menulis pengisian untuk mobilnya, dan KM awal selalu diambil dari data lokal terakhir yang synced. Jika ada pengisian `pending` lebih dari satu, KM awal diambil dari km_end pengisian `pending` terakhir (bukan hanya yang synced) supaya driver tetap bisa mencatat berurutan saat offline.
- UI: badge status sinkron di beranda ("3 pengisian menunggu sinkron"), foto struk dsb tetap tersimpan lokal sampai berhasil.

## Layar

**Mobile (dari Stitch `Catat BBM`, 5 layar):**
1. Masuk akun driver — login username + password.
2. Beranda — ringkasan pengisian terakhir, mobil yang ditugaskan, status sinkron.
3. Input pengisian BBM — form seperti dijelaskan di Goals, banner hitung jarak live.
4. Detail pengisian BBM — lihat record + foto.
5. Profil mobil — view; tombol edit minta kode; setelah kode valid, form terbuka.

**Web (dari Stitch `FleetFuel Monitor`, 6 layar):**
1. Masuk dashboard.
2. Ringkasan armada — KPI (total pengeluaran bulan ini, total liter, efisiensi rata-rata), daftar driver + kendaraan, ringkas per driver.
3. Data master kendaraan — CRUD kendaraan + assign driver, edit langsung (masuk log audit).
4. Manajemen driver/pengguna — CRUD user, reset password, aktif/nonaktif.
5. Log audit perubahan profil — dari tabel audit_logs (entity vehicle/user).
6. Riwayat transaksi BBM — tabel seluruh pengisian + filter, lihat foto, tombol flag "Perlu Cek", dan pembuatan kode edit profil dari halaman detail kendaraan.

Grafik dashboard: versi pertama hanya KPI + tabel (tanpa library chart). Library chart ditambah hanya jika dirasa perlu setelah dipakai — sesuai tujuan ringan. (Panggilan desain; desain Stitch ringkasan armada sudah bertabel.)

## API Surface (sketsa)

```
POST   /auth/login                    {username, password} -> {token, user}
GET    /me                            -> user + kendaraan yang ditugaskan
GET    /vehicles/:id/last-refuel     -> {km_end} (untuk KM awal saat fresh install)
POST   /refuels                      (JSON record; idempoten by id)
POST   /refuels/:id/photos/:slot     (multipart satu foto; slot: start|end|receipt)
GET    /refuels?vehicle_id=&from=&to= -> list (mobile: miliknya; web: semua)
POST   /profile-codes/validate       {code, vehicle_id} -> {ok} (tandai used_at saat update disimpan)
PATCH  /vehicles/:id                 (driver: wajib kode valid; superadmin: langsung)
ADMIN (role superadmin):
GET/POST/PATCH/DELETE  /admin/users, /admin/vehicles
GET    /admin/overview               -> KPI ringkasan
GET    /admin/audit-logs?type=&entity=
POST   /admin/profile-codes          {vehicle_id} -> {code}
PATCH  /admin/refuels/:id/status     {status: normal|perlu_cek}
GET    /uploads/:path                (bearer auth)
GET    /config                      {min_native_version, latest_native_version, apk_url} (tanpa auth, untuk gate update)
GET    /ota/manifest + bundle       (protokol Expo Updates, self-hosted)
PATCH  /admin/app-config            {min_native_version, apk_url}
```

## Update Aplikasi Mobile

Dua mekanisme, keduanya tanpa install ulang dari nol:

1. **Update OTA (JS/asset)** — `expo-updates` menunjuk ke server sendiri (`GET /ota/manifest` + file bundle disajikan statis oleh Elysia; protokol Expo Updates Protocol). Perubahan UI/logika JS terdeploi tanpa sentuh APK. Ada update tersedia → popup "Update tersedia" dengan tombol muat ulang; bisa juga otomatis saat idle. Shortcut: butuh build custom (APK production), tidak berfungsi di Expo Go — APK memang sudah direncanakan untuk driver.
2. **Gate versi native (blocking)** — saat startup app memanggil `GET /config`. Jika versi build APK saat ini < `min_native_version`, popup blocking "Harus update untuk melanjutkan" dengan satu tombol: unduh APK baru dari server sendiri (`/uploads/apk/…`), install in-place. Tidak bisa dipakai sebelum update. Dipakai hanya saat native code berubah (dependency baru, permission baru) — jarang.

Tabel **app_config** (satu baris, editable super admin di web): `min_native_version`, `latest_native_version`, `apk_url`, `latest_ota_channel`. Super admin menaikkan `min_native_version` saat rilis APK yang wajib.

Menyertai non-goals: tidak pakai EAS Update/Expo account — OTA self-hosted di server yang sama.

## Seed

Super admin pertama dibuat lewat skrip seed (`bun run seed`) dengan username+password dari env. Super admin membuat driver dan kendaraan dari web.

## Yang Diserahkan ke Builder

- Detail schema Drizzle + migrasi.
- Struktur file tiap app (mengikuti konvensi Expo/Vite/Elysia standar, tanpa abstraksi tambahan).
- Implementasi komponen UI dari design system Stitch (token Tailwind dari kedua file design system).
- Urutan pengerjaan: server + shared types → mobile (core flow input) → web dashboard → fitur audit/flag.

## Keputusan Final (dari user, 2026-12-08)

1. **Relasi driver↔mobil:** satu mobil satu driver yang ditugaskan. Tidak ada multi-mobil per driver.
2. **Foto odometer awal:** foto baru setiap pengisian (3 foto baru tiap kali), bukan memakai ulang foto sebelumnya.
3. **Deployment:** satu VPS, Docker Compose (Bun server + MariaDB + volume `uploads/`). Tidak ada server/hosting yang sudah disiapkan.
