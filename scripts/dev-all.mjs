// Jalankan API server + web dashboard sekaligus dengan auto-restart saat
// crash atau berhenti. Ctrl+C menghentikan keduanya.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAutoRestart } from '../apps/web/scripts/dev-auto-restart.mjs';

const scriptPath = fileURLToPath(import.meta.url);
const repoRoot = resolve(dirname(scriptPath), '..');
const requireWeb = createRequire(resolve(repoRoot, 'apps/web/package.json'));

// Satu supervisor saja: instance kedua (mis. dari Startup + terminal) keluar
// diam-diam supaya tidak rebutan port 3003/5173. Lock basi ditimpa; di Windows
// pid saja tidak cukup karena pid bisa dipakai ulang proses lain.
const lockPath = resolve(repoRoot, '.dev-all.lock');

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

if (existsSync(lockPath)) {
  const pid = Number(readFileSync(lockPath, 'utf8').trim());
  if (lockOwnerAlive(pid)) {
    console.log(`[dev-all] sudah berjalan (pid ${pid}), keluar.`);
    process.exit(0);
  }
}
writeFileSync(lockPath, String(process.pid));
const releaseLock = () => {
  try {
    if (readFileSync(lockPath, 'utf8').trim() === String(process.pid)) rmSync(lockPath);
  } catch {
    // lock sudah hilang
  }
};
process.on('exit', releaseLock);

function findViteBin() {
  const vitePackageJson = requireWeb.resolve('vite/package.json');
  return resolve(dirname(vitePackageJson), 'bin', 'vite.js');
}

function main() {
  const log = (name) => (message) => console.log(`[dev-all:${name}] ${message}`);

  // dev:all tidak menyalakan container database; beri petunjuk jelas daripada
  // query merah di log server.
  const probe = createConnection({ port: 3306, host: '127.0.0.1' });
  probe.once('connect', () => probe.end());
  probe.once('error', () => {
    log('server')(
      'MariaDB 3306 tidak aktif. Jalankan: kiri engine start; kiri start catat-mariadb (atau bun run autostart)',
    );
  });

  // API: bun --env-file=../../.env src/index.ts dari apps/server.
  const server = createAutoRestart(
    process.execPath,
    ['--env-file=../../.env', 'src/index.ts'],
    {
      cwd: resolve(repoRoot, 'apps/server'),
      watchDir: resolve(repoRoot, 'apps/server'),
      restartOnCleanExit: true,
      log: log('server'),
    },
  );

  // Web: Vite dev server dari apps/web.
  const web = createAutoRestart(
    process.execPath,
    [findViteBin(), '--host'],
    {
      cwd: resolve(repoRoot, 'apps/web'),
      watchDir: resolve(repoRoot, 'apps/web'),
      restartOnCleanExit: true,
      log: log('web'),
    },
  );

  server.start('start');
  web.start('start');

  async function shutdown(signal) {
    console.log(`[dev-all] shutting down (${signal})`);
    await Promise.all([server.stop(), web.stop()]);
    releaseLock();
    process.exit(0);
  }

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGHUP', () => void shutdown('SIGHUP'));
}

main();
