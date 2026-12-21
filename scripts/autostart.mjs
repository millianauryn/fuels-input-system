// Auto-start lengkap: Kiri engine + MariaDB + SeaweedFS, tunggu port, tunnel
// publik (cloudflared), lalu dev:all (API + web) yang dijaga tetap hidup.
// Dipakai entri Startup Windows; satu instance saja lewat lock dev:all.
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const logsDir = resolve(repoRoot, '.logs');
mkdirSync(logsDir, { recursive: true });

const run = (cmd, args) => {
  try {
    execFileSync(cmd, args, { stdio: 'inherit', cwd: repoRoot });
  } catch (err) {
    console.log(`[autostart] ${cmd} ${args.join(' ')} gagal: ${err.message}`);
  }
};

// Sudah ada supervisor lain (Startup + manual)? Jangan mulai apa pun.
// Di Windows pid saja tidak cukup karena pid bisa dipakai ulang proses lain.
function lockOwnerAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  if (process.platform !== 'win32') return true;
  try {
    const cmd = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`,
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim();
    return cmd.includes('dev-all.mjs');
  } catch {
    return false;
  }
}

const lockPath = resolve(repoRoot, '.dev-all.lock');
if (existsSync(lockPath)) {
  const pid = Number(readFileSync(lockPath, 'utf8').trim());
  if (lockOwnerAlive(pid)) {
    console.log(`[autostart] sudah berjalan (pid ${pid}), keluar.`);
    process.exit(0);
  }
}

// Engine Kiri = backend Docker; catat-mariadb database, catat-seaweed storage.
run('kiri', ['engine', 'start']);
run('kiri', ['start', 'catat-mariadb']);
run('kiri', ['start', 'catat-seaweed']);

function portOpen(port) {
  return new Promise((res) => {
    const socket = createConnection({ port, host: '127.0.0.1' });
    socket.once('connect', () => {
      socket.end();
      res(true);
    });
    socket.once('error', () => res(false));
  });
}

async function waitForPort(port, timeoutMs = 60000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await portOpen(port)) return true;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

const dbReady = await waitForPort(3306);
console.log(`[autostart] MariaDB 3306 ${dbReady ? 'siap' : 'tidak merespons, lanjut saja'}`);
const s3Ready = await waitForPort(8333);
console.log(`[autostart] SeaweedFS 8333 ${s3Ready ? 'siap' : 'tidak merespons, lanjut saja'}`);

let shuttingDown = false;

// Tunnel publik supaya HP driver bisa konek dari luar jaringan tanpa USB.
// URL quick tunnel berubah tiap start; ditulis ke .logs/tunnel-url.txt.
let tunnel = null;
const cloudflared =
  process.env.CLOUDFLARED_BIN ?? 'C:\\software\\cloudflared\\cloudflared.exe';

function startTunnel() {
  if (shuttingDown) return;
  if (!existsSync(cloudflared)) {
    console.log('[autostart] cloudflared tidak ditemukan, tunnel dilewati');
    return;
  }
  tunnel = spawn(cloudflared, ['tunnel', '--url', 'http://localhost:3003', '--no-autoupdate'], {
    cwd: repoRoot,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let buffer = '';
  const tunnelLog = resolve(logsDir, 'tunnel.log');
  const onData = (chunk) => {
    appendFileSync(tunnelLog, chunk);
    buffer = (buffer + chunk.toString()).slice(-4000);
    const match = buffer.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
    if (match) {
      buffer = '';
      writeFileSync(resolve(logsDir, 'tunnel-url.txt'), `${match[0]}\n`);
      console.log(`[autostart] tunnel ${match[0]}`);
    }
  };
  tunnel.stdout.on('data', onData);
  tunnel.stderr.on('data', onData);
  tunnel.on('exit', (code) => {
    tunnel = null;
    if (shuttingDown) return;
    console.log(`[autostart] tunnel berhenti (${code}), ulang 5 detik`);
    setTimeout(startTunnel, 5000);
  });
}
startTunnel();

// Supervisor luar: kalau dev:all mati karena crash, jalankan lagi.
// Backoff eksponensial untuk crash cepat berulang (mis. port 3003/5173 masih
// dipegang proses lama) supaya tidak jadi loop 3 detik tanpa akhir.
let devChild = null;
let fastCrashes = 0;
const FAST_CRASH_MS = 15_000;
const BASE_DELAY_MS = 3000;
const MAX_DELAY_MS = 60_000;

function startDev() {
  if (shuttingDown) return;
  const startedAt = Date.now();
  devChild = spawn(process.execPath, [resolve(repoRoot, 'scripts/dev-all.mjs')], {
    stdio: 'inherit',
    cwd: repoRoot,
  });
  devChild.on('exit', (code) => {
    devChild = null;
    if (shuttingDown) return;
    if (code === 0) {
      console.log('[autostart] dev:all berhenti normal, keluar');
      process.exit(0);
    }
    fastCrashes = Date.now() - startedAt < FAST_CRASH_MS ? fastCrashes + 1 : 0;
    const delay = Math.min(BASE_DELAY_MS * 2 ** Math.max(0, fastCrashes - 1), MAX_DELAY_MS);
    console.log(`[autostart] dev:all crash (${code}), ulang ${Math.round(delay / 1000)} detik`);
    if (fastCrashes === 5) {
      console.log(
        '[autostart] crash berulang: cek port 3003/5173 (proses lama) dan .dev-all.lock',
      );
    }
    setTimeout(startDev, delay);
  });
}
startDev();

function shutdown(signal) {
  shuttingDown = true;
  devChild?.kill(signal);
  tunnel?.kill();
  process.exit(0);
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => shutdown(signal));
}
