// Helper murni log audit: tipe baris `GET /admin/audit-logs`, label Indonesia,
// dan rendering `changes` JSON `{field: {before, after}}`. Dipisah dari
// komponen agar bisa dites unit tanpa React.
// Password/hash/kode akses tidak pernah masuk `changes` (server Task 6);
// `password_changed` hanya flag boolean.

export type AuditAction = 'create' | 'update' | 'delete' | 'unlock_profile' | 'flag';

export type AuditChange = { before: unknown; after: unknown };

export type AuditChanges = Record<string, AuditChange>;

// Baris `GET /admin/audit-logs` (Task 6); createdAt serialisasi ISO string.
export type AuditRow = {
  id: string;
  actorId: string;
  actorName?: string | null;
  actorRole: 'superadmin' | 'driver';
  entity: string;
  entityId: string;
  action: AuditAction;
  changes: AuditChanges | null;
  createdAt: string;
};

export const ACTION_LABEL: Record<string, string> = {
  create: 'Dibuat',
  update: 'Diubah',
  unlock_profile: 'Buka Profil',
  flag: 'Ubah Status',
  delete: 'Dihapus',
};

export const ENTITY_LABEL: Record<string, string> = {
  vehicle: 'Kendaraan',
  user: 'Pengguna',
  refuel: 'Transaksi BBM',
  app_config: 'Konfigurasi Aplikasi',
};

export const ROLE_LABEL: Record<string, string> = {
  superadmin: 'Super Admin',
  driver: 'Driver',
};

export const ROLE_BADGE: Record<string, string> = {
  superadmin: 'bg-light-primary text-light-on-primary',
  driver: 'bg-light-secondary-container text-light-on-secondary-container',
};

export const ACTION_BADGE: Record<string, string> = {
  create: 'bg-emerald-container text-on-emerald-container',
  update: 'bg-amber-container text-on-amber-container',
  unlock_profile: 'bg-light-secondary-container text-light-on-secondary-container',
  flag: 'bg-amber-container text-on-amber-container',
};

const STATUS_LABEL: Record<string, string> = {
  normal: 'Normal',
  perlu_cek: 'Perlu Cek',
};

// Nama field konfigurasi update yang ramah dibaca di log audit.
const FIELD_LABEL: Record<string, string> = {
  minNativeVersion: 'Versi minimum',
  latestNativeVersion: 'Versi terbaru',
  apkUrl: 'URL APK',
};

// Nilai `changes` apa adanya → teks: null/string kosong tampil sebagai
// (kosong), boolean Indonesia, object sebagai JSON ringkas.
export function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '(kosong)';
  if (typeof value === 'boolean') return value ? 'Ya' : 'Tidak';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  return JSON.stringify(value) ?? String(value);
}

export type ChangeLine = { field: string; from: string; to: string };

// Satu field perubahan → baris tampilan. `status` memakai label Indonesia;
// `password_changed` tidak pernah menampilkan nilai sandi.
export function formatChange(field: string, change: AuditChange): ChangeLine {
  if (field === 'password_changed') {
    return { field, from: '(kosong)', to: 'password di-reset' };
  }
  const label = FIELD_LABEL[field] ?? field;
  if (field === 'status') {
    const from = STATUS_LABEL[String(change.before)] ?? formatValue(change.before);
    const to = STATUS_LABEL[String(change.after)] ?? formatValue(change.after);
    return { field, from, to };
  }
  return { field: label, from: formatValue(change.before), to: formatValue(change.after) };
}

export function renderChanges(changes: AuditChanges | null | undefined): ChangeLine[] {
  if (!changes) return [];
  return Object.entries(changes).map(([field, change]) => formatChange(field, change));
}

// Filter tanggal inklusif berbasis prefix tanggal UTC ISO (YYYY-MM-DD), sama
// dengan wall-clock yang ditampilkan tabel.
export function inDateRange(iso: string, from: string, to: string): boolean {
  const day = iso.slice(0, 10);
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}
