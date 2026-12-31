// Penyajian build web statis bila WEB_DIST di-set (deploy ringan tanpa nginx).
// Tanpa WEB_DIST, server tetap API-only seperti sebelumnya.
//
// Karena API dan web satu origin, dipisah lewat header Accept:
// - navigasi browser (Accept: text/html) → shell index.html (React Router),
// - fetch/XHR/mobile dan berkas (punya ekstensi) → rute API/berkas biasa.
import { resolve } from 'node:path';
import { resolveInside, serveFile } from './routes/uploads';

// Content-type untuk aset build Vite (di luar tipe uploads/APK yang sudah ada).
const WEB_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
  '.map': 'application/json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

const jsonNotFound = () =>
  new Response(JSON.stringify({ code: 'NOT_FOUND' }), {
    status: 404,
    headers: { 'content-type': 'application/json' },
  });

export function webDistRoot(env: string | undefined): string | null {
  if (!env) return null;
  const trimmed = env.trim();
  return trimmed ? resolve(trimmed) : null;
}

/**
 * Navigasi dokumen browser (GET + Accept text/html, path tanpa ekstensi berkas)
 * → sajikan shell SPA. Fetch API memakai Accept lain, jadi tetap kena rute API.
 */
export function wantsSpaDocument(method: string, accept: string, pathname: string): boolean {
  if (method !== 'GET') return false;
  if (!accept.includes('text/html')) return false;
  const lastSegment = pathname.split('/').filter(Boolean).pop() ?? '';
  return !lastSegment.includes('.');
}

/** Shell index.html (no-cache), atau null bila dist tidak punya index.html. */
export async function indexResponse(root: string): Promise<Response | null> {
  const index = await resolveInside(root, 'index.html');
  if (!index) return null;
  const response = serveFile(index, WEB_TYPES);
  response.headers.set('cache-control', 'no-cache');
  return response;
}

/**
 * Untuk rute wildcard: sajikan bila berkasnya ada, kalau tidak JSON 404
 * (path API yang tidak ada tidak pernah dijawab index.html).
 */
export async function serveWebFile(root: string, pathname: string): Promise<Response> {
  const rel = pathname.replace(/^\/+/, '');
  const target = rel ? await resolveInside(root, rel) : null;
  if (!target) return jsonNotFound();
  const response = serveFile(target, WEB_TYPES);
  if (target.endsWith('index.html')) response.headers.set('cache-control', 'no-cache');
  else if (rel.startsWith('assets/')) {
    response.headers.set('cache-control', 'public, max-age=31536000, immutable');
  }
  return response;
}
