// Jalankan API server + web dashboard sekaligus dengan auto-restart saat
// crash atau berhenti. Ctrl+C menghentikan keduanya.
import { createRequire } from 'node:module';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAutoRestart } from '../apps/web/scripts/dev-auto-restart.mjs';

const scriptPath = fileURLToPath(import.meta.url);
const repoRoot = resolve(dirname(scriptPath), '..');
const requireWeb = createRequire(resolve(repoRoot, 'apps/web/package.json'));

// Satu supervisor saja: instance kedua (mis. dari Startup + terminal) keluar
// diam-diam supaya tidak rebutan port 3003/5173. Lock basi (pid mati) ditimpa.
const lockPath = resolve(repoRoot, '.dev-all.lock');
if (existsSync(lockPath)) {
  const pid = Number(readFileSync(lockPath, 'utf8').trim());
  let alive = false;
  if (Number.isInteger(pid) && pid > 0) {
    try {
      process.kill(pid, 0);
      alive = true;
    } catch {
      alive = false;
    }
  }
  if (alive) {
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
