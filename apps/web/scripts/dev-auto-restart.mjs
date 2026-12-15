// Local dev auto-restart wrapper: starts Vite and restarts on crash + file updates.
import { spawn } from 'node:child_process';
import { watch } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptPath = fileURLToPath(import.meta.url);
const appRoot = resolve(dirname(scriptPath), '..'); // apps/web
const require = createRequire(resolve(appRoot, 'package.json'));

function findViteBin() {
  const vitePackageJson = require.resolve('vite/package.json');
  return resolve(dirname(vitePackageJson), 'bin', 'vite.js');
}

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

/** Returns true for local web updates; skips output, VCS, dependency, temp files. */
export function shouldRestart(filename) {
  const value = String(filename ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
  if (!value) return false;

  const parts = value.split('/');
  if (parts.some((part) => ['node_modules', '.git', 'dist', '.vite', '.superpowers'].includes(part))) return false;
  if (value.endsWith('~') || value.endsWith('.tmp') || value.endsWith('.swp') || value.endsWith('.swx')) return false;
  if (value.endsWith('.DS_Store') || value.endsWith('Thumbs.db')) return false;

  return true;
}

export function createAutoRestart(command, args = [], options = {}) {
  const cwd = options.cwd ?? appRoot;
  const restartDelayMs = options.restartDelayMs ?? 1000;
  const updateDelayMs = options.updateDelayMs ?? 150;
  const log = options.log ?? ((message) => console.log(`[dev-auto] ${message}`));

  let child = null;
  let watcher = null;
  let restartTimer = null;
  let restarting = false;
  let intentionalRestart = false;
  let shuttingDown = false;
  let pendingRestartReason = null;

  function startChild(reason = 'start') {
    if (shuttingDown) return;

    log(`starting ${command} (${reason})`);
    const current = spawn(command, args, { cwd, stdio: 'inherit', env: process.env });
    child = current;

    current.on('error', (err) => {
      log(`spawn error: ${err.message}`);
      if (child === current) child = null;
      if (!shuttingDown && !restarting && !intentionalRestart) scheduleRestart('spawn-error', restartDelayMs);
    });

    current.on('exit', (code, signal) => {
      if (child === current) child = null;
      if (shuttingDown || intentionalRestart) return;

      if (code === 0 && !signal) {
        if (!options.restartOnCleanExit) {
          log('Vite exited cleanly');
          return;
        }
        // Server/dev-all: proses yang berhenti normal juga dijalankan ulang.
        scheduleRestart('exited', restartDelayMs);
        return;
      }

      const reason = `crash code=${code ?? 'none'} signal=${signal ?? 'none'}`;
      if (restarting) {
        pendingRestartReason = reason;
        return;
      }

      scheduleRestart(reason, restartDelayMs);
    });
  }

  async function stopChild() {
    const current = child;
    child = null;
    if (!current) return;
    if (current.exitCode !== null || current.signalCode !== null) return;

    intentionalRestart = true;
    const exited = new Promise((resolvePromise) => current.once('exit', resolvePromise));

    if (process.platform === 'win32' && current.pid) {
      const killer = spawn('taskkill', ['/PID', String(current.pid), '/T', '/F'], { stdio: 'ignore' });
      killer.on('error', () => current.kill());
    } else {
      current.kill('SIGTERM');
    }

    await Promise.race([exited, sleep(2000)]);
  }

  async function restart(reason) {
    if (restarting || shuttingDown) return;

    restarting = true;
    restartTimer = null;
    pendingRestartReason = null;
    try {
      await stopChild();
      intentionalRestart = false;
      if (!shuttingDown) startChild(reason);
    } finally {
      intentionalRestart = false;
      restarting = false;
      if (pendingRestartReason && !shuttingDown) {
        const pendingReason = pendingRestartReason;
        pendingRestartReason = null;
        scheduleRestart(pendingReason, restartDelayMs);
      }
    }
  }

  function scheduleRestart(reason, delay = restartDelayMs) {
    if (shuttingDown || restarting) return;
    clearTimeout(restartTimer);
    restartTimer = setTimeout(() => void restart(reason), delay);
  }

  async function stop() {
    shuttingDown = true;
    clearTimeout(restartTimer);
    restartTimer = null;
    watcher?.close();
    watcher = null;
    await stopChild();
    intentionalRestart = false;
    restarting = false;
  }

  // Watcher opsional per child (dev:all): perubahan file memicu restart,
  // bukan hanya crash.
  if (options.watchDir) {
    try {
      watcher = watch(options.watchDir, { recursive: true }, (_event, filename) => {
        if (shouldRestart(filename)) scheduleRestart(`update: ${String(filename ?? 'unknown')}`);
      });
      watcher.on('error', (err) => {
        log(`watch error: ${err.message}`);
      });
    } catch (err) {
      log(`watch tidak aktif: ${err.message}`);
    }
  }

  return {
    start(reason = 'start') {
      startChild(reason);
      return this;
    },
    scheduleRestart(reason, delay = updateDelayMs) {
      scheduleRestart(reason, delay);
    },
    restart(reason = 'update') {
      return restart(reason);
    },
    stop,
  };
}

function main() {
  const viteBin = findViteBin();
  const viteArgs = [viteBin, ...process.argv.slice(2)];
  const runner = createAutoRestart(process.execPath, viteArgs, { cwd: appRoot });

  runner.start('start');

  let watcher = null;
  try {
    watcher = watch(appRoot, { recursive: true }, (_event, filename) => {
      if (shouldRestart(filename)) runner.scheduleRestart(`update: ${String(filename ?? 'unknown')}`);
    });
    watcher.on('error', (err) => {
      console.error(`[dev-auto] watch error: ${err.message}`);
    });
  } catch (err) {
    console.error(`[dev-auto] cannot watch recursively: ${err instanceof Error ? err.message : String(err)}`);
  }

  async function shutdown(signal) {
    console.log(`[dev-auto] shutting down (${signal})`);
    if (watcher) watcher.close();
    await runner.stop();
    process.exit(0);
  }

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGHUP', () => void shutdown('SIGHUP'));
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : '';
if (invokedPath === scriptPath || invokedPath === resolve(scriptPath)) main();
