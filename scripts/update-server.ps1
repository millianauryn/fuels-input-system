# Update codebase di komputer server: pull → install → build web → restart API.
# Jalankan satu kali setelah ada update baru dari mesin dev (git push).
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

Write-Host '[1/4] git pull...'
git pull --ff-only
if ($LASTEXITCODE -ne 0) { Write-Error 'git pull gagal'; exit 1 }

Write-Host '[2/4] bun install...'
bun install
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host '[3/4] build web...'
# Web dan API satu origin di server ini: VITE_API_URL kosong = panggilan API
# relatif (mengikuti host yang membuka web, tunnel pun tidak perlu rebuild).
$env:VITE_API_URL = ''
Push-Location apps\web
bun run build
if ($LASTEXITCODE -ne 0) { Pop-Location; exit $LASTEXITCODE }
Pop-Location

Write-Host '[4/4] restart API (migrasi + seed jalan saat start)...'
$task = Get-ScheduledTask -TaskName 'CatatBBM-API' -ErrorAction SilentlyContinue
if ($task) {
  # Bun adalah child powershell; Stop-ScheduledTask bisa meninggalkan bun hidup.
  # Bunuh pohon proses pemilik port API lalu jalankan task lagi.
  $port = 3000
  $listeners = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  foreach ($conn in $listeners) {
    taskkill /PID $conn.OwningProcess /T /F 2>&1 | Out-Null
  }
  Start-Sleep -Seconds 2
  Start-ScheduledTask -TaskName 'CatatBBM-API'
  Write-Host 'Selesai. Task CatatBBM-API dijalankan ulang.'
} else {
  Write-Warning 'Task CatatBBM-API tidak ditemukan. Jalankan scripts\run-server.ps1 manual.'
}
