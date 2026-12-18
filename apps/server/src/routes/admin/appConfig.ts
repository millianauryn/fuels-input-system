// PATCH /admin/app-config {minNativeVersion?, latestNativeVersion?, apkUrl?}
// — ubah baris tunggal id '1'; setiap field yang berubah masuk audit log.
import { Elysia, t } from 'elysia';
import { eq } from 'drizzle-orm';
import { AppConfigSchema } from '@catat/shared';
import { db } from '../../db';
import { diffChanges, logAudit } from '../../db/audit';
import { appConfig } from '../../db/schema';
import { authPlugin, requireAdmin } from '../../plugins/auth';
import { logError } from '../../log';

export const adminAppConfigRoutes = new Elysia({ prefix: '/app-config' })
  .use(authPlugin)
  .use(requireAdmin)
  .patch(
    '/',
    async ({ user, body, set }) => {
      try {
        const outcome = await db.transaction(async (tx) => {
          const [row] = await tx
            .select()
            .from(appConfig)
            .where(eq(appConfig.id, '1'))
            .for('update');
          if (!row) return { http: 404, body: { code: 'NOT_FOUND' } };

          // Validasi hasil gabungan (bukan field satu per satu): min<=latest dan
          // apkUrl kosong/URL http(s) <=255 char, supaya satu PATCH tidak dapat
          // mengunci gate update semua driver.
          const merged = {
            minNativeVersion: body.minNativeVersion ?? row.minNativeVersion,
            latestNativeVersion: body.latestNativeVersion ?? row.latestNativeVersion,
            apkUrl: body.apkUrl ?? row.apkUrl,
          };
          if (!AppConfigSchema.safeParse(merged).success) {
            return { http: 422, body: { code: 'VALIDATION_ERROR' } };
          }

          const changes = diffChanges(row, body);
          const updates: {
            minNativeVersion?: number;
            latestNativeVersion?: number;
            apkUrl?: string;
          } = {};
          if (changes.minNativeVersion) updates.minNativeVersion = merged.minNativeVersion;
          if (changes.latestNativeVersion) updates.latestNativeVersion = merged.latestNativeVersion;
          if (changes.apkUrl) updates.apkUrl = merged.apkUrl;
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
