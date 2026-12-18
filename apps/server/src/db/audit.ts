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

export type AuditChanges = Record<string, { before: unknown; after: unknown }>;

/**
 * Diff generik field yang benar-benar berubah untuk audit_logs: lewati
 * `undefined` (tidak dikirim) dan nilai yang sama dengan before-state.
 * Dua Date dibandingkan nilainya, bukan identitas objek.
 */
export function diffChanges<T extends object>(before: T, fields: object): AuditChanges {
  const beforeRow = before as Record<string, unknown>;
  const changes: AuditChanges = {};
  for (const [field, value] of Object.entries(fields as Record<string, unknown>)) {
    if (value === undefined) continue;
    const prev = beforeRow[field];
    const equal =
      prev instanceof Date && value instanceof Date
        ? prev.getTime() === value.getTime()
        : prev === value;
    if (!equal) changes[field] = { before: prev, after: value };
  }
  return changes;
}
