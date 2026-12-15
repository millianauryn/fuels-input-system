# Observer Role + Superadmin Edit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a read-only, branch-scoped `observer` role to the web dashboard and let superadmin correct the numbers and date of a BBM transaction.

**Architecture:** `observer` joins the shared `Role` type. Branch scope lives in `user_branches` plus `users.all_branches`, read from the DB on every request. A dashboard guard allows superadmin/observer read endpoints; every scope filter is applied in SQL. Web hides non-permitted routes and limits filters to the observer's branches. A separate superadmin-only `PATCH /admin/refuels/:id` edits numbers/date with validation and audit logging.

**Tech Stack:** Bun, Elysia, Drizzle, MariaDB, React, Vite, Tailwind, Bun tests.

**Spec:** `docs/superpowers/specs/2026-12-15-observer-role-design.md`

## Global Constraints

- driver and superadmin behavior unchanged.
- no physical deletes; scope rows are ignored unless the role is observer.
- 404 for out-of-scope uploads; 403 for admin-only endpoints.
- observer performs no writes.
- edit endpoint only changes kmStart, kmEnd, liters, cost, refuelAt.
- every edit and role/branch change is audited with before/after.
- existing web/mobile/server tests stay green; tsc clean in all apps.

## Review Focus

- Observer enumerates another branch's driver or vehicle through lookup endpoints.
- Observer reads another branch's photo by guessing a refuel id.
- `all_branches = false` with no rows accidentally sees everything.
- Branch scope cached in the token after an admin revokes it.
- Edited transaction breaks KM/liter validation or loses its photos.
- A non-superadmin reaches the edit endpoint or the vehicles PATCH.

---

### Task 1: Role + schema + migration

**Files:** `packages/shared/src/schemas.ts`, `apps/server/src/db/schema.ts`, `apps/server/drizzle/*`.

**Interfaces:**
- Produces: `Role = 'superadmin' | 'driver' | 'observer'`, `users.allBranches`, `userBranches` table.

- [ ] Add `'observer'` to the shared Role type; add `allBranches` boolean default false and `userBranches` (id, userId FK, branch varchar 255, unique userId+branch) to the Drizzle schema.
- [ ] Run `drizzle-kit generate` and `migrate`; verify the new migration applies on a fresh DB.
- [ ] Update server `isRole` to accept observer; run `bunx tsc --noEmit`.
- [ ] Commit.

### Task 2: Guards and branch scope helper

**Files:** `apps/server/src/plugins/auth.ts`, create `apps/server/src/scope.ts`, tests.

**Interfaces:**
- Produces: `requireDashboard` (superadmin or observer), `getObserverScope(userId)` → `{ allBranches: boolean; branches: string[] }`, `scopedBranchNames(user)`.

- [ ] Test: observer scope reads rows from the DB, `all_branches` wins, empty rows → empty scope; driver/superadmin are not scoped.
- [ ] Implement the helper; `requireDashboard` rejects driver with 403.
- [ ] Commit.

### Task 3: Scope every read endpoint

**Files:** `apps/server/src/routes/admin/overview.ts`, `apps/server/src/routes/refuels.ts`, `apps/server/src/routes/uploads.ts`, `apps/server/src/routes/admin/users.ts` (GET), `apps/server/src/routes/admin/vehicles.ts` (GET), tests.

- [ ] Tests: observer sees only its branch in overview/refuels/lookups; all_branches sees all; driver 403; out-of-scope photo 404; superadmin unchanged.
- [ ] Apply SQL filters on the driver's branch (`refuels.driverId` for history, `users.branch` for lookups) and scope `/uploads/*` photo reads to refuels whose driver is in scope.
- [ ] Run server suite on a fresh DB; commit.

### Task 4: Scope in the session payload

**Files:** `apps/server/src/routes/me.ts`, `apps/server/src/routes/auth.ts`, web `auth.tsx` types, tests.

- [ ] Test: login and `/me` return branches + allBranches for an observer, empty for others.
- [ ] Add the fields to both responses.
- [ ] Commit.

### Task 5: Manage observers

**Files:** `apps/server/src/routes/admin/users.ts`, `apps/web/src/components/UserFormModal.tsx`, `apps/web/src/pages/Users.tsx`, tests.

- [ ] Test: create/update observer with 1 branch, several branches, all_branches; audit logs before/after; invalid branch input rejected.
- [ ] Server: accept observer role plus `branches: string[]` and `allBranches: boolean`; rewrite `user_branches` in the same transaction.
- [ ] Web: role option Observer; branch checkboxes from `/admin/users` branch values plus "Semua cabang"; badge/filter.
- [ ] Commit.

### Task 6: Vehicles PATCH guard

**Files:** `apps/server/src/routes/vehicles.ts`, test.

- [ ] Test: observer PATCH → 403; superadmin still allowed.
- [ ] Add the explicit superadmin check; commit.

### Task 7: Superadmin edit transaction

**Files:** `apps/server/src/routes/admin/refuels.ts` (or new), `apps/web/src/components/RefuelDetailDrawer.tsx`, tests.

- [ ] Test: superadmin edits km/liters/cost/date → 200, audit before/after; invalid km end ≤ start → 422; observer/driver → 403; unknown id → 404.
- [ ] Implement `PATCH /admin/refuels/:id` with shared validation and audit in one transaction.
- [ ] Web: editable number inputs + datetime field in the drawer for superadmin only; save refetches.
- [ ] Commit.

### Task 8: Web access control

**Files:** `apps/web/src/auth.tsx`, `apps/web/src/components/Layout.tsx`, `apps/web/src/App.tsx`, `apps/web/src/pages/Overview.tsx`, `apps/web/src/pages/Refuels.tsx`, `apps/web/src/pages/Login.tsx`.

- [ ] Pure helper test: menu items per role; observer route allow-list.
- [ ] Auth accepts superadmin/observer; menu filtered; non-allowed routes redirect; Cabang filter limited to the observer's branches ("Semua" only when all_branches); drawer edit hidden for observer.
- [ ] `tsc` + web tests; commit.

### Task 9: Mobile rejects observer

**Files:** `apps/mobile/src/store/auth.ts`, test.

- [ ] Test: login as observer → error, token not stored.
- [ ] Implement the role check; run mobile tests; commit.

### Task 10: Demo data + verification + docs

- [ ] Seed one branch observer and one all-branches observer.
- [ ] Run full suite on a fresh DB (server, web, mobile); tsc all apps.
- [ ] Update README roles; commit and push.
