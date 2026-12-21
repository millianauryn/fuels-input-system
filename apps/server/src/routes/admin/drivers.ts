// Endpoint admin untuk membuat akun driver + kendaraannya sekaligus.
// Keduanya ditulis dalam satu transaksi: tidak ada driver tanpa mobil.
import { Elysia, t } from 'elysia';
import { randomUUID } from 'node:crypto';
import { hash } from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { VehicleProfileSchema } from '@catat/shared';
import { db } from '../../db';
import { isDuplicate } from '../../db/duplicates';
import { logAudit } from '../../db/audit';
import { users, vehicles } from '../../db/schema';
import { authPlugin, requireAdmin } from '../../plugins/auth';
import { logError } from '../../log';

const publicUser = {
  id: users.id,
  name: users.name,
  username: users.username,
  role: users.role,
  active: users.active,
  createdAt: users.createdAt,
};

export const adminDriverRoutes = new Elysia({ prefix: '/drivers' })
  .use(authPlugin)
  .use(requireAdmin)
  .post(
    '/',
    async ({ user, body, set }) => {
      const name = body.name.trim();
      const username = body.username.trim();
      const branch = body.branch?.trim() ?? '';
      const area = body.area?.trim() ?? '';
      if (!name || !username || !body.password || body.password.length < 6) {
        set.status = 422;
        return { code: 'VALIDATION_ERROR' };
      }

      // Schema vehicle butuh driverId; isi dengan UUID sementara hanya untuk
      // validasi bentuk. Nilai asli dipakai setelah user dibuat di transaksi.
      const parsedVehicle = VehicleProfileSchema.safeParse({
        ...body.vehicle,
        driverId: randomUUID(),
      });
      if (!parsedVehicle.success) {
        set.status = 422;
        return { code: 'VALIDATION_ERROR' };
      }

      try {
        const outcome = await db.transaction(async (tx) => {
          const [existing] = await tx
            .select({ id: users.id })
            .from(users)
            .where(eq(users.username, username));
          if (existing) return { http: 422, body: { code: 'USERNAME_TAKEN' } };

          const [plate] = await tx
            .select({ id: vehicles.id })
            .from(vehicles)
            .where(eq(vehicles.plateNumber, parsedVehicle.data.plateNumber));
          if (plate) return { http: 422, body: { code: 'PLATE_TAKEN' } };

          const passwordHash = await hash(body.password, 10);
          const userId = randomUUID();
          await tx.insert(users).values({
            id: userId,
            role: 'driver',
            name,
            username,
            passwordHash,
            branch,
            area,
            active: true,
          });
          await logAudit(
            user.id,
            user.role,
            'user',
            userId,
            'create',
            {
              name: { before: null, after: name },
              username: { before: null, after: username },
              role: { before: null, after: 'driver' },
              branch: { before: null, after: branch },
              area: { before: null, after: area },
              active: { before: null, after: true },
              password_changed: { before: null, after: true },
            },
            tx,
          );

          const vehicleId = randomUUID();
          const vehicleValues = { ...parsedVehicle.data, driverId: userId, id: vehicleId, active: true };
          await tx.insert(vehicles).values(vehicleValues);
          const changes: Record<string, { before: unknown; after: unknown }> = {};
          for (const [field, value] of Object.entries(vehicleValues)) {
            changes[field] = { before: null, after: value };
          }
          await logAudit(user.id, user.role, 'vehicle', vehicleId, 'create', changes, tx);

          const [createdUser] = await tx.select(publicUser).from(users).where(eq(users.id, userId));
          const [createdVehicle] = await tx
            .select()
            .from(vehicles)
            .where(eq(vehicles.id, vehicleId));
          return { http: 201, body: { user: createdUser, vehicle: createdVehicle } };
        });

        set.status = outcome.http;
        return outcome.body;
      } catch (err) {
        if (isDuplicate(err, 'username')) {
          set.status = 422;
          return { code: 'USERNAME_TAKEN' };
        }
        if (isDuplicate(err, 'plate_number')) {
          set.status = 422;
          return { code: 'PLATE_TAKEN' };
        }
        logError('admin/drivers', err);
        set.status = 500;
        return { code: 'DB_ERROR' };
      }
    },
    {
      body: t.Object({
        name: t.String(),
        username: t.String(),
        password: t.String(),
        branch: t.Optional(t.String()),
        area: t.Optional(t.String()),
        vehicle: t.Object({
          plateNumber: t.String(),
          brand: t.String(),
          year: t.Number(),
          chassisNumber: t.String(),
          vehicleType: t.String(),
          transmission: t.String(),
          notes: t.String(),
          initialKm: t.Number(),
        }),
      }),
    },
  );
