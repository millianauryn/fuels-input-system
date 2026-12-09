// Ruling koneksi: kegagalan fetch apapun ditampilkan di sini plus tombol
// Coba Lagi yang memicu refetch — tidak ada logout atau state tersembunyi.
import { ApiError } from '../api';

function errorText(code: string): string {
  switch (code) {
    case 'NETWORK_ERROR':
      return 'Tidak dapat terhubung ke server. Periksa koneksi Anda.';
    case 'DB_ERROR':
      return 'Terjadi kesalahan pada server. Coba beberapa saat lagi.';
    default:
      return 'Gagal memuat data. Coba lagi.';
  }
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const code = error instanceof ApiError ? error.code : 'UNKNOWN';
  return (
    <section
      role="alert"
      className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm p-gutter-xl flex flex-col items-center gap-gutter-md text-center"
    >
      <span className="material-symbols-outlined text-light-error text-headline-lg" aria-hidden="true">
        cloud_off
      </span>
      <p className="font-body text-body-md text-light-on-surface">{errorText(code)}</p>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary transition-colors duration-state-change"
      >
        <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
          refresh
        </span>
        <span className="font-label text-label-lg whitespace-nowrap">Coba Lagi</span>
      </button>
    </section>
  );
}

export default ErrorState;
