// app.json tetap jadi konfigurasi statis; di sini hanya nilai yang butuh env
// build-time. OTA self-hosted dilayani server sendiri di {EXPO_PUBLIC_API_URL}/ota.
import appJson from './app.json';

const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000').replace(/\/+$/, '');

export default {
  ...appJson.expo,
  // OTA hanya boleh masuk ke build dengan versi aplikasi yang sama.
  runtimeVersion: { policy: 'appVersion' },
  updates: { url: `${API_URL}/ota` },
};
