import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, apiFetch } from '../api';
import type { VehicleRow } from '../vehicle';

// Modal kode edit profil: POST /admin/profile-codes saat dibuka, lalu
// tampilkan kode 6 digit besar. Salin pakai navigator.clipboard; kalau gagal,
// teks kode dipilih agar bisa disalin manual (fallback select).

function errorText(code: string): string {
  switch (code) {
    case 'NETWORK_ERROR':
      return 'Tidak dapat terhubung ke server. Periksa koneksi Anda.';
    case 'DB_ERROR':
      return 'Terjadi kesalahan pada server. Coba beberapa saat lagi.';
    case 'NOT_FOUND':
      return 'Kendaraan tidak ditemukan.';
    default:
      return 'Gagal membuat kode. Coba lagi.';
  }
}

export default function IssueCodeModal({ vehicle, onClose }: { vehicle: VehicleRow | null; onClose: () => void }) {
  const [code, setCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const codeRef = useRef<HTMLParagraphElement>(null);

  const issue = useCallback(async () => {
    setLoading(true);
    setError(null);
    setCopied(false);
    try {
      const res = await apiFetch<{ code: string }>('/admin/profile-codes', {
        method: 'POST',
        // Tanpa vehicleId = kode global untuk semua driver.
        body: vehicle ? { vehicleId: vehicle.id } : {},
      });
      setCode(res.code);
    } catch (err) {
      setError(err instanceof ApiError ? errorText(err.code) : errorText('UNKNOWN'));
    } finally {
      setLoading(false);
    }
  }, [vehicle]);

  useEffect(() => {
    void issue();
  }, [issue]);

  // Fallback: pilih teks kode agar bisa disalin manual (Ctrl+C).
  const selectFallback = () => {
    const el = codeRef.current;
    if (!el) return;
    const range = document.createRange();
    range.selectNodeContents(el);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  };

  const copyCode = async () => {
    if (!code) return;
    // clipboard bisa undefined (origin tidak aman) — anggap gagal, jangan
    // tampilkan "Kode Tersalin" tanpa penulisan nyata.
    const clip = navigator.clipboard;
    if (!clip) {
      selectFallback();
      return;
    }
    try {
      await clip.writeText(code);
      setCopied(true);
    } catch {
      selectFallback();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-sidebar-navy/70 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="issue-code-title"
        className="w-full max-w-md bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-xl flex flex-col"
      >
        <header className="flex items-start justify-between gap-gutter-md px-6 py-4 border-b border-light-outline-variant">
          <div>
            <h2 id="issue-code-title" className="font-headline text-headline-sm text-light-on-surface">
              Kode Edit Profil
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              {vehicle
                ? `${vehicle.plateNumber} • ${vehicle.brand} (Driver: ${vehicle.driverName ?? '—'})`
                : 'Berlaku untuk semua driver & kendaraan'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup modal"
            onClick={onClose}
            className="inline-flex items-center justify-center w-8 h-8 rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface shrink-0"
          >
            <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        <div className="p-6 flex flex-col items-center text-center gap-gutter-md">
          {loading ? (
            <>
              <span className="material-symbols-outlined text-light-on-surface-variant text-headline-lg" aria-hidden="true">
                progress_activity
              </span>
              <p className="font-body text-body-md text-light-on-surface-variant">Membuat kode…</p>
            </>
          ) : error ? (
            <div role="alert" className="w-full flex flex-col items-center gap-gutter-md">
              <p className="font-body text-body-md text-light-error">{error}</p>
              <button
                type="button"
                onClick={() => void issue()}
                className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-state-change"
              >
                <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                  refresh
                </span>
                <span className="font-label text-label-lg">Coba Lagi</span>
              </button>
            </div>
          ) : code ? (
            <>
              <div className="w-full p-5 rounded-md bg-light-surface border border-light-outline-variant flex flex-col items-center gap-gutter-md">
                <span className="font-label text-label-md px-2.5 py-1 rounded-full bg-amber-container text-on-amber-container whitespace-nowrap">
                  Berlaku 15 menit, sekali pakai
                </span>
                <p
                  ref={codeRef}
                  className="font-mono text-headline-lg font-bold tracking-wider text-light-primary tabular-nums"
                >
                  {code.slice(0, 3)} - {code.slice(3)}
                </p>
                <button
                  type="button"
                  onClick={() => void copyCode()}
                  className="w-full inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-state-change"
                >
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    {copied ? 'check_circle' : 'content_copy'}
                  </span>
                  <span className="font-label text-label-lg">{copied ? 'Kode Tersalin' : 'Salin Kode'}</span>
                </button>
              </div>
              <div className="w-full p-3.5 rounded bg-light-secondary-container/40 border border-light-outline-variant flex items-start gap-gutter-sm text-left">
                <span className="material-symbols-outlined text-light-on-secondary-container text-headline-sm shrink-0" aria-hidden="true">
                  info
                </span>
                <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
                  Berikan kode 6 digit ini kepada driver untuk membuka kunci tombol Edit Profil di aplikasi
                  mobile. Kode otomatis hangus setelah disimpan.
                </p>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
