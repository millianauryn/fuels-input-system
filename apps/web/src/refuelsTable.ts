// Helper murni riwayat pengisian: perhitungan kolom tabel, kelengkapan foto,
// dan pemetaan pesan error server. Dipisah dari komponen agar bisa dites unit.

// Baris `GET /refuels` (Task 4) — camelCase per inferSelect drizzle.
// Kolom decimal drizzle (liters, cost) diserialisasi JSON sebagai string.
export type RefuelStatus = 'normal' | 'perlu_cek';

export type RefuelRow = {
  id: string;
  vehicleId: string;
  driverId: string;
  kmStart: number;
  kmEnd: number;
  liters: string;
  cost: string;
  photoStart: string | null;
  photoEnd: string | null;
  photoReceipt: string | null;
  // decimal Drizzle → string; null saat lokasi tidak tersedia.
  latitude: string | null;
  longitude: string | null;
  refuelAt: string;
  status: RefuelStatus;
  // Arsip: record disembunyikan dari daftar default, data tetap ada.
  archivedAt?: string | null;
  createdAt: string;
};

export const REFUEL_STATUS_LABEL: Record<RefuelStatus, string> = {
  normal: 'Normal',
  perlu_cek: 'Perlu Cek',
};

// Badge status: Normal emerald, Perlu Cek amber (per Stitch riwayat_audit).
export const REFUEL_STATUS_BADGE: Record<RefuelStatus, string> = {
  normal: 'bg-emerald-container text-on-emerald-container',
  perlu_cek: 'bg-amber-container text-on-amber-container',
};

export function refuelDistance(kmStart: number, kmEnd: number): number {
  return kmEnd - kmStart;
}

// Liter 0 → null: pembagian nol bukan efisiensi (tampil "—").
export function refuelEfficiency(distance: number, liters: number): number | null {
  if (!(liters > 0)) return null;
  return distance / liters;
}

type PhotoFields = Pick<RefuelRow, 'photoStart' | 'photoEnd' | 'photoReceipt'>;

export function photosComplete(rec: PhotoFields): boolean {
  return photosMissingCount(rec) === 0;
}

export function photosMissingCount(rec: PhotoFields): number {
  return [rec.photoStart, rec.photoEnd, rec.photoReceipt].filter((p) => p === null).length;
}

// Pesan error per kode server (kontrak Task 4/6); dipakai aksi flag di drawer.
export function refuelErrorMessage(code: string): string {
  switch (code) {
    case 'VALIDATION_ERROR':
      return 'Periksa kembali isian.';
    case 'NETWORK_ERROR':
      return 'Tidak dapat terhubung ke server. Periksa koneksi Anda.';
    case 'DB_ERROR':
      return 'Terjadi kesalahan pada server. Coba beberapa saat lagi.';
    default:
      return 'Gagal memproses transaksi. Coba lagi.';
  }
}
