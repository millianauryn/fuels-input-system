// app.json tetap jadi konfigurasi statis; di sini hanya nilai yang butuh env
// build-time. Update JS memakai EAS Update (URL tetap, bukan tunnel).
import appJson from './app.json';

const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
// Project EAS pemilik update JS. Channel (production) dan branch diatur di
// layanan EAS; request header-nya ditulis di bawah untuk build lokal.
const EAS_PROJECT_ID = '069f30ea-b24f-453c-b011-44bbeef23b6a';

export default {
  ...appJson.expo,
  // OTA hanya boleh masuk ke build dengan versi aplikasi yang sama.
  runtimeVersion: { policy: 'appVersion' },
  updates: {
    url: `https://u.expo.dev/${EAS_PROJECT_ID}`,
    // Build lokal tidak diisi channel oleh EAS; samakan dengan branch production.
    requestHeaders: { 'expo-channel-name': 'production' },
  },
  extra: {
    ...(appJson.expo.extra ?? {}),
    eas: { projectId: EAS_PROJECT_ID },
  },
};
