# Jalankan tunnel publik (cloudflared) tanpa jendela terlihat.
# Dipakai Task Scheduler di komputer server (task "CatatBBM-Tunnel") dengan
# powershell -WindowStyle Hidden, supaya tidak ada console bun yang tertinggal
# dan bisa ditutup bebas oleh operator.
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

# Task terjadwal tidak selalu mewarisi PATH sesi interaktif; cari bun/cloudflared
# di lokasi install umum, lalu utamakan foldernya di PATH proses ini.
$bunCandidates = @(
  (Join-Path $env:USERPROFILE '.bun\bin\bun.exe'),
  (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links\bun.exe')
)
$bun = $bunCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $bun) {
  $cmd = Get-Command bun -ErrorAction SilentlyContinue
  if ($cmd) { $bun = $cmd.Source }
}
if (-not $bun) {
  Write-Error 'bun.exe tidak ditemukan di lokasi umum maupun PATH.'
  exit 1
}
$env:PATH = "$(Split-Path $bun);$env:PATH"

$cfCandidates = @(
  'C:\software\cloudflared\cloudflared.exe',
  (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links\cloudflared.exe')
)
$cf = $cfCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($cf) { $env:CLOUDFLARED_BIN = $cf }

& $bun scripts\server-tunnel.mjs
