// Format angka/tanggal Indonesia untuk dashboard web.
// Server sudah membulatkan semua angka (Task 6); formatter hanya menampilkan.

const NUM_ID = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

// Nama bulan pendek Indonesia, index 0 = Januari.
const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'] as const;

export function fmtRp(value: number): string {
  return `Rp ${NUM_ID.format(value)}`;
}

export function fmtLiter(value: number): string {
  return `${NUM_ID.format(value)} Liter`;
}

// km tanpa satuan: unit sudah ada di header kolom tabel.
export function fmtKm(value: number): string {
  return NUM_ID.format(value);
}

export function fmtKmPerLiter(value: number | null): string {
  return value === null ? '—' : `${NUM_ID.format(value)} km/L`;
}

// lastRefuelAt dari server berupa ISO UTC. Ditampilkan apa adanya (wall-clock
// yang tersimpan) tanpa konversi zona waktu, supaya konsisten di semua mesin
// browser dan mudah dites; nama bulan bahasa Indonesia.
export function fmtDateTime(iso: string | null): string {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
  if (!m) return '—';
  const [, year, month, day, hour, minute] = m;
  const monthName = MONTHS_ID[Number(month) - 1];
  return monthName ? `${day} ${monthName} ${year}, ${hour}:${minute}` : '—';
}
