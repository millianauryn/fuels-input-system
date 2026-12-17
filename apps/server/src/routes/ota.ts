// OTA self-hosted, protokol Expo Updates: manifest JSON di
// uploads/ota/manifest.json + aset statis di uploads/ota/.
// URL launchAsset/assets di manifest sudah final saat rilis (ditulis oleh
// langkah rilis di Task 14); server tidak menulis ulang apa pun.
// v0 (JSON biasa) tetap dilayani; klien SDK 54 meminta v1 (multipart).
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Elysia } from 'elysia';
import { OTA_CONTENT_TYPES, UPLOADS_ROOT, fileResponse } from './uploads';
import { logError } from '../log';

const OTA_ROOT = resolve(UPLOADS_ROOT, 'ota');
const MANIFEST = resolve(OTA_ROOT, 'manifest.json');

// 204 = "tidak ada update"; klien expo-updates memakainya apa adanya.
// no-store: 204 lama tidak boleh ter-cache saat manifest belum ada.
const noContent = () =>
  new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });

// Protocol v1: multipart/mixed berisi part manifest lalu extensions.
// Code signing tidak dipakai (app tidak dikonfigurasi dengan public key).
function multipartResponse(text: string): Response {
  const boundary = `expo-${randomUUID()}`;
  const body =
    `--${boundary}\r\n` +
    'content-disposition: form-data; name="manifest"\r\n' +
    'content-type: application/expo+json\r\n\r\n' +
    `${text}\r\n` +
    `--${boundary}\r\n` +
    'content-disposition: form-data; name="extensions"\r\n' +
    'content-type: application/json\r\n\r\n' +
    '{}\r\n' +
    `--${boundary}--\r\n`;
  return new Response(body, {
    headers: {
      'content-type': `multipart/mixed; boundary=${boundary}`,
      'expo-protocol-version': '1',
      'expo-sfv-version': '0',
      'cache-control': 'no-store',
    },
  });
}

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
  // expo-app-version, expo-app-id, expo-device-id, …) diterima dan diabaikan.
  const requested = headers['expo-runtime-version'];
  if (requested && manifest.runtimeVersion !== requested) return noContent();

  if (headers['expo-protocol-version'] === '1') return multipartResponse(text);
  return new Response(text, {
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

export const otaRoutes = new Elysia()
  .get('/ota/manifest', async ({ headers }) => manifestResponse(headers))
  .get('/ota', async ({ headers }) => manifestResponse(headers))
  .get('/ota/assets/*', ({ params }) =>
    fileResponse(OTA_ROOT, params['*'], OTA_CONTENT_TYPES),
  );
