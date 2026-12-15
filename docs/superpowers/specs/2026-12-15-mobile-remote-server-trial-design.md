# Mobile remote server trial (no USB, different network)

Date: 2026-12-15
Status: approved (short design)

## Intent

Let a driver reach the API server running on the dev PC without a USB cable and
without being on the same network, for a trial. Production will later use a
public HTTPS deployment.

## Approaches

1. **LAN IP** (`http://192.168.x.x:3003`). Needs the same network. Rejected.
2. **Public VPS + domain.** The right production answer, not available yet.
3. **Tunnel + runtime server URL** (chosen). A public HTTPS tunnel exposes the
   PC's API, and the app reads the server address from local storage instead of
   a build-time constant.

## Decisions

- Tunnel: `cloudflared` quick tunnel to `http://localhost:3003`. The PC must
  stay on. Tailscale Funnel is the fallback (Tailscale is installed).
- The server URL is stored in SecureStore and used by `apiFetch`, the sync
  engine photo upload, and the detail screen.
- The server field is visible only when the build sets
  `EXPO_PUBLIC_ALLOW_SERVER_CONFIG=1`; production builds hide it.
- No server changes. Offline-first behavior is unchanged.
- One APK works with any tunnel URL, so a new tunnel does not need a rebuild.
- Server config is hydrated before the app renders, so no API call runs with a
  stale/default URL.

## Non-goals

- Production domain/VPS setup.
- VPN on every driver phone.
- Letting drivers change the server in production.

## Known limits

- Quick-tunnel URLs change on every `cloudflared` restart; the URL is re-entered
  in the app.
- OTA update URL stays build-time (`app.config.ts`); this trial is about the API.
- The driver's phone keeps its local SQLite data; an edited server record shows
  on the phone only after a re-sync.
