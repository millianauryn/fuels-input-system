import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiFetch } from '../api';
import { useAuth } from '../auth';
import ErrorState from '../components/ErrorState';
import { PageShell } from '../components/Layout';
import RefuelDetailDrawer from '../components/RefuelDetailDrawer';
import SearchableSelect from '../components/SearchableSelect';
import { fmtDateTime, fmtKm, fmtKmPerLiter, fmtLiter, fmtRp } from '../format';
import { useApi } from '../hooks/useApi';
import {
  photosMissingCount,
  refuelDistance,
  refuelEfficiency,
  REFUEL_STATUS_BADGE,
  REFUEL_STATUS_LABEL,
  type RefuelRow,
} from '../refuelsTable';
import type { UserRow } from '../user';
import type { VehicleRow } from '../vehicle';

// shortcut: tanpa paginasi dan export — server membatasi GET /refuels ke 50
// record terbaru.

const INPUT_CLASS =
  'w-full px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm focus:outline-none focus:ring-2 focus:ring-light-secondary';

export default function Refuels() {
  const { user } = useAuth();
  // Prefill dari link Ringkasan Armada: ?vehicleId= langsung dipakai.
  const [searchParams] = useSearchParams();
  // Semua filter langsung berlaku saat diubah (tanpa tombol Terapkan).
  const [applied, setApplied] = useState(() => ({
    vehicleId: searchParams.get('vehicleId') ?? '',
    from: '',
    to: '',
  }));
  const [areaFilter, setAreaFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [detail, setDetail] = useState<RefuelRow | null>(null);
  // Superadmin bisa menampilkan record terarsip; role lain tidak.
  const [showArchived, setShowArchived] = useState(false);

  const { data, error, loading, refetch } = useApi<RefuelRow[]>(
    () => {
      const qs = new URLSearchParams();
      if (applied.vehicleId) qs.set('vehicleId', applied.vehicleId);
      // Batas hari inklusif dalam UTC eksplisit: server mem-parse string tanpa
      // zona sebagai waktu server (UTC), dan tabel menampilkan wall-clock UTC.
      // Tanpa suffix Z, batas hari bergeser untuk pengguna UTC+7.
      if (applied.from) qs.set('from', `${applied.from}T00:00:00.000Z`);
      if (applied.to) qs.set('to', `${applied.to}T23:59:59.999Z`);
      if (showArchived) qs.set('includeArchived', '1');
      const s = qs.toString();
      return apiFetch<RefuelRow[]>(`/refuels${s ? `?${s}` : ''}`);
    },
    [applied.vehicleId, applied.from, applied.to, showArchived],
    { pollMs: 30_000 },
  );

  // Nopol dan nama driver tidak ada di record pengisian: resolve lewat map
  // client-side dari data master. perDriver di overview hanya memuat driver
  // aktif bulan ini, jadi tidak reliabel untuk riwayat.
  const { data: vehicles } = useApi<VehicleRow[]>(() => apiFetch<VehicleRow[]>('/admin/vehicles'), []);
  const { data: users } = useApi<UserRow[]>(() => apiFetch<UserRow[]>('/admin/users'), []);
  const plateById = new Map((vehicles ?? []).map((v): [string, string] => [v.id, v.plateNumber]));
  const nameById = new Map((users ?? []).map((u): [string, string] => [u.id, u.name]));
  const userById = new Map((users ?? []).map((u) => [u.id, u]));

  const unique = (values: (string | null | undefined)[]) =>
    [...new Set(values.filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b));
  const areas = unique((users ?? []).map((u) => u.area));
  const branches = unique(
    (users ?? []).filter((u) => !areaFilter || u.area === areaFilter).map((u) => u.branch),
  );
  const vehicleOptions = [
    { value: '', label: 'Semua Kendaraan / Driver' },
    ...(vehicles ?? []).map((v) => ({
      value: v.id,
      label: `${v.plateNumber}${v.driverName ? ` • ${v.driverName}` : ''}`,
    })),
  ];

  const rows = data ?? [];
  const filtered = rows.filter((r) => {
    const u = userById.get(r.driverId);
    if (areaFilter && u?.area !== areaFilter) return false;
    if (branchFilter && u?.branch !== branchFilter) return false;
    return true;
  });
  const hasFilter =
    applied.vehicleId !== '' ||
    applied.from !== '' ||
    applied.to !== '' ||
    areaFilter !== '' ||
    branchFilter !== '';

  return (
    <PageShell
      title="Riwayat Transaksi BBM"
      description="Verifikasi transaksi pengisian BBM driver beserta foto odometer dan struk"
    >
      {loading ? (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm p-gutter-xl flex items-center justify-center gap-gutter-sm">
          <span className="material-symbols-outlined text-light-on-surface-variant text-headline-sm" aria-hidden="true">
            progress_activity
          </span>
          <p className="font-body text-body-md text-light-on-surface-variant">Memuat riwayat transaksi…</p>
        </section>
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <>
          <section
            aria-label="Filter Riwayat Transaksi"
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 shadow-sm"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-gutter-sm items-end">
              <div className="lg:col-span-6 flex flex-col gap-gutter-xs">
                <label htmlFor="filter-vehicle" className="font-label text-label-md text-light-on-surface-variant">
                  Kendaraan / Driver
                </label>
                <SearchableSelect
                  id="filter-vehicle"
                  value={applied.vehicleId}
                  options={vehicleOptions}
                  onChange={(vehicleId) => setApplied({ ...applied, vehicleId })}
                  placeholder="Cari kendaraan atau driver..."
                  inputClassName={INPUT_CLASS}
                />
              </div>
              <div className="lg:col-span-3 flex flex-col gap-gutter-xs">
                <label htmlFor="filter-from" className="font-label text-label-md text-light-on-surface-variant">
                  Dari
                </label>
                <input
                  id="filter-from"
                  type="date"
                  value={applied.from}
                  onChange={(e) => setApplied({ ...applied, from: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
              <div className="lg:col-span-3 flex flex-col gap-gutter-xs">
                <label htmlFor="filter-to" className="font-label text-label-md text-light-on-surface-variant">
                  Sampai
                </label>
                <input
                  id="filter-to"
                  type="date"
                  value={applied.to}
                  onChange={(e) => setApplied({ ...applied, to: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div className="mt-gutter-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-gutter-sm items-end">
              <div className="lg:col-span-5 flex flex-col gap-gutter-xs">
                <label htmlFor="filter-area" className="font-label text-label-md text-light-on-surface-variant">
                  Area / Region
                </label>
                <SearchableSelect
                  id="filter-area"
                  value={areaFilter}
                  options={[
                    { value: '', label: 'Semua Area' },
                    ...areas.map((area) => ({ value: area, label: area })),
                  ]}
                  onChange={(value) => {
                    setAreaFilter(value);
                    setBranchFilter('');
                  }}
                  placeholder="Cari area…"
                  inputClassName={INPUT_CLASS}
                />
              </div>
              <div className="lg:col-span-5 flex flex-col gap-gutter-xs">
                <label htmlFor="filter-branch" className="font-label text-label-md text-light-on-surface-variant">
                  Cabang
                </label>
                <SearchableSelect
                  id="filter-branch"
                  value={branchFilter}
                  options={[
                    { value: '', label: 'Semua Cabang' },
                    ...branches.map((branch) => ({ value: branch, label: branch })),
                  ]}
                  onChange={setBranchFilter}
                  placeholder="Cari cabang…"
                  inputClassName={INPUT_CLASS}
                />
              </div>
              <div className="lg:col-span-2 flex flex-col gap-gutter-xs">
                <button
                  type="button"
                  disabled={!hasFilter}
                  onClick={() => {
                    setApplied({ vehicleId: '', from: '', to: '' });
                    setAreaFilter('');
                    setBranchFilter('');
                  }}
                  className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-50 disabled:pointer-events-none transition-colors duration-state-change"
                >
                  <span className="font-label text-label-lg whitespace-nowrap">Reset Filter</span>
                </button>
              </div>
            </div>
          </section>

          <section
            aria-label="Daftar Transaksi Pengisian BBM"
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden shadow-sm"
          >
            <div className="px-5 py-3.5 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Menampilkan{' '}
                <span className="font-semibold text-light-on-surface tabular-nums">{filtered.length}</span>{' '}
                transaksi
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Menampilkan maks. 50 transaksi terbaru.
              </p>
              {user?.role === 'superadmin' ? (
                <label className="flex items-center gap-2 font-body text-body-sm text-light-on-surface cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showArchived}
                    onChange={(e) => setShowArchived(e.target.checked)}
                  />
                  Tampilkan arsip
                </label>
              ) : null}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    {['Tanggal', 'Kendaraan', 'Driver', 'KM Awal', 'KM Akhir', 'Jarak', 'Liter', 'Biaya', 'Efisiensi', 'Foto'].map(
                      (label) => (
                        <th
                          key={label}
                          scope="col"
                          className={`px-4 py-3 text-light-on-surface-variant whitespace-nowrap ${
                            label === 'KM Awal' || label === 'KM Akhir' || label === 'Jarak' || label === 'Liter'
                              ? 'text-right'
                              : label === 'Efisiensi' || label === 'Foto'
                                ? 'text-center'
                                : ''
                          }`}
                        >
                          <span className="font-label text-label-md uppercase tracking-wider">{label}</span>
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-6 text-center">
                        <p className="font-body text-body-md text-light-on-surface-variant">
                          {rows.length === 0 ? 'Belum ada transaksi.' : 'Tidak ada transaksi pada filter ini.'}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filtered.map((r) => {
                      const distance = refuelDistance(r.kmStart, r.kmEnd);
                      const efficiency = refuelEfficiency(distance, Number(r.liters));
                      const missing = photosMissingCount(r);
                      return (
                        <tr
                          key={r.id}
                          onClick={() => setDetail(r)}
                          className="cursor-pointer hover:bg-light-surface-container-low transition-colors duration-state-change"
                        >
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <span className="font-body text-body-sm text-light-on-surface tabular-nums">
                              {fmtDateTime(r.refuelAt)}
                            </span>
                            {r.archivedAt ? (
                              <span className="ml-2 rounded-full bg-light-surface-container px-2 py-0.5 font-label text-label-sm text-light-on-surface-variant">
                                Arsip
                              </span>
                            ) : null}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <span className="font-mono text-mono-sm px-2 py-0.5 rounded-sm bg-light-surface-container-low text-light-on-surface border border-light-outline-variant">
                              {plateById.get(r.vehicleId) ?? r.vehicleId}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <span className="font-label text-label-lg text-light-on-surface">
                              {nameById.get(r.driverId) ?? '—'}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <span className="font-body text-body-sm text-light-on-surface tabular-nums">
                              {fmtKm(r.kmStart)}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <span className="font-body text-body-sm text-light-on-surface tabular-nums">
                              {fmtKm(r.kmEnd)}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <span className="font-label text-label-md text-light-on-surface tabular-nums">
                              +{fmtKm(distance)}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <span className="font-label text-label-lg text-light-on-surface tabular-nums">
                              {fmtLiter(Number(r.liters))}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                              {fmtRp(Number(r.cost))}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-center whitespace-nowrap">
                            <span
                              className={`font-label text-label-md px-2.5 py-1 rounded-full tabular-nums ${
                                efficiency === null
                                  ? 'bg-light-surface-container-low text-light-on-surface-variant'
                                  : 'bg-emerald-container text-on-emerald-container'
                              }`}
                            >
                              {fmtKmPerLiter(efficiency)}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-center whitespace-nowrap">
                            {missing === 0 ? (
                              <span className="font-label text-label-md px-2.5 py-1 rounded-full bg-emerald-container text-on-emerald-container">
                                Lengkap
                              </span>
                            ) : (
                              <span className="font-label text-label-md px-2.5 py-1 rounded-full bg-amber-container text-on-amber-container">
                                {missing} belum lengkap
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {detail && (
        <RefuelDetailDrawer
          record={detail}
          plateNumber={plateById.get(detail.vehicleId) ?? null}
          driverName={nameById.get(detail.driverId) ?? null}
          canEdit={user?.role === 'superadmin'}
          onSaved={(updated) => {
            setDetail(updated);
            refetch();
          }}
          onClose={() => setDetail(null)}
        />
      )}
    </PageShell>
  );
}
