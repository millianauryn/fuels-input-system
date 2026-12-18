// Akses SQLite lokal: singleton database, migrasi, dan query baca untuk UI.
import type { PhotoSlot } from '@catat/shared';
import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';
import type { PhotoStatus, SyncStatus } from '../sync/planner';
import { useAuthStore } from '../store/auth';
import { MIGRATIONS } from './migrations';

export type RefuelRow = {
  id: string;
  vehicleId: string;
  driverId: string;
  kmStart: number;
  kmEnd: number;
  liters: number;
  cost: number;
  refuelAt: string;
  photoStart: string | null;
  photoEnd: string | null;
  photoReceipt: string | null;
  latitude: number | null;
  longitude: number | null;
  status: string;
  syncStatus: SyncStatus;
  createdAt: string;
};

export type OutboxPhotoRow = {
  id: string;
  refuelId: string;
  slot: PhotoSlot;
  localUri: string;
  status: PhotoStatus;
};

const REFUEL_COLUMNS = `id, vehicle_id AS vehicleId, driver_id AS driverId,
  km_start AS kmStart, km_end AS kmEnd, liters, cost, refuel_at AS refuelAt,
  photo_start AS photoStart, photo_end AS photoEnd, photo_receipt AS photoReceipt,
  latitude, longitude,
  status, sync_status AS syncStatus, created_at AS createdAt`;

let db: SQLiteDatabase | null = null;
let initialized = false;

export function getDb(): SQLiteDatabase {
  if (!db) db = openDatabaseSync('catat-bbm.db');
  return db;
}

/** Jalankan migrasi yang belum diterapkan. Aman dipanggil berulang. */
export function initDb(): void {
  if (initialized) return;
  const database = getDb();
  database.execSync('PRAGMA journal_mode = WAL;');
  const row = database.getFirstSync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  for (let i = current; i < MIGRATIONS.length; i++) {
    database.withTransactionSync(() => {
      database.execSync(MIGRATIONS[i]);
      database.execSync(`PRAGMA user_version = ${i + 1}`);
    });
  }
  initialized = true;
}

export function getRefuelRow(id: string): RefuelRow | null {
  return getDb().getFirstSync<RefuelRow>(`SELECT ${REFUEL_COLUMNS} FROM refuels WHERE id = ?`, [id]);
}

/**
 * Baris yang benar-benar relevan untuk satu putaran sync: record pending,
 * ditambah record synced yang masih punya foto pending. Riwayat penuh tidak
 * dimuat — tabel lokal tumbuh seumur akun dan tidak pernah dihapus.
 */
export function listSyncRefuelRows(vehicleId: string, driverId: string): RefuelRow[] {
  return getDb().getAllSync<RefuelRow>(
    `SELECT ${REFUEL_COLUMNS}
     FROM refuels r
     WHERE r.vehicle_id = ? AND r.driver_id = ?
       AND (r.sync_status = 'pending'
         OR (r.sync_status = 'synced' AND EXISTS (
           SELECT 1 FROM outbox_photos p WHERE p.refuel_id = r.id AND p.status = 'pending')))`,
    [vehicleId, driverId],
  );
}

export function listSyncOutboxPhotos(vehicleId: string, driverId: string): OutboxPhotoRow[] {
  return getDb().getAllSync<OutboxPhotoRow>(
    `SELECT p.id, p.refuel_id AS refuelId, p.slot, p.local_uri AS localUri, p.status
     FROM outbox_photos p JOIN refuels r ON r.id = p.refuel_id
     WHERE r.vehicle_id = ? AND r.driver_id = ? AND p.status = 'pending'
       AND r.sync_status IN ('pending', 'synced')`,
    [vehicleId, driverId],
  );
}

export function getOutboxPhoto(refuelId: string, slot: PhotoSlot): OutboxPhotoRow | null {
  return getDb().getFirstSync<OutboxPhotoRow>(
    `SELECT id, refuel_id AS refuelId, slot, local_uri AS localUri, status FROM outbox_photos
     WHERE refuel_id = ? AND slot = ?`,
    [refuelId, slot],
  );
}

/** Riwayat lokal kendaraan + driver aktif, terbaru dulu (dipakai beranda Task 12). */
export function getLocalRefuels(limit = 50, offset = 0): RefuelRow[] {
  const { vehicle, user } = useAuthStore.getState();
  if (!vehicle || !user) return [];
  return getDb().getAllSync<RefuelRow>(
    `SELECT ${REFUEL_COLUMNS} FROM refuels
     WHERE vehicle_id = ? AND driver_id = ?
     ORDER BY refuel_at DESC, created_at DESC LIMIT ? OFFSET ?`,
    [vehicle.id, user.id, limit, offset],
  );
}

/** Jumlah seluruh riwayat lokal kendaraan + driver aktif (untuk pagination). */
export function getLocalRefuelCount(): number {
  const { vehicle, user } = useAuthStore.getState();
  if (!vehicle || !user) return 0;
  return (
    getDb().getFirstSync<{ n: number }>(
      `SELECT COUNT(*) AS n FROM refuels WHERE vehicle_id = ? AND driver_id = ?`,
      [vehicle.id, user.id],
    )?.n ?? 0
  );
}

export function getLocalRefuel(id: string): RefuelRow | null {
  return getRefuelRow(id);
}

/**
 * Jumlah antrean yang menunggu sinkron untuk kendaraan+driver aktif: record
 * pending + foto pending milik record yang recordnya sudah terkirim (badge beranda).
 */
export function getPendingCount(): number {
  const { vehicle, user } = useAuthStore.getState();
  if (!vehicle || !user) return 0;
  const row = getDb().getFirstSync<{ n: number }>(
    `SELECT
      (SELECT COUNT(*) FROM refuels
        WHERE sync_status = 'pending' AND vehicle_id = ? AND driver_id = ?) +
      (SELECT COUNT(*) FROM outbox_photos p JOIN refuels r ON r.id = p.refuel_id
        WHERE p.status = 'pending' AND r.sync_status = 'synced'
          AND r.vehicle_id = ? AND r.driver_id = ?) AS n`,
    [vehicle.id, user.id, vehicle.id, user.id],
  );
  return row?.n ?? 0;
}

/** Jumlah record gagal permanen kendaraan+driver aktif; badge beranda menampilkannya. */
export function getFailedCount(): number {
  const { vehicle, user } = useAuthStore.getState();
  if (!vehicle || !user) return 0;
  const row = getDb().getFirstSync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM refuels
     WHERE sync_status = 'failed' AND vehicle_id = ? AND driver_id = ?`,
    [vehicle.id, user.id],
  );
  return row?.n ?? 0;
}

export function getMeta(key: string): string | null {
  return getDb().getFirstSync<{ value: string }>(`SELECT value FROM meta WHERE key = ?`, [key])?.value ?? null;
}

export function setMeta(key: string, value: string): void {
  getDb().runSync(`INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, [
    key,
    value,
  ]);
}
