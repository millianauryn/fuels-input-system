// Auto-start lengkap: Kiri engine + MariaDB, tunggu port 3306, lalu dev:all
// (API + web dengan auto-restart). Dipakai entri Startup Windows.
import { execFileSync, spawn } from 'node:child_process';
import { createConnection } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const run = (cmd, args) => {
  try {
    execFileSync(cmd, args, { stdio: 'inherit', cwd: repoRoot });
  } catch (err) {
    console.log(`[autostart] ${cmd} ${args.join(' ')} gagal: ${err.message}`);
  }
};

// Engine Kiri = backend Docker; container catat-mariadb berisi database,
// catat-seaweed berisi object storage foto.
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

const child = spawn(process.execPath, [resolve(repoRoot, 'scripts/dev-all.mjs')], {
  stdio: 'inherit',
  cwd: repoRoot,
});
child.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}
