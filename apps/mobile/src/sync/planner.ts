// Planner sinkronisasi murni (tanpa SQLite/native module) supaya bisa diuji di bun.
import type { PhotoSlot } from '@catat/shared';

export type SyncStatus = 'pending' | 'synced' | 'failed';
export type PhotoStatus = 'pending' | 'done';

export type LocalRefuel = {
  id: string;
  refuelAt: string;
  createdAt: string;
  syncStatus: SyncStatus;
};

export type OutboxPhoto = {
  id: string;
  refuelId: string;
  slot: PhotoSlot;
  status: PhotoStatus;
};

export type SyncBatch = {
  refuels: string[];
  photos: { refuelId: string; slot: PhotoSlot }[];
};

export type KmRow = {
  kmEnd: number;
  refuelAt: string;
  createdAt: string;
  syncStatus: SyncStatus;
};

// Urutan unggah foto per refuel: KM awal dulu, KM akhir, lalu struk.
export const SLOT_ORDER: PhotoSlot[] = ['start', 'end', 'receipt'];

// shortcut: perbandingan string ISO; campuran offset (+07:00 vs Z) tidak kronologis.
// Upgrade ke Date.parse kalau refuelAt bisa datang dari sumber dengan offset berbeda.
const byFifo = (a: { refuelAt: string; createdAt: string }, b: { refuelAt: string; createdAt: string }) =>
  a.refuelAt.localeCompare(b.refuelAt) || a.createdAt.localeCompare(b.createdAt);

/** Validasi lokal bentuk pengisian sebelum disimpan; null = valid. */
export function refuelInputError(input: {
  kmStart: number;
  kmEnd: number;
  liters: number;
  cost: number;
}): string | null {
  if (input.kmEnd <= input.kmStart) return 'KM_END_INVALID';
  if (input.kmStart < 0 || input.kmEnd <= 0 || input.liters <= 0 || input.cost < 0) {
    return 'VALIDATION_ERROR';
  }
  return null;
}

export type SyncErrorKind = 'transient' | 'permanent' | 'stop';

// Kode yang ditolak permanen oleh server untuk record/foto ini.
const PERMANENT_CODES = new Set([
  'KM_START_MISMATCH',
  'KM_END_INVALID',
  'VALIDATION_ERROR',
  'FORBIDDEN',
  'NOT_FOUND',
  'FILE_TOO_LARGE',
]);

/**
 * Transient → berhenti, tetap pending, coba lagi di trigger berikutnya.
 * Permanent → record ditandai failed (foto tetap pending), berhenti.
 * Stop → sesi tidak sah/habis; berhenti tanpa mengubah status.
 * Kode tak dikenal diperlakukan transient: jangan buang data karena tebakan.
 */
export function classifySyncError(code: string, status: number): SyncErrorKind {
  if (code === 'UNAUTHORIZED' || code === 'WRONG_CREDENTIALS') return 'stop';
  if (
    code === 'NETWORK_ERROR' ||
    code === 'DB_ERROR' ||
    code === 'UNKNOWN' ||
    code === 'INTERNAL_ERROR' ||
    status >= 500
  ) {
    return 'transient';
  }
  if (PERMANENT_CODES.has(code)) return 'permanent';
  return 'transient';
}

/**
 * Pilih pekerjaan untuk satu putaran sync.
 * - `refuels`: record pending, FIFO `refuel_at` lalu `created_at`, maksimal `limit`.
 * - `photos`: foto pending milik record yang ada di batch ini ATAU sudah `synced`
 *   (foto sisa dari record yang recordnya sudah terkirim). Foto record `failed`
 *   tidak pernah dikirim. Urutan: FIFO record, lalu slot start,end,receipt.
 */
export function planSyncBatch(localRefuels: LocalRefuel[], outbox: OutboxPhoto[], limit = 5): SyncBatch {
  const ordered = [...localRefuels].sort(byFifo);
  const refuels = ordered
    .filter((r) => r.syncStatus === 'pending')
    .slice(0, Math.max(0, limit))
    .map((r) => r.id);

  const sendable = new Set(refuels);
  const photoOrder = new Map<string, number>();
  let position = 0;
  for (const r of ordered) {
    if (r.syncStatus === 'synced' || sendable.has(r.id)) photoOrder.set(r.id, position++);
  }

  const photos = outbox
    .filter((p) => p.status === 'pending' && photoOrder.has(p.refuelId))
    .sort(
      (a, b) =>
        photoOrder.get(a.refuelId)! - photoOrder.get(b.refuelId)! ||
        SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot),
    )
    .map(({ refuelId, slot }) => ({ refuelId, slot }));

  return { refuels, photos };
}

/**
 * KM awal pengisian berikutnya dari baris lokal. Baris `failed` dikecualikan:
 * record itu tidak pernah diterima server, jadi km_end-nya bukan titik akhir rantai.
 * Kosong → `initialKm` dari kendaraan.
 */
export function getExpectedKmStartFromRows(rows: KmRow[], initialKm: number): number {
  const usable = rows.filter((r) => r.syncStatus !== 'failed').sort(byFifo);
  return usable.length > 0 ? usable[usable.length - 1].kmEnd : initialKm;
}

/**
 * KM awal pengisian berikutnya dengan cadangan server: rantai lokal
 * (pending/synced) tetap diutamakan; bila kosong (app baru dipasang atau semua
 * gagal) tanya `last-refuel` server. Server tidak terjangkau → `initialKm`.
 */
export async function resolveExpectedKmStart(
  rows: KmRow[],
  initialKm: number,
  fetchLastKmEnd: () => Promise<number | null>,
): Promise<number> {
  if (rows.some((r) => r.syncStatus !== 'failed')) {
    return getExpectedKmStartFromRows(rows, initialKm);
  }
  try {
    return (await fetchLastKmEnd()) ?? initialKm;
  } catch {
    // Offline: form tetap terisi KM awal kendaraan, bukan angka tebakan.
    return initialKm;
  }
}
