# Jalankan API CatatBBM: migrasi + seed (idempoten) lalu start.
# Dipakai Task Scheduler di komputer server (task "CatatBBM-API").
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location (Join-Path $root 'apps\server')

bun run db:migrate
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
bun run seed
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# Log ke file supaya tetap bisa diperiksa setelah task jalan tersembunyi.
# Continue wajib di sini: dengan 'Stop', PowerShell 5.1 mengubah baris stderr
# info dari bun ("$ bun ...") menjadi NativeCommandError fatal sebelum server
# sempat listen (redirect *>> ikut berperan). Exit code tetap dicek manual.
$logDir = Join-Path $root '.logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$ErrorActionPreference = 'Continue'
bun run start *>> (Join-Path $logDir 'server.log')
exit $LASTEXITCODE
