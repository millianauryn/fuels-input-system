// GET /me — profil user + kendaraan yang ditugaskan (superadmin: null).
import { Elysia } from 'elysia';
import { and, eq } from 'drizzle-orm';
import { db } from '../db';
import { users, vehicles } from '../db/schema';
import { authPlugin } from '../plugins/auth';
import { logError } from '../log';

export const meRoutes = new Elysia()
  .use(authPlugin)
  .get('/me', async ({ user, status }) => {
    try {
      const [row] = await db
        .select({ id: users.id, name: users.name, username: users.username, role: users.role })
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

      return { user: row, vehicle: vehicle ?? null };
    } catch (err) {
      logError('me', err);
      return status(500, { code: 'DB_ERROR' });
    }
  });
