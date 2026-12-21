import { useState, type ChangeEvent, type FormEvent } from 'react';
import { ApiError, apiFetch } from '../api';
import { driverCreateBody, driverErrorMessage, EMPTY_DRIVER_FORM, validateDriverForm, type DriverFormErrors, type DriverFormValues } from '../driver';

const INPUT_CLASS =
  'w-full px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:outline-none focus:ring-2 focus:ring-light-secondary';
const MONO_INPUT_CLASS = `${INPUT_CLASS} font-mono text-mono-sm`;

function FieldError({ message }: { message?: string }) {
  return message ? <p className="font-label text-label-sm text-light-error">{message}</p> : null;
}

export default function DriverCreateModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<DriverFormValues>(EMPTY_DRIVER_FORM);
  const [errors, setErrors] = useState<DriverFormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [retryable, setRetryable] = useState(false);

  const set = (field: keyof DriverFormValues) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
  };

  const save = async () => {
    setSubmitting(true);
    setServerError(null);
    setRetryable(false);
    try {
      await apiFetch('/admin/drivers', { method: 'POST', body: driverCreateBody(form) });
      onSaved();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setServerError(driverErrorMessage(code));
      setRetryable(code === 'NETWORK_ERROR' || code === 'DB_ERROR');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const nextErrors = validateDriverForm(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    void save();
  };

  return (
    <div className="fixed inset-0 z-50 bg-sidebar-navy/70 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="driver-create-title"
        className="w-full max-w-lg bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-xl flex flex-col max-h-[calc(100dvh-2rem)]"
      >
        <header className="shrink-0 flex items-start justify-between gap-gutter-md px-6 py-4 border-b border-light-outline-variant">
          <div>
            <h2 id="driver-create-title" className="font-headline text-headline-sm text-light-on-surface">
              Tambah Driver + Kendaraan
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              Akun driver dan data kendaraan dibuat sekaligus.
            </p>
          </div>
          <button type="button" aria-label="Tutup modal" onClick={onClose} className="inline-flex items-center justify-center w-8 h-8 rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface shrink-0">
            <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">close</span>
          </button>
        </header>

        {serverError ? (
          <div role="alert" className="mx-6 mt-4 flex items-start gap-gutter-sm p-3.5 rounded bg-light-error-container text-light-on-error-container">
            <span className="material-symbols-outlined text-headline-sm shrink-0" aria-hidden="true">error</span>
            <p className="font-body text-body-sm flex-1">{serverError}</p>
            {retryable ? (
              <button type="button" onClick={() => void save()} disabled={submitting} className="font-label text-label-md underline underline-offset-2 disabled:opacity-60">
                Coba Lagi
              </button>
            ) : null}
          </div>
        ) : null}

        <form id="driver-form" onSubmit={handleSubmit} noValidate className="min-h-0 flex-1 overscroll-contain p-6 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-gutter-md scroll-p-4">
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="driver-name" className="font-label text-label-md text-light-on-surface">Nama Driver</label>
            <input id="driver-name" value={form.name} onChange={set('name')} className={INPUT_CLASS} />
            <FieldError message={errors.name} />
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="driver-username" className="font-label text-label-md text-light-on-surface">Username</label>
            <input id="driver-username" value={form.username} onChange={set('username')} className={MONO_INPUT_CLASS} />
            <FieldError message={errors.username} />
          </div>
          <div className="flex flex-col gap-gutter-xs sm:col-span-2">
            <label htmlFor="driver-password" className="font-label text-label-md text-light-on-surface">Kata Sandi</label>
            <input id="driver-password" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} placeholder="Minimal 6 karakter" className={INPUT_CLASS} />
            <FieldError message={errors.password} />
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="driver-branch" className="font-label text-label-md text-light-on-surface">Cabang</label>
            <input id="driver-branch" value={form.branch} onChange={set('branch')} placeholder="PT PULAU BARU JAYA" className={INPUT_CLASS} />
            <FieldError message={errors.branch} />
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="driver-area" className="font-label text-label-md text-light-on-surface">Area / Region</label>
            <input id="driver-area" value={form.area} onChange={set('area')} placeholder="KALIMANTAN SELATAN" className={INPUT_CLASS} />
            <FieldError message={errors.area} />
          </div>

          <div className="sm:col-span-2 pt-2 border-t border-light-outline-variant">
            <p className="font-title text-title-sm text-navy-header">Data Kendaraan</p>
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="driver-plate" className="font-label text-label-md text-light-on-surface">No. Polisi</label>
            <input id="driver-plate" value={form.plateNumber} onChange={set('plateNumber')} className={MONO_INPUT_CLASS} />
            <FieldError message={errors.plateNumber} />
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="driver-brand" className="font-label text-label-md text-light-on-surface">Merek</label>
            <input id="driver-brand" value={form.brand} onChange={set('brand')} className={INPUT_CLASS} />
            <FieldError message={errors.brand} />
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="driver-year" className="font-label text-label-md text-light-on-surface">Tahun</label>
            <input id="driver-year" inputMode="numeric" value={form.year} onChange={set('year')} className={INPUT_CLASS} />
            <FieldError message={errors.year} />
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="driver-type" className="font-label text-label-md text-light-on-surface">Jenis</label>
            <input id="driver-type" value={form.vehicleType} onChange={set('vehicleType')} className={INPUT_CLASS} />
            <FieldError message={errors.vehicleType} />
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="driver-transmission" className="font-label text-label-md text-light-on-surface">Transmisi</label>
            <select id="driver-transmission" value={form.transmission} onChange={set('transmission')} className={INPUT_CLASS}>
              <option value="manual">Manual</option>
              <option value="matic">Matic</option>
            </select>
            <FieldError message={errors.transmission} />
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="driver-initial-km" className="font-label text-label-md text-light-on-surface">KM Awal</label>
            <input id="driver-initial-km" inputMode="numeric" value={form.initialKm} onChange={set('initialKm')} className={INPUT_CLASS} />
            <FieldError message={errors.initialKm} />
          </div>
          <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
            <label htmlFor="driver-chassis" className="font-label text-label-md text-light-on-surface">No. Rangka</label>
            <input id="driver-chassis" value={form.chassisNumber} onChange={set('chassisNumber')} className={MONO_INPUT_CLASS} />
            <FieldError message={errors.chassisNumber} />
          </div>
          <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
            <label htmlFor="driver-notes" className="font-label text-label-md text-light-on-surface">Keterangan</label>
            <textarea id="driver-notes" rows={3} value={form.notes} onChange={set('notes')} className={INPUT_CLASS} />
            <FieldError message={errors.notes} />
          </div>
        </form>

        <footer className="shrink-0 flex items-center justify-end gap-gutter-sm px-6 py-4 bg-light-surface-container-low border-t border-light-outline-variant rounded-b-md">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low transition-colors duration-state-change">
            <span className="font-label text-label-lg">Batal</span>
          </button>
          <button type="submit" form="driver-form" disabled={submitting} className="px-4 py-2 rounded bg-emerald text-on-emerald hover:bg-emerald-container hover:text-on-emerald-container transition-colors duration-state-change disabled:opacity-60 disabled:pointer-events-none">
            <span className="font-label text-label-lg">{submitting ? 'Menyimpan…' : 'Simpan'}</span>
          </button>
        </footer>
      </div>
    </div>
  );
}
