import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { ApiError, apiFetch } from '../api';
import ErrorState from '../components/ErrorState';
import { PageShell } from '../components/Layout';
import { useApi } from '../hooks/useApi';
import {
  appConfigErrorMessage,
  validateAppConfig,
  type AppConfigErrors,
  type AppConfigForm,
} from '../settings';

// Konfigurasi gerbang update aplikasi mobile: nomor build native minimum /
// terbaru dan tautan APK. GET /config publik; simpan lewat PATCH admin.

type AppConfig = {
  minNativeVersion: number;
  latestNativeVersion: number;
  apkUrl: string;
};

const EMPTY_FORM: AppConfigForm = { minNativeVersion: '', latestNativeVersion: '', apkUrl: '' };

const formFromConfig = (cfg: AppConfig): AppConfigForm => ({
  minNativeVersion: String(cfg.minNativeVersion),
  latestNativeVersion: String(cfg.latestNativeVersion),
  apkUrl: cfg.apkUrl,
});

const INPUT_CLASS =
  'w-full px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:outline-none focus:ring-2 focus:ring-light-secondary';
const MONO_INPUT_CLASS = `${INPUT_CLASS} font-mono text-mono-sm`;
const ERROR_TEXT_CLASS = 'font-label text-label-sm text-light-error';

function FieldError({ message }: { message: string | undefined }) {
  return message ? <p className={ERROR_TEXT_CLASS}>{message}</p> : null;
}

export default function Settings() {
  const { data, error, loading, refetch } = useApi<AppConfig>(
    () => apiFetch<AppConfig>('/config'),
    [],
  );
  const [form, setForm] = useState<AppConfigForm>(EMPTY_FORM);
  const [errors, setErrors] = useState<AppConfigErrors>({});
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [serverCode, setServerCode] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (data) setForm(formFromConfig(data));
  }, [data]);

  const setField = (field: keyof AppConfigForm) => (e: ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
    setSaved(false);
  };

  const save = async () => {
    setSaving(true);
    setServerError(null);
    setServerCode(null);
    try {
      const updated = await apiFetch<AppConfig>('/admin/app-config', {
        method: 'PATCH',
        body: {
          minNativeVersion: Number(form.minNativeVersion.trim()),
          latestNativeVersion: Number(form.latestNativeVersion.trim()),
          apkUrl: form.apkUrl.trim(),
        },
      });
      setForm(formFromConfig(updated));
      setSaved(true);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setServerCode(code);
      setServerError(appConfigErrorMessage(code));
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const errs = validateAppConfig(form);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    void save();
  };

  const retryable = serverCode === 'NETWORK_ERROR' || serverCode === 'DB_ERROR';

  return (
    <PageShell
      title="Pengaturan Update"
      description="Gerbang versi aplikasi mobile dan tautan unduhan APK"
    >
      {loading ? (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm p-gutter-xl flex items-center justify-center gap-gutter-sm">
          <span className="material-symbols-outlined text-light-on-surface-variant text-headline-sm" aria-hidden="true">
            progress_activity
          </span>
          <p className="font-body text-body-md text-light-on-surface-variant">Memuat pengaturan…</p>
        </section>
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <section
          aria-label="Konfigurasi Update Aplikasi"
          className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm max-w-2xl"
        >
          <header className="px-5 py-4 border-b border-light-outline-variant">
            <h2 className="font-title text-title-md text-light-on-surface">Konfigurasi Update Aplikasi</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Build di bawah versi minimum wajib unduh APK baru sebelum memakai aplikasi.
            </p>
          </header>

          {serverError && (
            <div
              role="alert"
              className="mx-5 mt-4 flex items-start gap-gutter-sm p-3.5 rounded bg-light-error-container text-light-on-error-container"
            >
              <span className="material-symbols-outlined text-headline-sm shrink-0" aria-hidden="true">
                error
              </span>
              <p className="font-body text-body-sm flex-1">{serverError}</p>
              {retryable && (
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={saving}
                  className="font-label text-label-md underline underline-offset-2 disabled:opacity-60"
                >
                  Coba Lagi
                </button>
              )}
            </div>
          )}

          {saved && (
            <div
              role="status"
              className="mx-5 mt-4 flex items-start gap-gutter-sm p-3.5 rounded bg-emerald-container text-on-emerald-container"
            >
              <span className="material-symbols-outlined text-headline-sm shrink-0" aria-hidden="true">
                check_circle
              </span>
              <p className="font-body text-body-sm">Pengaturan tersimpan.</p>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="p-5 flex flex-col gap-gutter-md">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="config-min-version" className="font-label text-label-md text-light-on-surface">
                  Versi Native Minimum
                </label>
                <input
                  id="config-min-version"
                  type="text"
                  inputMode="numeric"
                  value={form.minNativeVersion}
                  onChange={setField('minNativeVersion')}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
                <FieldError message={errors.minNativeVersion} />
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Build lebih lama dari ini diblokir sampai update.
                </p>
              </div>

              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="config-latest-version" className="font-label text-label-md text-light-on-surface">
                  Versi Native Terbaru
                </label>
                <input
                  id="config-latest-version"
                  type="text"
                  inputMode="numeric"
                  value={form.latestNativeVersion}
                  onChange={setField('latestNativeVersion')}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
                <FieldError message={errors.latestNativeVersion} />
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Versi yang ditawarkan ke pengguna.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="config-apk-url" className="font-label text-label-md text-light-on-surface">
                URL APK
              </label>
              <input
                id="config-apk-url"
                type="text"
                value={form.apkUrl}
                onChange={setField('apkUrl')}
                placeholder="https://contoh.id/catat-bbm.apk"
                className={MONO_INPUT_CLASS}
              />
              <FieldError message={errors.apkUrl} />
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Boleh dikosongkan bila belum ada APK; pengguna diminta menghubungi admin.
              </p>
            </div>

            <div className="flex items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
              <button
                type="button"
                onClick={refetch}
                disabled={saving}
                className="px-4 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low transition-colors duration-state-change disabled:opacity-60"
              >
                <span className="font-label text-label-lg">Muat Ulang</span>
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded bg-emerald text-on-emerald hover:bg-emerald-container hover:text-on-emerald-container transition-colors duration-state-change disabled:opacity-60 disabled:pointer-events-none"
              >
                <span className="font-label text-label-lg">{saving ? 'Menyimpan…' : 'Simpan'}</span>
              </button>
            </div>
          </form>
        </section>
      )}
    </PageShell>
  );
}
