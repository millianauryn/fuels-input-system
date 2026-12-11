import { expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createAutoRestart, shouldRestart } from './dev-auto-restart.mjs';

async function waitFor(predicate: () => boolean, timeoutMs = 8000): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) throw new Error('timed out');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

test('respawns a crashing child after restart delay', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'catat-dev-auto-'));
  const counter = join(dir, 'runs.txt');
  const fake = join(dir, 'fake.mjs');
  writeFileSync(counter, '0');
  writeFileSync(
    fake,
    `
import * as fs from 'node:fs';
const n = Number(fs.readFileSync('${counter.replace(/\\/g, '/')}', 'utf8') || 0) + 1;
fs.writeFileSync('${counter.replace(/\\/g, '/')}', String(n));
process.exit(1);
`,
  );

  const runner = createAutoRestart(process.execPath, [fake], { restartDelayMs: 50 }).start();
  await waitFor(() => Number(readFileSync(counter, 'utf8') || 0) >= 3);
  await runner.stop();
  const runs = Number(readFileSync(counter, 'utf8') || 0);
  rmSync(dir, { recursive: true, force: true });

  expect(runs).toBeGreaterThanOrEqual(3);
});

test('scheduleRestart triggers another run', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'catat-dev-auto-'));
  const counter = join(dir, 'runs.txt');
  const fake = join(dir, 'fake.mjs');
  writeFileSync(counter, '0');
  writeFileSync(
    fake,
    `
import * as fs from 'node:fs';
const n = Number(fs.readFileSync('${counter.replace(/\\/g, '/')}', 'utf8') || 0) + 1;
fs.writeFileSync('${counter.replace(/\\/g, '/')}', String(n));
setInterval(() => {}, 1000);
`,
  );

  const runner = createAutoRestart(process.execPath, [fake], { restartDelayMs: 50, updateDelayMs: 50 }).start();
  await waitFor(() => Number(readFileSync(counter, 'utf8') || 0) >= 1);
  runner.scheduleRestart('update test', 50);
  await waitFor(() => Number(readFileSync(counter, 'utf8') || 0) >= 2);
  await runner.stop();
  const runs = Number(readFileSync(counter, 'utf8') || 0);
  rmSync(dir, { recursive: true, force: true });

  expect(runs).toBeGreaterThanOrEqual(2);
});

test('update filter ignores output + dependency + temp files but keeps source', () => {
  expect(shouldRestart('src/App.tsx')).toBe(true);
  expect(shouldRestart('src\\App.tsx')).toBe(true);
  expect(shouldRestart('index.html')).toBe(true);
  expect(shouldRestart('public/logo.svg')).toBe(true);
  expect(shouldRestart('vite.config.ts')).toBe(true);
  expect(shouldRestart('.env.local')).toBe(true);
  expect(shouldRestart('node_modules/vite/package.json')).toBe(false);
  expect(shouldRestart('dist/assets/index.js')).toBe(false);
  expect(shouldRestart('.git/config')).toBe(false);
  expect(shouldRestart('src/App.tsx~')).toBe(false);
  expect(shouldRestart('src/.App.tsx.swp')).toBe(false);
});
