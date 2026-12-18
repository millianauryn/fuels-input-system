// Mesin sinkronisasi offline-first: simpan lokal dulu, kirim ke server saat ada koneksi.
// Record tetap pending saat gagal koneksi; tidak ada data yang dihapus.
import NetInfo from '@react-native-community/netinfo';
import type { PhotoSlot, RefuelInput } from '@catat/shared';
import { File, Directory, Paths } from 'expo-file-system';
import { fetch as expoFetch } from 'expo/fetch';
import { AppState } from 'react-native';
import { ApiError, apiFetch } from '../api/client';
import { getApiBaseUrl } from '../store/serverConfig';
import {
  getDb,
  getOutboxPhoto,
  getRefuelRow,
  initDb,
  listSyncOutboxPhotos,
  listSyncRefuelRows,
  setMeta,
  type OutboxPhotoRow,
  type RefuelRow,
} from '../db/client';
import { useAuthStore } from '../store/auth';
import {
  SLOT_ORDER,
  classifySyncError,
  planSyncBatch,
  refuelInputError,
} from './planner';

const BATCH_LIMIT = 5;
// Batas putaran per run supaya bug tak terduga tidak membuat loop abadi.
const MAX_ROUNDS = 100;

export type SyncResult = {
  ok: boolean;
  syncedRecords: number;
  syncedPhotos: number;
  failedRecords: number;
  error?: string;
};

let syncing = false;

/** Salin foto kamera/galeri (bisa hilang) ke folder dokumen persisten per refuel. */
async function persistPhotos(
  refuelId: string,
  photoUris: Record<PhotoSlot, string>,
): Promise<Record<PhotoSlot, string>> {
  const dir = new Directory(Paths.document, 'refuel-photos', refuelId);
  dir.create({ intermediates: true, idempotent: true });
  const saved = {} as Record<PhotoSlot, string>;
  for (const slot of SLOT_ORDER) {
    const target = new File(dir, `${slot}.jpg`);
    await new File(photoUris[slot]).copy(target, { overwrite: true });
    saved[slot] = target.uri;
  }
  return saved;
}

/** Simpan pengisian ke antrean lokal (transaksi) lalu coba sinkron di belakang. */
export async function saveRefuel(
  input: RefuelInput,
  photoUris: Record<PhotoSlot, string>,
): Promise<void> {
  const invalid = refuelInputError(input);
  if (invalid) throw new Error(invalid);

  initDb();
  const user = useAuthStore.getState().user;
  if (!user) throw new Error('NOT_AUTHENTICATED');

  // shortcut: salinan foto dibuat sebelum insert; insert gagal meninggalkan file yatim.
  // Upgrade ke hapus file di catch kalau storage jadi masalah.
  const saved = await persistPhotos(input.id, photoUris);
  const createdAt = new Date().toISOString();
  const db = getDb();
  db.withTransactionSync(() => {
    db.runSync(
      `INSERT OR IGNORE INTO refuels
        (id, vehicle_id, driver_id, km_start, km_end, liters, cost, refuel_at, latitude, longitude, sync_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [
        input.id,
        input.vehicleId,
        user.id,
        input.kmStart,
        input.kmEnd,
        input.liters,
        input.cost,
        input.refuelAt,
        input.latitude ?? null,
        input.longitude ?? null,
        createdAt,
      ],
    );
    for (const slot of SLOT_ORDER) {
      db.runSync(
        `INSERT OR IGNORE INTO outbox_photos (id, refuel_id, slot, local_uri, status)
         VALUES (?, ?, ?, ?, 'pending')`,
        [`${input.id}-${slot}`, input.id, slot, saved[slot]],
      );
    }
  });

  void syncNow();
}

/** KM awal pengisian berikutnya: km_end lokal terakhir, cadangan server, atau 0 (akun baru). */
export async function getExpectedKmStart(): Promise<number> {
  initDb();
  const vehicle = useAuthStore.getState().vehicle;
  // Tanpa kendaraan tidak ada rantai KM: 0 supaya form tetap tampil; submit akan ditolak server.
  if (!vehicle) return 0;
  // Semantik planner.resolveExpectedKmStart tanpa memuat seluruh riwayat:
  // record lokal non-failed terakhir (LIMIT 1), selain itu cadangan server.
  const last = getDb().getFirstSync<{ kmEnd: number }>(
    `SELECT km_end AS kmEnd
     FROM refuels WHERE vehicle_id = ? AND sync_status <> 'failed'
     ORDER BY refuel_at DESC, created_at DESC LIMIT 1`,
    [vehicle.id],
  );
  if (last) return last.kmEnd;
  try {
    const serverLast = await apiFetch<{ kmEnd: number | null }>(`/vehicles/${vehicle.id}/last-refuel`);
    return serverLast.kmEnd ?? 0;
  } catch {
    // Offline: form tetap terisi 0, bukan angka tebakan.
    return 0;
  }
}

/**
 * Foto KM akhir pengisian sebelumnya (file lokal, slot end) untuk mengisi foto
 * KM awal. Rantai sama dengan KM awal: record `failed` dikecualikan. Tidak ada
 * data → null, foto KM awal diambil manual.
 */
export function getPreviousEndPhotoUri(): string | null {
  initDb();
  const { vehicle, user } = useAuthStore.getState();
  if (!vehicle || !user) return null;
  const row = getDb().getFirstSync<{ localUri: string }>(
    `SELECT p.local_uri AS localUri
     FROM outbox_photos p JOIN refuels r ON r.id = p.refuel_id
     WHERE r.vehicle_id = ? AND r.driver_id = ? AND r.sync_status <> 'failed' AND p.slot = 'end'
     ORDER BY r.refuel_at DESC, r.created_at DESC LIMIT 1`,
    [vehicle.id, user.id],
  );
  return row?.localUri ?? null;
}

/**
 * Kembalikan record `failed` milik kendaraan+driver aktif ke `pending` supaya
 * bisa dicoba ulang setelah penyebabnya diperbaiki. Tidak memicu sync sendiri.
 */
export async function resetSyncForRetry(): Promise<number> {
  initDb();
  const { vehicle, user } = useAuthStore.getState();
  if (!vehicle || !user) return 0;
  const result = getDb().runSync(
    `UPDATE refuels SET sync_status = 'pending'
     WHERE sync_status = 'failed' AND vehicle_id = ? AND driver_id = ?`,
    [vehicle.id, user.id],
  );
  return result.changes;
}

function apiErrorParts(err: unknown): { code: string; status: number } {
  if (err instanceof ApiError) return { code: err.code, status: err.status };
  return { code: 'UNKNOWN', status: 0 };
}

function markRefuelSynced(id: string): void {
  getDb().runSync(`UPDATE refuels SET sync_status = 'synced' WHERE id = ?`, [id]);
}

function markRefuelFailed(id: string): void {
  getDb().runSync(`UPDATE refuels SET sync_status = 'failed' WHERE id = ?`, [id]);
}

function markPhotoDone(refuelId: string, slot: PhotoSlot): void {
  getDb().runSync(`UPDATE outbox_photos SET status = 'done' WHERE refuel_id = ? AND slot = ?`, [refuelId, slot]);
}

function markRefuelPhotoPath(refuelId: string, slot: PhotoSlot, path: string): void {
  // Nama kolom dari allowlist tetap, bukan input pengguna.
  const column = slot === 'start' ? 'photo_start' : slot === 'end' ? 'photo_end' : 'photo_receipt';
  getDb().runSync(`UPDATE refuels SET ${column} = ? WHERE id = ?`, [path, refuelId]);
}

function asRefuelInput(row: RefuelRow): RefuelInput {
  return {
    id: row.id,
    vehicleId: row.vehicleId,
    kmStart: row.kmStart,
    kmEnd: row.kmEnd,
    liters: row.liters,
    cost: row.cost,
    refuelAt: row.refuelAt,
    latitude: row.latitude,
    longitude: row.longitude,
  };
}

async function uploadPhoto(photo: OutboxPhotoRow): Promise<{ path?: string }> {
  // RN 0.88 menolak objek legacy {uri, name, type} ("Unsupported FormDataPart
  // implementation"): kirim File asli lewat fetch dari expo/fetch.
  const form = new FormData();
  // File expo-file-system diterima expo/fetch saat runtime; tipe DOM Blob
  // belum mencakupnya, jadi cast sempit di sini.
  form.append('file', new File(photo.localUri) as unknown as Blob);
  const token = useAuthStore.getState().token;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await expoFetch(
      `${getApiBaseUrl()}/refuels/${photo.refuelId}/photos/${photo.slot}`,
      {
        method: 'POST',
        body: form,
        headers: token ? { authorization: `Bearer ${token}` } : undefined,
        signal: controller.signal,
      },
    );
    const text = await res.text();
    let parsed: { code?: string; path?: string } | null = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    if (!res.ok) throw new ApiError(parsed?.code ?? 'UNKNOWN', res.status);
    return parsed ?? {};
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError('NETWORK_ERROR', 0);
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Kirim antrean: record dulu (FIFO km), lalu foto milik record yang sudah synced.
 * Transient → berhenti, tetap pending. Permanent record → `failed` + berhenti.
 * Foto yang ditolak permanen tetap pending di antrean dan dicoba lagi nanti.
 */
export async function syncNow(): Promise<SyncResult> {
  const result: SyncResult = { ok: true, syncedRecords: 0, syncedPhotos: 0, failedRecords: 0 };
  if (syncing) return { ...result, ok: false, error: 'SYNC_IN_PROGRESS' };

  const { token, vehicle, user } = useAuthStore.getState();
  if (!token || !vehicle || !user) return { ...result, ok: false, error: 'NOT_AUTHENTICATED' };

  syncing = true;
  try {
    initDb();
    for (let round = 0; round < MAX_ROUNDS; round++) {
      // Hanya antrean kendaraan+driver aktif: sisa antrean kendaraan lama tetap
      // pending (tidak ditandai failed) sampai pengguna berpindah kembali.
      const batch = planSyncBatch(
        listSyncRefuelRows(vehicle.id, user.id),
        listSyncOutboxPhotos(vehicle.id, user.id),
        BATCH_LIMIT,
      );
      if (batch.refuels.length === 0 && batch.photos.length === 0) break;
      let progressed = false;

      for (const id of batch.refuels) {
        const row = getRefuelRow(id);
        if (!row || row.syncStatus !== 'pending') continue;
        try {
          await apiFetch('/refuels', { method: 'POST', body: asRefuelInput(row) });
        } catch (err) {
          const { code, status } = apiErrorParts(err);
          if (classifySyncError(code, status) === 'permanent') {
            markRefuelFailed(id);
            result.failedRecords++;
          }
          return { ...result, ok: false, error: code };
        }
        markRefuelSynced(id);
        result.syncedRecords++;
        progressed = true;
      }

      for (const planned of batch.photos) {
        const refuel = getRefuelRow(planned.refuelId);
        const photo = getOutboxPhoto(planned.refuelId, planned.slot);
        if (!refuel || refuel.syncStatus !== 'synced' || !photo || photo.status !== 'pending') continue;
        try {
          const uploaded = await uploadPhoto(photo);
          markPhotoDone(photo.refuelId, photo.slot);
          markRefuelPhotoPath(
            photo.refuelId,
            photo.slot,
            uploaded.path ?? `refuels/${photo.refuelId}/${photo.slot}.jpg`,
          );
        } catch (err) {
          const { code, status } = apiErrorParts(err);
          // Foto tidak pernah ditandai done saat gagal dan file lokal tidak dihapus.
          // Run ini berhenti agar tidak retry-loop; trigger berikutnya mencoba lagi.
          // shortcut: foto yang ditolak permanen tetap pending dan menghentikan run
          // berikutnya juga; upgrade ke daftar skip per-run kalau antrean foto besar.
          console.warn(
            `[sync] foto ${planned.refuelId}/${planned.slot} gagal (${code}, ${status})`,
          );
          return { ...result, ok: false, error: code };
        }
        result.syncedPhotos++;
        progressed = true;
      }

      if (!progressed) break;
    }

    if (result.syncedRecords > 0 || result.syncedPhotos > 0) {
      setMeta('last_sync_at', new Date().toISOString());
    }
    return result;
  } catch (err) {
    console.error('[sync] error tak terduga', err);
    return { ...result, ok: false, error: 'INTERNAL_ERROR' };
  } finally {
    syncing = false;
  }
}

/** Pemicu sync: koneksi kembali (NetInfo) dan app kembali aktif (AppState). */
export function startSyncTriggers(): () => void {
  const unsubscribeNetInfo = NetInfo.addEventListener((state) => {
    if (state.isConnected && state.isInternetReachable !== false) void syncNow();
  });
  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'active') void syncNow();
  });
  return () => {
    unsubscribeNetInfo();
    appState.remove();
  };
}
