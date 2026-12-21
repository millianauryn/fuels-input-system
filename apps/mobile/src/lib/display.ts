// Helper tampilan murni (tanpa React Native) supaya bisa diuji di bun.
// Format angka/waktu Indonesia dan keputusan sumber foto detail pengisian.

const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const idNumber = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

export function fmtNumber(n: number): string {
  return idNumber.format(n);
}

/** "07 Des 2026, 08:42" dari waktu lokal perangkat. */
export function fmtDateTime(d: Date): string {
  if (Number.isNaN(d.getTime())) return '-';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())} ${MONTHS_ID[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Efisiensi km/L satu desimal koma; null kalau liter tidak valid. */
export function fmtKmPerLiter(distanceKm: number, liters: number): string | null {
  if (!(liters > 0) || !Number.isFinite(distanceKm)) return null;
  return `${(distanceKm / liters).toFixed(1).replace('.', ',')} km/L`;
}

export type SyncCounts = { pending: number; failed: number };

/** Teks badge sinkron: pending dulu, failed tidak pernah disembunyikan. */
export function syncBadgeLabel({ pending, failed }: SyncCounts): string {
  const parts: string[] = [];
  if (pending > 0) parts.push(`${pending} pengisian menunggu sinkron`);
  if (failed > 0) parts.push(`${failed} perlu perhatian`);
  return parts.join(' • ');
}

// Status koneksi mobile ↔ server, hasil ping ringan GET /config.
export type ServerHealthStatus = 'checking' | 'online' | 'offline' | 'unreachable';

/** Teks indikator koneksi; latensi hanya ditampilkan saat server menjawab. */
export function serverHealthLabel(status: ServerHealthStatus, latencyMs: number | null): string {
  switch (status) {
    case 'online':
      return latencyMs === null
        ? 'Server terhubung'
        : `Server terhubung • ${Math.max(1, Math.round(latencyMs))} ms`;
    case 'offline':
      return 'Tidak ada koneksi internet';
    case 'unreachable':
      return 'Server tidak terjangkau';
    default:
      return 'Memeriksa server…';
  }
}

export type PhotoSource = { uri: string; headers?: Record<string, string> } | null;

/**
 * Sumber gambar satu slot foto: file server (butuh bearer) menang atas salinan
 * lokal outbox yang mungkin sudah terhapus setelah sinkron.
 */
export function photoSource(input: {
  serverPath: string | null;
  localUri: string | null;
  apiUrl: string;
  token: string | null;
}): PhotoSource {
  if (input.serverPath) {
    return {
      uri: `${input.apiUrl.replace(/\/+$/, '')}/uploads/${input.serverPath}`,
      headers: input.token ? { Authorization: `Bearer ${input.token}` } : undefined,
    };
  }
  if (input.localUri) return { uri: input.localUri };
  return null;
}
