import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { ApiError, apiFetch, clearSession, TOKEN_KEY } from '../api';
import { fmtDateTime, fmtKm, fmtKmPerLiter, fmtLiter, fmtRp } from '../format';
import {
  photosMissingCount,
  refuelDistance,
  refuelEfficiency,
  refuelErrorMessage,
  type RefuelRow,
} from '../refuelsTable';

// Drawer kanan detail pengisian: semua field + 3 foto. Read-only.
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

// Lebar drawer bisa diatur dengan menarik sisi kiri (disimpan di localStorage).
const DRAWER_MIN_WIDTH = 360;
const DRAWER_DEFAULT_WIDTH = 448;
const DRAWER_MAX_WIDTH = 1000;
const DRAWER_WIDTH_KEY = 'catat-bbm-detail-drawer-width';

const drawerMaxWidth = () => Math.min(DRAWER_MAX_WIDTH, window.innerWidth - 80);

const clampDrawerWidth = (value: number) =>
  Math.min(drawerMaxWidth(), Math.max(DRAWER_MIN_WIDTH, value));

// ISO → nilai input datetime-local (waktu lokal browser).
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function RefuelDetailDrawer({
  record,
  plateNumber,
  driverName,
  canEdit,
  onClose,
  onSaved,
}: {
  record: RefuelRow;
  plateNumber: string | null;
  driverName: string | null;
  canEdit: boolean;
  onClose: () => void;
  onSaved: (updated: RefuelRow) => void;
}) {
  const [photos, setPhotos] = useState<Record<PhotoSlotKey, PhotoState | null>>({
    photoStart: null,
    photoEnd: null,
    photoReceipt: null,
  });
  // Form koreksi angka + tanggal, hanya untuk superadmin.
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    kmStart: String(record.kmStart),
    kmEnd: String(record.kmEnd),
    liters: String(Number(record.liters)),
    cost: String(Number(record.cost)),
    refuelAt: toLocalInput(record.refuelAt),
  });
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [confirmArchive, setConfirmArchive] = useState(false);
  // Lebar panel: tarik sisi kiri atau panah kiri/kanan saat handle fokus.
  const [drawerWidth, setDrawerWidth] = useState(() => {
    const saved = Number(localStorage.getItem(DRAWER_WIDTH_KEY));
    return Number.isFinite(saved) && saved > 0 ? clampDrawerWidth(saved) : DRAWER_DEFAULT_WIDTH;
  });
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);

  useEffect(() => {
    localStorage.setItem(DRAWER_WIDTH_KEY, String(drawerWidth));
  }, [drawerWidth]);

  const onResizeStart = (e: ReactPointerEvent<HTMLDivElement>) => {
    dragRef.current = { startX: e.clientX, startWidth: drawerWidth };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onResizeMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    setDrawerWidth(
      clampDrawerWidth(dragRef.current.startWidth + (dragRef.current.startX - e.clientX)),
    );
  };
  const onResizeEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };
  const onResizeKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setDrawerWidth((w) => clampDrawerWidth(w + 32));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setDrawerWidth((w) => clampDrawerWidth(w - 32));
    }
  };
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

  const startEdit = () => {
    setEditForm({
      kmStart: String(record.kmStart),
      kmEnd: String(record.kmEnd),
      liters: String(Number(record.liters)),
      cost: String(Number(record.cost)),
      refuelAt: toLocalInput(record.refuelAt),
    });
    setEditError(null);
    setEditing(true);
  };

  const saveEdit = async () => {
    setSaving(true);
    setEditError(null);
    try {
      const updated = await apiFetch<RefuelRow>(`/admin/refuels/${record.id}`, {
        method: 'PATCH',
        body: {
          kmStart: Number(editForm.kmStart),
          kmEnd: Number(editForm.kmEnd),
          liters: Number(editForm.liters),
          cost: Number(editForm.cost),
          refuelAt: new Date(editForm.refuelAt).toISOString(),
        },
      });
      onSaved(updated);
      setEditing(false);
    } catch (err) {
      setEditError(refuelErrorMessage(err instanceof ApiError ? err.code : 'UNKNOWN'));
    } finally {
      setSaving(false);
    }
  };

  const performArchive = async () => {
    const next = !record.archivedAt;
    setArchiving(true);
    setArchiveError(null);
    try {
      const updated = await apiFetch<RefuelRow>(`/admin/refuels/${record.id}/archive`, {
        method: 'PATCH',
        body: { archived: next },
      });
      onSaved(updated);
      setConfirmArchive(false);
    } catch (err) {
      setArchiveError(refuelErrorMessage(err instanceof ApiError ? err.code : 'UNKNOWN'));
    } finally {
      setArchiving(false);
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
        style={{ width: drawerWidth, maxWidth: '100vw' }}
        className="relative h-full bg-light-surface-container-lowest border-l border-light-outline-variant shadow-xl flex flex-col"
      >
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Ubah lebar panel detail"
          aria-valuemin={DRAWER_MIN_WIDTH}
          aria-valuemax={Math.round(drawerMaxWidth())}
          aria-valuenow={Math.round(drawerWidth)}
          tabIndex={0}
          onPointerDown={onResizeStart}
          onPointerMove={onResizeMove}
          onPointerUp={onResizeEnd}
          onPointerCancel={onResizeEnd}
          onKeyDown={onResizeKey}
          className="absolute inset-y-0 left-0 z-10 w-1.5 cursor-col-resize touch-none bg-transparent transition-colors hover:bg-emerald/40 focus-visible:bg-emerald/40 focus-visible:outline-none"
        />
        <header className="flex items-start justify-between gap-gutter-md px-6 py-4 border-b border-light-outline-variant">
          <div className="min-w-0">
            <h2 id="refuel-detail-title" className="font-headline text-headline-sm text-light-on-surface">
              Detail Transaksi BBM
            </h2>
            <p className="font-mono text-mono-sm text-light-on-surface-variant mt-0.5 truncate">
              {plateNumber ?? '—'} • {driverName ?? '—'}
            </p>
          </div>
          <div className="flex items-center gap-gutter-xs shrink-0">
            {canEdit && !editing ? (
              <button
                type="button"
                aria-label="Edit transaksi"
                onClick={startEdit}
                className="inline-flex items-center justify-center w-8 h-8 rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface"
              >
                <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                  edit
                </span>
              </button>
            ) : null}
            <button
              type="button"
              aria-label="Tutup detail"
              onClick={onClose}
              className="inline-flex items-center justify-center w-8 h-8 rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface"
            >
              <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                close
              </span>
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-gutter-md">
          {editing ? (
            <section className="rounded border border-light-outline-variant bg-light-surface-container-low p-4 flex flex-col gap-gutter-sm">
              <h3 className="font-title text-title-sm text-light-on-surface">Koreksi Transaksi</h3>
              {editError ? (
                <p role="alert" className="font-body text-body-sm text-light-error">
                  {editError}
                </p>
              ) : null}
              <div className="grid grid-cols-2 gap-gutter-sm">
                {(
                  [
                    ['kmStart', 'KM Awal', 'number'],
                    ['kmEnd', 'KM Akhir', 'number'],
                    ['liters', 'Jumlah Liter', 'number'],
                    ['cost', 'Total Biaya', 'number'],
                  ] as const
                ).map(([field, label, type]) => (
                  <label key={field} className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">{label}</span>
                    <input
                      type={type}
                      min="0"
                      step={field === 'liters' ? '0.01' : '1'}
                      value={editForm[field]}
                      onChange={(e) => setEditForm((f) => ({ ...f, [field]: e.target.value }))}
                      className="w-full px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-md text-light-on-surface focus:outline-none focus:ring-2 focus:ring-light-secondary"
                    />
                  </label>
                ))}
                <label className="flex flex-col gap-1 col-span-2">
                  <span className="font-label text-label-sm text-light-on-surface-variant">Waktu Pengisian</span>
                  <input
                    type="datetime-local"
                    value={editForm.refuelAt}
                    onChange={(e) => setEditForm((f) => ({ ...f, refuelAt: e.target.value }))}
                    className="w-full px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-md text-light-on-surface focus:outline-none focus:ring-2 focus:ring-light-secondary"
                  />
                </label>
              </div>
              <div className="flex gap-gutter-sm justify-end">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  disabled={saving}
                  className="px-4 py-2 rounded border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container disabled:opacity-60"
                >
                  <span className="font-label text-label-md">Batal</span>
                </button>
                <button
                  type="button"
                  onClick={() => void saveEdit()}
                  disabled={saving}
                  className="px-4 py-2 rounded bg-emerald text-on-emerald hover:bg-emerald-container hover:text-on-emerald-container disabled:opacity-60"
                >
                  <span className="font-label text-label-md">{saving ? 'Menyimpan…' : 'Simpan'}</span>
                </button>
              </div>
            </section>
          ) : null}

          <div className="flex items-center gap-gutter-sm">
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

          {canEdit ? (
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setConfirmArchive((value) => !value)}
                disabled={archiving}
                className="self-start inline-flex items-center gap-1.5 rounded border border-light-outline-variant px-3 py-1.5 font-label text-label-md text-light-on-surface hover:bg-light-surface-container disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                  {record.archivedAt ? 'unarchive' : 'archive'}
                </span>
                {record.archivedAt ? 'Aktifkan Kembali' : 'Arsipkan Transaksi'}
              </button>

              {confirmArchive ? (
                <div
                  role="alertdialog"
                  aria-label="Konfirmasi arsip"
                  className="flex flex-col gap-2 rounded border border-light-outline-variant bg-light-surface-container-low p-3"
                >
                  <p className="font-body text-body-sm text-light-on-surface">
                    {record.archivedAt
                      ? 'Aktifkan kembali transaksi ini?'
                      : 'Arsipkan transaksi ini? Data dan foto tetap tersimpan dan bisa diaktifkan kembali.'}
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmArchive(false)}
                      disabled={archiving}
                      className="rounded border border-light-outline-variant px-3 py-1 font-label text-label-md text-light-on-surface hover:bg-light-surface-container disabled:opacity-60"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={() => void performArchive()}
                      disabled={archiving}
                      className={`rounded px-3 py-1 font-label text-label-md disabled:opacity-60 ${
                        record.archivedAt
                          ? 'bg-emerald text-on-emerald'
                          : 'bg-amber text-on-amber'
                      }`}
                    >
                      {archiving
                        ? 'Memproses...'
                        : record.archivedAt
                          ? 'Ya, Aktifkan'
                          : 'Ya, Arsipkan'}
                    </button>
                  </div>
                </div>
              ) : null}

              {archiveError ? (
                <p role="alert" className="font-body text-body-sm text-light-error">
                  {archiveError}
                </p>
              ) : null}
            </div>
          ) : null}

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

          {/* Foto sejajar otomatis: 1 kolom saat sempit, 2-3 kolom saat drawer
              dilebarkan, supaya semua foto terlihat tanpa scroll. */}
          <div
            className="grid gap-gutter-md"
            style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}
          >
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
