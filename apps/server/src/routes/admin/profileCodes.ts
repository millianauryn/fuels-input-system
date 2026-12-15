// POST /admin/profile-codes {vehicleId} — terbitkan kode edit profil 6 digit
// berlaku 15 menit. Kode tidak pernah masuk audit log.
import { Elysia, t } from 'elysia';
import { randomInt, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../../db';
import { logAudit } from '../../db/audit';
import { profileEditCodes, vehicles } from '../../db/schema';
import { authPlugin, requireAdmin } from '../../plugins/auth';
import { logError } from '../../log';

const CODE_TTL_MS = 15 * 60_000;

export const adminProfileCodeRoutes = new Elysia({ prefix: '/profile-codes' })
  .use(authPlugin)
  .use(requireAdmin)
  .post(
    '/',
    async ({ user, body, set }) => {
      try {
        const outcome = await db.transaction(async (tx) => {
          // vehicleId opsional: tanpa vehicleId = satu kode global untuk semua driver.
          const vehicle = body.vehicleId
            ? (
                await tx
                  .select({ id: vehicles.id })
                  .from(vehicles)
                  .where(eq(vehicles.id, body.vehicleId))
              )[0]
            : undefined;
          if (body.vehicleId && !vehicle) return { http: 404, body: { code: 'NOT_FOUND' } };

          const code = String(randomInt(100000, 999999));
          await tx.insert(profileEditCodes).values({
            id: randomUUID(),
            vehicleId: vehicle?.id ?? null,
            code,
            issuedBy: user.id,
            expiresAt: new Date(Date.now() + CODE_TTL_MS),
          });
          // shortcut: kode lama yang belum dipakai dibiarkan; banyak kode aktif
          // per kendaraan sah. Batalkan kode lama kalau kebijakan berubah.
          if (vehicle) {
            await logAudit(user.id, user.role, 'vehicle', vehicle.id, 'unlock_profile', {}, tx);
          } else {
            await logAudit(user.id, user.role, 'user', user.id, 'unlock_profile', { global: { before: null, after: true } }, tx);
          }
          return { http: 200, body: { code } };
        });
        set.status = outcome.http;
        return outcome.body;
      } catch (err) {
        logError('admin/profile-codes', err);
        set.status = 500;
        return { code: 'DB_ERROR' };
      }
    },
    { body: t.Object({ vehicleId: t.Optional(t.String()) }) },
  );
