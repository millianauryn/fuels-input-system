import { useState } from 'react';
import { apiFetch } from '../api';
import {
  ACTION_BADGE,
  ACTION_LABEL,
  ROLE_BADGE,
  ROLE_LABEL,
  inDateRange,
  renderChanges,
  type AuditRow,
} from '../audit';
import ErrorState from '../components/ErrorState';
import { PageShell } from '../components/Layout';
import { fmtDateTime } from '../format';
import { useApi } from '../hooks/useApi';
import type { RefuelRow } from '../refuelsTable';
import type { VehicleRow } from '../vehicle';

// Layar 2: log audit transaksi BBM (verifikasi status normal ↔ perlu_cek).
// shortcut: filter action/from/to diterapkan di klien atas hasil satu fetch;
// READ-ONLY, tanpa undo dan export (ruling).
const LOG_LIMIT = 500;

const INPUT_CLASS =
  'w-full px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm focus:outline-none focus:ring-2 focus:ring-light-secondary';

const ACTION_FILTERS = [
  { value: '', label: 'Semua Aksi' },
  { value: 'flag', label: 'Ubah Status' },
];

export default function AuditTransactions() {
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const { data, error, loading, refetch } = useApi<AuditRow[]>(
    () => apiFetch<AuditRow[]>(`/admin/audit-logs?entity=refuel&limit=${LOG_LIMIT}`),
    [],
  );

  // Resolusi No. Polisi dari refuel id → vehicleId. GET /refuels hanya
  // mengembalikan 50 transaksi terbaru, jadi baris lama tampil "—".
  const { data: refuels } = useApi<RefuelRow[]>(() => apiFetch<RefuelRow[]>('/refuels'), []);
  const { data: vehicles } = useApi<VehicleRow[]>(() => apiFetch<VehicleRow[]>('/admin/vehicles'), []);
  const plateByRefuelId = new Map((refuels ?? []).map((r): [string, string] => [r.id, r.vehicleId]));
  const plateByVehicleId = new Map((vehicles ?? []).map((v): [string, string] => [v.id, v.plateNumber]));

  const rows = (data ?? []).filter(
    (r) => (action === '' || r.action === action) && inDateRange(r.createdAt, from, to),
  );

  return (
    <PageShell
      title="Log Audit Transaksi"
      description="Riwayat verifikasi dan perubahan transaksi BBM oleh super admin"
    >
      {loading ? (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm p-gutter-xl flex items-center justify-center gap-gutter-sm">
          <span className="material-symbols-outlined text-light-on-surface-variant text-headline-sm" aria-hidden="true">
            progress_activity
          </span>
          <p className="font-body text-body-md text-light-on-surface-variant">Memuat log audit transaksi…</p>
        </section>
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <>
          <section
            aria-label="Filter Log Audit Transaksi"
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 shadow-sm"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm items-end">
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="filter-action" className="font-label text-label-md text-light-on-surface-variant">
                  Aksi
                </label>
                <select
                  id="filter-action"
                  value={action}
                  onChange={(e) => setAction(e.target.value)}
                  className={INPUT_CLASS}
                >
                  {ACTION_FILTERS.map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="filter-from" className="font-label text-label-md text-light-on-surface-variant">
                  Dari
                </label>
                <input
                  id="filter-from"
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="filter-to" className="font-label text-label-md text-light-on-surface-variant">
                  Sampai
                </label>
                <input
                  id="filter-to"
                  type="date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          </section>

          <section
            aria-label="Riwayat Audit Transaksi BBM"
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden shadow-sm"
          >
            <div className="px-5 py-3.5 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Menampilkan{' '}
                <span className="font-semibold text-light-on-surface tabular-nums">{rows.length}</span>{' '}
                catatan audit transaksi
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Maks. {LOG_LIMIT} catatan terbaru.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    {['Waktu', 'Aktor', 'Kendaraan', 'Refuel ID', 'Aksi', 'Perubahan'].map((label) => (
                      <th key={label} scope="col" className="px-4 py-3 text-light-on-surface-variant whitespace-nowrap">
                        <span className="font-label text-label-md uppercase tracking-wider">{label}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center">
                        <p className="font-body text-body-md text-light-on-surface-variant">
                          {(data ?? []).length === 0
                            ? 'Belum ada log audit transaksi.'
                            : 'Tidak ada log pada filter ini.'}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    rows.map((row) => {
                      const lines = renderChanges(row.changes);
                      const vehicleId = plateByRefuelId.get(row.entityId);
                      const plate = vehicleId ? plateByVehicleId.get(vehicleId) : undefined;
                      return (
                        <tr
                          key={row.id}
                          className="hover:bg-light-surface-container-low transition-colors duration-state-change align-top"
                        >
                          <td className="px-4 py-4 whitespace-nowrap">
                            <span className="font-body text-body-sm text-light-on-surface tabular-nums">
                              {fmtDateTime(row.createdAt)}
                            </span>
                          </td>
                          <td className="px-4 py-4 whitespace-nowrap">
                            <div className="flex flex-col gap-gutter-xs items-start">
                              <span className="font-label text-label-lg text-light-on-surface">
                                {row.actorName ?? row.actorId}
                              </span>
                              <span
                                className={`font-label text-label-md px-2.5 py-1 rounded-full ${
                                  ROLE_BADGE[row.actorRole] ??
                                  'bg-light-surface-container-low text-light-on-surface-variant'
                                }`}
                              >
                                {ROLE_LABEL[row.actorRole] ?? row.actorRole}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-4 whitespace-nowrap">
                            <span className="font-mono text-mono-sm px-2 py-0.5 rounded-sm bg-light-surface-container-low text-light-on-surface border border-light-outline-variant">
                              {plate ?? '—'}
                            </span>
                          </td>
                          <td className="px-4 py-4 whitespace-nowrap">
                            <span className="font-mono text-mono-sm text-light-on-surface-variant">{row.entityId}</span>
                          </td>
                          <td className="px-4 py-4 whitespace-nowrap">
                            <span
                              className={`font-label text-label-md px-2.5 py-1 rounded-full ${
                                ACTION_BADGE[row.action] ?? 'bg-light-surface-container-low text-light-on-surface-variant'
                              }`}
                            >
                              {ACTION_LABEL[row.action] ?? row.action}
                            </span>
                          </td>
                          <td className="px-4 py-4">
                            {lines.length === 0 ? (
                              <span className="font-body text-body-sm text-light-on-surface-variant">—</span>
                            ) : (
                              <ul className="flex flex-col gap-gutter-xs">
                                {lines.map((line) => (
                                  <li key={line.field} className="flex flex-wrap items-center gap-gutter-xs">
                                    <span className="font-label text-label-md text-light-on-surface">
                                      {line.field}:
                                    </span>
                                    <span className="font-body text-body-sm px-2 py-0.5 rounded bg-light-error-container text-light-on-error-container line-through break-all">
                                      {line.from}
                                    </span>
                                    <span
                                      className="material-symbols-outlined text-light-outline text-body-sm"
                                      aria-hidden="true"
                                    >
                                      arrow_forward
                                    </span>
                                    <span className="font-body text-body-sm px-2 py-0.5 rounded bg-emerald-container text-on-emerald-container break-all">
                                      {line.to}
                                    </span>
                                  </li>
                                ))}
                              </ul>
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
    </PageShell>
  );
}
