// Satu baris audit_logs per perubahan. Error DB dibiarkan naik supaya rute
// pembungkus membalas 500 {code: 'DB_ERROR'} tanpa mematikan proses.
import { randomUUID } from 'node:crypto';
import type { AuditAction, Role } from '@catat/shared';
import { db, type AuditLog } from './index';
import { auditLogs } from './schema';

export async function logAudit(
  actorId: string,
  actorRole: Role,
  entity: string,
  entityId: string,
  action: AuditAction,
  changes: Record<string, { before: unknown; after: unknown }>,
) {
  await db.insert(auditLogs).values({
    id: randomUUID(),
    actorId,
    actorRole,
    entity: entity as AuditLog['entity'],
    entityId,
    action,
    changes,
  });
}
