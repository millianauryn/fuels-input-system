import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../api';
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
  plateNumber: string | null;
  vehicleBrand: string | null;
  vehicleType: string | null;
  totalKm: number;
  totalLiters: number;
  totalSpend: number;
  avgEfficiency: number | null;
  lastRefuelAt: string | null;
  pendingPhotos: number;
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
  const { data, error, loading, refetch } = useApi<OverviewBody>(
    () => apiFetch<OverviewBody>('/admin/overview'),
    [],
  );

  // Subjudul: bulan berjalan, mis. "Desember 2026".
  const monthLabel = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date());

  // Baris tabel → riwayat pengisian kendaraan itu (param dibaca Task 19).
  const goRefuels = (vehicleId: string) => navigate(`/refuels?vehicleId=${encodeURIComponent(vehicleId)}`);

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
          <section aria-label="Ringkasan KPI Utama" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-gutter-md items-stretch">
            <KpiCard label="Total Pengeluaran BBM (bulan ini)" value={fmtRp(data.monthSpend)} icon="payments" />
            <KpiCard label="Total Liter" value={fmtLiter(data.monthLiters)} icon="local_gas_station" />
            <KpiCard
              label="Efisiensi Rata-rata"
              value={fmtKmPerLiter(data.avgEfficiency)}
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
                    {['Driver', 'Kendaraan', 'Jenis', 'Total KM', 'Total Liter', 'Total Pengeluaran', 'Efisiensi', 'Pengisian Terakhir Bulan Ini', 'Foto Pending'].map(
                      (label, i) => (
                        <th
                          key={label}
                          scope="col"
                          className={`px-4 py-3 text-light-on-surface-variant whitespace-nowrap ${i >= 3 && i <= 6 ? 'text-right' : ''}`}
                        >
                          <span className="font-label text-label-md uppercase tracking-wider">{label}</span>
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {data.perDriver.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-6 text-center">
                        <p className="font-body text-body-md text-light-on-surface-variant">
                          Belum ada kendaraan dengan driver ter-assign.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    data.perDriver.map((row) => (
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
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {row.pendingPhotos > 0 ? (
                            <span className="font-label text-label-md px-2.5 py-1 rounded-full bg-amber-container text-on-amber-container whitespace-nowrap">
                              {row.pendingPhotos} foto belum lengkap
                            </span>
                          ) : (
                            <span className="font-body text-body-sm text-light-on-surface-variant">—</span>
                          )}
                        </td>
                      </tr>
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
