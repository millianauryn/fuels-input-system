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

/** Update opsional untuk versi native lebih baru (tanpa harus `minNativeVersion`). */
export function needsNativeUpdate(currentVersion: number, cfg: AppConfig): boolean {
  return currentVersion < cfg.latestNativeVersion;
}

type ExpoConfigLike =
  | {
      android?: { versionCode?: unknown } | null;
      version?: unknown;
    }
  | null
  | undefined;

type PlatformLike = { android?: { versionCode?: unknown } | null } | null | undefined;

const usableVersionCode = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

/**
 * Nomor build native: `android.versionCode`, fallback angka depan `version`,
 * lalu 1 (Expo Go / konfigurasi kosong tidak boleh memblokir).
 */
export function nativeVersionOf(cfg: ExpoConfigLike): number {
  const versionCode = cfg?.android?.versionCode;
  if (usableVersionCode(versionCode)) return versionCode;
  const version = cfg?.version;
  const parsed = typeof version === 'string' ? parseInt(version, 10) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

/**
 * Nomor build terpasang dengan urutan sumber: manifest native
 * (`Constants.platform.android.versionCode`, tidak berubah oleh OTA) →
 * `expoConfig.android.versionCode` → angka depan `version` → 1.
 */
export function versionFromSources(sources: {
  platform?: PlatformLike;
  expoConfig?: ExpoConfigLike;
}): number {
  const nativeCode = sources.platform?.android?.versionCode;
  if (usableVersionCode(nativeCode)) return nativeCode;
  return nativeVersionOf(sources.expoConfig);
}
