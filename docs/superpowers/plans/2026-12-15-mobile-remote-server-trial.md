# Mobile Remote Server Trial Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the driver app reach the API through a public tunnel with a server address that can be changed on the phone, without rebuilding the APK.

**Architecture:** A persisted zustand store (SecureStore) holds an optional server base URL. `apiFetch`, sync photo upload, and the detail screen resolve the URL at call time through one helper. The login screen shows a server field only when the trial build flag is set. A `cloudflared` quick tunnel exposes the dev PC's API.

**Tech Stack:** Expo React Native, zustand persist, expo-secure-store, Bun tests, cloudflared.

**Spec:** `docs/superpowers/specs/2026-12-15-mobile-remote-server-trial-design.md`

## Global Constraints

- Production behavior unchanged: without `EXPO_PUBLIC_ALLOW_SERVER_CONFIG=1`, no server field is shown and the default URL is used.
- Only `http://` and `https://` URLs are accepted.
- Offline-first rules stay: never delete local refuels or outbox photos on network failure.
- No server code changes.
- Mobile must keep `tsc -p tsconfig.json --noEmit` clean and all existing tests passing.

## Review Focus

- Trailing slash or spaces in the entered URL: requests must still use `https://host/refuels`, never `//refuels`.
- Invalid or empty URL: the previously working URL must survive and the form must show an error.
- App start with a saved URL: no API request may go to the default URL before the stored one is hydrated.
- Tunnel restart: the stored URL dies; sync must stay pending (`NETWORK_ERROR`) with no data loss until the URL is updated.
- A persisted login token from another server: a 401 logs the driver out but must not delete local refuels.

---

### Task 1: Runtime server URL store

**Files:**
- Create: `apps/mobile/src/store/serverConfig.ts`
- Test: `apps/mobile/src/store/serverConfig.test.ts`

**Interfaces:**
- Consumes: `API_URL` from `../config`, `secureStoreBackend`/`StorageBackend` from `../lib/storage`.
- Produces:
  - `SERVER_STORAGE_KEY = 'catat-bbm-server'`
  - `ALLOW_SERVER_CONFIG: boolean`
  - `normalizeServerUrl(raw: string): string | null`
  - `resolveApiBaseUrl(baseUrl: string | null): string`
  - `createServerConfigStore(backend?: StorageBackend)` → zustand store with `{ baseUrl: string | null; hydrated: boolean; setBaseUrl(raw: string): void; reset(): Promise<void>; hydrate(): Promise<void> }`
  - `useServerConfigStore`
  - `getApiBaseUrl(): string`

- [ ] **Step 1: Write the failing test**

```ts
/// <reference types="bun-types" />
import { beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test';

mock.module('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}));

const memory = new Map<string, string>();
const memoryBackend = {
  getItem: async (key: string) => memory.get(key) ?? null,
  setItem: async (key: string, value: string) => {
    memory.set(key, value);
  },
  removeItem: async (key: string) => {
    memory.delete(key);
  },
};

let mod: typeof import('./serverConfig');
let defaultUrl: string;

beforeAll(async () => {
  mod = await import('./serverConfig');
  defaultUrl = (await import('../config')).API_URL.replace(/\/+$/, '');
});

beforeEach(() => memory.clear());

describe('normalizeServerUrl', () => {
  it('trims spaces and trailing slashes', () => {
    expect(mod.normalizeServerUrl('  https://abc.trycloudflare.com/  ')).toBe(
      'https://abc.trycloudflare.com',
    );
  });

  it('rejects empty, non-http and malformed values', () => {
    for (const bad of ['', '   ', 'ftp://x', 'abc', 'http://']) {
      expect(mod.normalizeServerUrl(bad)).toBeNull();
    }
  });
});

describe('server config store', () => {
  it('saves the normalized server and falls back to the default after reset', async () => {
    const store = mod.createServerConfigStore(memoryBackend);
    expect(mod.resolveApiBaseUrl(store.getState().baseUrl)).toBe(defaultUrl);

    store.getState().setBaseUrl('https://abc.trycloudflare.com/');
    expect(store.getState().baseUrl).toBe('https://abc.trycloudflare.com');
    expect(memory.get(mod.SERVER_STORAGE_KEY)).toContain('trycloudflare');

    await store.getState().reset();
    expect(store.getState().baseUrl).toBeNull();
    expect(memory.has(mod.SERVER_STORAGE_KEY)).toBe(false);
  });

  it('hydrates a saved server URL', async () => {
    memory.set(
      mod.SERVER_STORAGE_KEY,
      JSON.stringify({ state: { baseUrl: 'https://saved.trycloudflare.com' }, version: 0 }),
    );
    const store = mod.createServerConfigStore(memoryBackend);
    await store.getState().hydrate();
    expect(store.getState().baseUrl).toBe('https://saved.trycloudflare.com');
    expect(store.getState().hydrated).toBe(true);
  });

  it('throws on an invalid URL and keeps the old value', () => {
    const store = mod.createServerConfigStore(memoryBackend);
    store.getState().setBaseUrl('https://ok.trycloudflare.com');
    expect(() => store.getState().setBaseUrl('not a url')).toThrow('INVALID_SERVER_URL');
    expect(store.getState().baseUrl).toBe('https://ok.trycloudflare.com');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test src/store/serverConfig.test.ts`
Expected: FAIL, module `./serverConfig` not found.

- [ ] **Step 3: Implement `apps/mobile/src/store/serverConfig.ts`**

`normalizeServerUrl`: trim, strip trailing `/`, reject empty; `new URL(value)` in try/catch; accept only `http:`/`https:`; return the stripped value or null.
`resolveApiBaseUrl`: `(baseUrl ?? API_URL).replace(/\/+$/, '')`.
Store via `create()(persist(..., { name: SERVER_STORAGE_KEY, storage: createJSONStorage(() => backend), partialize: (s) => ({ baseUrl: s.baseUrl }), skipHydration: true }))`.
`setBaseUrl` throws `new Error('INVALID_SERVER_URL')` before any `set` when normalization fails.
`reset`: `set({ baseUrl: null })` then `await backend.removeItem(SERVER_STORAGE_KEY)`.
`hydrate`: return early when `get().hydrated`; `await store.persist.rehydrate()`; `set({ hydrated: true })`.
`getApiBaseUrl()` delegates to `resolveApiBaseUrl(useServerConfigStore.getState().baseUrl)`.
`ALLOW_SERVER_CONFIG` is `process.env.EXPO_PUBLIC_ALLOW_SERVER_CONFIG === '1'`.

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test src/store/serverConfig.test.ts`
Expected: PASS (all cases).

- [ ] **Step 5: Typecheck and commit**

Run: `bunx tsc -p tsconfig.json --noEmit`
Expected: exit 0.

```bash
git add apps/mobile/src/store/serverConfig.ts apps/mobile/src/store/serverConfig.test.ts
git commit -m "feat(mobile): runtime server URL store for trial builds"
```

---

### Task 2: Use the runtime URL in every API caller

**Files:**
- Modify: `apps/mobile/src/api/client.ts:3,51,59`
- Modify: `apps/mobile/src/sync/engine.ts:9,211`
- Modify: `apps/mobile/app/detail/[id].tsx:9,167`

**Interfaces:**
- Consumes: `getApiBaseUrl()` from Task 1.
- Produces: no new exports; all network calls read the URL at call time.

- [ ] **Step 1: Update `apiFetch`**

In `apiFetch`, before the fetch: `const baseUrl = getApiBaseUrl();`, then `fetch(`${baseUrl}${path}`, ...)` and log `baseUrl` in the failure warning. Drop the `API_URL` import.

- [ ] **Step 2: Update sync photo upload**

In `uploadPhoto`, replace `${API_URL.replace(/\/+$/, '')}` with `getApiBaseUrl()`. Drop the `API_URL` import from `engine.ts`.

- [ ] **Step 3: Update the detail screen**

Replace the `API_URL` import with `getApiBaseUrl` and use `getApiBaseUrl()` where the URL is displayed.

- [ ] **Step 4: Verify and commit**

Run: `bunx tsc -p tsconfig.json --noEmit` → exit 0.
Run: `bun test` → 100 pass (plus the new Task 1 tests), 0 fail.

```bash
git add apps/mobile/src/api/client.ts apps/mobile/src/sync/engine.ts "apps/mobile/app/detail/[id].tsx"
git commit -m "feat(mobile): resolve API URL at call time"
```

---

### Task 3: Hydrate before render and add the trial server field

**Files:**
- Modify: `apps/mobile/app/_layout.tsx:19,33-46,75-77`
- Modify: `apps/mobile/app/(auth)/login.tsx`

**Interfaces:**
- Consumes: `useServerConfigStore`, `getApiBaseUrl`, `normalizeServerUrl`, `ALLOW_SERVER_CONFIG` from Task 1.
- Produces: UI elements for automation: button `Pengaturan Server`, input `Alamat Server`, buttons `Simpan Server` and `Reset Server`.

- [ ] **Step 1: Hydrate server config in the root layout**

Add `const serverHydrated = useServerConfigStore((s) => s.hydrated);` and `const hydrateServer = useServerConfigStore((s) => s.hydrate);`, run `void hydrateServer()` in an effect, and after the fonts check add `if (!serverHydrated) return null;` so `UpdateGate`/`/config` and `/me` never run against the default URL.

- [ ] **Step 2: Add the server section to the login screen**

Only when `ALLOW_SERVER_CONFIG`:
- A `Pressable` labeled `Pengaturan Server` toggles the section and shows the active URL (`getApiBaseUrl()`).
- When open: `TextInput` labeled `Alamat Server` (`autoCapitalize="none"`, `autoCorrect={false}`, `keyboardType="url"`), initialized to the active URL.
- `Simpan Server`: if `normalizeServerUrl(value)` is null, show `Alamat server tidak valid (http:// atau https://).` and change nothing; else call `setBaseUrl`, clear the error.
- `Reset Server`: call `reset()` and put the default URL back in the field.
- Style with the existing card classes; no new design system.

- [ ] **Step 3: Typecheck and commit**

Run: `bunx tsc -p tsconfig.json --noEmit` → exit 0.
Run: `bun test` → all pass.

```bash
git add apps/mobile/app/_layout.tsx "apps/mobile/app/(auth)/login.tsx"
git commit -m "feat(mobile): trial server settings on login, hydrated before render"
```

---

### Task 4: Tunnel, trial APK, and end-to-end proof

**Files:** none (operations).

**Interfaces:**
- Consumes: the trial APK from Tasks 1-3, the API on port 3003, the web/server supervisor.
- Produces: a public tunnel URL and a verified sync from the phone without `adb reverse`.

- [ ] **Step 1: Ensure the API is running**

Run: `curl.exe -sS -m 5 http://127.0.0.1:3003/config`
Expected: JSON with `minNativeVersion`.

- [ ] **Step 2: Get cloudflared and start a quick tunnel**

```powershell
if (-not (Test-Path C:\software\cloudflared\cloudflared.exe)) {
  New-Item -ItemType Directory -Force C:\software\cloudflared | Out-Null
  Invoke-WebRequest -Uri https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe -OutFile C:\software\cloudflared\cloudflared.exe
}
```

Start `C:\software\cloudflared\cloudflared.exe tunnel --url http://localhost:3003` in the background and read the `https://<random>.trycloudflare.com` line from its log.
Verify: `curl.exe -sS -m 10 https://<random>.trycloudflare.com/config` returns the same JSON.

- [ ] **Step 3: Build the trial APK**

```powershell
$env:EXPO_PUBLIC_ALLOW_SERVER_CONFIG = "1"
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
cd apps\mobile\android
cmd.exe /c "gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a"
```

Expected: `BUILD SUCCESSFUL`.

- [ ] **Step 4: Install once over USB and enter the tunnel URL**

`adb -s J7AXGF012748A4N install -r apps\mobile\android\app\build\outputs\apk\release\app-release.apk`, launch the app, open `Pengaturan Server`, type the tunnel URL into `Alamat Server`, press `Simpan Server`.

- [ ] **Step 5: Prove it works without the USB path**

```powershell
adb -s J7AXGF012748A4N reverse --remove-all
adb -s J7AXGF012748A4N shell svc wifi disable   # pakai data seluler, jaringan berbeda
```

Wait for mobile data, create an input in the app, open Beranda. Expected: badge becomes `Tersinkron`; `adb -s J7AXGF012748A4N shell logcat -d -s ReactNativeJS` shows no `[api] fetch gagal` after the change, and the new row exists in `catatbbm_test` on the server.
If the phone has no mobile data, keep Wi-Fi but leave `adb reverse` removed; the tunnel still proves the USB path is not used, and note that the different-network check could not be done.
Restore: `adb -s J7AXGF012748A4N shell svc wifi enable` and `adb -s J7AXGF012748A4N reverse tcp:3000 tcp:3003`.

- [ ] **Step 6: Report**

Tunnel URL, APK size, sync result, and any step that could not be verified.
