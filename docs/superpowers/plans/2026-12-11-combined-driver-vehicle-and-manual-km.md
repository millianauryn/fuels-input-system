# Combined driver+vehicle + manual KM Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Create driver accounts with vehicle data in one atomic server transaction, update web UI, and implement approved manual KM Awal + input ordering.

**Architecture:** New `POST /admin/drivers` endpoint performs user+vehicle insert and audit logs in one DB transaction. Web adds a combined create modal while keeping existing user edit and vehicle management. Mobile reorders input cards and makes KM Awal manual; server drops `KM_START_MISMATCH` enforcement.

**Tech Stack:** Bun, Elysia, Drizzle, MariaDB, React/Vite/Tailwind, Expo/React Native.

**Spec:** `docs/superpowers/specs/2026-12-11-combined-driver-vehicle-design.md` and `docs/superpowers/specs/2026-12-11-manual-km-and-input-order-design.md`.

## Global Constraints
- No schema migration. No hard delete.
- Keep `POST /admin/users` and `POST /admin/vehicles` unchanged for edit/superadmin flows.
- Vehicle fields validated by `VehicleProfileSchema`; plate unique; server sets `driverId`.
- Password min 6; username unique; password hash never logged.
- Return `USERNAME_TAKEN`, `PLATE_TAKEN`, `VALIDATION_ERROR`, `DB_ERROR` where applicable.
- Mobile: `kmStart >= 0` integer, `kmEnd > kmStart`, three photos required.

## Review Focus
- Duplicate username must not create vehicle — Task 1 rollback test.
- Duplicate plate must not create user — Task 1 rollback test.
- Combined modal must not expose driver dropdown — Task 2 browser/UI read.
- Superadmin creation remains reachable — Task 2 UI check.
- Manual KM field empty + no mismatch on sync — Task 3 tests + simulator/emulator.

---

### Task 1: Server combined driver creation

**Files:**
- Create: `apps/server/src/routes/admin/drivers.ts`
- Modify: `apps/server/src/routes/admin/index.ts`
- Test: `apps/server/tests/combined-driver.test.ts`

**Interfaces:**
- Produces `POST /admin/drivers`, body `{ name, username, password, vehicle: { plateNumber, brand, year, chassisNumber, vehicleType, transmission, notes, initialKm } }`, response `{ user, vehicle }`.

- [ ] Step 1: Write failing test for 201 + user/vehicle rows + audit, duplicate username rollback, duplicate plate rollback, invalid body.
- [ ] Step 2: Run `bun test apps/server/tests/combined-driver.test.ts`; expect FAIL (route missing).
- [ ] Step 3: Implement transactional route + mount in admin index.
- [ ] Step 4: Run test; expect PASS.
- [ ] Step 5: Commit `feat(server): atomic driver+vehicle creation`.

### Task 2: Web combined create modal

**Files:**
- Create: `apps/web/src/driver.ts`, `apps/web/src/components/DriverCreateModal.tsx`
- Modify: `apps/web/src/pages/Users.tsx`
- Test: `apps/web/src/driver.test.ts`

**Interfaces:**
- Consumes Task 1 endpoint; produces `validateDriverForm`, `driverErrorMessage`, combined modal.

- [ ] Step 1: Write failing validation tests.
- [ ] Step 2: Run `bun test apps/web/src/driver.test.ts`; expect FAIL.
- [ ] Step 3: Implement helper + modal + `Users.tsx` buttons (`+ Tambah Driver`, `+ Tambah Super Admin`).
- [ ] Step 4: Run web tests + build; expect PASS.
- [ ] Step 5: Commit `feat(web): combined driver+vehicle create form`.

### Task 3: Mobile manual KM + input order + keyboard separation

**Files:**
- Modify: `apps/mobile/app/(tabs)/input.tsx`, `apps/mobile/src/form/refuelForm.ts`, `apps/server/src/routes/refuels.ts`, `apps/mobile/app.json`
- Create: `apps/mobile/src/components/KeyboardSafeArea.tsx`
- Modify: login, profil, CodeUnlockModal wrappers
- Test: `apps/mobile/src/form/refuelForm.test.ts`, `apps/server/tests/refuels.test.ts`, `apps/mobile/src/components/KeyboardSafeArea.test.ts` if practical

**Interfaces:**
- `kmStart` string input; `parseIntInput` on submit; server accepts manual kmStart.
- `KeyboardSafeArea` exports keyboard-height-aware wrapper with bottom spacer.

- [ ] Step 1: Write failing test: manual `kmStart` validation + server accepts manual kmStart.
- [ ] Step 2: Run focused tests; expect FAIL.
- [ ] Step 3: Implement UI, validation, server relaxation, `KeyboardSafeArea`, app.json `pan`, wrapper replacements.
- [ ] Step 4: Run focused tests + full suite; expect PASS.
- [ ] Step 5: Rebuild Android locally, verify emulator keyboard does not overlap input.
- [ ] Step 6: Commit `feat(mobile): manual km awal + input order + keyboard spacer`.

### Task 4: USB update script

**Files:**
- Create: `apps/mobile/scripts/install-android.mjs`, `apps/mobile/scripts/install-android.test.ts`
- Modify: `apps/mobile/package.json`

**Interfaces:**
- `bun run install:android [--device serial] [--abi abi]` builds and installs APK via adb.

- [ ] Step 1: Write failing test for device/ABI selection.
- [ ] Step 2: Run test; expect FAIL.
- [ ] Step 3: Implement script + npm script.
- [ ] Step 4: Run test + real cable/emulator install; expect PASS.
- [ ] Step 5: Commit `feat(mobile): add USB install script`.

### Task 5: Verify + push

- [ ] Fresh test DB migrate+seed; `bun test` full.
- [ ] Typecheck server/shared/mobile; web build; mobile `expo export`.
- [ ] Emulator render new input order + keyboard spacer; web browser combined modal.
- [ ] `git diff --check`, status; push `development`.
