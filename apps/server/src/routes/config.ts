// GET /config (tanpa auth) — konfigurasi publik untuk gate update & unduhan APK.
import { Elysia } from 'elysia';
import { eq } from 'drizzle-orm';
import { db } from '../db';
import { appConfig } from '../db/schema';
import { logError } from '../log';

export const configRoutes = new Elysia().get('/config', async ({ set }) => {
  try {
    const [row] = await db.select().from(appConfig).where(eq(appConfig.id, '1'));
    // Baris hilang (DB belum di-seed): nilai aman, mobil fail-open.
    if (!row) return { minNativeVersion: 0, latestNativeVersion: 0, apkUrl: '' };
    return {
      minNativeVersion: row.minNativeVersion,
      latestNativeVersion: row.latestNativeVersion,
      apkUrl: row.apkUrl,
    };
  } catch (err) {
    // Kontrak: kegagalan koneksi DB → 500 DB_ERROR, proses tetap hidup.
    logError('config', err);
    set.status = 500;
    return { code: 'DB_ERROR' };
  }
});
