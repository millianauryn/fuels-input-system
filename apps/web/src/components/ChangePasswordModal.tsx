// Modal ganti password sendiri (semua role). Endpoint POST /me/password
// menaikkan tokenVersion: sesi lama ikut batal, jadi setelah sukses pengguna
// diarahkan login ulang dengan password baru.
import { useState, type FormEvent } from 'react';
import { ApiError, apiFetch, clearSession } from '../api';
import { useNavigate } from 'react-router-dom';
import {
  changePasswordErrorMessage,
  validateChangePasswordForm,
  type ChangePasswordValues,
} from '../password';

const INPUT_CLASS =
  'w-full px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:outline-none focus:ring-2 focus:ring-light-secondary';

const EMPTY: ChangePasswordValues = {
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
};

export default function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [form, setForm] = useState<ChangePasswordValues>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const setField = (field: keyof ChangePasswordValues) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const errs = validateChangePasswordForm(form);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    setServerError(null);
    try {
      await apiFetch('/me/password', {
        method: 'POST',
        body: { currentPassword: form.currentPassword, newPassword: form.newPassword },
      });
      setDone(true);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setServerError(changePasswordErrorMessage(code));
    } finally {
      setSubmitting(false);
    }
  };

  const finish = () => {
    clearSession();
    navigate('/login', { replace: true });
  };

  return (
    <div className="fixed inset-0 z-50 bg-sidebar-navy/70 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-password-title"
        className="w-full max-w-md bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-xl p-6 flex flex-col gap-gutter-lg"
      >
        {done ? (
          <>
            <div className="flex items-start gap-gutter-sm">
              <span className="material-symbols-outlined text-emerald text-headline-sm shrink-0" aria-hidden="true">
                check_circle
              </span>
              <div>
                <h2 id="change-password-title" className="font-headline text-headline-sm text-light-on-surface">
                  Kata sandi berhasil diubah
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  Sesi lama otomatis berakhir. Silakan masuk kembali dengan kata sandi baru.
                </p>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={finish}
                className="px-4 py-2 rounded bg-emerald text-on-emerald hover:bg-emerald-container hover:text-on-emerald-container transition-colors duration-state-change"
              >
                <span className="font-label text-label-lg">Ke Halaman Masuk</span>
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-md">
            <div className="flex items-start justify-between gap-gutter-sm">
              <div>
                <h2 id="change-password-title" className="font-headline text-headline-sm text-light-on-surface">
                  Ubah Kata Sandi
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  Berlaku untuk akun ini di aplikasi mobile dan dashboard web.
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup"
                onClick={onClose}
                className="inline-flex items-center justify-center w-8 h-8 rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface shrink-0"
              >
                <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">close</span>
              </button>
            </div>

            {serverError ? (
              <div role="alert" className="flex items-start gap-gutter-sm p-3.5 rounded bg-light-error-container text-light-on-error-container">
                <span className="material-symbols-outlined text-headline-sm shrink-0" aria-hidden="true">error</span>
                <p className="font-body text-body-sm flex-1">{serverError}</p>
              </div>
            ) : null}

            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="cp-current" className="font-label text-label-md text-light-on-surface">
                Kata Sandi Lama
              </label>
              <input
                id="cp-current"
                type="password"
                autoComplete="current-password"
                value={form.currentPassword}
                onChange={setField('currentPassword')}
                className={INPUT_CLASS}
              />
              {errors.currentPassword ? (
                <p className="font-label text-label-sm text-light-error">{errors.currentPassword}</p>
              ) : null}
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="cp-new" className="font-label text-label-md text-light-on-surface">
                Kata Sandi Baru
              </label>
              <input
                id="cp-new"
                type="password"
                autoComplete="new-password"
                value={form.newPassword}
                onChange={setField('newPassword')}
                placeholder="Minimal 6 karakter"
                className={INPUT_CLASS}
              />
              {errors.newPassword ? (
                <p className="font-label text-label-sm text-light-error">{errors.newPassword}</p>
              ) : null}
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="cp-confirm" className="font-label text-label-md text-light-on-surface">
                Konfirmasi Kata Sandi Baru
              </label>
              <input
                id="cp-confirm"
                type="password"
                autoComplete="new-password"
                value={form.confirmPassword}
                onChange={setField('confirmPassword')}
                placeholder="Ulangi kata sandi baru"
                className={INPUT_CLASS}
              />
              {errors.confirmPassword ? (
                <p className="font-label text-label-sm text-light-error">{errors.confirmPassword}</p>
              ) : null}
            </div>

            <div className="flex justify-end gap-gutter-sm pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low transition-colors duration-state-change"
              >
                <span className="font-label text-label-lg">Batal</span>
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded bg-emerald text-on-emerald hover:bg-emerald-container hover:text-on-emerald-container transition-colors duration-state-change disabled:opacity-60"
              >
                <span className="font-label text-label-lg">{submitting ? 'Menyimpan…' : 'Simpan'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
