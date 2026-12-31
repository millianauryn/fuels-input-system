import type { ReactNode } from 'react';
import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { canSeeMenu } from '../access';
import { useAuth } from '../auth';
import ChangePasswordModal from './ChangePasswordModal';

const MENU = [
  { to: '/', label: 'Ringkasan Armada', icon: 'monitoring', end: true },
  { to: '/vehicles', label: 'Data Master Kendaraan', icon: 'local_shipping' },
  { to: '/users', label: 'Manajemen Driver', icon: 'group' },
  { to: '/refuels', label: 'Riwayat Transaksi BBM', icon: 'receipt_long' },
  { to: '/audit/profile', label: 'Log Audit Profil', icon: 'manage_accounts' },
  { to: '/audit/transactions', label: 'Log Audit Transaksi', icon: 'fact_check' },
  { to: '/audit/update', label: 'Log Audit Update', icon: 'system_update_alt' },
  { to: '/settings', label: 'Pengaturan Update', icon: 'system_update' },
];

// Header + konten halaman; tanpa children → placeholder menunggu tugas berikutnya.
export function PageShell({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <main className="flex-1 p-4 sm:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto flex flex-col gap-gutter-lg">
        <div className="min-w-0">
          <h1 className="font-headline text-headline-md text-light-on-surface">{title}</h1>
          <p className="font-body text-body-sm text-light-on-surface-variant truncate">{description}</p>
        </div>
        {children ?? (
          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm p-gutter-lg">
            <p className="font-body text-body-md text-light-on-surface-variant">
              Halaman ini akan tersedia pada tugas implementasi berikutnya.
            </p>
          </section>
        )}
      </div>
    </main>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [passwordModal, setPasswordModal] = useState(false);
  // Sidebar bisa dilipat; pilihan disimpan supaya tetap setelah reload.
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem('fleetfuel-sidebar-collapsed') === '1',
  );
  const toggleSidebar = () =>
    setCollapsed((current) => {
      const next = !current;
      localStorage.setItem('fleetfuel-sidebar-collapsed', next ? '1' : '0');
      return next;
    });

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex h-dvh overflow-hidden bg-workspace-slate font-body text-light-on-surface antialiased">
      {/* Sidebar navy statis 256px (per Stitch ringkasan_armada). */}
      <aside
        className={`${collapsed ? 'w-16' : 'w-64'} shrink-0 h-full overflow-y-auto bg-sidebar-navy text-on-sidebar-navy flex flex-col justify-between transition-[width] duration-state-change`}
      >
        <div>
          <div
            className={`flex items-center gap-gutter-sm px-4 py-5 border-b border-sidebar-active ${
              collapsed ? 'justify-center px-0' : ''
            }`}
          >
            <button
              type="button"
              onClick={toggleSidebar}
              title={collapsed ? 'Buka sidebar' : 'Tutup sidebar'}
              aria-label={collapsed ? 'Buka sidebar' : 'Tutup sidebar'}
              aria-expanded={!collapsed}
              className="inline-flex items-center justify-center w-8 h-8 rounded text-sidebar-muted hover:text-on-sidebar-navy hover:bg-sidebar-active shrink-0"
            >
              <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                {collapsed ? 'right_panel_open' : 'left_panel_close'}
              </span>
            </button>
            {collapsed ? null : (
              <>
                <img
                  src="/branding/pbg-logo-white.webp"
                  alt="Logo Pulau Baru Group"
                  className="w-9 h-9 object-contain shrink-0"
                />
                <div className="min-w-0">
                  <p className="font-title text-title-md text-on-sidebar-navy leading-tight truncate">FleetFuel Monitor</p>
                  <p className="font-label text-label-sm text-sidebar-muted truncate">Dashboard Web</p>
                </div>
              </>
            )}
          </div>

          <nav aria-label="Navigasi Utama" className="p-3 flex flex-col gap-gutter-xs">
            {MENU.filter((item) => canSeeMenu(user?.role, item.to)).map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `flex items-center gap-gutter-sm px-3 py-2.5 rounded transition-colors duration-state-change ease-state-change ${
                    collapsed ? 'justify-center px-0' : ''
                  } ${
                    isActive
                      ? 'bg-sidebar-active text-on-sidebar-navy border-l-2 border-emerald'
                      : 'text-sidebar-muted hover:bg-sidebar-active hover:text-on-sidebar-navy'
                  }`
                }
              >
                <span className="material-symbols-outlined text-headline-sm shrink-0" aria-hidden="true">
                  {item.icon}
                </span>
                {collapsed ? null : (
                  <span className="font-label text-label-lg truncate">{item.label}</span>
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="p-3 border-t border-sidebar-active">
          <div
            className={`flex gap-gutter-xs px-3 py-2.5 rounded bg-sidebar-active ${
              collapsed ? 'flex-col items-center px-0' : 'justify-between'
            }`}
          >
            <div className={`flex items-center gap-gutter-sm min-w-0 ${collapsed ? 'justify-center' : ''}`}>
              <div className="w-8 h-8 rounded-full bg-emerald flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-on-emerald text-body-md" aria-hidden="true">
                  person
                </span>
              </div>
              {collapsed ? null : (
                <div className="min-w-0">
                  <p className="font-label text-label-md text-on-sidebar-navy truncate">{user?.name ?? 'Super Admin'}</p>
                  <p className="font-label text-label-sm text-sidebar-muted truncate">
                    {user?.role === 'observer' ? 'Observer' : 'Operasional'}
                  </p>
                </div>
              )}
            </div>
            <div className={`flex items-center gap-gutter-xs shrink-0 ${collapsed ? 'flex-col' : ''}`}>
              <button
                type="button"
                onClick={() => setPasswordModal(true)}
                title="Ubah kata sandi"
                aria-label="Ubah kata sandi"
                className="inline-flex items-center justify-center w-8 h-8 rounded text-sidebar-muted hover:text-on-sidebar-navy"
              >
                <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                  key
                </span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                title="Keluar"
                aria-label="Keluar dari dashboard"
                className="inline-flex items-center justify-center w-8 h-8 rounded text-sidebar-muted hover:text-on-sidebar-navy"
              >
                <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                  logout
                </span>
              </button>
            </div>
          </div>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col overflow-y-auto bg-light-surface">
        <Outlet />
      </div>

      {passwordModal ? <ChangePasswordModal onClose={() => setPasswordModal(false)} /> : null}
    </div>
  );
}
