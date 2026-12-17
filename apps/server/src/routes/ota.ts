// OTA self-hosted, protokol Expo Updates versi 0: satu manifest JSON di
// uploads/ota/manifest.json + aset statis di uploads/ota/.
// URL launchAsset/assets di manifest sudah final saat rilis (ditulis oleh
// langkah rilis di Task 14); server tidak menulis ulang apa pun.
// shortcut: protocol version 1 multipart + signing, upgrade if OTA di-host dengan EAS/produksi.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Elysia } from 'elysia';
import { OTA_CONTENT_TYPES, UPLOADS_ROOT, fileResponse } from './uploads';
import { logError } from '../log';

const OTA_ROOT = resolve(UPLOADS_ROOT, 'ota');
const MANIFEST = resolve(OTA_ROOT, 'manifest.json');

// 204 = "tidak ada update"; klien expo-updates memakainya apa adanya.
const noContent = () => new Response(null, { status: 204 });

// Satu handler untuk dua path: expo-updates meminta URL yang dikonfigurasi
// (/ota), dokumentasi server memakai /ota/manifest.
async function manifestResponse(headers: Record<string, string | undefined>) {
  let text: string;
  try {
    text = await readFile(MANIFEST, 'utf8');
  } catch {
    // Belum ada rilis OTA.
    return noContent();
  }

  let manifest: { runtimeVersion?: unknown };
  try {
    manifest = JSON.parse(text);
  } catch (err) {
    // Manifest rusak bukan error server: klien cukup tidak melihat update.
    logError('ota', err);
    return noContent();
  }

  // Satu channel saja: header lain (expo-platform, expo-channel-name,
  // expo-app-version, expo-app-id, expo-device-id, expo-protocol-version, …)
  // diterima dan diabaikan. Permintaan protocol v1 tetap dibalas manifest
  // JSON v0 ini; klien v1 harus jatuh ke jalur v0 (limitasi terdokumentasi).
  const requested = headers['expo-runtime-version'];
  if (requested && manifest.runtimeVersion !== requested) return noContent();

  return new Response(text, { headers: { 'content-type': 'application/json' } });
}

export const otaRoutes = new Elysia()
  .get('/ota/manifest', async ({ headers }) => manifestResponse(headers))
  .get('/ota', async ({ headers }) => manifestResponse(headers))
  .get('/ota/assets/*', ({ params }) =>
    fileResponse(OTA_ROOT, params['*'], OTA_CONTENT_TYPES),
  );
