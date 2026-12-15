# Observer role: read-only dashboard access, scoped to branches

Date: 2026-12-15
Status: approved

## Intent

A branch supervisor or auditor needs to see the fleet summary and BBM transaction
history, with the same detail a superadmin sees, but must not change anything.
The observer is assigned to one branch, several branches, or all branches.

## Goals

- New role `observer`, usable on the web dashboard only.
- Can open **Ringkasan Armada** and **Riwayat Transaksi BBM**, including per-driver
  detail, photos, and location.
- Sees the same data fields as superadmin, scoped to the assigned branches.
- Cannot create, edit, deactivate, flag, or upload anything.
- Branch scope enforced by the server on every read, not only by the UI.

## Non-goals

- Observer accounts in the mobile app (dashboard only).
- A branch master-data CRUD page; branches stay free text as they are now.
- Per-branch permissions beyond visibility (no per-branch settings).
- Read-access audit logging (observer performs no writes).

## Constraints

- Existing roles `driver` and `superadmin` keep their behavior.
- No physical deletes; existing data is preserved.
- `Role` lives in `@catat/shared`.
- MariaDB + Drizzle migration; JWT 7-day bearer token.
- Driver `branch`/`area` are free-text columns on `users`.
- Server tests run against MariaDB; web has unit tests; mobile is out of scope.

## Approaches considered

1. **`user_branches` join table + `users.all_branches` boolean** (chosen).
   Matches the existing free-text branch data, simple SQL filters, explicit
   "all branches" so a mistake cannot silently grant global access.
2. **Comma-separated branch list in a text column.** Least code, but `LIKE`
   matching is fragile, has no integrity, and is hard to filter in SQL. Rejected.
3. **Normalized `branches` table + `user_branches`.** Cleanest long term, but
   requires migrating every existing free-text branch and reworking many pages.
   Rejected as larger than the need.

## Data model

Migration adds:

- `users.all_branches` boolean, not null, default false.
- `user_branches`:
  - `id` varchar(36) primary key
  - `user_id` varchar(36) not null, references `users.id`
  - `branch` varchar(255) not null
  - unique (`user_id`, `branch`)

Observer scope:

- `all_branches = true` → every branch.
- Otherwise the branch names in `user_branches`.
- Superadmin ignores scope. Driver behavior is unchanged.
- An observer with no branches and `all_branches = false` sees nothing.

## Authorization design

- `Role` becomes `'superadmin' | 'driver' | 'observer'`; server `isRole` accepts it.
- Auth plugin accepts observer tokens; role is still read from the DB per request.
- New guard `requireDashboard` (superadmin or observer) for read endpoints.
  Existing `requireAdmin` stays for all writes and management endpoints.
- **Scope is never cached in the JWT.** Branch rows are read from the DB on each
  request, like the role, so revoking a branch takes effect immediately. Scope
  rows are ignored whenever the user's role is not observer.
- `GET /admin/overview`: observer allowed; aggregate and per-driver rows filtered
  by `refuels.driverId` whose driver branch is in scope (the driver who made the
  refuel is authoritative, not the vehicle's current driver).
- `GET /refuels`: observer allowed; rows filtered by driver ids in scope. Same
  response columns as superadmin.
- `GET /admin/vehicles` and `GET /admin/users`: observer allowed as read-only
  lookups for the history table (plate number, driver name, filter options),
  filtered to vehicles/drivers in scope. All other admin endpoints stay
  superadmin-only.
- `GET /uploads/*`: observer allowed only for `refuels/<id>/<slot>` when that
  refuel's driver is in scope; anything else is 404 (do not reveal existence).
- `GET /me`: returns role plus `branches` and `allBranches` for the web UI.
- **Security fix found during review:** `PATCH /vehicles/:id` currently has no
  superadmin guard (any non-driver passes). It gets an explicit superadmin
  check, and every `authPlugin`-only route is re-audited for the same
  fallthrough before observer tokens are accepted.
- All `/admin/drivers`, audit, and settings routes stay superadmin-only;
  observer gets 403.

## Web design

- `auth.tsx` accepts `superadmin` and `observer` at login; driver still rejected.
- Scope comes from the login response user payload and is refreshed from `/me`
  when the dashboard loads, so an admin's branch change applies without
  re-login.
- Sidebar menu filtered by role: observer sees only **Ringkasan Armada** and
  **Riwayat Transaksi BBM**. Other routes redirect the observer to `/`.
- Overview:
  - Cabang filter options limited to the observer's branches; "Semua" shows
    only when `all_branches`.
  - Area filter follows the branches actually visible.
  - KPI cards and table keep their existing filter-follow behavior.
- Refuels:
  - Same table, filters, and detail drawer as superadmin.
  - Detail drawer is read-only: the "Tandai Perlu Cek" footer is hidden.
- Users page (superadmin only): the user form gains role `Observer`; for that
  role it shows a branch multi-select (from existing distinct branch names) and
  a **Semua cabang** checkbox instead of the single branch/area inputs.
- Profile card label shows "Observer".

## Mobile design

- Mobile login rejects observer with a clear message (driver-only access).
  No observer screens are built.

## Seed data

Demo seed adds one observer limited to a branch and one observer for all
branches, so the role is testable locally.

## Testing

- Server:
  - observer overview and refuels are branch-scoped; all_branches sees all.
  - observer cannot read photos of another branch (404).
  - observer gets 403 on admin write/management endpoints.
  - superadmin and driver behavior unchanged.
- Web: role-based menu and route guard unit tests where the helpers are pure.
- Mobile: login role rejection (unit test if the check is extracted).

## Superadmin edit of BBM transactions

Separate from the observer role, superadmin gains a limited edit on a refuel
record from the web detail drawer:

- Editable: KM awal, KM akhir, liter, biaya, and the refuel date/time.
- Not editable: driver, vehicle, photos, location, status. No delete.
- Same validation as mobile input (`kmStart >= 0`, `kmEnd > kmStart`, `liters > 0`,
  `cost` integer `>= 0`).
- Each edit writes an `audit_logs` entry with before/after values.
- Note: the driver's phone keeps its local SQLite copy; the edit shows on the
  phone only after a re-sync, not immediately.

## Mobile connectivity without USB or the same network

Out of scope of this role design, tracked separately: the app currently uses
`http://localhost:3000` through `adb reverse`, which needs USB. Remote drivers
need a public HTTPS server address baked into the APK (or configurable in-app),
with offline-first sync covering outages. Options to be decided:
public VPS deployment with a domain, a tunnel for testing, or an in-app server
address setting.

## Left to the builder

- Exact multi-select control for branches.
- Whether observer sees the branch/area columns in tables (default: yes, same as
  superadmin).
- Migration/backfill details for existing users (default values only; no branch
  rows for non-observers).
