# Deploy ke Komputer Server (Windows, RAM terbatas)

Panduan ini menjalankan Catat BBM di **komputer Windows lain** sebagai server,
tanpa Docker (hemat RAM), sementara kode tetap diedit di mesin dev lalu di-push.

## Arsitektur & anggaran RAM

| Proses | Cara jalan | RAM kira-kira |
|---|---|---|
| MariaDB (di-tune) | Layanan Windows | 250–350 MB |
| API Bun (Elysia) + web statis | Task `CatatBBM-API` | 80–120 MB |
| cloudflared (tunnel HTTPS) | Task `CatatBBM-Tunnel` | 25–40 MB |
| **Total aplikasi** | | **±400–500 MB** |

Cocok untuk mesin dengan ±1,6 GB RAM bebas. Tidak dipakai: Docker, nginx,
SeaweedFS (foto disimpan di folder `uploads/`).

Alur data: HP driver → tunnel HTTPS (`*.trycloudflare.com`) → API Bun →
MariaDB + folder `uploads/`. Web dilayani langsung oleh API (folder
`apps/web/dist`, fitur `WEB_DIST`).

## 1. Prasyarat (sekali saja)

Buka PowerShell lalu jalankan:

```powershell
winget install --id Git.Git -e
winget install --id MariaDB.Server -e          # catat root password yang diminta
winget install --id Cloudflare.cloudflared -e
irm bun.sh/install.ps1 | iex                    # Bun
```

Verifikasi: `git --version`, `bun --version`, `cloudflared --version`,
`mysql --version` (atau `& "C:\Program Files\MariaDB 11.4\bin\mysql.exe" --version`).

> Bila `bun` tidak dikenal setelah install, tutup PowerShell lalu buka lagi
> (PATH segar). Task Scheduler memakai PATH user, jadi pastikan `bun --version`
> jalan di sesi baru sebelum lanjut.

## 2. MariaDB: database, user, dan tuning RAM

```powershell
mysql -u root -p -e "CREATE DATABASE catatbbm CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; CREATE USER 'catat'@'localhost' IDENTIFIED BY 'GANTI_PASSWORD_DB'; GRANT ALL PRIVILEGES ON catatbbm.* TO 'catat'@'localhost'; FLUSH PRIVILEGES;"
```

Terapkan tuning RAM dari `deploy/server/mariadb.cnf` — salin isi bagian
`[mysqld]` ke `my.ini` MariaDB (biasanya
`C:\Program Files\MariaDB 11.4\etc\my.ini`), lalu restart layanan:

```powershell
Restart-Service MariaDB
```

## 3. Clone repo + isi `.env`

```powershell
cd C:\
git clone https://github.com/millianauryn/fuels-input-system.git catat-bbm
cd catat-bbm
Copy-Item .env.example .env
notepad .env
```

Isi `.env` (wajib semua kecuali yang ditandai opsional):

| Variabel | Nilai |
|---|---|
| `DATABASE_URL` | `mysql://catat:GANTI_PASSWORD_DB@localhost:3306/catatbbm` |
| `JWT_SECRET` | rahasia acak panjang: `[Convert]::ToBase64String((1..48 \| ForEach-Object {Get-Random -Maximum 256}))` |
| `SUPERADMIN_USERNAME` | username login superadmin web |
| `SUPERADMIN_PASSWORD` | password superadmin (min 6 karakter) |
| `MARIADB_PASSWORD` | sama dengan password user `catat` |
| `TRUST_PROXY` | `1` (cloudflared di depan; rate limit login pakai IP asli) |
| `WEB_DIST` | `C:\catat-bbm\apps\web\dist` |
| `S3_*` | **kosongkan** — foto disimpan di folder `uploads/` |
| `PORT` | **jangan diisi** (default 3000; tunnel memakai 3000 juga) |

## 4. Build web + jalankan pertama kali

```powershell
cd C:\catat-bbm
bun install
# WAJIB: VITE_API_URL kosong agar web memanggil API satu-origin (relatif).
# Tanpa ini bundle menanam http://localhost:3000 dan hanya jalan di mesin server.
$env:VITE_API_URL = ''
cd apps\web; bun run build; cd ..\..
cd apps\server
bun run db:migrate
bun run seed
cd ..\..
```

Uji API + web (biarkan jendela ini terbuka, lalu buka dari jendela lain):

```powershell
cd C:\catat-bbm\apps\server
bun run start
```

```powershell
curl.exe -H "Accept: text/html" http://localhost:3000/        # → HTML dashboard
curl.exe http://localhost:3000/config                          # → JSON API
```

Kalau dua-duanya jawab, server OK. Hentikan (Ctrl+C) lalu lanjut ke auto-start.

## 5. Tunnel publik (HTTPS untuk HP driver)

```powershell
bun C:\catat-bbm\scripts\server-tunnel.mjs
```

Tunggu sampai muncul `https://….trycloudflare.com`, lalu:

```powershell
Get-Content C:\catat-bbm\.logs\tunnel-url.txt
```

URL di file itu dipakai HP driver: masukkan di **Pengaturan Server** aplikasi
(`https://…` tanpa port). Catatan penting: quick tunnel **URL-nya berubah tiap
restart** — setiap kali tunnel restart, ambil URL baru dari `tunnel-url.txt`
lalu perbarui di HP.

> Jalur stabil (disarankan sebelum pemakaian rutin): beli domain, pasang
> Cloudflare named tunnel (`cloudflared tunnel create catatbbm` + DNS record),
> URL tetap `https://api.domain-anda.com`. Alternatif tanpa domain: Tailscale
> Funnel (`https://<nama-mesin>.<tailnet>.ts.net`). Keduanya menggantikan
> quick tunnel tanpa mengubah kode.

## 6. Auto-start saat login (Task Scheduler)

```powershell
$bun = "$env:USERPROFILE\.bun\bin\bun.exe"
schtasks /Create /TN "CatatBBM-API" /TR "powershell.exe -NoProfile -WindowStyle Hidden -File C:\catat-bbm\scripts\run-server.ps1" /SC ONLOGON /F
schtasks /Create /TN "CatatBBM-Tunnel" /TR "`"$bun`" C:\catat-bbm\scripts\server-tunnel.mjs" /SC ONLOGON /F

Start-ScheduledTask CatatBBM-API
Start-ScheduledTask CatatBBM-Tunnel
```

Uji lagi: `curl.exe -H "Accept: text/html" http://localhost:3000/` lalu buka
URL tunnel dari HP (pastikan HP di luar WiFi pun bisa — pakai data seluler).

Log API: `C:\catat-bbm\.logs\server.log`. Log tunnel: `.logs\tunnel.log`.

## 7. Update codebase (setelah ada perubahan di mesin dev)

Di mesin dev: edit → tes → `git push`.
Di server, satu perintah:

```powershell
powershell -ExecutionPolicy Bypass -File C:\catat-bbm\scripts\update-server.ps1
```

Script: `git pull` → `bun install` → build web → restart task API (migrasi +
seed jalan otomatis saat start). Selesai.

## 8. Backup (wajib sebelum update besar)

```powershell
$stamp = Get-Date -Format 'yyyyMMdd'
& "C:\Program Files\MariaDB 11.4\bin\mysqldump.exe" -u catat -p catatbbm > C:\backup\catatbbm-$stamp.sql
robocopy C:\catat-bbm\uploads C:\backup\uploads-$stamp /E
```

Jalankan minimal seminggu sekali (bisa via Task Scheduler). Simpan juga
`release.keystore` build APK di tempat aman — lihat README.

Rollback kode: `git log` → `git checkout <commit-lama>` → jalankan ulang
`update-server.ps1` (build + restart). Rollback data: restore `mysqldump`.

## 9. Checklist pra-launch

- [ ] Semua test hijau di mesin dev (`bun test` root).
- [ ] `.env` server berisi secret unik; `.env` tidak pernah di-commit.
- [ ] MariaDB tuning diterapkan; `performance_schema=OFF`.
- [ ] `curl /config` → JSON; `curl -H "Accept: text/html" /` → HTML.
- [ ] HP di luar jaringan bisa login lewat URL tunnel.
- [ ] Task `CatatBBM-API` + `CatatBBM-Tunnel` jalan setelah restart komputer.
- [ ] Backup pertama (dump + uploads) berhasil dibuat.
- [ ] Log terbaca: `.logs\server.log`, `.logs\tunnel.log`.

## Troubleshooting

| Gejala | Cek |
|---|---|
| HP tidak bisa connect | URL tunnel masih hidup? `Get-Content .logs\tunnel-url.txt` + cek task tunnel |
| Blank screen di web | `curl.exe -H "Accept: text/html" http://localhost:3000/` — kalau JSON/error, API mati: `Get-ScheduledTask CatatBBM-API` + `.logs\server.log` |
| RAM sesak | `Get-Process mysqld,bun,cloudflared \| Sort-Object WS -Descending` — pastikan `performance_schema=OFF` aktif (`SHOW VARIABLES LIKE 'performance_schema'`) |
| Login ditolak terus | Rate limit: tunggu 15 menit, atau `TRUST_PROXY=1` sudah terisi? |
| Setelah restart, service mati | Task ONLOGON hanya jalan saat user login — login sekali di server, atau ubah trigger task ke `ONSTART` + `schtasks /Change /RU` |
