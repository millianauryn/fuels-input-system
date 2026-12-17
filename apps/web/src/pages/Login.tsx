import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../api';
import { useAuth } from '../auth';

// Pesan error per kode server; teks UI bahasa Indonesia.
function errorText(code: string): string {
  switch (code) {
    case 'WRONG_CREDENTIALS':
      return 'Username atau kata sandi salah.';
    case 'FORBIDDEN_ROLE':
      return 'Akun ini tidak punya akses ke dashboard.';
    case 'RATE_LIMITED':
      return 'Terlalu banyak percobaan masuk. Tunggu beberapa menit lalu coba lagi.';
    case 'DB_ERROR':
      return 'Terjadi kesalahan pada server. Coba beberapa saat lagi.';
    case 'NETWORK_ERROR':
      return 'Tidak dapat terhubung ke server. Periksa koneksi Anda.';
    default:
      return 'Gagal masuk. Coba lagi.';
  }
}

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [username, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);

  // Deteksi soft keyboard mobile melalui VisualViewport agar header bisa dikompresi.
  useEffect(() => {
    const vp = window.visualViewport;
    if (!vp) return;
    const onResize = () => {
      // Jika tinggi viewport menyusut secara signifikan, soft keyboard terbuka.
      setIsKeyboardOpen(window.innerHeight - vp.height > 150);
    };
    vp.addEventListener('resize', onResize);
    vp.addEventListener('scroll', onResize);
    onResize();
    return () => {
      vp.removeEventListener('resize', onResize);
      vp.removeEventListener('scroll', onResize);
    };
  }, []);

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    // Jeda singkat lalu geser input aktif ke tengah area visible di atas keyboard.
    setTimeout(() => {
      e.currentTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 150);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await login(username, password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? errorText(err.code) : errorText('UNKNOWN'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main
      className="min-h-dvh overflow-y-auto flex flex-col lg:flex-row bg-light-surface font-body text-light-on-surface antialiased"
      style={{ paddingBottom: isKeyboardOpen ? 'env(keyboard-inset-height, 64px)' : 'pb-64' }}
    >
      {/* Panel kiri: branding navy (per Stitch masuk_ke_dashboard). */}
      <section
        aria-label="Informasi Platform FleetFuel Monitor"
        className={`w-full lg:w-5/12 bg-sidebar-navy text-on-sidebar-navy navy-grid-pattern px-6 py-10 sm:px-10 lg:px-12 lg:py-14 flex flex-col justify-between gap-gutter-xl ${isKeyboardOpen ? 'hidden' : ''}`}
      >
        <header className="flex items-center gap-gutter-sm">
          <img
            src="/branding/pbg-logo-white.webp"
            alt="Logo Pulau Baru Group"
            className="w-10 h-10 object-contain shrink-0"
          />
          <span className="font-headline text-headline-sm font-bold text-on-sidebar-navy tracking-tight">
            FleetFuel Monitor
          </span>
        </header>

        <div className="flex flex-col gap-gutter-md max-w-lg my-auto py-4 lg:py-0">
          <h1 className={`font-headline text-headline-lg text-on-sidebar-navy text-balance ${isKeyboardOpen ? 'text-headline-sm' : 'text-headline-lg'}`}>
            Pusat Monitoring &amp; Audit Konsumsi BBM Armada
          </h1>
          {!isKeyboardOpen && (
            <p className="font-body text-body-sm text-sidebar-muted text-pretty leading-relaxed">
              Pantau seluruh inputan pengisian BBM driver dari aplikasi mobile, verifikasi foto odometer dan struk
              secara berdampingan, serta kelola master kendaraan dalam satu layar.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          {[
            { icon: 'photo_library', label: 'Preview 3 Foto Tanpa Download' },
            { icon: 'monitoring', label: 'Deteksi Anomali km/L' },
            { icon: 'key', label: 'Otorisasi Kode Super Admin' },
          ].map((pill) => (
            <span
              key={pill.label}
              className="font-label text-label-md inline-flex items-center gap-gutter-xs px-3 py-1.5 rounded-full bg-sidebar-active text-on-sidebar-navy border border-light-outline/30"
            >
              <span className="material-symbols-outlined text-emerald text-body-md" aria-hidden="true">
                {pill.icon}
              </span>
              <span>{pill.label}</span>
            </span>
          ))}
        </div>
      </section>

      {/* Panel kanan: form login. */}
      <section
        aria-label="Formulir Masuk ke Dashboard Web"
        className="w-full lg:w-7/12 bg-light-surface px-4 py-10 sm:px-8 lg:px-12 flex items-center justify-center"
      >
        <article className="w-full max-w-md bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 sm:p-8 shadow-sm flex flex-col gap-gutter-lg">
          <header className={`flex flex-col gap-gutter-xs ${isKeyboardOpen ? 'pb-2' : 'pb-6'}`}>
            <h2 className="font-headline text-headline-md text-light-on-surface">Masuk ke Dashboard Web</h2>
            {!isKeyboardOpen && (
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Gunakan akun super admin terdaftar
              </p>
            )}
          </header>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-gutter-sm p-3.5 rounded bg-light-error-container text-light-on-error-container"
            >
              <span className="material-symbols-outlined text-headline-sm shrink-0" aria-hidden="true">
                error
              </span>
              <p className="font-body text-body-sm">{error}</p>
            </div>
          )}

          <form className="flex flex-col gap-gutter-md" onSubmit={handleSubmit} noValidate>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="login-username" className="font-label text-label-md text-light-on-surface">
                Username
              </label>
              <div className="relative flex items-center">
                <span
                  className="material-symbols-outlined text-light-outline text-headline-sm absolute left-3 pointer-events-none"
                  aria-hidden="true"
                >
                  person
                </span>
                <input
                  id="login-username"
                  name="username"
                  type="text"
                  placeholder="DRIVER1"
                  autoComplete="username"
                  enterKeyHint="next"
                  required
                  value={username}
                  onChange={(e) => setPhone(e.target.value)}
                  onFocus={handleFocus}
                  className="w-full pl-10 pr-3 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:outline-none focus:ring-2 focus:ring-light-secondary"
                />
              </div>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="login-password" className="font-label text-label-md text-light-on-surface">
                Kata Sandi
              </label>
              <div className="relative flex items-center">
                <span
                  className="material-symbols-outlined text-light-outline text-headline-sm absolute left-3 pointer-events-none"
                  aria-hidden="true"
                >
                  lock
                </span>
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Masukkan kata sandi"
                  autoComplete="current-password"
                  enterKeyHint="done"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onFocus={handleFocus}
                  className="w-full pl-10 pr-10 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:outline-none focus:ring-2 focus:ring-light-secondary"
                />
                <button
                  type="button"
                  aria-label="Tampilkan atau sembunyikan kata sandi"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 inline-flex items-center justify-center w-8 h-8 rounded text-light-outline hover:text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary"
                >
                  <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-gutter-sm pt-1">
              <label className="inline-flex items-center gap-gutter-xs cursor-pointer">
                <input type="checkbox" checked readOnly className="rounded-sm border-light-outline text-emerald focus:ring-emerald" />
                <span className="font-body text-body-sm text-light-on-surface-variant">Ingat sesi login</span>
              </label>
              <span className="font-label text-label-md text-light-on-secondary-container whitespace-nowrap">
                Lupa kata sandi? Hubungi Super Admin pusat.
              </span>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-4 py-2.5 rounded bg-emerald text-on-emerald hover:bg-emerald-container hover:text-on-emerald-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary transition-colors duration-state-change ease-state-change mt-1 disabled:opacity-60 disabled:pointer-events-none"
            >
              <span className="font-label text-label-lg">{submitting ? 'Memproses...' : 'Masuk Dashboard'}</span>
            </button>
          </form>

          <div className="p-3.5 rounded bg-light-surface border border-light-outline-variant flex items-start gap-gutter-sm">
            <span className="material-symbols-outlined text-light-on-surface-variant text-headline-sm shrink-0" aria-hidden="true">
              shield
            </span>
            <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
              Seluruh aktivitas verifikasi transaksi dan perubahan data master tercatat otomatis.
            </p>
          </div>
        </article>
      </section>
    </main>
  );
}
