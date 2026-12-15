// Penyajian file read-only: GET /uploads/* (bearer) dan GET /public/apk/:file
// (tanpa auth, hanya .apk). Guard path ditulis sendiri; tidak memakai plugin
// static Elysia. Semua file dilayani dari uploads/ di root repo.
import { realpath, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { Elysia } from 'elysia';
import { eq } from 'drizzle-orm';
import { db } from '../db';
import { refuels, users } from '../db/schema';
import { authPlugin } from '../plugins/auth';
import { logError } from '../log';
import { isSafeRelPath, readUploadObject } from '../upload';
import { getObserverScope } from '../scope';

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
    if (!realTarget.startsWith(realRoot + sep)) return null;
    // Direktori (mis. `/uploads/refuels/<id>`) bukan file: jangan disajikan.
    return (await stat(realTarget)).isFile() ? realTarget : null;
  } catch {
    // File tidak ada (atau path tidak valid) → sama saja: tidak disajikan.
    return null;
  }
}

const jsonError = (status: number, code: string) =>
  new Response(JSON.stringify({ code }), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const notFound = () => jsonError(404, 'NOT_FOUND');

export function serveFile(
  target: string,
  types: Record<string, string> = CONTENT_TYPES,
): Response {
  return new Response(Bun.file(target), {
    headers: { 'content-type': contentTypeFor(target, types) },
  });
}

// Baca file aman lalu balas dengan content-type sesuai ekstensi.
export async function fileResponse(
  root: string,
  relPath: string,
  types: Record<string, string> = CONTENT_TYPES,
): Promise<Response> {
  const target = await resolveInside(root, relPath);
  if (!target) return notFound();
  return serveFile(target, types);
}

// Id refuel yang aman dijadikan parameter query. Drizzle tetap memparameterisasi,
// ini lapis tambahan: bentuk tak masuk akal langsung 404 tanpa menyentuh DB.
const SAFE_ID = /^[A-Za-z0-9_-]+$/;

export const uploadRoutes = new Elysia()
  .use(authPlugin)
  .get('/uploads/*', async ({ user, params }) => {
    const relPath = params['*'];
    // Bentuk path diverifikasi dulu (traversal/NUL/absolut), sebelum DB atau S3.
    if (!isSafeRelPath(relPath)) return notFound();

    // Least privilege untuk driver: hanya `refuels/<id>/<slot>` miliknya sendiri.
    // Observer: hanya refuel milik driver di cabangnya. Superadmin bebas.
    if (user.role !== 'superadmin') {
      const parts = relPath.split('/');
      if (parts.length !== 3 || parts[0] !== 'refuels' || !SAFE_ID.test(parts[1])) {
        return notFound();
      }
      try {
        const [row] = await db
          .select({ driverId: refuels.driverId, branch: users.branch })
          .from(refuels)
          .innerJoin(users, eq(refuels.driverId, users.id))
          .where(eq(refuels.id, parts[1]));
        if (!row) return notFound();
        if (user.role === 'driver' && row.driverId !== user.id) return notFound();
        if (user.role === 'observer') {
          const scope = await getObserverScope(user.id);
          if (!scope.allBranches && !scope.branches.includes(row.branch)) return notFound();
        }
      } catch (err) {
        logError('uploads', err);
        return jsonError(500, 'DB_ERROR');
      }
    }

    // SeaweedFS dulu bila dikonfigurasi; file lama di disk tetap dilayani.
    const fromBucket = await readUploadObject(relPath);
    if (fromBucket) {
      return new Response(fromBucket, {
        headers: { 'content-type': contentTypeFor(relPath) },
      });
    }

    const target = await resolveInside(UPLOADS_ROOT, relPath);
    if (!target) return notFound();
    return serveFile(target);
  });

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
