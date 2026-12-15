import { useEffect, useRef, useState } from 'react';
import { ApiError, apiFetch, clearSession, TOKEN_KEY } from '../api';
import { fmtDateTime, fmtKm, fmtKmPerLiter, fmtLiter, fmtRp } from '../format';
import {
  photosMissingCount,
  refuelDistance,
  refuelEfficiency,
  refuelErrorMessage,
  REFUEL_STATUS_BADGE,
  REFUEL_STATUS_LABEL,
  type RefuelRow,
} from '../refuelsTable';

// Drawer kanan detail pengisian: semua field + 3 foto + toggle Perlu Cek.
// Foto di-fetch sebagai blob dengan header bearer lalu jadi objectURL —
// token tidak pernah ditempel di URL <img src>; objectURL di-revoke saat
// drawer ditutup (cleanup efek).

type PhotoSlotKey = 'photoStart' | 'photoEnd' | 'photoReceipt';

const SLOTS: { key: PhotoSlotKey; label: string }[] = [
  { key: 'photoStart', label: '1. Foto Odometer Awal' },
  { key: 'photoEnd', label: '2. Foto Odometer Akhir' },
  { key: 'photoReceipt', label: '3. Foto Struk BBM' },
];

// fetch khusus biner: apiFetch selalu mem-parse JSON, jadi foto butuh jalur
// sendiri dengan perlakuan 401 yang sama.
async function fetchPhoto(path: string): Promise<Blob> {
  const base = (import.meta.env.VITE_API_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
  const token = localStorage.getItem(TOKEN_KEY);
  const response = await fetch(`${base}/uploads/${path}`, {
    headers: token ? { authorization: `Bearer ${token}` } : undefined,
  });
  if (!response.ok) {
    if (response.status === 401) {
      clearSession();
      window.location.replace('/login');
    }
    throw new ApiError('PHOTO_LOAD_ERROR', response.status);
  }
  return response.blob();
}

type PhotoState = { state: 'loading' } | { state: 'error' } | { state: 'loaded'; url: string };

export default function RefuelDetailDrawer({
  record,
  plateNumber,
  driverName,
  onClose,
  onStatusChange,
}: {
  record: RefuelRow;
  plateNumber: string | null;
  driverName: string | null;
  onClose: () => void;
  onStatusChange: () => void;
}) {
  const [status, setStatus] = useState<RefuelRow['status']>(record.status);
  const [photos, setPhotos] = useState<Record<PhotoSlotKey, PhotoState | null>>({
    photoStart: null,
    photoEnd: null,
    photoReceipt: null,
  });
  const [toggling, setToggling] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  // Lightbox: klik foto / kartunya untuk melihat ukuran penuh.
  const [zoom, setZoom] = useState<{ url: string; label: string } | null>(null);
  // Zoom di lightbox: scroll naik memperbesar, scroll turun memperkecil.
  const [scale, setScale] = useState(1);
  const lightboxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!zoom) return;
    setScale(1);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoom(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoom]);

  useEffect(() => {
    const el = lightboxRef.current;
    if (!zoom || !el) return;
    // Listener native non-passive supaya preventDefault berhenti di sini,
    // bukan ikut menggulir isi drawer di belakangnya.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setScale((s) => Math.min(5, Math.max(0.5, s + (e.deltaY < 0 ? 0.25 : -0.25))));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoom]);

  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];
    for (const slot of SLOTS) {
      const path = record[slot.key];
      if (!path) continue;
      setPhotos((prev) => ({ ...prev, [slot.key]: { state: 'loading' } }));
      void fetchPhoto(path)
        .then((blob) => {
          // cancelled berarti cleanup sudah berjalan: jangan buat objectURL
          // (tidak ada yang akan me-revoke-nya).
          if (cancelled) return;
          const url = URL.createObjectURL(blob);
          created.push(url);
          setPhotos((prev) => ({ ...prev, [slot.key]: { state: 'loaded', url } }));
        })
        .catch(() => {
          if (!cancelled) setPhotos((prev) => ({ ...prev, [slot.key]: { state: 'error' } }));
        });
    }
    return () => {
      cancelled = true;
      for (const url of created) URL.revokeObjectURL(url);
    };
  }, [record]);

  // Toggle langsung tanpa konfirmasi; audit 'flag' tercatat server-side.
  const toggleStatus = async () => {
    const next = status === 'normal' ? 'perlu_cek' : 'normal';
    setToggling(true);
    setActionError(null);
    try {
      const row = await apiFetch<RefuelRow>(`/admin/refuels/${record.id}/status`, {
        method: 'PATCH',
        body: { status: next },
      });
      setStatus(row.status);
      onStatusChange();
    } catch (err) {
      setActionError(refuelErrorMessage(err instanceof ApiError ? err.code : 'UNKNOWN'));
    } finally {
      setToggling(false);
    }
  };

  const distance = refuelDistance(record.kmStart, record.kmEnd);
  const efficiency = refuelEfficiency(distance, Number(record.liters));
  const missing = photosMissingCount(record);
  // Number(null) = 0, jadi null harus dicek dulu agar tidak jadi titik (0,0).
  const hasLocation = record.latitude != null && record.longitude != null;
  const latNum = hasLocation ? Number(record.latitude) : Number.NaN;
  const lngNum = hasLocation ? Number(record.longitude) : Number.NaN;
  const fmtCoord = (n: number) => n.toFixed(5);

  return (
    <div className="fixed inset-0 z-50 bg-sidebar-navy/70 flex justify-end" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="refuel-detail-title"
        onClick={(e) => e.stopPropagation()}
        className="h-full w-full max-w-md bg-light-surface-container-lowest border-l border-light-outline-variant shadow-xl flex flex-col"
      >
        <header className="flex items-start justify-between gap-gutter-md px-6 py-4 border-b border-light-outline-variant">
          <div className="min-w-0">
            <h2 id="refuel-detail-title" className="font-headline text-headline-sm text-light-on-surface">
              Detail Transaksi BBM
            </h2>
            <p className="font-mono text-mono-sm text-light-on-surface-variant mt-0.5 truncate">
              {plateNumber ?? '—'} • {driverName ?? '—'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup detail"
            onClick={onClose}
            className="inline-flex items-center justify-center w-8 h-8 rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface shrink-0"
          >
            <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <span
              className={`font-label text-label-md px-2.5 py-1 rounded-full whitespace-nowrap ${REFUEL_STATUS_BADGE[status]}`}
            >
              {REFUEL_STATUS_LABEL[status]}
            </span>
            <span
              className={`font-label text-label-md px-2.5 py-1 rounded-full whitespace-nowrap ${
                missing === 0
                  ? 'bg-emerald-container text-on-emerald-container'
                  : 'bg-amber-container text-on-amber-container'
              }`}
            >
              {missing === 0 ? 'Foto lengkap' : `${missing} foto belum lengkap`}
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-3 gap-gutter-sm">
            <div className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant">Waktu Pengisian</span>
              <p className="font-label text-label-lg text-light-on-surface tabular-nums">
                {fmtDateTime(record.refuelAt)}
              </p>
            </div>
            <div className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant">Waktu Input</span>
              <p className="font-label text-label-lg text-light-on-surface tabular-nums">
                {fmtDateTime(record.createdAt)}
              </p>
            </div>
            <div className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant">Driver</span>
              <p className="font-label text-label-lg text-light-on-surface truncate">{driverName ?? '—'}</p>
            </div>
            <div className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant">KM Awal</span>
              <p className="font-label text-label-lg text-light-on-surface tabular-nums">{fmtKm(record.kmStart)} km</p>
            </div>
            <div className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant">KM Akhir</span>
              <p className="font-label text-label-lg text-light-on-surface tabular-nums">{fmtKm(record.kmEnd)} km</p>
            </div>
            <div className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant">Jarak</span>
              <p className="font-label text-label-lg text-light-on-surface tabular-nums">+{fmtKm(distance)} km</p>
            </div>
            <div className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant">Volume</span>
              <p className="font-label text-label-lg text-light-on-surface tabular-nums">
                {fmtLiter(Number(record.liters))}
              </p>
            </div>
            <div className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant">Total Biaya</span>
              <p className="font-label text-label-lg text-light-on-surface tabular-nums">
                {fmtRp(Number(record.cost))}
              </p>
            </div>
            <div className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant">Efisiensi</span>
              <p className="font-label text-label-lg text-light-on-surface tabular-nums">
                {fmtKmPerLiter(efficiency)}
              </p>
            </div>
          </div>

          {/* Lokasi saat input: peta + koordinat (opsional). */}
          <section aria-label="Lokasi Input" className="flex flex-col gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm">
              <span className="material-symbols-outlined text-headline-sm text-emerald" aria-hidden="true">
                location_on
              </span>
              <h3 className="font-title text-title-md text-light-on-surface">Lokasi Input</h3>
            </div>

            {hasLocation ? (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <p className="font-mono text-mono-sm text-light-on-surface">
                    {fmtCoord(latNum)}°, {fmtCoord(lngNum)}°
                  </p>
                  <a
                    href={`https://www.google.com/maps?q=${latNum},${lngNum}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-label text-label-md text-emerald hover:underline"
                  >
                    <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                      open_in_new
                    </span>
                    Buka di Google Maps
                  </a>
                </div>
                <div className="rounded border border-light-outline-variant overflow-hidden bg-light-surface-container-low">
                  <iframe
                    title="Peta lokasi pengisian"
                    loading="lazy"
                    className="w-full h-56 border-0"
                    src={`https://www.openstreetmap.org/export/embed.html?bbox=${lngNum - 0.004}%2C${latNum - 0.003}%2C${lngNum + 0.004}%2C${latNum + 0.003}&layer=mapnik&marker=${latNum}%2C${lngNum}`}
                  />
                </div>
              </>
            ) : (
              <div className="rounded border border-light-outline-variant bg-light-surface-container-low p-3.5 flex items-start gap-gutter-sm">
                <span className="material-symbols-outlined text-headline-sm text-light-on-surface-variant" aria-hidden="true">
                  location_off
                </span>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Lokasi tidak tersedia (izin lokasi ditolak atau GPS tidak aktif saat input).
                </p>
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 gap-gutter-md">
            {SLOTS.map((slot) => {
              const path = record[slot.key];
              const photo = photos[slot.key];
              return (
                <figure
                  key={slot.key}
                  className="rounded border border-light-outline-variant bg-light-surface overflow-hidden flex flex-col"
                >
                  <div className="h-44 flex items-center justify-center bg-light-surface-container-low overflow-hidden">
                    {!path ? (
                      <div className="flex flex-col items-center gap-gutter-xs text-light-on-surface-variant">
                        <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                          hide_image
                        </span>
                        <span className="font-body text-body-sm">Belum ada foto</span>
                      </div>
                    ) : !photo || photo.state === 'loading' ? (
                      <div className="w-full h-44 bg-light-surface-container animate-pulse" aria-label="Memuat foto" />
                    ) : photo.state === 'error' ? (
                      <div className="flex flex-col items-center gap-gutter-xs text-light-on-surface-variant">
                        <span className="material-symbols-outlined text-headline-sm text-light-error" aria-hidden="true">
                          broken_image
                        </span>
                        <span className="font-body text-body-sm">Gagal memuat foto.</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setZoom({ url: photo.url, label: slot.label })}
                        aria-label={`Perbesar ${slot.label}`}
                        className="relative w-full h-44 group cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary"
                      >
                        <img src={photo.url} alt={slot.label} className="w-full h-44 object-cover" />
                        <span className="absolute inset-0 flex items-center justify-center bg-sidebar-navy/0 group-hover:bg-sidebar-navy/30 transition-colors duration-state-change">
                          <span className="material-symbols-outlined text-headline-sm text-white opacity-0 group-hover:opacity-100 transition-opacity duration-state-change" aria-hidden="true">
                            zoom_in
                          </span>
                        </span>
                      </button>
                    )}
                  </div>
                  <figcaption className="p-3 border-t border-light-outline-variant">
                    <span className="font-label text-label-md text-light-on-surface">{slot.label}</span>
                  </figcaption>
                </figure>
              );
            })}
          </div>
        </div>

        <footer className="px-6 py-4 border-t border-light-outline-variant bg-light-surface-container-low flex flex-col gap-gutter-sm">
          {actionError && (
            <div
              role="alert"
              className="flex items-start gap-gutter-sm p-3.5 rounded bg-light-error-container text-light-on-error-container"
            >
              <span className="material-symbols-outlined text-headline-sm shrink-0" aria-hidden="true">
                error
              </span>
              <p className="font-body text-body-sm">{actionError}</p>
            </div>
          )}
          <button
            type="button"
            onClick={() => void toggleStatus()}
            disabled={toggling}
            className={`inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded transition-colors duration-state-change disabled:opacity-60 ${
              status === 'normal'
                ? 'bg-amber text-on-amber hover:opacity-90'
                : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container'
            }`}
          >
            <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
              flag
            </span>
            <span className="font-label text-label-lg whitespace-nowrap">
              {status === 'normal' ? 'Tandai Perlu Cek' : 'Batalkan Tanda'}
            </span>
          </button>
        </footer>
      </div>

      {zoom && (
        <div
          ref={lightboxRef}
          role="dialog"
          aria-modal="true"
          aria-label={zoom.label}
          onClick={(e) => {
            // Jangan teruskan ke overlay drawer: hanya lightbox yang menutup.
            e.stopPropagation();
            setZoom(null);
          }}
          className="fixed inset-0 z-[60] bg-sidebar-navy/90 flex items-center justify-center p-6 cursor-zoom-out overflow-hidden"
        >
          <button
            type="button"
            aria-label="Tutup foto"
            onClick={(e) => {
              e.stopPropagation();
              setZoom(null);
            }}
            className="absolute top-4 right-4 inline-flex items-center justify-center w-10 h-10 rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
              close
            </span>
          </button>
          <img
            src={zoom.url}
            alt={zoom.label}
            onClick={(e) => e.stopPropagation()}
            style={{ transform: `scale(${scale})` }}
            className="max-h-full max-w-full object-contain rounded shadow-2xl cursor-default transition-transform duration-100"
          />
          <p className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-white/10 px-4 py-1.5 font-label text-label-md text-white pointer-events-none">
            Scroll untuk zoom • {Math.round(scale * 100)}%
          </p>
        </div>
      )}
    </div>
  );
}
