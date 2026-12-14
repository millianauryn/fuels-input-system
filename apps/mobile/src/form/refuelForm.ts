// Logika murni form input pengisian: validasi, format Indonesia, parsing input,
// urutan waktu refuel, dan pembuatan id. Tanpa React Native supaya bisa diuji di bun.

export type RefuelFormValues = {
  kmStart: number;
  kmEnd: number;
  liters: number;
  cost: number;
  photoStart?: string;
  photoEnd?: string;
  photoReceipt?: string;
};

export type RefuelFormResult = { ok: true } | { ok: false; errors: Record<string, string> };

/** Validasi nilai form; pesan error per field dalam bahasa Indonesia. */
export function validateRefuelForm(values: RefuelFormValues): RefuelFormResult {
  const errors: Record<string, string> = {};

  if (!Number.isInteger(values.kmStart) || values.kmStart < 0) {
    errors.kmStart = 'KM awal tidak valid.';
  }
  if (!Number.isInteger(values.kmEnd) || values.kmEnd <= values.kmStart) {
    errors.kmEnd = 'KM akhir harus bilangan bulat dan lebih besar dari KM awal.';
  }
  if (!(values.liters > 0)) {
    errors.liters = 'Jumlah liter harus lebih dari 0.';
  }
  if (!Number.isInteger(values.cost) || values.cost < 0) {
    errors.cost = 'Total biaya tidak valid.';
  }
  if (!values.photoStart?.trim()) errors.photoStart = 'Foto kilometer awal wajib dilampirkan.';
  if (!values.photoEnd?.trim()) errors.photoEnd = 'Foto kilometer akhir wajib dilampirkan.';
  if (!values.photoReceipt?.trim()) errors.photoReceipt = 'Foto struk pengisian wajib dilampirkan.';

  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true };
}

/** Jarak tempuh untuk banner; 0 selama rentang KM belum valid. */
export function jarakTempuh(kmStart: number, kmEnd: number): number {
  if (!Number.isFinite(kmStart) || !Number.isFinite(kmEnd)) return 0;
  return Math.max(0, kmEnd - kmStart);
}

const idNumber = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

export function fmtKm(n: number): string {
  return `${idNumber.format(n)} km`;
}

export function fmtLiter(n: number): string {
  return `${idNumber.format(n)} Liter`;
}

export function fmtRp(n: number): string {
  return `Rp ${idNumber.format(n)}`;
}

/** "32,15" → 32.15. Koma desimal dari keyboard Android diterima. */
export function parseDecimalInput(raw: string): number {
  const cleaned = raw.trim().replace(',', '.').replace(/[^\d.]/g, '');
  return cleaned === '' ? Number.NaN : Number.parseFloat(cleaned);
}

/** "321.500" → 321500. Titik/spasi pemisah ribuan dibuang. */
export function parseIntInput(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  return digits === '' ? Number.NaN : Number.parseInt(digits, 10);
}

/** "321500" → "321.500": tampilan ribuan untuk input biaya; parseIntInput membaca balik. */
export function formatThousandsInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  return digits === '' ? '' : digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Waktu refuel berikutnya yang monoton terhadap record lokal terakhir:
 * FIFO sync memakai refuel_at, jadi record baru tidak boleh mendahuluinya.
 */
export function nextRefuelAt(lastRefuelAt: string | null, now: Date): string {
  const nowMs = now.getTime();
  const lastMs = lastRefuelAt ? Date.parse(lastRefuelAt) : Number.NaN;
  if (Number.isFinite(lastMs) && nowMs <= lastMs) {
    return new Date(lastMs + 1000).toISOString();
  }
  return now.toISOString();
}

/**
 * UUID v4 tanpa dependensi. Hermes tidak menjamin crypto.randomUUID dan
 * expo-crypto tidak diizinkan di task ini; Math.random cukup untuk id lokal
 * (server tetap memvalidasi bentuk UUID).
 */
export function uuid4(): string {
  const hex = (length: number) =>
    Array.from({ length }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${'89ab'[Math.floor(Math.random() * 4)]}${hex(3)}-${hex(12)}`;
}
