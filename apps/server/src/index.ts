// Aplikasi Elysia: mount semua rute. Rute tugas berikutnya ditambahkan di sini.
import { cors } from '@elysiajs/cors';
import { Elysia } from 'elysia';
import { adminRoutes } from './routes/admin';
import { authRoutes } from './routes/auth';
import { configRoutes } from './routes/config';
import { meRoutes } from './routes/me';
import { profileCodeRoutes } from './routes/profileCodes';
import { refuelRoutes } from './routes/refuels';
import { publicApkRoutes, uploadRoutes } from './routes/uploads';
import { vehicleRoutes } from './routes/vehicles';
import { logError } from './log';
import { startPhotoRetentionScheduler } from './photoRetention';
import { indexResponse, serveWebFile, webDistRoot, wantsSpaDocument } from './webStatic';

const webOrigins = (process.env.WEB_ORIGINS ?? 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

export const app = new Elysia({ serve: { maxRequestBodySize: 10 * 1024 * 1024 } })
  // CORS untuk web admin/dashboard; mobile tidak memakai origin browser.
  // Origin production di-set lewat WEB_ORIGINS (pisah koma). Authorization = JWT bearer.
  .use(
    cors({
      origin: webOrigins,
      credentials: false,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    }),
  )
  // authRoutes dipasang lebih dulu: POST /auth/login punya kontrak sendiri
  // (body rusak → 401 WRONG_CREDENTIALS) dan Elysia hanya menerapkan onError
  // pada rute yang didaftarkan setelahnya, dengan handler global berjalan
  // lebih dulu. Urutan ini menjaga handler lokal tetap menang.
  .use(authRoutes)
  // Fallback global untuk rute lainnya: VALIDATION/PARSE → 422, route tidak
  // dikenal → 404, sisanya → 500 tanpa membocorkan detail error.
  .onError(({ code, error, set }) => {
    if (code === 'VALIDATION' || code === 'PARSE') {
      set.status = 422;
      return { code: 'VALIDATION_ERROR' };
    }
    if (code === 'NOT_FOUND') {
      set.status = 404;
      return { code: 'NOT_FOUND' };
    }
    // Semua error lain (INTERNAL_SERVER_ERROR, UNKNOWN, kode HTTP, …):
    // 500 generik tanpa membocorkan detail.
    logError('server', error);
    set.status = 500;
    return { code: 'INTERNAL_ERROR' };
  })
  .use(meRoutes)
  .use(refuelRoutes)
  .use(profileCodeRoutes)
  .use(vehicleRoutes)
  .use(configRoutes)
  .use(uploadRoutes)
  .use(publicApkRoutes)
  .use(adminRoutes);

// Deploy ringan tanpa nginx: bila WEB_DIST di-set, navigasi dokumen browser
// (Accept text/html) disajikan shell SPA, sementara fetch API dan berkas aset
// tetap memakai rute di atas. Tanpa WEB_DIST, server murni API.
const webDist = webDistRoot(process.env.WEB_DIST);
if (webDist) {
  app.onRequest(async ({ request }) => {
    const pathname = new URL(request.url).pathname;
    if (wantsSpaDocument(request.method, request.headers.get('accept') ?? '', pathname)) {
      return (await indexResponse(webDist)) ?? undefined;
    }
  });
  app.get('/*', async ({ path }) => serveWebFile(webDist, path));
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 3000);
  app.listen(port);
  startPhotoRetentionScheduler();
  console.log(`server jalan di http://localhost:${port}`);
}
