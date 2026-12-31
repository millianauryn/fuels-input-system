import { Fragment, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../api';
import { useAuth } from '../auth';
import ErrorState from '../components/ErrorState';
import KpiCard from '../components/KpiCard';
import { PageShell } from '../components/Layout';
import SearchableSelect from '../components/SearchableSelect';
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

// Baris ringan dari GET /refuels?vehicleId= (maks. 50 terbaru).
type HistoryRow = {
  id: string;
  kmStart: number;
  kmEnd: number;
  liters: string;
  cost: string;
  refuelAt: string;
  status: 'normal' | 'perlu_cek';
};

const STATUS_CHIP: Record<HistoryRow['status'], { label: string; className: string }> = {
  normal: { label: 'Normal', className: 'bg-emerald-container text-on-emerald-container' },
  perlu_cek: { label: 'Perlu Cek', className: 'bg-amber-container text-on-amber-container' },
};

// Rincian riwayat satu kendaraan; dimount hanya saat baris dibuka (lazy fetch).
function VehicleHistory({ vehicleId }: { vehicleId: string }) {
  const { data, error, loading, refetch } = useApi<HistoryRow[]>(
    () => apiFetch<HistoryRow[]>(`/refuels?vehicleId=${encodeURIComponent(vehicleId)}`),
    [vehicleId],
  );
  const navigate = useNavigate();

  return (
    <div className="flex flex-col gap-gutter-sm px-4 py-4 bg-light-surface-container-low">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <p className="font-label text-label-md uppercase tracking-wider text-light-on-surface-variant">
          Riwayat Pengisian
        </p>
        <button
          type="button"
          onClick={() => navigate(`/refuels?vehicleId=${encodeURIComponent(vehicleId)}`)}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container transition-colors duration-state-change"
        >
          Buka halaman riwayat lengkap
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
        </button>
      </div>

      {loading ? (
        <p className="font-body text-body-sm text-light-on-surface-variant">Memuat riwayat…</p>
      ) : error ? (
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <p className="font-body text-body-sm text-light-error flex-1">Gagal memuat riwayat.</p>
          <button
            type="button"
            onClick={refetch}
            className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container transition-colors duration-state-change"
          >
            Coba Lagi
          </button>
        </div>
      ) : (data ?? []).length === 0 ? (
        <p className="font-body text-body-sm text-light-on-surface-variant">
          Belum ada pengisian BBM tercatat.
        </p>
      ) : (
        <ul className="flex flex-col gap-gutter-xs">
          {(data ?? []).map((r) => {
            const distance = r.kmEnd - r.kmStart;
            const chip = STATUS_CHIP[r.status] ?? STATUS_CHIP.normal;
            return (
              <li
                key={r.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2"
              >
                <span className="font-body text-body-sm text-light-on-surface tabular-nums whitespace-nowrap">
                  {fmtDateTime(r.refuelAt)}
                </span>
                <span className="font-mono text-body-sm text-navy-header tabular-nums whitespace-nowrap">
                  KM {fmtKm(r.kmStart)} → {fmtKm(r.kmEnd)}
                  <span className="ml-2 text-light-on-surface-variant">(+{fmtKm(distance)})</span>
                </span>
                <span className="font-body text-body-sm text-light-on-surface tabular-nums whitespace-nowrap">
                  {fmtLiter(Number(r.liters))} • {fmtRp(Number(r.cost))}
                </span>
                <span className={`ml-auto rounded-full px-2.5 py-0.5 font-label text-label-sm ${chip.className}`}>
                  {chip.label}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const TITLE = 'Monitoring Konsumsi BBM Armada';

export default function Overview() {
  const { user } = useAuth();
  const { data, error, loading, refetch } = useApi<OverviewBody>(
    () => apiFetch<OverviewBody>('/admin/overview'),
    [],
    { pollMs: 30_000 },
  );
  const [areaFilter, setAreaFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [search, setSearch] = useState('');
  // Baris terbuka (akordeon): rincian riwayat tampil di bawah baris itu.
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // Cabang yang ditutup: dropdown ada di nama cabang, isi (baris driver) bisa
  // dilipat; default terbuka supaya ringkasan tetap terlihat tanpa klik.
  const [collapsedBranches, setCollapsedBranches] = useState<Set<string>>(new Set());

  // Subjudul: bulan berjalan, mis. "Desember 2026".
  const monthLabel = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date());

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
                inputClassName="w-full px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-md text-light-on-surface focus:outline-none focus:ring-2 focus:ring-light-secondary"
              />
            </div>
            <div className="flex flex-col gap-1 min-w-52">
              <label htmlFor="filter-branch" className="font-label text-label-md text-light-on-surface">
                Cabang
              </label>
              <SearchableSelect
                id="filter-branch"
                value={branchFilter}
                options={[
                  ...(showAllBranches ? [{ value: '', label: 'Semua Cabang' }] : []),
                  ...branches.map((branch) => ({ value: branch, label: branch })),
                ]}
                onChange={setBranchFilter}
                placeholder="Cari cabang…"
                inputClassName="w-full px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-md text-light-on-surface focus:outline-none focus:ring-2 focus:ring-light-secondary"
              />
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
                Klik baris untuk membuka rincian riwayat pengisian kendaraan tersebut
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
                    groupedRows.map((group) => {
                      const collapsed = collapsedBranches.has(group.branch);
                      return (
                      <Fragment key={group.branch}>
                        <tr
                          onClick={() =>
                            setCollapsedBranches((prev) => {
                              const next = new Set(prev);
                              if (next.has(group.branch)) next.delete(group.branch);
                              else next.add(group.branch);
                              return next;
                            })
                          }
                          className="cursor-pointer bg-light-surface-container-low hover:bg-light-surface-container transition-colors duration-state-change"
                        >
                          <td colSpan={9} className="px-4 py-2">
                            <span
                              className={`material-symbols-outlined align-middle text-[18px] text-light-on-surface-variant transition-transform duration-state-change ${collapsed ? '' : 'rotate-90'}`}
                              aria-hidden="true"
                            >
                              chevron_right
                            </span>
                            <span className="ml-1 font-label text-label-md uppercase tracking-wider text-light-on-surface-variant">
                              {group.branch}
                            </span>
                            <span className="ml-2 font-body text-body-sm text-light-on-surface-variant">
                              · {group.drivers.length} driver
                            </span>
                          </td>
                        </tr>
                        {collapsed ? null : group.drivers.map((row) => {
                          const open = expandedId === row.vehicleId;
                          return (
                            <Fragment key={row.vehicleId}>
                              <tr
                                onClick={() => setExpandedId(open ? null : row.vehicleId)}
                                className={`cursor-pointer transition-colors duration-state-change ${
                                  open ? 'bg-light-surface-container-low' : 'hover:bg-light-surface-container-low'
                                }`}
                              >
                                <td className="px-4 py-3.5 whitespace-nowrap">
                                  <div className="flex items-center gap-gutter-xs">
                                    <span
                                      className={`material-symbols-outlined text-[18px] text-light-on-surface-variant transition-transform duration-state-change ${open ? 'rotate-90' : ''}`}
                                      aria-hidden="true"
                                    >
                                      chevron_right
                                    </span>
                                    <div className="min-w-0">
                                      <p className="font-label text-label-lg text-light-on-surface">
                                        {row.driverName ?? '—'}
                                      </p>
                                      {row.driverUsername ? (
                                        <p className="font-label text-label-sm text-light-on-surface-variant">
                                          @{row.driverUsername}
                                        </p>
                                      ) : null}
                                    </div>
                                  </div>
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
                              {open ? (
                                <tr>
                                  <td colSpan={9} className="p-0">
                                    <VehicleHistory vehicleId={row.vehicleId} />
                                  </td>
                                </tr>
                              ) : null}
                            </Fragment>
                          );
                        })}
                      </Fragment>
                    );
                  }))
                }
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </PageShell>
  );
}
