// GET /vehicles/:id/last-refuel — KM akhir pengisian terakhir, untuk mengisi KM
// awal di aplikasi mobile. Hanya untuk driver atas kendaraan miliknya yang aktif.
// PATCH /vehicles/:id — edit profil kendaraan: driver wajib kode sekali-pakai,
// superadmin langsung; setiap perubahan nyata dicatat ke audit_logs.
import { Elysia } from 'elysia';
import { and, desc, eq, isNull, ne, or } from 'drizzle-orm';
import { VehicleProfileSchema } from '@catat/shared';
import { db, type Vehicle } from '../db';
import { diffChanges, logAudit } from '../db/audit';
import { isDuplicate } from '../db/duplicates';
import { profileEditCodes, refuels, users, vehicles } from '../db/schema';
import { authPlugin } from '../plugins/auth';
import { logError } from '../log';

// Partial dari profil bersama + kode; definisi field tidak diduplikasi.
// zod bukan dependensi apps/server, jadi instance zod diambil dari skema bersama
// (plateNumber = z.string()) alih-alih menambah paket.
const VehiclePatchSchema = VehicleProfileSchema.partial().extend({
  code: VehicleProfileSchema.shape.plateNumber.optional(),
});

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
        .where(and(eq(refuels.vehicleId, vehicle.id), isNull(refuels.archivedAt)))
        .orderBy(desc(refuels.refuelAt), desc(refuels.createdAt))
        .limit(1);
      return { kmEnd: last ? last.kmEnd : null };
    } catch (err) {
      logError('vehicles', err);
      set.status = 500;
      return { code: 'DB_ERROR' };
    }
  })
  .patch('/vehicles/:id', async ({ user, params, body, set }) => {
    // Hanya driver (kendaraannya sendiri + kode) dan superadmin. Role lain,
    // termasuk observer, ditolak eksplisit.
    if (user.role !== 'driver' && user.role !== 'superadmin') {
      set.status = 403;
      return { code: 'FORBIDDEN' };
    }
    const parsed = VehiclePatchSchema.safeParse(body);
    if (!parsed.success) {
      set.status = 422;
      return { code: 'VALIDATION_ERROR' };
    }
    const { code, ...fields } = parsed.data;

    try {
      const outcome = await db.transaction(async (tx) => {
        // Kunci baris kendaraan: before-state untuk diff audit dan penugasan
        // driver tidak berubah di tengah transaksi.
        const [vehicle] = await tx
          .select()
          .from(vehicles)
          .where(eq(vehicles.id, params.id))
          .for('update');
        if (!vehicle) {
          return user.role === 'driver'
            ? { http: 403, body: { code: 'FORBIDDEN' } }
            : { http: 404, body: { code: 'NOT_FOUND' } };
        }

        // Diisi cabang driver di bawah; konsumsi kode ditunda sampai diff
        // terbukti berubah supaya PATCH tanpa perubahan tidak menghanguskan kode.
        let validCodeId: string | null = null;
        if (user.role === 'driver') {
          // Sama seperti last-refuel: bukan miliknya → 403, tanpa cek kode.
          if (vehicle.driverId !== user.id) return { http: 403, body: { code: 'FORBIDDEN' } };
          if (fields.initialKm !== undefined && fields.initialKm !== vehicle.initialKm) {
            return { http: 422, body: { code: 'FIELD_FORBIDDEN' } };
          }
          if (fields.driverId !== undefined && fields.driverId !== vehicle.driverId) {
            return { http: 422, body: { code: 'FIELD_FORBIDDEN' } };
          }
          if (!code) return { http: 422, body: { code: 'CODE_INVALID' } };

          // Kunci baris kode: dua PATCH paralel dengan kode sama antre di sini;
          // yang kedua melihat used_at sudah terisi dan gagal.
          const rows = await tx
            .select()
            .from(profileEditCodes)
            .where(
              and(
                eq(profileEditCodes.code, code),
                // Kode global (vehicle_id NULL) berlaku untuk semua kendaraan.
                or(eq(profileEditCodes.vehicleId, vehicle.id), isNull(profileEditCodes.vehicleId)),
              ),
            )
            .for('update');
          const now = new Date();
          const valid = rows.find((row) => row.usedAt === null && row.expiresAt > now);
          if (!valid) return { http: 422, body: { code: 'CODE_INVALID' } };
          validCodeId = valid.id;
        } else if (
          fields.driverId !== undefined &&
          fields.driverId !== null &&
          fields.driverId !== vehicle.driverId
        ) {
          const [driver] = await tx.select().from(users).where(eq(users.id, fields.driverId));
          if (!driver || driver.role !== 'driver') {
            return { http: 422, body: { code: 'VALIDATION_ERROR' } };
          }
          // vehicles.driverId unik: driver hanya boleh memegang satu kendaraan.
          const [taken] = await tx
            .select({ id: vehicles.id })
            .from(vehicles)
            .where(and(eq(vehicles.driverId, fields.driverId), ne(vehicles.id, vehicle.id)));
          if (taken) return { http: 422, body: { code: 'DRIVER_TAKEN' } };
        }

        // Diff hanya field yang benar-benar berubah; body tanpa perubahan nyata
        // tetap 200 tapi tidak menulis audit — dan kode tidak terkonsumsi.
        const changes = diffChanges(vehicle, fields);
        if (Object.keys(changes).length === 0) return { http: 200, body: vehicle };

        if (validCodeId) {
          await tx
            .update(profileEditCodes)
            .set({ usedAt: new Date() })
            .where(eq(profileEditCodes.id, validCodeId));
        }

        await tx.update(vehicles).set(fields).where(eq(vehicles.id, vehicle.id));
        const [updated] = await tx.select().from(vehicles).where(eq(vehicles.id, vehicle.id));
        // Executor transaksi: audit ikut commit/rollback bersama update.
        await logAudit(user.id, user.role, 'vehicle', vehicle.id, 'update', changes, tx);
        return { http: 200, body: updated };
      });

      set.status = outcome.http;
      return outcome.body;
    } catch (err) {
      // Balapan lolos pre-check: unique constraint menentukan kode.
      // Helper menelusuri err.cause (Drizzle membungkus error driver).
      if (isDuplicate(err, 'driver_id')) {
        set.status = 422;
        return { code: 'DRIVER_TAKEN' };
      }
      if (isDuplicate(err, 'plate_number')) {
        set.status = 422;
        return { code: 'PLATE_TAKEN' };
      }
      logError('vehicles', err);
      set.status = 500;
      return { code: 'DB_ERROR' };
    }
  });
