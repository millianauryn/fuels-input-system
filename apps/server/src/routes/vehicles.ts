// GET /vehicles/:id/last-refuel — KM akhir pengisian terakhir, untuk mengisi KM
// awal di aplikasi mobile. Hanya untuk driver atas kendaraan miliknya yang aktif.
import { Elysia } from 'elysia';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db';
import { refuels, vehicles } from '../db/schema';
import { authPlugin } from '../plugins/auth';

export const vehicleRoutes = new Elysia()
  .use(authPlugin)
  .get('/vehicles/:id/last-refuel', async ({ user, params, set }) => {
    if (user.role !== 'driver') {
      set.status = 403;
      return { code: 'FORBIDDEN' };
    }
    try {
      // Kendaraan yang tidak ada / bukan miliknya / nonaktif dibalas 403: sama
      // dengan POST /refuels, tanpa membocorkan keberadaan id kendaraan.
      const [vehicle] = await db.select().from(vehicles).where(eq(vehicles.id, params.id));
      if (!vehicle || vehicle.driverId !== user.id || !vehicle.active) {
        set.status = 403;
        return { code: 'FORBIDDEN' };
      }
      const [last] = await db
        .select({ kmEnd: refuels.kmEnd })
        .from(refuels)
        .where(eq(refuels.vehicleId, vehicle.id))
        .orderBy(desc(refuels.refuelAt), desc(refuels.createdAt))
        .limit(1);
      return { kmEnd: last ? last.kmEnd : null };
    } catch (err) {
      console.error('[vehicles] gagal memuat pengisian terakhir', err);
      set.status = 500;
      return { code: 'DB_ERROR' };
    }
  });
