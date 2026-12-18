// GET /me — profil user + kendaraan yang ditugaskan (superadmin: null).
// POST /me/password — ganti kata sandi sendiri (wajib kata sandi lama).
import { Elysia, t } from 'elysia';
import { and, eq, sql } from 'drizzle-orm';
import { compare, hash } from 'bcryptjs';
import { db } from '../db';
import { users, vehicles } from '../db/schema';
import { authPlugin } from '../plugins/auth';
import { logError } from '../log';
import { getObserverScope } from '../scope';
import { hitRateLimit } from '../rateLimit';

export const meRoutes = new Elysia()
  .use(authPlugin)
  .get('/me', async ({ user, status }) => {
    try {
      const [row] = await db
        .select({
          id: users.id,
          name: users.name,
          username: users.username,
          role: users.role,
          branch: users.branch,
          area: users.area,
        })
        .from(users)
        .where(eq(users.id, user.id));
      if (!row) return status(401, { code: 'UNAUTHORIZED' });

      const [vehicle] =
        row.role === 'driver'
          ? await db
              .select({
                id: vehicles.id,
                plateNumber: vehicles.plateNumber,
                brand: vehicles.brand,
                year: vehicles.year,
                chassisNumber: vehicles.chassisNumber,
                vehicleType: vehicles.vehicleType,
                transmission: vehicles.transmission,
                notes: vehicles.notes,
                initialKm: vehicles.initialKm,
                driverId: vehicles.driverId,
              })
              .from(vehicles)
              .where(and(eq(vehicles.driverId, row.id), eq(vehicles.active, true)))
          : [];

      // Scope cabang ikut dikirim supaya web bisa membatasi filter; hanya
      // relevan untuk observer.
      const scope =
        row.role === 'observer'
          ? await getObserverScope(row.id)
          : { allBranches: false, branches: [] };

      return { user: { ...row, ...scope }, vehicle: vehicle ?? null };
    } catch (err) {
      logError('me', err);
      return status(500, { code: 'DB_ERROR' });
    }
  })
  .post(
    '/me/password',
    async ({ body, user, status }) => {
      if (!body.newPassword || body.newPassword.length < 6) {
        return status(422, { code: 'VALIDATION_ERROR' });
      }
      // Token curian tidak boleh menebak password lama tanpa batas.
      if (!hitRateLimit(`change-password:${user.id}`, 5, 15 * 60 * 1000)) {
        return status(429, { code: 'RATE_LIMITED' });
      }
      try {
        const [row] = await db
          .select({ passwordHash: users.passwordHash })
          .from(users)
          .where(eq(users.id, user.id));
        if (!row || !(await compare(body.currentPassword, row.passwordHash))) {
          return status(401, { code: 'WRONG_PASSWORD' });
        }
        await db
          .update(users)
          .set({ passwordHash: await hash(body.newPassword, 10), tokenVersion: sql`${users.tokenVersion} + 1` })
          .where(eq(users.id, user.id));
        return { ok: true };
      } catch (err) {
        logError('me', err);
        return status(500, { code: 'DB_ERROR' });
      }
    },
    { body: t.Object({ currentPassword: t.String(), newPassword: t.String() }) },
  );
