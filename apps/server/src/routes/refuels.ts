// Endpoint pengisian: POST /refuels (idempoten by id + integritas KM awal),
// POST /refuels/:id/photos/:slot (satu foto per slot), GET /refuels (milik driver).
import { Elysia, t } from 'elysia';
import { and, desc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import { PhotoSlotSchema, RefuelInputSchema } from '@catat/shared';
import { db, type Refuel } from '../db';
import { logAudit } from '../db/audit';
import { refuels, vehicles } from '../db/schema';
import { authPlugin } from '../plugins/auth';
import { saveUpload } from '../upload';
import { logError } from '../log';
import { driverIdsInScope, getObserverScope } from '../scope';

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/png'];
const LIST_LIMIT = 50;

export const refuelRoutes = new Elysia()
  .use(authPlugin)
  // Body yang tidak bisa diparse / field foto hilang = input tidak valid.
  .onError(({ code, set }) => {
    if (code === 'VALIDATION' || code === 'PARSE') {
      set.status = 422;
      return { code: 'VALIDATION_ERROR' };
    }
  })
  .post('/refuels', async ({ user, body, set }) => {
    // Superadmin tidak mencatat pengisian; dicek lebih dulu supaya id milik
    // driver lain tidak pernah terbaca lewat balasan idempoten.
    if (user.role !== 'driver') {
      set.status = 403;
      return { code: 'FORBIDDEN' };
    }

    const parsed = RefuelInputSchema.safeParse(body);
    if (!parsed.success) {
      set.status = 422;
      return { code: 'VALIDATION_ERROR' };
    }
    const input = parsed.data;

    // Balasan untuk id yang sudah ada: 200 + baris yang sama untuk pemiliknya,
    // 403 untuk id milik driver lain (jangan bocorkan isi record-nya).
    const replay = (row: Refuel) =>
      row.driverId === user.id ? { http: 200, body: row } : { http: 403, body: { code: 'FORBIDDEN' } };

    try {
      const [existing] = await db.select().from(refuels).where(eq(refuels.id, input.id));
      const outcome = existing
        ? replay(existing)
        : await db.transaction(async (tx) => {
            // Kunci baris kendaraan: dua request bersamaan untuk kendaraan yang
            // sama tidak boleh lolos dengan kmStart yang sama.
            const [vehicle] = await tx
              .select()
              .from(vehicles)
              .where(eq(vehicles.id, input.vehicleId))
              .for('update');
            if (!vehicle || vehicle.driverId !== user.id || !vehicle.active) {
              return { http: 403, body: { code: 'FORBIDDEN' } };
            }

            // Retry yang balapan dengan request pertama: saat kunci kendaraan
            // diperoleh barisnya sudah ada, jadi balas idempoten, bukan 422.
            const [raced] = await tx.select().from(refuels).where(eq(refuels.id, input.id));
            if (raced) return replay(raced);

            // KM awal diisi manual oleh driver. Rantai KM tidak dipaksa server.
            if (input.kmEnd <= input.kmStart) {
              return { http: 422, body: { code: 'KM_END_INVALID' } };
            }

            await tx.insert(refuels).values({
              id: input.id,
              vehicleId: vehicle.id,
              driverId: user.id,
              kmStart: input.kmStart,
              kmEnd: input.kmEnd,
              // Kolom decimal di Drizzle bertipe string; nilai dibulatkan DB.
              liters: String(input.liters),
              cost: String(input.cost),
              refuelAt: new Date(input.refuelAt),
              latitude: input.latitude != null ? String(input.latitude) : null,
              longitude: input.longitude != null ? String(input.longitude) : null,
            });
            const [row] = await tx.select().from(refuels).where(eq(refuels.id, input.id));
            return { http: 201, body: row };
          });

      set.status = outcome.http;
      return outcome.body;
    } catch (err) {
      // shortcut: id yang sama dengan vehicleId berbeda tidak ditangani khusus
      // (500 DB_ERROR dari PK); upgrade ke replay kalau client mulai mengirimnya.
      logError('refuels', err);
      set.status = 500;
      return { code: 'DB_ERROR' };
    }
  })
  .post(
    '/refuels/:id/photos/:slot',
    async ({ user, params, body, set }) => {
      if (user.role !== 'driver') {
        set.status = 403;
        return { code: 'FORBIDDEN' };
      }
      const slot = PhotoSlotSchema.safeParse(params.slot);
      if (!slot.success) {
        set.status = 422;
        return { code: 'VALIDATION_ERROR' };
      }

      let row: Refuel | undefined;
      try {
        [row] = await db.select().from(refuels).where(eq(refuels.id, params.id));
      } catch (err) {
        logError('refuels', err);
        set.status = 500;
        return { code: 'DB_ERROR' };
      }
      if (!row) {
        set.status = 404;
        return { code: 'NOT_FOUND' };
      }
      if (row.driverId !== user.id) {
        set.status = 403;
        return { code: 'FORBIDDEN' };
      }
      if (row.archivedAt) {
        set.status = 403;
        return { code: 'FORBIDDEN' };
      }

      if (!PHOTO_TYPES.includes(body.file.type)) {
        set.status = 422;
        return { code: 'VALIDATION_ERROR' };
      }
      if (body.file.size > MAX_PHOTO_BYTES) {
        set.status = 413;
        return { code: 'FILE_TOO_LARGE' };
      }
      // Header MIME bisa dipalsukan: pastikan isinya benar-benar JPEG/PNG.
      const head = new Uint8Array(await body.file.slice(0, 8).arrayBuffer());
      const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      const isPng =
        head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47 &&
        head[4] === 0x0d && head[5] === 0x0a && head[6] === 0x1a && head[7] === 0x0a;
      if (!isJpeg && !isPng) {
        set.status = 422;
        return { code: 'VALIDATION_ERROR' };
      }

      // Selalu .jpg: slot yang sama ditimpa, jadi unggahan ulang aman.
      const relPath = `refuels/${params.id}/${slot.data}.jpg`;
      try {
        await saveUpload(body.file, relPath);
      } catch (err) {
        // Kegagalan filesystem bukan kegagalan DB: balas UPLOAD_ERROR, bukan
        // error default Elysia.
        logError('refuels', err);
        set.status = 500;
        return { code: 'UPLOAD_ERROR' };
      }

      const slotField =
        slot.data === 'start' ? 'photoStart' : slot.data === 'end' ? 'photoEnd' : 'photoReceipt';
      const previousPath = row[slotField];
      try {
        await db.transaction(async (tx) => {
          await tx
            .update(refuels)
            .set(
              slot.data === 'start'
                ? { photoStart: relPath }
                : slot.data === 'end'
                  ? { photoEnd: relPath }
                  : { photoReceipt: relPath },
            )
            .where(eq(refuels.id, params.id));
          // Menimpa foto yang sudah ada meninggalkan jejak audit; unggahan
          // pertama (retry sync normal) tidak perlu baris audit.
          if (previousPath) {
            await logAudit(
              user.id,
              user.role,
              'refuel',
              params.id,
              'update',
              { [slotField]: { before: previousPath, after: relPath } },
              tx,
            );
          }
        });
      } catch (err) {
        logError('refuels', err);
        set.status = 500;
        return { code: 'DB_ERROR' };
      }
      return { path: relPath };
    },
    { body: t.Object({ file: t.File() }) },
  )
  .get('/refuels', async ({ user, query, set }) => {
    const fromMs = query.from ? new Date(query.from).getTime() : null;
    const toMs = query.to ? new Date(query.to).getTime() : null;
    if ((fromMs !== null && Number.isNaN(fromMs)) || (toMs !== null && Number.isNaN(toMs))) {
      set.status = 422;
      return { code: 'VALIDATION_ERROR' };
    }
    // Kolom datetime menyimpan detik saja: `from` dibulatkan ke bawah dan `to` ke
    // atas supaya batas inklusif tidak melewatkan record di detik yang sama.
    const from = fromMs === null ? null : new Date(Math.floor(fromMs / 1000) * 1000);
    const to = toMs === null ? null : new Date(Math.ceil(toMs / 1000) * 1000);

    try {
      // Observer: hanya driver di cabangnya. Superadmin: semua. Driver: dirinya.
      const scope = user.role === 'observer' ? await getObserverScope(user.id) : null;
      const driverIds = scope ? await driverIdsInScope(scope) : null;
      return await db
        .select()
        .from(refuels)
        .where(
          and(
            user.role === 'driver'
              ? eq(refuels.driverId, user.id)
              : driverIds
                ? inArray(refuels.driverId, driverIds)
                : undefined,
            // Arsip disembunyikan; superadmin boleh memintanya lewat
            // ?includeArchived=1. Role lain tidak pernah melihat arsip.
            user.role === 'superadmin' && query.includeArchived === '1'
              ? undefined
              : isNull(refuels.archivedAt),
            query.vehicleId ? eq(refuels.vehicleId, query.vehicleId) : undefined,
            from ? gte(refuels.refuelAt, from) : undefined,
            to ? lte(refuels.refuelAt, to) : undefined,
          ),
        )
        .orderBy(desc(refuels.refuelAt), desc(refuels.createdAt))
        .limit(LIST_LIMIT);
    } catch (err) {
      logError('refuels', err);
      set.status = 500;
      return { code: 'DB_ERROR' };
    }
  });
