# Catat BBM Mobile

Aplikasi mobile driver Catat BBM (Expo + expo-router + NativeWind v4).

## Menjalankan

```bash
bun install            # dari root monorepo
cd apps/mobile
bun run start          # atau: bun run android
```

Salin `.env.example` ke `.env` dan sesuaikan `EXPO_PUBLIC_API_URL`.
Android emulator memakai `http://10.0.2.2:3000` untuk server lokal.

## Struktur

- `app/` — route expo-router: `(tabs)` beranda/input/profil, `(auth)/login`, `detail/[id]`
- `src/config.ts` — `API_URL`
- `tailwind.config.js` + `global.css` — token desain Stitch (`docs/design/mobile/`)
