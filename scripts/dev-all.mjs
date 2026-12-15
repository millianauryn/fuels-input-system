// Jalankan API server + web dashboard sekaligus dengan auto-restart saat
// crash atau berhenti. Ctrl+C menghentikan keduanya.
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAutoRestart } from '../apps/web/scripts/dev-auto-restart.mjs';

const scriptPath = fileURLToPath(import.meta.url);
const repoRoot = resolve(dirname(scriptPath), '..');
const requireWeb = createRequire(resolve(repoRoot, 'apps/web/package.json'));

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
      restartOnCleanExit: true,
      log: log('web'),
    },
  );

  server.start('start');
  web.start('start');

  async function shutdown(signal) {
    console.log(`[dev-all] shutting down (${signal})`);
    await Promise.all([server.stop(), web.stop()]);
    process.exit(0);
  }

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGHUP', () => void shutdown('SIGHUP'));
}

main();
