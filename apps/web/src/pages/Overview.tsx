import { Fragment, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../api';
import { useAuth } from '../auth';
import ErrorState from '../components/ErrorState';
import KpiCard from '../components/KpiCard';
import { PageShell } from '../components/Layout';
import { fmtDateTime, fmtKm, fmtKmPerLiter, fmtLiter, fmtRp } from '../format';
import { useApi } from '../hooks/useApi';

// shortcut: tanpa grafik tren, filter, dan pagination — data bulan berjalan
// saja; tambahkan saat kebutuhan riwayat muncul.
type PerDriver = {
  vehicleId: string;
  driverId: string | null;
  driverName: string | null;
  driverUsername: string | null;
  driverBranch: string | null;
  driverArea: string | null;
  plateNumber: string | null;
  vehicleBrand: string | null;
  vehicleType: string | null;
  totalKm: number;
  totalLiters: number;
  totalSpend: number;
  avgEfficiency: number | null;
  lastRefuelAt: string | null;
};

type OverviewBody = {
  monthSpend: number;
  monthLiters: number;
  avgEfficiency: number | null;
  perDriver: PerDriver[];
};

const TITLE = 'Monitoring Konsumsi BBM Armada';

export default function Overview() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data, error, loading, refetch } = useApi<OverviewBody>(
    () => apiFetch<OverviewBody>('/admin/overview'),
    [],
    { pollMs: 30_000 },
  );
  const [areaFilter, setAreaFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [search, setSearch] = useState('');

  // Subjudul: bulan berjalan, mis. "Desember 2026".
  const monthLabel = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date());

  // Baris tabel → riwayat pengisian kendaraan itu (param dibaca Task 19).
  const goRefuels = (vehicleId: string) => navigate(`/refuels?vehicleId=${encodeURIComponent(vehicleId)}`);

  const unique = (values: (string | null)[]) =>
    [...new Set(values.filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b));
  // Observer yang dibatasi cabang tidak boleh memilih "Semua Cabang".
  const showAllBranches = user?.role !== 'observer' || user.allBranches === true;
  const areas = unique((data?.perDriver ?? []).map((row) => row.driverArea));
  const branches = unique(
    (data?.perDriver ?? [])
      .filter((row) => !areaFilter || row.driverArea === areaFilter)
      .map((row) => row.driverBranch),
  );
  const rows = (data?.perDriver ?? []).filter(
    (row) =>
      (!areaFilter || row.driverArea === areaFilter) &&
      (!branchFilter || row.driverBranch === branchFilter) &&
      (!search.trim() ||
        `${row.driverName ?? ''} ${row.driverUsername ?? ''}`
          .toLowerCase()
          .includes(search.trim().toLowerCase())),
  );
  // Kelompokkan driver per cabang (satu cabang bisa >1 driver).
  const byBranch = new Map<string, typeof rows>();
  for (const row of rows) {
    const key = row.driverBranch || 'Tanpa Cabang';
    byBranch.set(key, [...(byBranch.get(key) ?? []), row]);
  }
  const groupedRows = [...byBranch.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([branch, drivers]) => ({ branch, drivers }));

  // KPI mengikuti filter: jumlah dari baris yang tampil.
  const shownSpend = rows.reduce((sum, row) => sum + row.totalSpend, 0);
  const shownLiters = rows.reduce((sum, row) => sum + row.totalLiters, 0);
  const shownKm = rows.reduce((sum, row) => sum + row.totalKm, 0);
  const shownEfficiency = shownLiters > 0 ? Math.round((shownKm / shownLiters) * 100) / 100 : null;

  return (
    <PageShell title={TITLE} description={monthLabel}>
      {loading ? (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm p-gutter-xl flex items-center justify-center gap-gutter-sm">
          <span className="material-symbols-outlined text-light-on-surface-variant text-headline-sm" aria-hidden="true">
            progress_activity
          </span>
          <p className="font-body text-body-md text-light-on-surface-variant">Memuat ringkasan armada…</p>
        </section>
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : data ? (
        <>
          <section
            aria-label="Filter Area dan Cabang"
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm px-5 py-4 flex flex-wrap items-end gap-gutter-md"
          >
            <div className="flex flex-col gap-1 min-w-56 flex-1 max-w-sm">
              <label htmlFor="filter-search" className="font-label text-label-md text-light-on-surface">
                Cari Driver
              </label>
              <input
                id="filter-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Nama atau username, mis. DRILIB201"
                className="w-full px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:outline-none focus:ring-2 focus:ring-light-secondary"
              />
            </div>
            <div className="flex flex-col gap-1 min-w-52">
              <label htmlFor="filter-area" className="font-label text-label-md text-light-on-surface">
                Area / Region
              </label>
              <select
                id="filter-area"
                value={areaFilter}
                onChange={(e) => {
                  setAreaFilter(e.target.value);
                  setBranchFilter('');
                }}
                className="w-full px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-md text-light-on-surface focus:outline-none focus:ring-2 focus:ring-light-secondary"
              >
                <option value="">Semua Area</option>
                {areas.map((area) => (
                  <option key={area} value={area}>{area}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1 min-w-52">
              <label htmlFor="filter-branch" className="font-label text-label-md text-light-on-surface">
                Cabang
              </label>
              <select
                id="filter-branch"
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="w-full px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-md text-light-on-surface focus:outline-none focus:ring-2 focus:ring-light-secondary"
              >
                {showAllBranches ? <option value="">Semua Cabang</option> : null}
                {branches.map((branch) => (
                  <option key={branch} value={branch}>{branch}</option>
                ))}
              </select>
            </div>
            {(areaFilter || branchFilter || search) && (
              <button
                type="button"
                onClick={() => { setAreaFilter(''); setBranchFilter(''); setSearch(''); }}
                className="px-3 py-2 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface-variant hover:bg-light-surface-container-low transition-colors"
              >
                Reset Filter
              </button>
            )}
            <p className="font-body text-body-sm text-light-on-surface-variant ml-auto">
              {rows.length} driver ditampilkan
            </p>
          </section>

          <section aria-label="Ringkasan KPI Utama" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-gutter-md items-stretch">
            <KpiCard label="Total Pengeluaran BBM (bulan ini)" value={fmtRp(shownSpend)} icon="payments" />
            <KpiCard label="Total Liter" value={fmtLiter(shownLiters)} icon="local_gas_station" />
            <KpiCard
              label="Efisiensi Rata-rata"
              value={fmtKmPerLiter(shownEfficiency)}
              icon="speed"
              iconClassName="text-emerald"
            />
          </section>

          <section
            aria-label="Rincian Per Driver"
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden shadow-sm"
          >
            <header className="px-5 py-4 border-b border-light-outline-variant">
              <h2 className="font-title text-title-md text-light-on-surface">Rincian Per Driver</h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Klik baris untuk membuka riwayat pengisian kendaraan tersebut
              </p>
            </header>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    {['Driver', 'Area', 'Kendaraan', 'Jenis', 'Total KM', 'Total Liter', 'Total Pengeluaran', 'Efisiensi', 'Pengisian Terakhir Bulan Ini'].map(
                      (label, i) => (
                        <th
                          key={label}
                          scope="col"
                          className={`px-4 py-3 text-light-on-surface-variant whitespace-nowrap ${i >= 4 && i <= 7 ? 'text-right' : ''}`}
                        >
                          <span className="font-label text-label-md uppercase tracking-wider">{label}</span>
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-6 text-center">
                        <p className="font-body text-body-md text-light-on-surface-variant">
                          Tidak ada driver yang cocok dengan filter.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    groupedRows.map((group) => (
                      <Fragment key={group.branch}>
                        <tr className="bg-light-surface-container-low">
                          <td colSpan={9} className="px-4 py-2">
                            <span className="font-label text-label-md uppercase tracking-wider text-light-on-surface-variant">
                              {group.branch}
                            </span>
                            <span className="ml-2 font-body text-body-sm text-light-on-surface-variant">
                              · {group.drivers.length} driver
                            </span>
                          </td>
                        </tr>
                        {group.drivers.map((row) => (
                          <tr
                            key={row.vehicleId}
                            onClick={() => goRefuels(row.vehicleId)}
                            className="cursor-pointer hover:bg-light-surface-container-low transition-colors duration-state-change"
                          >
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => goRefuels(row.vehicleId)}
                                className="font-label text-label-lg text-light-on-surface hover:underline text-left"
                              >
                                {row.driverName ?? '—'}
                              </button>
                              {row.driverUsername ? (
                                <p className="font-label text-label-sm text-light-on-surface-variant">
                                  @{row.driverUsername}
                                </p>
                              ) : null}
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <span className="font-body text-body-sm text-light-on-surface">{row.driverArea || '—'}</span>
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <p className="font-mono text-mono-sm text-light-on-surface">{row.plateNumber ?? '—'}</p>
                              <p className="font-label text-label-sm text-light-on-surface-variant">{row.vehicleBrand ?? '—'}</p>
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <span className="font-body text-body-sm text-light-on-surface">{row.vehicleType ?? '—'}</span>
                            </td>
                            <td className="px-4 py-3.5 text-right whitespace-nowrap">
                              <span className="font-body text-body-sm text-light-on-surface tabular-nums">{fmtKm(row.totalKm)}</span>
                            </td>
                            <td className="px-4 py-3.5 text-right whitespace-nowrap">
                              <span className="font-body text-body-sm text-light-on-surface tabular-nums">
                                {fmtLiter(row.totalLiters)}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-right whitespace-nowrap">
                              <span className="font-label text-label-lg text-light-on-surface tabular-nums">
                                {fmtRp(row.totalSpend)}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-right whitespace-nowrap">
                              <span className="font-body text-body-sm text-light-on-surface tabular-nums">
                                {fmtKmPerLiter(row.avgEfficiency)}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <span className="font-body text-body-sm text-light-on-surface tabular-nums">
                                {fmtDateTime(row.lastRefuelAt)}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </Fragment>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </PageShell>
  );
}
