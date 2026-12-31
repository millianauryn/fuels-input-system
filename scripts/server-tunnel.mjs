// Tunnel publik (cloudflared quick tunnel) untuk komputer server:
// HTTPS instan tanpa domain. URL berubah tiap restart → ditulis ke
// .logs/tunnel-url.txt (buka file itu untuk URL terbaru, lalu isi di
// Pengaturan Server aplikasi mobile).
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const logsDir = resolve(repoRoot, '.logs');
mkdirSync(logsDir, { recursive: true });

// API lokal; port sama dengan PORT di .env (default 3000).
const port = process.env.PORT ?? '3000';
const cloudflared = process.env.CLOUDFLARED_BIN ?? 'cloudflared';

let shuttingDown = false;
let tunnel = null;

function startTunnel() {
  if (shuttingDown) return;
  tunnel = spawn(cloudflared, ['tunnel', '--url', `http://localhost:${port}`, '--no-autoupdate'], {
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
      console.log(`[tunnel] ${match[0]}`);
    }
  };
  tunnel.stdout.on('data', onData);
  tunnel.stderr.on('data', onData);
  tunnel.on('error', (err) => {
    console.error(`[tunnel] gagal menjalankan ${cloudflared}: ${err.message}`);
    console.error('[tunnel] install cloudflared lalu set CLOUDFLARED_BIN bila perlu.');
    process.exit(1);
  });
  tunnel.on('exit', (code) => {
    tunnel = null;
    if (shuttingDown) return;
    console.log(`[tunnel] berhenti (${code}), ulang 5 detik`);
    setTimeout(startTunnel, 5000);
  });
}

startTunnel();

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    shuttingDown = true;
    tunnel?.kill();
    process.exit(0);
  });
}
