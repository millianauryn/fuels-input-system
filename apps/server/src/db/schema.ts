import {
  boolean,
  datetime,
  decimal,
  index,
  int,
  json,
  mysqlTable,
  text,
  unique,
  varchar,
} from 'drizzle-orm/mysql-core';
import type { AuditAction, RefuelStatus, Role } from '@catat/shared';

// Semua nilai datetime lewat konvensi UTC drizzle: default waktu diisi aplikasi
// (`new Date()` via `$defaultFn`), tidak ada fungsi waktu sisi DB
// (CURRENT_TIMESTAMP, NOW(), ON UPDATE).

export const users = mysqlTable('users', {
  id: varchar('id', { length: 36 }).primaryKey(),
  role: varchar('role', { length: 16 }).$type<Role>().notNull(),
  name: varchar('name', { length: 255 }).notNull(),
  username: varchar('username', { length: 32 }).notNull().unique(),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  // Cabang & area penugasan driver (mis. "PT PULAU BARU JAYA" / "KALIMANTAN SELATAN").
  branch: varchar('branch', { length: 255 }).notNull().default(''),
  area: varchar('area', { length: 255 }).notNull().default(''),
  // Observer dengan akses semua cabang; selain itu cabang ada di user_branches.
  allBranches: boolean('all_branches').notNull().default(false),
  // Dinaikkan saat password berubah: token lama (JWT berisi versi) langsung batal.
  tokenVersion: int('token_version').notNull().default(0),
  active: boolean('active').notNull().default(true),
  createdAt: datetime('created_at').notNull().$defaultFn(() => new Date()),
  updatedAt: datetime('updated_at')
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date()),
});

// Penugasan observer ke satu/beberapa cabang (nama cabang sama dengan users.branch).
export const userBranches = mysqlTable(
  'user_branches',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    userId: varchar('user_id', { length: 36 })
      .notNull()
      .references(() => users.id),
    branch: varchar('branch', { length: 255 }).notNull(),
  },
  (table) => [unique('user_branches_user_branch_unique').on(table.userId, table.branch)],
);

export const vehicles = mysqlTable('vehicles', {
  id: varchar('id', { length: 36 }).primaryKey(),
  plateNumber: varchar('plate_number', { length: 32 }).notNull().unique(),
  brand: varchar('brand', { length: 255 }).notNull(),
  year: int('year').notNull(),
  chassisNumber: varchar('chassis_number', { length: 255 }).notNull(),
  vehicleType: varchar('vehicle_type', { length: 255 }).notNull(),
  transmission: varchar('transmission', { length: 16 })
    .$type<'manual' | 'matic'>()
    .notNull(),
  notes: text('notes').notNull(),
  initialKm: int('initial_km').notNull(),
  driverId: varchar('driver_id', { length: 36 })
    .unique()
    .references(() => users.id),
  active: boolean('active').notNull().default(true),
  createdAt: datetime('created_at').notNull().$defaultFn(() => new Date()),
  updatedAt: datetime('updated_at')
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date()),
});

export const refuels = mysqlTable('refuels', {
  id: varchar('id', { length: 36 }).primaryKey(),
  vehicleId: varchar('vehicle_id', { length: 36 })
    .notNull()
    .references(() => vehicles.id),
  driverId: varchar('driver_id', { length: 36 })
    .notNull()
    .references(() => users.id),
  kmStart: int('km_start').notNull(),
  kmEnd: int('km_end').notNull(),
  liters: decimal('liters', { precision: 10, scale: 2 }).notNull(),
  cost: decimal('cost', { precision: 12, scale: 0 }).notNull(),
  photoStart: varchar('photo_start', { length: 255 }),
  photoEnd: varchar('photo_end', { length: 255 }),
  photoReceipt: varchar('photo_receipt', { length: 255 }),
  // Lokasi saat input diisi (nullable: lama/izin ditolak tetap tersimpan).
  latitude: decimal('latitude', { precision: 10, scale: 7 }),
  longitude: decimal('longitude', { precision: 10, scale: 7 }),
  refuelAt: datetime('refuel_at').notNull(),
  status: varchar('status', { length: 16 })
    .$type<RefuelStatus>()
    .notNull()
    .default('normal'),
  // Arsip menggantikan hapus fisik: record disembunyikan, data + foto tetap.
  archivedAt: datetime('archived_at'),
  createdAt: datetime('created_at').notNull().$defaultFn(() => new Date()),
}, (table) => [
  // Index FK otomatis hanya menolong filter driver/kendaraan; rentang refuel_at
  // (overview, retensi, urutan list) butuh index komposit sendiri.
  index('refuels_driver_refuel_created_idx').on(table.driverId, table.refuelAt, table.createdAt),
  index('refuels_vehicle_refuel_created_idx').on(table.vehicleId, table.refuelAt, table.createdAt),
  index('refuels_refuel_at_idx').on(table.refuelAt),
]);

export const profileEditCodes = mysqlTable('profile_edit_codes', {
  id: varchar('id', { length: 36 }).primaryKey(),
  // NULL = kode global yang berlaku untuk semua kendaraan.
  vehicleId: varchar('vehicle_id', { length: 36 }).references(() => vehicles.id),
  code: varchar('code', { length: 6 }).notNull(),
  issuedBy: varchar('issued_by', { length: 36 })
    .notNull()
    .references(() => users.id),
  expiresAt: datetime('expires_at').notNull(),
  usedAt: datetime('used_at'),
});

export const auditLogs = mysqlTable('audit_logs', {
  id: varchar('id', { length: 36 }).primaryKey(),
  actorId: varchar('actor_id', { length: 36 })
    .notNull()
    .references(() => users.id),
  actorRole: varchar('actor_role', { length: 16 }).$type<Role>().notNull(),
  entity: varchar('entity', { length: 16 })
    .$type<'vehicle' | 'user' | 'refuel'>()
    .notNull(),
  entityId: varchar('entity_id', { length: 36 }).notNull(),
  action: varchar('action', { length: 32 }).$type<AuditAction>().notNull(),
  changes: json('changes')
    .$type<Record<string, { before: unknown; after: unknown }>>()
    .notNull(),
  createdAt: datetime('created_at').notNull().$defaultFn(() => new Date()),
}, (table) => [index('audit_logs_created_at_idx').on(table.createdAt)]);

// Satu baris saja, id tetap '1' — di-seed, bukan auto-increment.
export const appConfig = mysqlTable('app_config', {
  id: varchar('id', { length: 8 }).primaryKey(),
  minNativeVersion: int('min_native_version').notNull(),
  latestNativeVersion: int('latest_native_version').notNull(),
  apkUrl: varchar('apk_url', { length: 255 }).notNull(),
});
