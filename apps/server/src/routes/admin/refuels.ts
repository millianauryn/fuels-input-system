// PATCH /admin/refuels/:id/status {status} — flag manual "Perlu Cek".
// Hanya perubahan status yang diaudit (action 'flag'), bukan pembuatan record.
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
  );
