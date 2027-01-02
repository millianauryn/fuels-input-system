# Status server CatatBBM ala "pm2 status": task terjadwal, proses, port,
# health check HTTP (lokal + tunnel), dan ekor log. Read-only, aman kapan pun.
# Pakai: powershell -ExecutionPolicy Bypass -File scripts\status-server.ps1
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot

function Section($title) {
  Write-Host ''
  Write-Host "== $title ==" -ForegroundColor Cyan
}

function Test-Url($name, $url, $extraArgs = @()) {
  $code = & curl.exe -sS -m 15 -o NUL -w "%{http_code}" @extraArgs $url 2>$null
  if ($LASTEXITCODE -ne 0 -or -not $code) { $code = 'GAGAL' }
  $ok = $code -eq '200'
  Write-Host ("{0,-28} {1,-8} {2}" -f $name, $code, $url) -ForegroundColor $(if ($ok) { 'Green' } else { 'Red' })
}

Write-Host "Status CatatBBM - $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"

Section 'Scheduled Tasks (pengganti pm2 list)'
foreach ($tname in 'CatatBBM-API', 'CatatBBM-Tunnel') {
  $t = Get-ScheduledTask -TaskName $tname -ErrorAction SilentlyContinue
  if (-not $t) {
    Write-Host "$tname : TIDAK ADA" -ForegroundColor Yellow
    continue
  }
  $info = $t | Get-ScheduledTaskInfo
  $label = switch ($t.State) {
    'Running' { 'JALAN' }
    'Ready'   { if ($info.LastTaskResult -eq 0) { 'BERHENTI (normal)' } else { "BERHENTI (exit $($info.LastTaskResult))" } }
    default   { $t.State }
  }
  $color = if ($label -eq 'JALAN') { 'Green' } else { 'Yellow' }
  Write-Host ("{0,-18} {1,-22} LastRun {2}" -f $tname, $label, $info.LastRunTime) -ForegroundColor $color
}

Section 'Service MariaDB'
$svc = Get-Service MariaDB -ErrorAction SilentlyContinue
if ($svc) { Write-Host "MariaDB: $($svc.Status)" -ForegroundColor $(if ($svc.Status -eq 'Running') { 'Green' } else { 'Red' }) }
else { Write-Host 'MariaDB: TIDAK ADA' -ForegroundColor Yellow }

Section 'Proses (bun / cloudflared / mysqld)'
$procs = Get-Process bun, cloudflared, mysqld -ErrorAction SilentlyContinue
if ($procs) {
  $procs | Select-Object ProcessName, Id, @{Name = 'RAM_MB'; Expression = { [math]::Round($_.WorkingSet64 / 1MB, 1) } } |
    Format-Table -AutoSize | Out-String -Width 100 | Write-Host
} else {
  Write-Host 'Tidak ada proses yang jalan.' -ForegroundColor Yellow
}

Section 'Port yang Listen (3000=API/Web produksi, 3306=MariaDB, 3003/5173=dev)'
$listeners = Get-NetTCPConnection -State Listen -LocalPort 3000, 3003, 3306, 5173 -ErrorAction SilentlyContinue
if ($listeners) {
  $listeners | Select-Object LocalAddress, LocalPort, OwningProcess | Sort-Object LocalPort |
    Format-Table -AutoSize | Out-String -Width 100 | Write-Host
} else {
  Write-Host 'Tidak ada yang listen di port tersebut.' -ForegroundColor Red
}

Section 'Health check HTTP'
Test-Url 'API lokal (/config)' 'http://127.0.0.1:3000/config'
Test-Url 'Web lokal (/)' 'http://127.0.0.1:3000/' @('-H', 'Accept: text/html')

$tunnelFile = Join-Path $root '.logs\tunnel-url.txt'
if (Test-Path $tunnelFile) {
  $tunnelUrl = (Get-Content $tunnelFile -Raw).Trim()
  $tunnelTime = (Get-Item $tunnelFile).LastWriteTime
  Write-Host "Tunnel URL : $tunnelUrl (diperbarui $tunnelTime)"
  Test-Url 'API via tunnel (/config)' "$tunnelUrl/config"
  Test-Url 'Web via tunnel (/)' "$tunnelUrl/" @('-H', 'Accept: text/html')
} else {
  Write-Host 'File tunnel-url.txt tidak ada — tunnel belum pernah jalan.' -ForegroundColor Yellow
}

Section 'Log server (15 baris terakhir)'
$serverLog = Join-Path $root '.logs\server.log'
if (Test-Path $serverLog) { Get-Content $serverLog -Tail 15 }
else { Write-Host '(tidak ada server.log)' -ForegroundColor Yellow }

Section 'Log tunnel (10 baris terakhir)'
$tunnelLog = Join-Path $root '.logs\tunnel.log'
if (Test-Path $tunnelLog) { Get-Content $tunnelLog -Tail 10 }
else { Write-Host '(tidak ada tunnel.log)' -ForegroundColor Yellow }
