// Migrasi skema SQLite lokal. Versi disimpan di PRAGMA user_version oleh initDb().
// Jangan pernah mengubah migrasi yang sudah dirilis: tambahkan entri baru.
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE IF NOT EXISTS refuels (
    id TEXT PRIMARY KEY,
    vehicle_id TEXT NOT NULL,
    driver_id TEXT NOT NULL,
    km_start INTEGER NOT NULL,
    km_end INTEGER NOT NULL,
    liters REAL NOT NULL,
    cost REAL NOT NULL,
    refuel_at TEXT NOT NULL,
    photo_start TEXT,
    photo_end TEXT,
    photo_receipt TEXT,
    status TEXT NOT NULL DEFAULT 'normal',
    sync_status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_refuels_sync_fifo ON refuels (sync_status, refuel_at, created_at);

  CREATE TABLE IF NOT EXISTS outbox_photos (
    id TEXT PRIMARY KEY,
    refuel_id TEXT NOT NULL,
    slot TEXT NOT NULL,
    local_uri TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    UNIQUE (refuel_id, slot)
  );

  CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT
  );
  `,
  // v2: lokasi saat input (nullable; izin ditolak tetap boleh menyimpan).
  `
  ALTER TABLE refuels ADD COLUMN latitude REAL;
  ALTER TABLE refuels ADD COLUMN longitude REAL;
  `,
  // v3: index riwayat per kendaraan+driver; pagination tidak memindai semua baris.
  `
  CREATE INDEX IF NOT EXISTS idx_refuels_history
    ON refuels (vehicle_id, driver_id, refuel_at DESC, created_at DESC);
  `,
];
