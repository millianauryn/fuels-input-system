# Jalankan API CatatBBM: migrasi + seed (idempoten) lalu start.
# Dipakai Task Scheduler di komputer server (task "CatatBBM-API").
# .env dimuat eksplisit dari root repo supaya tidak tergantung working
# directory pemanggil (task/manual bisa mulai dari folder mana pun).
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root '.env'
if (-not (Test-Path $envFile)) {
  Write-Error ".env tidak ditemukan di $envFile - salin .env.example lalu isi nilainya."
  exit 1
}
Get-Content $envFile | ForEach-Object {
  $line = $_.Trim()
  if ($line -and -not $line.StartsWith('#') -and $line.Contains('=')) {
    $name, $value = $line -split '=', 2
    [Environment]::SetEnvironmentVariable($name.Trim(), $value.Trim())
  }
}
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
