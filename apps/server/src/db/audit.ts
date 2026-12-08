// Satu baris audit_logs per perubahan. Error DB dibiarkan naik supaya rute
// pembungkus membalas 500 {code: 'DB_ERROR'} tanpa mematikan proses.
import { randomUUID } from 'node:crypto';
import type { AuditAction, Role } from '@catat/shared';
import { db, type AuditLog } from './index';
import { auditLogs } from './schema';

// Rute memanggil logAudit di dalam db.transaction dan meneruskan executor
// transaksi, supaya baris audit commit/rollback bersama perubahannya.
type Executor = Pick<typeof db, 'insert'>;

export async function logAudit(
  actorId: string,
  actorRole: Role,
  entity: string,
  entityId: string,
  action: AuditAction,
  changes: Record<string, { before: unknown; after: unknown }>,
  executor: Executor = db,
) {
  await executor.insert(auditLogs).values({
    id: randomUUID(),
    actorId,
    actorRole,
    entity: entity as AuditLog['entity'],
    entityId,
    action,
    changes,
  });
}
