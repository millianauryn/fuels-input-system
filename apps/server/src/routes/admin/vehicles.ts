// Endpoint admin kendaraan: list (dengan nama driver), buat, dan patch.
// Tidak ada hard delete (ruling): nonaktifkan = PATCH {active:false}.
// `driverId` unik (satu driver satu kendaraan) dan `plateNumber` unik.
import { Elysia } from 'elysia';
import { randomUUID } from 'node:crypto';
import { and, eq, inArray, ne } from 'drizzle-orm';
import { VehicleProfileSchema } from '@catat/shared';
import { db, type Vehicle } from '../../db';
import { isDuplicate } from '../../db/duplicates';
import { logAudit } from '../../db/audit';
import { users, vehicles } from '../../db/schema';
import { authPlugin, requireAdmin, requireDashboard } from '../../plugins/auth';
import { logError } from '../../log';
import { getObserverScope } from '../../scope';

const duplicateResponse = (err: unknown) => {
  if (isDuplicate(err, 'driver_id')) return { code: 'DRIVER_TAKEN' };
  if (isDuplicate(err, 'plate_number')) return { code: 'PLATE_TAKEN' };
  return null;
};

export const adminVehicleRoutes = new Elysia({ prefix: '/vehicles' })
  .use(authPlugin)
  .use(requireDashboard)
  .get('/', async ({ user, set }) => {
    try {
      // Observer hanya melihat kendaraan yang driver-nya di cabangnya.
      const scope = user.role === 'observer' ? await getObserverScope(user.id) : null;
      const branches = scope && !scope.allBranches ? scope.branches : null;
      return await db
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
          driverName: users.name,
          active: vehicles.active,
          createdAt: vehicles.createdAt,
        })
        .from(vehicles)
        .leftJoin(users, eq(vehicles.driverId, users.id))
        .where(branches ? inArray(users.branch, branches) : undefined);
    } catch (err) {
      logError('admin/vehicles', err);
      set.status = 500;
      return { code: 'DB_ERROR' };
    }
  })
  // Semua rute setelah ini hanya superadmin.
  .use(requireAdmin)
  .post('/', async ({ user, body, set }) => {
    const parsed = VehicleProfileSchema.safeParse(body);
    if (!parsed.success) {
      set.status = 422;
      return { code: 'VALIDATION_ERROR' };
    }
    const input = parsed.data;

    try {
      const outcome = await db.transaction(async (tx) => {
        if (input.driverId) {
          const [driver] = await tx.select().from(users).where(eq(users.id, input.driverId));
          if (!driver || driver.role !== 'driver') {
            return { http: 422, body: { code: 'DRIVER_INVALID' } };
          }
          const [taken] = await tx
            .select({ id: vehicles.id })
            .from(vehicles)
            .where(eq(vehicles.driverId, input.driverId));
          if (taken) return { http: 422, body: { code: 'DRIVER_TAKEN' } };
        }
        const [plate] = await tx
          .select({ id: vehicles.id })
          .from(vehicles)
          .where(eq(vehicles.plateNumber, input.plateNumber));
        if (plate) return { http: 422, body: { code: 'PLATE_TAKEN' } };

        const id = randomUUID();
        await tx.insert(vehicles).values({ ...input, id, active: true });
        const changes: Record<string, { before: unknown; after: unknown }> = {};
        for (const [field, value] of Object.entries({ ...input, active: true })) {
          changes[field] = { before: null, after: value };
        }
        await logAudit(user.id, user.role, 'vehicle', id, 'create', changes, tx);
        const [row] = await tx.select().from(vehicles).where(eq(vehicles.id, id));
        return { http: 201, body: row };
      });
      set.status = outcome.http;
      return outcome.body;
    } catch (err) {
      const dup = duplicateResponse(err);
      if (dup) {
        set.status = 422;
        return dup;
      }
      logError('admin/vehicles', err);
      set.status = 500;
      return { code: 'DB_ERROR' };
    }
  })
  .patch('/:id', async ({ user, params, body, set }) => {
    const parsed = VehicleProfileSchema.partial().safeParse(body);
    if (!parsed.success) {
      set.status = 422;
      return { code: 'VALIDATION_ERROR' };
    }
    // `active` bukan bagian VehicleProfile; dicek manual (zod tidak diekspor).
    const active = (body as { active?: unknown } | null | undefined)?.active;
    if (active !== undefined && typeof active !== 'boolean') {
      set.status = 422;
      return { code: 'VALIDATION_ERROR' };
    }
    const fields: Partial<Vehicle> & { active?: boolean } = {
      ...parsed.data,
      ...(active === undefined ? {} : { active }),
    };

    try {
      const outcome = await db.transaction(async (tx) => {
        const [vehicle] = await tx
          .select()
          .from(vehicles)
          .where(eq(vehicles.id, params.id))
          .for('update');
        if (!vehicle) return { http: 404, body: { code: 'NOT_FOUND' } };

        if (
          fields.driverId !== undefined &&
          fields.driverId !== null &&
          fields.driverId !== vehicle.driverId
        ) {
          const [driver] = await tx.select().from(users).where(eq(users.id, fields.driverId));
          if (!driver || driver.role !== 'driver') {
            return { http: 422, body: { code: 'DRIVER_INVALID' } };
          }
          const [taken] = await tx
            .select({ id: vehicles.id })
            .from(vehicles)
            .where(and(eq(vehicles.driverId, fields.driverId), ne(vehicles.id, vehicle.id)));
          if (taken) return { http: 422, body: { code: 'DRIVER_TAKEN' } };
        }
        if (fields.plateNumber !== undefined && fields.plateNumber !== vehicle.plateNumber) {
          const [taken] = await tx
            .select({ id: vehicles.id })
            .from(vehicles)
            .where(
              and(eq(vehicles.plateNumber, fields.plateNumber), ne(vehicles.id, vehicle.id)),
            );
          if (taken) return { http: 422, body: { code: 'PLATE_TAKEN' } };
        }

        const changes: Record<string, { before: unknown; after: unknown }> = {};
        for (const [field, value] of Object.entries(fields)) {
          if (value === undefined) continue;
          const before = vehicle[field as keyof Vehicle];
          if (before !== value) changes[field] = { before, after: value };
        }
        if (Object.keys(changes).length === 0) return { http: 200, body: vehicle };

        await tx.update(vehicles).set(fields).where(eq(vehicles.id, vehicle.id));
        const [updated] = await tx.select().from(vehicles).where(eq(vehicles.id, vehicle.id));
        await logAudit(user.id, user.role, 'vehicle', vehicle.id, 'update', changes, tx);
        return { http: 200, body: updated };
      });
      set.status = outcome.http;
      return outcome.body;
    } catch (err) {
      const dup = duplicateResponse(err);
      if (dup) {
        set.status = 422;
        return dup;
      }
      logError('admin/vehicles', err);
      set.status = 500;
      return { code: 'DB_ERROR' };
    }
  });
