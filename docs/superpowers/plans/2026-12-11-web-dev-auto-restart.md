# Web dev auto-restart Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (inline). Steps use checkbox syntax.

**Goal:** Add a local `bun run dev:auto` command that starts the Vite web dev server and automatically restarts it if the process crashes, so the web dashboard stays up during local development without manual restart.

**Architecture:** A small Node ESM wrapper (`apps/web/scripts/dev-auto-restart.mjs`) spawns `vite` (the same command as `bun run dev`) as a child process, pipes its stdout/stderr with a prefix, and respawns it after a short delay when it exits non-zero. It handles SIGINT/SIGTERM by killing the child and exiting. No new dependencies; uses Node `child_process.spawn` only.

**Tech Stack:** Node ESM (`.mjs`), Bun runtime, existing Vite dev server.

**Spec:** User request — local full auto for `apps/web` only; no production changes.

## Global Constraints
- No new npm dependencies.
- Only `apps/web` affected; `apps/server` and `apps/mobile` untouched.
- `.env` already has `VITE_API_URL=http://localhost:3003`.
- Wrapper must not restart infinitely faster than useful; add ~1.5s backoff before respawn.
- Wrapper must forward exit code of last vite run when killed by user.

## Review Focus
- Vite child process killed on wrapper SIGINT/SIGTERM (no orphaned Vite).
- Wrapper respawns Vite after a crash exit (non-zero).
- Wrapper does not respawn when user intentionally stops it (`bun run dev:auto` Ctrl+C).

---
### Task 1: Create dev-auto-restart.mjs wrapper

**Files:**
- Create: `apps/web/scripts/dev-auto-restart.mjs`

**Interfaces:**
- Consumes: none (reads `VITE_API_URL` from env like `bun run dev`).
- Produces: spawns `vite` child; logs `[vite] ...`; exits with last vite code on user stop.

- [ ] **Step 1: Write the failing test**

```typescript
import { expect, test } from 'bun:test';
import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('wrapper restarts a crashing child then stops on user signal', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'catat-dev-auto-'));
  const counter = join(dir, 'runs.txt');
  writeFileSync(counter, '0');
  const fake = join(dir, 'fake.mjs');
  writeFileSync(fake, `
    const fs = await import('node:fs');
    const n = Number(fs.readFileSync('${counter}', 'utf8') || 0) + 1;
    fs.writeFileSync('${counter}', String(n));
    process.exit(n >= 3 ? 0 : 1);
  `);
  const { stdout, stderr } = execFile('bun', [join(__dirname, 'dev-auto-restart.mjs'), fake], {
    cwd: 'apps/web',
    timeout: 12000,
  });
  // fake exits 0 on 3rd run, so wrapper should stop and not respawn further
  const runs = Number(require('node:fs').readFileSync(counter, 'utf8'));
  rmSync(dir, { recursive: true, force: true });
  expect(runs).toBe(3);
  expect(stdout).toContain('[dev]');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test apps/web/scripts/dev-auto-restart.test.ts`
Expected: FAIL — `dev-auto-restart.mjs` does not exist.

- [ ] **Step 3: Implement `dev-auto-restart.mjs`**

Spawn `bun run vite` (or `vite`) as child; on `close` with non-zero code, wait 1.5s and respawn; on `close` with zero, exit with that code. Forward signals to child.

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test apps/web/scripts/dev-auto-restart.test.ts`
Expected: PASS, suite green.

- [ ] **Step 5: Commit**

```bash
git add apps/web/scripts/dev-auto-restart.mjs apps/web/scripts/dev-auto-restart.test.ts apps/web/package.json
git commit -m "feat(web): add local dev auto-restart wrapper"
```

### Task 2: Add `dev:auto` npm script

**Files:**
- Modify: `apps/web/package.json` — add `"dev:auto": "bun scripts/dev-auto-restart.mjs"`

**Interfaces:**
- Consumes: `dev-auto-restart.mjs` from Task 1.
- Produces: `bun run dev:auto` command.

- [ ] **Step 1: Verify `bun run dev:auto` starts Vite**

Run: `cd apps/web && timeout 8 bun run dev:auto` (captures Vite startup log then times out)
Expected: Vite ready log appears; exit code 124 (timeout) is acceptable because server runs continuously.

- [ ] **Step 2: Commit**

```bash
git add apps/web/package.json
git commit -m "feat(web): expose dev:auto script"
```

### Task 3: Start web with auto-restart and verify

**Files:** none (runtime verification only)

- [ ] **Step 1: Start `bun run dev:auto`**

Run: `bun run dev:auto` in `apps/web` (background)
Expected: Vite starts on `http://localhost:5173`.

- [ ] **Step 2: Verify crash restart**

Kill the Vite child process externally; observe wrapper respawns it within ~2s.
Expected: Vite ready log appears again after restart.

- [ ] **Step 3: Stop server and commit final state**

Run: stop the background process. Confirm no stray Vite processes.
