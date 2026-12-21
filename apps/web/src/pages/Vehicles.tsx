import { useState } from 'react';
import { ApiError, apiFetch } from '../api';
import ErrorState from '../components/ErrorState';
import { PageShell } from '../components/Layout';
import IssueCodeModal from '../components/IssueCodeModal';
import VehicleFormModal from '../components/VehicleFormModal';
import { useApi } from '../hooks/useApi';
import { vehicleErrorMessage, type VehicleRow } from '../vehicle';

// shortcut: tanpa paginasi, search, dan filter; tambahkan saat daftar
// kendaraan membesar. Tidak ada DELETE (ruling) — nonaktifkan lewat toggle.

export default function Vehicles() {
  const { data, error, loading, refetch } = useApi<VehicleRow[]>(
    () => apiFetch<VehicleRow[]>('/admin/vehicles'),
    [],
  );
  const [formVehicle, setFormVehicle] = useState<VehicleRow | null | undefined>(undefined);
  // undefined = modal tertutup; null = tambah; VehicleRow = edit.
  const [issueGlobal, setIssueGlobal] = useState(false);
  const [deactivateTarget, setDeactivateTarget] = useState<VehicleRow | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);
  // Hapus permanen kendaraan + riwayat BBM-nya (keputusan produk).
  const [deleteTarget, setDeleteTarget] = useState<VehicleRow | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteNotice, setDeleteNotice] = useState<string | null>(null);

  const applyDelete = async (v: VehicleRow) => {
    setDeletingId(v.id);
    setDeleteError(null);
    setDeleteNotice(null);
    try {
      const result = await apiFetch<{ deletedRefuels?: number }>(
        `/admin/vehicles/${v.id}`,
        { method: 'DELETE' },
      );
      setDeleteNotice(
        result.deletedRefuels
          ? `Kendaraan ${v.plateNumber} dan ${result.deletedRefuels} transaksi BBM-nya dihapus permanen.`
          : `Kendaraan ${v.plateNumber} dihapus permanen.`,
      );
      refetch();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setDeleteError(vehicleErrorMessage(code));
    } finally {
      setDeletingId(null);
      setDeleteTarget(null);
    }
  };

  const applyActive = async (v: VehicleRow, active: boolean) => {
    setTogglingId(v.id);
    setToggleError(null);
    try {
      await apiFetch(`/admin/vehicles/${v.id}`, { method: 'PATCH', body: { active } });
      refetch();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setToggleError(vehicleErrorMessage(code));
    } finally {
      setTogglingId(null);
    }
  };

  // Nonaktifkan lewat konfirmasi; aktifkan kembali langsung.
  const handleToggleClick = (v: VehicleRow) => {
    if (v.active) setDeactivateTarget(v);
    else void applyActive(v, true);
  };


  const vehicles = data ?? [];

  return (
    <PageShell
      title="Data Master Kendaraan"
      description="Kelola daftar kendaraan armada dan otorisasi pengisian BBM"
    >
      {loading ? (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm p-gutter-xl flex items-center justify-center gap-gutter-sm">
          <span className="material-symbols-outlined text-light-on-surface-variant text-headline-sm" aria-hidden="true">
            progress_activity
          </span>
          <p className="font-body text-body-md text-light-on-surface-variant">Memuat daftar kendaraan…</p>
        </section>
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Menampilkan <span className="font-semibold text-light-on-surface tabular-nums">{vehicles.length}</span>{' '}
              unit kendaraan
            </p>
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() => setIssueGlobal(true)}
                className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded bg-amber-container text-on-amber-container hover:bg-amber hover:text-on-amber focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary transition-colors duration-state-change shrink-0"
              >
                <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                  key
                </span>
                <span className="font-label text-label-lg whitespace-nowrap">Kode Edit Profil (Semua Driver)</span>
              </button>
              <button
                type="button"
                onClick={() => setFormVehicle(null)}
                className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded bg-emerald text-on-emerald hover:bg-emerald-container hover:text-on-emerald-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary transition-colors duration-state-change shrink-0"
              >
                <span className="font-label text-label-lg whitespace-nowrap">+ Tambah Kendaraan</span>
              </button>
            </div>
          </div>

          {toggleError && (
            <div
              role="alert"
              className="flex items-start gap-gutter-sm p-3.5 rounded bg-light-error-container text-light-on-error-container"
            >
              <span className="material-symbols-outlined text-headline-sm shrink-0" aria-hidden="true">
                error
              </span>
              <p className="font-body text-body-sm">{toggleError}</p>
            </div>
          )}

          {deleteNotice && (
            <div
              role="status"
              className="flex items-start gap-gutter-sm p-3.5 rounded bg-emerald-tint text-on-emerald-tint"
            >
              <span className="material-symbols-outlined text-headline-sm shrink-0" aria-hidden="true">
                check_circle
              </span>
              <p className="font-body text-body-sm">{deleteNotice}</p>
            </div>
          )}

          {deleteError && (
            <div
              role="alert"
              className="flex items-start gap-gutter-sm p-3.5 rounded bg-light-error-container text-light-on-error-container"
            >
              <span className="material-symbols-outlined text-headline-sm shrink-0" aria-hidden="true">
                error
              </span>
              <p className="font-body text-body-sm">{deleteError}</p>
            </div>
          )}

          <section
            aria-label="Daftar Kendaraan"
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden shadow-sm"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    {['No. Polisi', 'Merek', 'Tahun', 'Jenis', 'Transmisi', 'No. Rangka', 'Driver', 'Status'].map(
                      (label) => (
                        <th key={label} scope="col" className="px-4 py-3 text-light-on-surface-variant whitespace-nowrap">
                          <span className="font-label text-label-md uppercase tracking-wider">{label}</span>
                        </th>
                      ),
                    )}
                    <th scope="col" className="px-4 py-3 text-right text-light-on-surface-variant whitespace-nowrap">
                      <span className="font-label text-label-md uppercase tracking-wider">Aksi</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {vehicles.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-6 text-center">
                        <p className="font-body text-body-md text-light-on-surface-variant">Belum ada kendaraan.</p>
                      </td>
                    </tr>
                  ) : (
                    vehicles.map((v) => (
                      <tr key={v.id} className="hover:bg-light-surface-container-low transition-colors duration-state-change">
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span className="font-mono text-mono-sm px-2 py-0.5 rounded-sm bg-light-surface-container-low text-light-on-surface border border-light-outline-variant w-fit">
                            {v.plateNumber}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span className="font-body text-body-md text-light-on-surface">{v.brand}</span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span className="font-body text-body-md text-light-on-surface tabular-nums">{v.year}</span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span className="font-body text-body-sm text-light-on-surface">{v.vehicleType}</span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span className="font-body text-body-sm text-light-on-surface capitalize">{v.transmission}</span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span className="font-mono text-mono-sm text-light-on-surface-variant">{v.chassisNumber}</span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span className="font-label text-label-lg text-light-on-surface">{v.driverName ?? '—'}</span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            className={`font-label text-label-md px-2.5 py-1 rounded-full whitespace-nowrap ${
                              v.active
                                ? 'bg-emerald-container text-on-emerald-container'
                                : 'bg-light-surface-container-high text-light-on-surface'
                            }`}
                          >
                            {v.active ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-gutter-xs">
                            <button
                              type="button"
                              onClick={() => setFormVehicle(v)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low transition-colors duration-state-change"
                            >
                              <span className="font-label text-label-md">Edit</span>
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === v.id}
                              onClick={() => {
                                setDeleteError(null);
                                setDeleteTarget(v);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-light-error bg-light-surface-container-lowest text-light-error hover:bg-light-error-container transition-colors duration-state-change disabled:opacity-60"
                            >
                              <span className="font-label text-label-md">Hapus</span>
                            </button>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={v.active}
                              aria-label={v.active ? `Nonaktifkan ${v.plateNumber}` : `Aktifkan ${v.plateNumber}`}
                              disabled={togglingId === v.id}
                              onClick={() => handleToggleClick(v)}
                              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-state-change disabled:opacity-60 ${
                                v.active ? 'bg-emerald' : 'bg-light-surface-container-high'
                              }`}
                            >
                              <span
                                className={`inline-block h-3.5 w-3.5 rounded-full bg-light-surface-container-lowest transform transition-transform duration-state-change ${
                                  v.active ? 'translate-x-[18px]' : 'translate-x-[3px]'
                                }`}
                              />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {formVehicle !== undefined && (
        <VehicleFormModal
          vehicle={formVehicle}
          onClose={() => setFormVehicle(undefined)}
          onSaved={() => {
            refetch();
            setFormVehicle(undefined);
          }}
        />
      )}

      {issueGlobal && <IssueCodeModal vehicle={null} onClose={() => setIssueGlobal(false)} />}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-sidebar-navy/70 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-vehicle-title"
            className="w-full max-w-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-xl p-6 flex flex-col gap-gutter-lg"
          >
            <div className="flex items-start gap-gutter-sm">
              <span className="material-symbols-outlined text-light-error text-headline-sm shrink-0" aria-hidden="true">
                delete_forever
              </span>
              <div>
                <h2 id="delete-vehicle-title" className="font-headline text-headline-sm text-light-on-surface">
                  Hapus permanen kendaraan ini?
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  {deleteTarget.plateNumber} akan dihapus bersama SELURUH riwayat BBM dan
                  fotonya di server. Tindakan ini tidak bisa dibatalkan. Jika hanya ingin
                  menghentikan pemakaian, nonaktifkan saja.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low transition-colors duration-state-change"
              >
                <span className="font-label text-label-lg">Batal</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = deleteTarget;
                  setDeleteTarget(null);
                  void applyDelete(target);
                }}
                disabled={deletingId !== null}
                className="px-4 py-2 rounded bg-light-error text-light-on-error hover:opacity-90 transition-colors duration-state-change disabled:opacity-60"
              >
                <span className="font-label text-label-lg">Hapus Permanen</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {deactivateTarget && (
        <div className="fixed inset-0 z-50 bg-sidebar-navy/70 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="deactivate-title"
            className="w-full max-w-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-xl p-6 flex flex-col gap-gutter-lg"
          >
            <div className="flex items-start gap-gutter-sm">
              <span className="material-symbols-outlined text-light-error text-headline-sm shrink-0" aria-hidden="true">
                power_settings_new
              </span>
              <div>
                <h2 id="deactivate-title" className="font-headline text-headline-sm text-light-on-surface">
                  Nonaktifkan kendaraan ini?
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  {deactivateTarget.plateNumber} tidak akan dipakai untuk pengisian BBM baru. Data riwayat tetap
                  tersimpan.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setDeactivateTarget(null)}
                className="px-4 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low transition-colors duration-state-change"
              >
                <span className="font-label text-label-lg">Batal</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = deactivateTarget;
                  setDeactivateTarget(null);
                  void applyActive(target, false);
                }}
                disabled={togglingId !== null}
                className="px-4 py-2 rounded bg-light-error text-light-on-error hover:opacity-90 transition-colors duration-state-change disabled:opacity-60"
              >
                <span className="font-label text-label-lg">Nonaktifkan</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}
