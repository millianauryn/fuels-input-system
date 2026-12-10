// GET /admin/audit-logs — riwayat audit terbaru dulu, filter opsional
// entity/action/from/to dan limit (default 50, maksimal 500).
import { Elysia, t } from 'elysia';
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import type { AuditAction } from '@catat/shared';
import { db, type AuditLog } from '../../db';
import { auditLogs, users } from '../../db/schema';
import { authPlugin, requireAdmin } from '../../plugins/auth';
import { logError } from '../../log';

const parseDate = (value: string | undefined) => {
  if (value === undefined || value === '') return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

export const adminAuditLogRoutes = new Elysia({ prefix: '/audit-logs' })
  .use(authPlugin)
  .use(requireAdmin)
  .get(
    '/',
    async ({ query, set }) => {
      let limit = 50;
      if (query.limit !== undefined) {
        const parsed = Number(query.limit);
        if (!Number.isInteger(parsed) || parsed < 1) {
          set.status = 422;
          return { code: 'VALIDATION_ERROR' };
        }
        limit = Math.min(parsed, 500);
      }
      const from = parseDate(query.from);
      const to = parseDate(query.to);
      if (from === null || to === null) {
        set.status = 422;
        return { code: 'VALIDATION_ERROR' };
      }

      try {
        return await db
          .select({
            id: auditLogs.id,
            actorId: auditLogs.actorId,
            actorRole: auditLogs.actorRole,
            entity: auditLogs.entity,
            entityId: auditLogs.entityId,
            action: auditLogs.action,
            changes: auditLogs.changes,
            createdAt: auditLogs.createdAt,
            actorName: users.name,
          })
          .from(auditLogs)
          .leftJoin(users, eq(auditLogs.actorId, users.id))
          .where(
            and(
              query.entity ? eq(auditLogs.entity, query.entity as AuditLog['entity']) : undefined,
              query.action ? eq(auditLogs.action, query.action as AuditAction) : undefined,
              from ? gte(auditLogs.createdAt, from) : undefined,
              to ? lte(auditLogs.createdAt, to) : undefined,
            ),
          )
          .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
          .limit(limit);
      } catch (err) {
        logError('admin/audit-logs', err);
        set.status = 500;
        return { code: 'DB_ERROR' };
      }
    },
    {
      query: t.Object({
        entity: t.Optional(t.String()),
        action: t.Optional(t.String()),
        from: t.Optional(t.String()),
        to: t.Optional(t.String()),
        limit: t.Optional(t.String()),
      }),
    },
  );
