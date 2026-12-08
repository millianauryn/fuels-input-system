// Penyajian file read-only: GET /uploads/* (bearer) dan GET /public/apk/:file
// (tanpa auth, hanya .apk). Guard path ditulis sendiri; tidak memakai plugin
// static Elysia. Semua file dilayani dari uploads/ di root repo.
import { realpath } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { Elysia } from 'elysia';
import { authPlugin } from '../plugins/auth';

// File routes live one level deeper than src/upload.ts: routes/ → src/ → server/ → apps/ → repo root.
export const UPLOADS_ROOT = resolve(import.meta.dir, '../../../../uploads');

// Content-Type per ekstensi untuk /uploads dan /public/apk. Ekstensi lain →
// octet-stream.
const CONTENT_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.apk': 'application/vnd.android.package-archive',
  '.json': 'application/json',
};

// OTA menambah bundle JS/Hermes dan font. Expo mengekspor bundle Hermes sebagai
// .hbc; klien mengeksekusinya langsung sehingga dikirim sebagai JavaScript.
export const OTA_CONTENT_TYPES: Record<string, string> = {
  ...CONTENT_TYPES,
  '.js': 'application/javascript',
  '.hbc': 'application/javascript',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};

export const contentTypeFor = (
  path: string,
  types: Record<string, string> = CONTENT_TYPES,
): string => types[extname(path).toLowerCase()] ?? 'application/octet-stream';

// Path absolut file yang terbukti ada dan berada di dalam root, atau null.
// Symlink ikut dicek lewat realpath: link yang menunjuk keluar root ditolak.
export async function resolveInside(root: string, relPath: string): Promise<string | null> {
  if (!relPath || relPath.includes('\0')) return null;
  const target = resolve(root, relPath);
  if (!target.startsWith(root + sep)) return null;
  try {
    const [realRoot, realTarget] = await Promise.all([realpath(root), realpath(target)]);
    return realTarget.startsWith(realRoot + sep) ? realTarget : null;
  } catch {
    // File tidak ada (atau path tidak valid) → sama saja: tidak disajikan.
    return null;
  }
}

const notFound = () =>
  new Response(JSON.stringify({ code: 'NOT_FOUND' }), {
    status: 404,
    headers: { 'content-type': 'application/json' },
  });

// Baca file aman lalu balas dengan content-type sesuai ekstensi.
export async function fileResponse(
  root: string,
  relPath: string,
  types: Record<string, string> = CONTENT_TYPES,
): Promise<Response> {
  const target = await resolveInside(root, relPath);
  if (!target) return notFound();
  return new Response(Bun.file(target), {
    headers: { 'content-type': contentTypeFor(target, types) },
  });
}

export const uploadRoutes = new Elysia()
  .use(authPlugin)
  .get('/uploads/*', ({ params }) => fileResponse(UPLOADS_ROOT, params['*']));

// Dipisah dari uploadRoutes supaya bebas dari derive auth: pengemudi
// mengunduh APK lewat browser, tanpa bearer token.
export const publicApkRoutes = new Elysia().get('/public/apk/:file', ({ params }) => {
  const file = params.file;
  // Basename saja: hanya .apk, tanpa pemisah path / `..` / NUL.
  if (
    !file.toLowerCase().endsWith('.apk') ||
    file.includes('/') ||
    file.includes('\\') ||
    file.includes('..') ||
    file.includes('\0')
  ) {
    return notFound();
  }
  return fileResponse(resolve(UPLOADS_ROOT, 'apk'), file);
});
