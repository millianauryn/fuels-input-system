// Gerbang pembaruan native: server mengirim nomor build minimum (Android
// versionCode), bukan string semver. Murni supaya bisa diuji tanpa modul native.

export type AppConfig = {
  minNativeVersion: number;
  latestNativeVersion: number;
  apkUrl: string;
};

/** Blocking hanya saat build terpasang lebih lama dari minimum server. */
export function needsForcedUpdate(currentVersion: number, cfg: AppConfig): boolean {
  return currentVersion < cfg.minNativeVersion;
}

type ExpoConfigLike =
  | {
      android?: { versionCode?: unknown } | null;
      version?: unknown;
    }
  | null
  | undefined;

/**
 * Nomor build native: `android.versionCode`, fallback angka depan `version`,
 * lalu 1 (Expo Go / konfigurasi kosong tidak boleh memblokir).
 */
export function nativeVersionOf(cfg: ExpoConfigLike): number {
  const versionCode = cfg?.android?.versionCode;
  if (typeof versionCode === 'number' && Number.isFinite(versionCode) && versionCode > 0) {
    return versionCode;
  }
  const version = cfg?.version;
  const parsed = typeof version === 'string' ? parseInt(version, 10) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}
