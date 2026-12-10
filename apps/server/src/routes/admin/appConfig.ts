// PATCH /admin/app-config {minNativeVersion?, latestNativeVersion?, apkUrl?}
// — ubah baris tunggal id '1'; setiap field yang berubah masuk audit log.
import { Elysia, t } from 'elysia';
import { eq } from 'drizzle-orm';
import { db } from '../../db';
import { logAudit } from '../../db/audit';
import { appConfig } from '../../db/schema';
import { authPlugin, requireAdmin } from '../../plugins/auth';
import { logError } from '../../log';

export const adminAppConfigRoutes = new Elysia({ prefix: '/app-config' })
  .use(authPlugin)
  .use(requireAdmin)
  .patch(
    '/',
    async ({ user, body, set }) => {
      for (const value of [body.minNativeVersion, body.latestNativeVersion]) {
        if (value !== undefined && (!Number.isInteger(value) || value < 0)) {
          set.status = 422;
          return { code: 'VALIDATION_ERROR' };
        }
      }

      try {
        const outcome = await db.transaction(async (tx) => {
          const [row] = await tx
            .select()
            .from(appConfig)
            .where(eq(appConfig.id, '1'))
            .for('update');
          if (!row) return { http: 404, body: { code: 'NOT_FOUND' } };

          const changes: Record<string, { before: unknown; after: unknown }> = {};
          const updates: {
            minNativeVersion?: number;
            latestNativeVersion?: number;
            apkUrl?: string;
          } = {};
          if (body.minNativeVersion !== undefined && body.minNativeVersion !== row.minNativeVersion) {
            updates.minNativeVersion = body.minNativeVersion;
            changes.minNativeVersion = { before: row.minNativeVersion, after: body.minNativeVersion };
          }
          if (
            body.latestNativeVersion !== undefined &&
            body.latestNativeVersion !== row.latestNativeVersion
          ) {
            updates.latestNativeVersion = body.latestNativeVersion;
            changes.latestNativeVersion = {
              before: row.latestNativeVersion,
              after: body.latestNativeVersion,
            };
          }
          if (body.apkUrl !== undefined && body.apkUrl !== row.apkUrl) {
            updates.apkUrl = body.apkUrl;
            changes.apkUrl = { before: row.apkUrl, after: body.apkUrl };
          }
          if (Object.keys(updates).length === 0) return { http: 200, body: row };

          await tx.update(appConfig).set(updates).where(eq(appConfig.id, '1'));
          const [updated] = await tx.select().from(appConfig).where(eq(appConfig.id, '1'));
          await logAudit(user.id, user.role, 'app_config', '1', 'update', changes, tx);
          return { http: 200, body: updated };
        });
        set.status = outcome.http;
        return outcome.body;
      } catch (err) {
        logError('admin/app-config', err);
        set.status = 500;
        return { code: 'DB_ERROR' };
      }
    },
    {
      body: t.Object({
        minNativeVersion: t.Optional(t.Number()),
        latestNativeVersion: t.Optional(t.Number()),
        apkUrl: t.Optional(t.String()),
      }),
    },
  );
