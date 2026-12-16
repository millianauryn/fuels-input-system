// Retensi foto server: file foto yang waktu pengisiannya lebih dari 2 tahun
// dihapus dari object storage/disk. Baris transaksi tetap ada; path fotonya
// dikosongkan dan penghapusan dicatat di audit log. Salinan lokal di HP
// driver tidak disentuh.
import { and, asc, eq, isNotNull, lt, or } from 'drizzle-orm';
import { db } from './db';
import { logAudit } from './db/audit';
import { refuels, users } from './db/schema';
import { logError } from './log';
import { deleteUpload } from './upload';

export const PHOTO_RETENTION_YEARS = 2;
const BATCH_LIMIT = 500;
const MAX_BATCHES = 20;

export type PhotoCleanupResult = {
  scannedRefuels: number;
  deletedPhotos: number;
  updatedRefuels: number;
};

const retentionCutoff = (now: Date): Date => {
  const cutoff = new Date(now);
  cutoff.setFullYear(cutoff.getFullYear() - PHOTO_RETENTION_YEARS);
  return cutoff;
};

export async function cleanupExpiredPhotos(now: Date = new Date()): Promise<PhotoCleanupResult> {
  const result: PhotoCleanupResult = { scannedRefuels: 0, deletedPhotos: 0, updatedRefuels: 0 };
  const cutoff = retentionCutoff(now);

  const [admin] = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.role, 'superadmin'))
    .orderBy(asc(users.createdAt))
    .limit(1);

  for (let batch = 0; batch < MAX_BATCHES; batch++) {
    const rows = await db
      .select()
      .from(refuels)
      .where(
        and(
          lt(refuels.refuelAt, cutoff),
          or(
            isNotNull(refuels.photoStart),
            isNotNull(refuels.photoEnd),
            isNotNull(refuels.photoReceipt),
          ),
        ),
      )
      .orderBy(asc(refuels.refuelAt))
      .limit(BATCH_LIMIT);
    if (rows.length === 0) break;

    let progressed = false;
    for (const row of rows) {
      result.scannedRefuels++;
      const cleared: Partial<Record<'photoStart' | 'photoEnd' | 'photoReceipt', string | null>> = {};
      const slots = [
        ['photoStart', row.photoStart],
        ['photoEnd', row.photoEnd],
        ['photoReceipt', row.photoReceipt],
      ] as const;
      for (const [column, path] of slots) {
        if (!path) continue;
        try {
          await deleteUpload(path);
          cleared[column] = null;
          result.deletedPhotos++;
        } catch (err) {
          // Path gagal dihapus tetap disimpan: dijalankan ulang batch berikutnya.
          logError('photo-retention', err);
        }
      }
      if (Object.keys(cleared).length === 0) continue;

      const changes: Record<string, { before: unknown; after: unknown }> = {};
      for (const [column] of slots) {
        if (column in cleared) changes[column] = { before: row[column], after: null };
      }
      await db.transaction(async (tx) => {
        await tx.update(refuels).set(cleared).where(eq(refuels.id, row.id));
        if (admin) {
          await logAudit(admin.id, admin.role, 'refuel', row.id, 'delete', changes, tx);
        }
      });
      result.updatedRefuels++;
      progressed = true;
    }
    if (!progressed) break;
  }
  return result;
}

/** Jalankan sekali setelah startup lalu tiap 24 jam. Timer tidak menahan proses. */
export function startPhotoRetentionScheduler(): () => void {
  const run = () => {
    void cleanupExpiredPhotos().catch((err) => logError('photo-retention', err));
  };
  const initial = setTimeout(run, 60_000);
  initial.unref?.();
  const timer = setInterval(run, 24 * 60 * 60 * 1000);
  timer.unref?.();
  return () => {
    clearTimeout(initial);
    clearInterval(timer);
  };
}
