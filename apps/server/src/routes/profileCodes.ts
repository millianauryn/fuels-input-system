// POST /profile-codes/validate — cek kode edit profil sebelum form dibuka.
// Kode TIDAK dikonsumsi di sini: used_at diisi hanya saat PATCH kendaraan sukses.
import { Elysia } from 'elysia';
import { and, eq, isNull, or } from 'drizzle-orm';
import { db } from '../db';
import { profileEditCodes, vehicles } from '../db/schema';
import { authPlugin } from '../plugins/auth';
import { logError } from '../log';
import { hitRateLimit } from '../rateLimit';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Batas percobaan kode edit profil per (driver + kendaraan): 5 per 15 menit — anti kode brute force.
const CODE_LIMIT = 5;
const CODE_WINDOW_MS = 15 * 60 * 1000;

const isValidateBody = (body: unknown): body is { code: string; vehicleId: string } => {
  const b = body as { code?: unknown; vehicleId?: unknown } | null;
  return (
    !!b &&
    typeof b.code === 'string' &&
    b.code.length > 0 &&
    typeof b.vehicleId === 'string' &&
    UUID_RE.test(b.vehicleId)
  );
};

export const profileCodeRoutes = new Elysia()
  .use(authPlugin)
  .post('/profile-codes/validate', async ({ user, body, set }) => {
    // Kode edit profil hanya untuk driver; superadmin mengedit langsung.
    if (user.role !== 'driver') {
      set.status = 403;
      return { code: 'FORBIDDEN' };
    }
    if (!isValidateBody(body)) {
      set.status = 422;
      return { code: 'VALIDATION_ERROR' };
    }
    if (!hitRateLimit(`profile-code:${user.id}:${body.vehicleId}`, CODE_LIMIT, CODE_WINDOW_MS)) {
      set.status = 429;
      return { code: 'RATE_LIMITED' };
    }

    try {
      // Kendaraan yang tidak ada / bukan miliknya dibalas 403: sama dengan
      // PATCH, tanpa membocorkan keberadaan id kendaraan.
      const [vehicle] = await db.select().from(vehicles).where(eq(vehicles.id, body.vehicleId));
      if (!vehicle || vehicle.driverId !== user.id) {
        set.status = 403;
        return { code: 'FORBIDDEN' };
      }

      const rows = await db
        .select()
        .from(profileEditCodes)
        .where(
          and(
            eq(profileEditCodes.code, body.code),
            // Kode global (vehicle_id NULL) berlaku untuk semua kendaraan.
            or(eq(profileEditCodes.vehicleId, vehicle.id), isNull(profileEditCodes.vehicleId)),
          ),
        );
      const now = new Date();
      // Salah / kedaluwarsa / sudah dipakai semua dibalas sama, tanpa alasan.
      if (!rows.some((row) => row.usedAt === null && row.expiresAt > now)) {
        set.status = 422;
        return { code: 'CODE_INVALID' };
      }
      return { ok: true };
    } catch (err) {
      logError('profile-codes', err);
      set.status = 500;
      return { code: 'DB_ERROR' };
    }
  });
