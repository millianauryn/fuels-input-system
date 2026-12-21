import { useState } from 'react';
import { ApiError, apiFetch } from '../api';
import { useAuth } from '../auth';
import DriverCreateModal from '../components/DriverCreateModal';
import ErrorState from '../components/ErrorState';
import { PageShell } from '../components/Layout';
import UserFormModal from '../components/UserFormModal';
import { fmtDateTime } from '../format';
import { useApi } from '../hooks/useApi';
import { userErrorMessage, type UserRow } from '../user';

// shortcut: tanpa paginasi dan search; seluruh user di-fetch lalu role
// difilter di klien (?role= ada di server tapi tidak dipakai). Tidak ada
// DELETE (ruling) — nonaktifkan lewat toggle: user tidak bisa login.

type RoleFilter = 'all' | 'driver' | 'observer' | 'superadmin';

const FILTERS: { value: RoleFilter; label: string }[] = [
  { value: 'all', label: 'Semua' },
  { value: 'driver', label: 'Driver' },
  { value: 'observer', label: 'Observer' },
  { value: 'superadmin', label: 'Super Admin' },
];

// Badge role: Super Admin navy, Driver sky, Observer amber.
const ROLE_BADGE: Record<UserRow['role'], string> = {
  superadmin: 'bg-light-primary text-light-on-primary',
  driver: 'bg-light-secondary-container text-light-on-secondary-container',
  observer: 'bg-amber-container text-on-amber-container',
};

const ROLE_LABEL: Record<UserRow['role'], string> = {
  superadmin: 'Super Admin',
  driver: 'Driver',
  observer: 'Observer',
};

export default function Users() {
  const { user: authUser } = useAuth();
  const { data, error, loading, refetch } = useApi<UserRow[]>(() => apiFetch<UserRow[]>('/admin/users'), []);
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [formUser, setFormUser] = useState<UserRow | null | undefined>(undefined);
  const [showDriverModal, setShowDriverModal] = useState(false);
  // undefined = modal tertutup; null = tambah; UserRow = edit.
  const [deactivateTarget, setDeactivateTarget] = useState<UserRow | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);
  // Hapus permanen akun + kendaraan + riwayat BBM-nya (keputusan produk).
  // Popup konfirmasi menegaskan akibatnya sebelum request dikirim.
  const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteNotice, setDeleteNotice] = useState<string | null>(null);
  // Langkah konfirmasi kedua: nama akun harus diketik persis sebelum hapus.
  const [typeTarget, setTypeTarget] = useState<UserRow | null>(null);
  const [typeConfirm, setTypeConfirm] = useState('');

  const applyDelete = async (u: UserRow) => {
    setDeletingId(u.id);
    setDeleteError(null);
    setDeleteNotice(null);
    try {
      const result = await apiFetch<{
        deletedVehicles?: number;
        deletedRefuels?: number;
      }>(`/admin/users/${u.id}`, { method: 'DELETE' });
      const extra = [
        result.deletedVehicles ? `${result.deletedVehicles} kendaraan` : '',
        result.deletedRefuels ? `${result.deletedRefuels} transaksi BBM` : '',
      ]
        .filter(Boolean)
        .join(' + ');
      setDeleteNotice(
        extra ? `${u.name} dihapus permanen (${extra}).` : `${u.name} dihapus permanen.`,
      );
      refetch();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setDeleteError(userErrorMessage(code));
    } finally {
      setDeletingId(null);
      setDeleteTarget(null);
    }
  };

  const applyActive = async (u: UserRow, active: boolean) => {
    setTogglingId(u.id);
    setToggleError(null);
    try {
      await apiFetch(`/admin/users/${u.id}`, { method: 'PATCH', body: { active } });
      refetch();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setToggleError(userErrorMessage(code));
    } finally {
      setTogglingId(null);
    }
  };

  // Nonaktifkan lewat konfirmasi; aktifkan kembali langsung.
  const handleToggleClick = (u: UserRow) => {
    if (u.active) setDeactivateTarget(u);
    else void applyActive(u, true);
  };

  const users = data ?? [];
  const filtered = roleFilter === 'all' ? users : users.filter((u) => u.role === roleFilter);
  // Opsi cabang untuk scope observer: area diambil dari driver pemilik cabang.
  const areaByBranch = new Map<string, string>();
  for (const u of users) {
    if (u.branch) areaByBranch.set(u.branch, u.area);
    for (const branch of u.branches ?? []) {
      if (!areaByBranch.has(branch)) areaByBranch.set(branch, '');
    }
  }
  const branchOptions = [...areaByBranch.entries()].map(([branch, area]) => ({ branch, area }));

  return (
    <PageShell
      title="Manajemen Driver"
      description="Kelola akun driver dan status aktif pengguna aplikasi mobile"
    >
      {loading ? (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm p-gutter-xl flex items-center justify-center gap-gutter-sm">
          <span className="material-symbols-outlined text-light-on-surface-variant text-headline-sm" aria-hidden="true">
            progress_activity
          </span>
          <p className="font-body text-body-md text-light-on-surface-variant">Memuat daftar user…</p>
        </section>
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Menampilkan <span className="font-semibold text-light-on-surface tabular-nums">{filtered.length}</span>{' '}
              user
            </p>
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() => setShowDriverModal(true)}
                className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded bg-emerald text-on-emerald hover:bg-emerald-container hover:text-on-emerald-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary transition-colors duration-state-change shrink-0"
              >
                <span className="font-label text-label-lg whitespace-nowrap">+ Tambah Driver</span>
              </button>
              <button
                type="button"
                onClick={() => setFormUser(null)}
                className="inline-flex items-center justify-center gap-gutter-xs px-4 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary transition-colors duration-state-change shrink-0"
              >
                <span className="font-label text-label-lg whitespace-nowrap">+ Tambah User</span>
              </button>
            </div>
          </div>

          <div role="tablist" aria-label="Filter Role" className="flex flex-wrap items-center gap-gutter-sm">
            {FILTERS.map(({ value, label }) => {
              const selected = roleFilter === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setRoleFilter(value)}
                  className={`px-3.5 py-1.5 rounded-full transition-colors duration-state-change ${
                    selected
                      ? 'bg-light-primary text-light-on-primary'
                      : 'bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface-container-low'
                  }`}
                >
                  <span className="font-label text-label-md">{label}</span>
                </button>
              );
            })}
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
            aria-label="Daftar User"
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden shadow-sm"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    {['Nama', 'Username', 'Role', 'Status', 'Dibuat'].map((label) => (
                      <th key={label} scope="col" className="px-4 py-3 text-light-on-surface-variant whitespace-nowrap">
                        <span className="font-label text-label-md uppercase tracking-wider">{label}</span>
                      </th>
                    ))}
                    <th scope="col" className="px-4 py-3 text-right text-light-on-surface-variant whitespace-nowrap">
                      <span className="font-label text-label-md uppercase tracking-wider">Aksi</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center">
                        <p className="font-body text-body-md text-light-on-surface-variant">
                          {users.length === 0 ? 'Belum ada user.' : 'Tidak ada user pada filter ini.'}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    // Baris akun sendiri: toggle nonaktif dikunci (server juga
                    // menolak lewat SELF_LOCKOUT); edit tetap boleh karena nama/
                    // HP/sandi sendiri sah diubah.
                    filtered.map((u) => (
                      <tr key={u.id} className="hover:bg-light-surface-container-low transition-colors duration-state-change">
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span className="font-body text-body-md text-light-on-surface">{u.name}</span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">{u.username}</span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            className={`font-label text-label-md px-2.5 py-1 rounded-full whitespace-nowrap ${ROLE_BADGE[u.role]}`}
                          >
                            {ROLE_LABEL[u.role]}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            className={`font-label text-label-md px-2.5 py-1 rounded-full whitespace-nowrap ${
                              u.active
                                ? 'bg-emerald-container text-on-emerald-container'
                                : 'bg-light-surface-container-high text-light-on-surface'
                            }`}
                          >
                            {u.active ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span className="font-body text-body-sm text-light-on-surface-variant">
                            {fmtDateTime(u.createdAt)}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-gutter-xs">
                            <button
                              type="button"
                              onClick={() => setFormUser(u)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low transition-colors duration-state-change"
                            >
                              <span className="font-label text-label-md">Edit</span>
                            </button>
                            {u.id === authUser?.id ? null : (
                              <button
                                type="button"
                                disabled={deletingId === u.id}
                                onClick={() => {
                                  setDeleteError(null);
                                  setDeleteTarget(u);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-light-error bg-light-surface-container-lowest text-light-error hover:bg-light-error-container transition-colors duration-state-change disabled:opacity-60"
                              >
                                <span className="font-label text-label-md">Hapus</span>
                              </button>
                            )}
                            <button
                              type="button"
                              role="switch"
                              aria-checked={u.active}
                              aria-label={u.active ? `Nonaktifkan ${u.name}` : `Aktifkan ${u.name}`}
                              title={u.id === authUser?.id && u.active ? 'Akun sendiri' : undefined}
                              disabled={togglingId === u.id || (u.id === authUser?.id && u.active)}
                              onClick={() => handleToggleClick(u)}
                              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-state-change disabled:opacity-60 ${
                                u.active ? 'bg-emerald' : 'bg-light-surface-container-high'
                              }`}
                            >
                              <span
                                className={`inline-block h-3.5 w-3.5 rounded-full bg-light-surface-container-lowest transform transition-transform duration-state-change ${
                                  u.active ? 'translate-x-[18px]' : 'translate-x-[3px]'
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

      {showDriverModal && (
        <DriverCreateModal
          onClose={() => setShowDriverModal(false)}
          onSaved={() => {
            refetch();
            setShowDriverModal(false);
          }}
        />
      )}

      {formUser !== undefined && (
        <UserFormModal
          user={formUser}
          branchOptions={branchOptions}
          onClose={() => setFormUser(undefined)}
          onSaved={() => {
            refetch();
            setFormUser(undefined);
          }}
        />
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-sidebar-navy/70 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-user-title"
            className="w-full max-w-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-xl p-6 flex flex-col gap-gutter-lg"
          >
            <div className="flex items-start gap-gutter-sm">
              <span className="material-symbols-outlined text-light-error text-headline-sm shrink-0" aria-hidden="true">
                delete_forever
              </span>
              <div>
                <h2 id="delete-user-title" className="font-headline text-headline-sm text-light-on-surface">
                  Hapus permanen user ini?
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  {deleteTarget.name} akan dihapus bersama kendaraannya, SELURUH riwayat BBM,
                  dan foto di server. Tindakan ini tidak bisa dibatalkan. Jika hanya ingin
                  menutup akses, nonaktifkan saja.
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
                  setTypeConfirm('');
                  setTypeTarget(target);
                }}
                className="px-4 py-2 rounded bg-light-error text-light-on-error hover:opacity-90 transition-colors duration-state-change"
              >
                <span className="font-label text-label-lg">Lanjut</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {typeTarget && (
        <div className="fixed inset-0 z-50 bg-sidebar-navy/70 flex items-center justify-center p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-confirm-title"
            className="w-full max-w-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-xl p-6 flex flex-col gap-gutter-lg"
          >
            <div className="flex items-start gap-gutter-sm">
              <span className="material-symbols-outlined text-light-error text-headline-sm shrink-0" aria-hidden="true">
                warning
              </span>
              <div>
                <h2 id="delete-confirm-title" className="font-headline text-headline-sm text-light-on-surface">
                  Konfirmasi terakhir
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  Ketik nama akun <strong className="text-light-on-surface">{typeTarget.name}</strong>{' '}
                  untuk mengaktifkan tombol hapus. Akun, kendaraan, riwayat BBM, dan foto akan hilang
                  permanen.
                </p>
              </div>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="delete-confirm-name" className="font-label text-label-md text-light-on-surface">
                Nama akun
              </label>
              <input
                id="delete-confirm-name"
                type="text"
                autoComplete="off"
                value={typeConfirm}
                onChange={(e) => setTypeConfirm(e.target.value)}
                placeholder={typeTarget.name}
                className="w-full px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:outline-none focus:ring-2 focus:ring-light-secondary"
              />
              {typeConfirm !== '' && typeConfirm.trim() !== typeTarget.name ? (
                <p className="font-label text-label-sm text-light-error">Nama tidak sama persis.</p>
              ) : null}
            </div>
            <div className="flex items-center justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setTypeTarget(null)}
                className="px-4 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low transition-colors duration-state-change"
              >
                <span className="font-label text-label-lg">Batal</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = typeTarget;
                  setTypeTarget(null);
                  void applyDelete(target);
                }}
                disabled={deletingId !== null || typeConfirm.trim() !== typeTarget.name}
                className="px-4 py-2 rounded bg-light-error text-light-on-error hover:opacity-90 transition-colors duration-state-change disabled:opacity-40 disabled:pointer-events-none"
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
                  Nonaktifkan user ini?
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  {deactivateTarget.name} tidak bisa login selama akun nonaktif. Data riwayat tetap tersimpan.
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
