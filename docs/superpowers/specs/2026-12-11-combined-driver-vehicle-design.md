# Combined driver + vehicle creation design

## Intent
Superadmin creates a driver account together with the vehicle master data in one form. The server writes both in one transaction, so a driver is never created without its vehicle. The previously approved manual KM Awal + input ordering change is included in the same implementation.

## Goals
- `POST /admin/drivers` creates user (`role: driver`) + vehicle assigned to that user atomically.
- Web `Manajemen Driver` has a combined create modal for driver + vehicle.
- Superadmin creation still works through the existing user form.
- Driver edit remains user-only; vehicle edit remains in `Data Master Kendaraan`.
- Manual KM Awal + input order change from `2026-12-11-manual-km-and-input-order-design.md` implemented in same branch.

## Non-goals
- No hard delete; no change to existing rows.
- No removal of `Data Master Kendaraan` page.
- No change to mobile login/offline sync outside KM Awal manual + order.
- No schema migration.

## Constraints
- Username unique; password min 6; role is always `driver` for the new endpoint.
- Vehicle fields use existing `VehicleProfileSchema`; plate unique; `driverId` set by server to new user id (no client-supplied driverId).
- Existing `POST /admin/users` and `POST /admin/vehicles` remain for edit/superadmin/other flows.
- Same error codes where possible: `USERNAME_TAKEN`, `PLATE_TAKEN`, `VALIDATION_ERROR`, `DB_ERROR`.
- Audit logs: user create + vehicle create; password hash never logged.

## Approaches
1. **New transactional endpoint + combined web modal (chosen)** — one request, one DB transaction, no orphan driver. Larger server/web/test change but correct.
2. Two sequential POSTs from web — simpler but partial failure leaves driver without vehicle. Rejected.
3. Existing endpoints with optional vehicle — still partial failure and ambiguous contract. Rejected.

## Design
### Server
- Add `POST /admin/drivers` in `apps/server/src/routes/admin/users.ts` or new `drivers.ts` mounted under admin.
- Body: `{ name, username, password, vehicle: { plateNumber, brand, year, chassisNumber, vehicleType, transmission, notes, initialKm } }`.
- Validate with manual checks + `VehicleProfileSchema.safeParse`.
- Transaction: check username duplicate, hash password, insert user role driver active, insert vehicle with `driverId = user.id`, `active: true`, log audit for both, return `{ user: publicUser, vehicle }` HTTP 201.
- On duplicate username → `422 USERNAME_TAKEN`; duplicate plate → `422 PLATE_TAKEN`; invalid body → `422 VALIDATION_ERROR`; unexpected → sanitized `500 DB_ERROR`.

### Web
- `apps/web/src/driver.ts`: pure helper types + validation combining `validateUserForm` (role driver) + `validateVehicleForm`; error message mapping includes `USERNAME_TAKEN`, `PLATE_TAKEN`, `DRIVER_TAKEN`, `VALIDATION_ERROR`, `NETWORK_ERROR`, `DB_ERROR`.
- New `apps/web/src/components/DriverCreateModal.tsx`: one scrollable modal with user fields (Nama, Username, Kata Sandi) + vehicle fields from VehicleFormModal minus driver dropdown. Calls `POST /admin/drivers`.
- `Users.tsx`: primary action `+ Tambah Driver` opens combined modal. Keep a secondary `+ Tambah Super Admin` opening existing `UserFormModal` with role fixed `superadmin` (or existing modal prefilled role superadmin).
- Vehicle page unchanged for edit/reassign/nonaktif.

### Mobile (included prior work)
- `input.tsx`: KM Awal editable string, empty on focus/reset, no `getExpectedKmStart()`, `parseIntInput` on submit.
- Reorder: Data Odometer → Foto Kilometer Awal → Foto Kilometer Akhir → Volume & Biaya BBM → Foto Struk Pengisian.
- `refuels.ts`: remove `KM_START_MISMATCH` enforcement; keep `kmEnd > kmStart`.

## Tests
- Server: transaction success creates user + vehicle; username duplicate rollback; plate duplicate rollback; invalid body.
- Web: combined validation tests; modal API call test via existing browser or integration check.
- Mobile: form validation for manual kmStart; full suite + emulator render of new order.

## Additional approved requirements
### Keyboard separation
- Android keyboard is an OS window; it cannot literally become an app container. We can reserve an equal-height spacer drawn above it with a visible border/background, so page and keyboard look separated and inputs never sit under the keyboard.
- Set `android.softwareKeyboardLayoutMode: "pan"` in `apps/mobile/app.json` so the app root does not shrink silently; JS reserves space explicitly. Regenerate local Android project after change.
- Add `apps/mobile/src/components/KeyboardSafeArea.tsx` using `Keyboard.addListener` to track `keyboardDidShow`/`keyboardDidHide`. It renders children + optional footer, then a bottom spacer of keyboard height with top border.
- Replace `KeyboardAvoidingView` wrappers in login, input, profil, and CodeUnlockModal with `KeyboardSafeArea`. Keep ScrollView `keyboardShouldPersistTaps` + `automaticallyAdjustKeyboardInsets`. Remove Android `behavior="height"` so pan + spacer do not double-shift.

### USB update script
- Add `apps/mobile/scripts/install-android.mjs` + `apps/mobile/scripts/install-android.test.ts`.
- Add npm script `install:android` in `apps/mobile/package.json`.
- Script picks a single `adb devices` serial (or `--device`), reads device ABI, runs `gradlew assembleRelease -PreactNativeArchitectures=<abi>`, `adb -s <serial> install -r` APK, sets `adb reverse tcp:3000 tcp:3003` for emulator, then launches `id.catatbbm/.MainActivity`.
- Keeps existing in-app no-cable updater. Script is local/dev convenience only.

## Risks
- Combined modal is long; keyboard/responsive scrolling handled by KeyboardSafeArea.
- If vehicle fields are required, superadmin creation path must remain reachable via separate button.
- Existing manual KM chain reports may differ; accepted by user.
- `pan` mode needs verified rebuild; wrong combination with KeyboardAvoidingView would double-shift, so old wrappers must be removed.
- USB script needs generated `apps/mobile/android`; error message must tell user to run `bunx expo prebuild --platform android` if missing.
