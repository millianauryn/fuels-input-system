#!/usr/bin/env node
// Rilis OTA protocol version 0 untuk server Catat BBM (lihat docs Task 14).
// Jalankan setelah `expo export --platform android`. Salin `uploads/ota` (di repo server) ke server,
// atau set UPLOADS_DIR langsung ke `uploads/` server kalau script dijalankan di server.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const MOBILE = path.resolve(process.argv[2] ?? 'apps/mobile'); // kalau dijalankan dari repo root; atau `node scripts/release-ota.mjs` di apps/mobile
const APP_DIR = fs.existsSync(path.join(MOBILE, 'app.json')) ? MOBILE : '.';
const DIST = path.join(APP_DIR, 'dist');
const OUT_DIR = process.env.UPLOADS_DIR ?? path.resolve(APP_DIR, '../../uploads/ota');
const SERVER_URL = (process.env.SERVER_URL ?? process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');

const meta = JSON.parse(fs.readFileSync(path.join(DIST, 'metadata.json'), 'utf8')).fileMetadata.android;
const runtimeVersion = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'app.json'), 'utf8')).expo.version;

function contentType(ext) {
  const map = { js: 'application/javascript', hbc: 'application/javascript', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ttf: 'font/ttf', otf: 'font/otf', json: 'application/json', xml: 'application/xml', svg: 'image/svg+xml' };
  return map[ext] || 'application/octet-stream';
}

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.cpSync(path.join(DIST, '_expo'), path.join(OUT_DIR, '_expo'), { recursive: true });
if (fs.existsSync(path.join(DIST, 'assets'))) fs.cpSync(path.join(DIST, 'assets'), path.join(OUT_DIR, 'assets'), { recursive: true });

const launchRel = meta.bundle.replace(/\\/g, '/');
const assets = meta.assets.map((a) => {
  const p = a.path.replace(/\\/g, '/');
  return {
    key: path.basename(p, `.${a.ext}`),
    contentType: contentType(a.ext),
    url: `${SERVER_URL}/ota/assets/${p}`,
    fileExtension: `.${a.ext}`,
  };
});

const manifest = {
  id: randomUUID(),
  createdAt: new Date().toISOString(),
  runtimeVersion,
  launchAsset: { key: 'index', contentType: 'application/javascript', url: `${SERVER_URL}/ota/assets/${launchRel}` },
  assets,
  metadata: {},
};

fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`OTA release -> ${OUT_DIR}`);
console.log(`  id=${manifest.id} runtimeVersion=${runtimeVersion} assets=${assets.length}`);
console.log(`  launchAsset=${manifest.launchAsset.url}`);
