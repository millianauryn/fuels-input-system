// PATCH /admin/refuels/:id/status {status} — flag manual "Perlu Cek".
// PATCH /admin/refuels/:id {kmStart,kmEnd,liters,cost,refuelAt} — koreksi angka
// dan tanggal oleh superadmin; driver, kendaraan, foto, lokasi tidak diubah.
// Hanya perubahan yang diaudit (action 'flag' / 'update'), bukan pembuatan record.
import { Elysia, t } from 'elysia';
import { eq } from 'drizzle-orm';
import { db } from '../../db';
import { logAudit } from '../../db/audit';
import { refuels } from '../../db/schema';
import { authPlugin, requireAdmin } from '../../plugins/auth';
import { logError } from '../../log';

const STATUSES = ['normal', 'perlu_cek'] as const;
type Status = (typeof STATUSES)[number];
const isStatus = (value: string): value is Status => STATUSES.includes(value as Status);

export const adminRefuelRoutes = new Elysia({ prefix: '/refuels' })
  .use(authPlugin)
  .use(requireAdmin)
  .patch(
    '/:id/status',
    async ({ user, params, body, set }) => {
      if (!isStatus(body.status)) {
        set.status = 422;
        return { code: 'VALIDATION_ERROR' };
      }
      const status = body.status;

      try {
        const outcome = await db.transaction(async (tx) => {
          const [row] = await tx
            .select()
            .from(refuels)
            .where(eq(refuels.id, params.id))
            .for('update');
          if (!row) return { http: 404, body: { code: 'NOT_FOUND' } };
          if (row.status === status) return { http: 200, body: row };

          await tx.update(refuels).set({ status }).where(eq(refuels.id, row.id));
          const [updated] = await tx.select().from(refuels).where(eq(refuels.id, row.id));
          await logAudit(
            user.id,
            user.role,
            'refuel',
            row.id,
            'flag',
            { status: { before: row.status, after: status } },
            tx,
          );
          return { http: 200, body: updated };
        });
        set.status = outcome.http;
        return outcome.body;
      } catch (err) {
        logError('admin/refuels', err);
        set.status = 500;
        return { code: 'DB_ERROR' };
      }
    },
    { body: t.Object({ status: t.String() }) },
  )
  .patch(
    '/:id/archive',
    async ({ user, params, body, set }) => {
      try {
        const outcome = await db.transaction(async (tx) => {
          const [row] = await tx
            .select()
            .from(refuels)
            .where(eq(refuels.id, params.id))
            .for('update');
          if (!row) return { http: 404, body: { code: 'NOT_FOUND' } };

          const next = body.archived ? new Date() : null;
          if (body.archived === (row.archivedAt !== null)) {
            return { http: 200, body: row };
          }

          await tx.update(refuels).set({ archivedAt: next }).where(eq(refuels.id, row.id));
          const [updated] = await tx.select().from(refuels).where(eq(refuels.id, row.id));
          await logAudit(
            user.id,
            user.role,
            'refuel',
            row.id,
            'update',
            { archived_at: { before: row.archivedAt, after: next } },
            tx,
          );
          return { http: 200, body: updated };
        });
        set.status = outcome.http;
        return outcome.body;
      } catch (err) {
        logError('admin/refuels', err);
        set.status = 500;
        return { code: 'DB_ERROR' };
      }
    },
    { body: t.Object({ archived: t.Boolean() }) },
  )
  .patch(
    '/:id',
    async ({ user, params, body, set }) => {
      const entries = Object.entries(body).filter(([, value]) => value !== undefined);
      if (entries.length === 0) {
        set.status = 422;
        return { code: 'VALIDATION_ERROR' };
      }

      try {
        const outcome = await db.transaction(async (tx) => {
          const [row] = await tx
            .select()
            .from(refuels)
            .where(eq(refuels.id, params.id))
            .for('update');
          if (!row) return { http: 404, body: { code: 'NOT_FOUND' } };

          const kmStart = body.kmStart ?? row.kmStart;
          const kmEnd = body.kmEnd ?? row.kmEnd;
          const liters = body.liters ?? Number(row.liters);
          const cost = body.cost ?? Number(row.cost);
          const refuelAt = body.refuelAt !== undefined ? new Date(body.refuelAt) : row.refuelAt;

          // Validasi hasil gabungan, bukan field satu per satu: km akhir harus
          // tetap di atas km awal setelah koreksi.
          if (
            !Number.isInteger(kmStart) ||
            kmStart < 0 ||
            !Number.isInteger(kmEnd) ||
            kmEnd <= kmStart ||
            !Number.isFinite(liters) ||
            liters <= 0 ||
            !Number.isInteger(cost) ||
            cost < 0 ||
            Number.isNaN(refuelAt.getTime())
          ) {
            return { http: 422, body: { code: 'VALIDATION_ERROR' } };
          }

          const changes: Record<string, { before: unknown; after: unknown }> = {};
          const updates: {
            kmStart?: number;
            kmEnd?: number;
            liters?: string;
            cost?: string;
            refuelAt?: Date;
          } = {};
          if (kmStart !== row.kmStart) {
            updates.kmStart = kmStart;
            changes.kmStart = { before: row.kmStart, after: kmStart };
          }
          if (kmEnd !== row.kmEnd) {
            updates.kmEnd = kmEnd;
            changes.kmEnd = { before: row.kmEnd, after: kmEnd };
          }
          if (liters !== Number(row.liters)) {
            updates.liters = String(liters);
            changes.liters = { before: Number(row.liters), after: liters };
          }
          if (cost !== Number(row.cost)) {
            updates.cost = String(cost);
            changes.cost = { before: Number(row.cost), after: cost };
          }
          if (refuelAt.getTime() !== row.refuelAt.getTime()) {
            updates.refuelAt = refuelAt;
            changes.refuelAt = { before: row.refuelAt, after: refuelAt };
          }

          if (Object.keys(updates).length === 0) return { http: 200, body: row };

          await tx.update(refuels).set(updates).where(eq(refuels.id, row.id));
          const [updated] = await tx.select().from(refuels).where(eq(refuels.id, row.id));
          await logAudit(user.id, user.role, 'refuel', row.id, 'update', changes, tx);
          return { http: 200, body: updated };
        });
        set.status = outcome.http;
        return outcome.body;
      } catch (err) {
        logError('admin/refuels', err);
        set.status = 500;
        return { code: 'DB_ERROR' };
      }
    },
    {
      body: t.Object({
        kmStart: t.Optional(t.Number()),
        kmEnd: t.Optional(t.Number()),
        liters: t.Optional(t.Number()),
        cost: t.Optional(t.Number()),
        refuelAt: t.Optional(t.String()),
      }),
    },
  );
