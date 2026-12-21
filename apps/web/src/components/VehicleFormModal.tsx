import { useState, type ChangeEvent, type FormEvent } from 'react';
import { ApiError, apiFetch } from '../api';
import { driverCreateBody, driverErrorMessage } from '../driver';
import { useApi } from '../hooks/useApi';
import { validateUserForm } from '../user';
import {
  validateVehicleForm,
  vehicleErrorMessage,
  type DriverOption,
  type VehicleFormErrors,
  type VehicleFormValues,
  type VehicleRow,
} from '../vehicle';

// Modal tambah/edit kendaraan: validasi client dulu, lalu POST/PATCH.
// Error server (PLATE_TAKEN dsb.) tampil inline; NETWORK_ERROR/DB_ERROR
// menambah tombol Coba Lagi yang mengulang submit.

const EMPTY_FORM: VehicleFormValues = {
  plateNumber: '',
  brand: '',
  year: '',
  chassisNumber: '',
  vehicleType: '',
  transmission: 'manual',
  notes: '',
  initialKm: '',
  driverId: '',
};

const fromVehicle = (v: VehicleRow): VehicleFormValues => ({
  plateNumber: v.plateNumber,
  brand: v.brand,
  year: String(v.year),
  chassisNumber: v.chassisNumber,
  vehicleType: v.vehicleType,
  transmission: v.transmission,
  notes: v.notes,
  initialKm: String(v.initialKm),
  driverId: v.driverId ?? '',
});

type NewAccountValues = {
  name: string;
  username: string;
  password: string;
  branch: string;
  area: string;
};

const EMPTY_ACCOUNT: NewAccountValues = {
  name: '',
  username: '',
  password: '',
  branch: '',
  area: '',
};

const INPUT_CLASS =
  'w-full px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:outline-none focus:ring-2 focus:ring-light-secondary';
const MONO_INPUT_CLASS = `${INPUT_CLASS} font-mono text-mono-sm`;
const ERROR_TEXT_CLASS = 'font-label text-label-sm text-light-error';

function FieldError({ message }: { message: string | undefined }) {
  return message ? <p className={ERROR_TEXT_CLASS}>{message}</p> : null;
}

export default function VehicleFormModal({
  vehicle,
  onClose,
  onSaved,
}: {
  vehicle: VehicleRow | null; // null → mode tambah
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<VehicleFormValues>(() => (vehicle ? fromVehicle(vehicle) : EMPTY_FORM));
  const [errors, setErrors] = useState<VehicleFormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [serverCode, setServerCode] = useState<string | null>(null);
  // Mode tambah saja: kendaraan dibuat duluan sambil membuat akun drivernya.
  const [withAccount, setWithAccount] = useState(false);
  const [account, setAccount] = useState<NewAccountValues>(EMPTY_ACCOUNT);
  const [accountErrors, setAccountErrors] = useState<Partial<Record<keyof NewAccountValues, string>>>({});

  // Opsi dropdown: hanya driver aktif.
  const { data: drivers } = useApi<DriverOption[]>(
    () => apiFetch<DriverOption[]>('/admin/users?role=driver'),
    [],
  );
  const activeDrivers = (drivers ?? []).filter((d) => d.active);
  // Driver saat ini mungkin sudah dinonaktifkan (Task 18) — tetap tampil agar
  // nilai tidak berubah diam-diam saat menyimpan form lainnya.
  const currentDriver =
    vehicle?.driverId && !activeDrivers.some((d) => d.id === vehicle.driverId)
      ? [{ id: vehicle.driverId, name: `${vehicle.driverName ?? 'Driver'} (nonaktif)` }]
      : [];

  const setField = (field: keyof VehicleFormValues) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
  };

  const setAccountField = (field: keyof NewAccountValues) => (e: ChangeEvent<HTMLInputElement>) => {
    setAccount((a) => ({ ...a, [field]: e.target.value }));
  };

  const creatingAccount = !vehicle && withAccount;

  const save = async () => {
    setSubmitting(true);
    setServerError(null);
    setServerCode(null);
    const body = {
      plateNumber: form.plateNumber.trim(),
      brand: form.brand.trim(),
      year: Number(form.year.trim()),
      chassisNumber: form.chassisNumber.trim(),
      vehicleType: form.vehicleType.trim(),
      transmission: form.transmission as 'manual' | 'matic',
      notes: form.notes.trim(),
      initialKm: Number(form.initialKm.trim()),
      driverId: form.driverId === '' ? null : form.driverId,
    };
    try {
      if (creatingAccount) {
        // Akun + kendaraan dibuat satu transaksi di server; kalau salah satu
        // gagal (username/plat duplikat), keduanya batal.
        await apiFetch('/admin/drivers', {
          method: 'POST',
          body: driverCreateBody({
            ...account,
            role: 'driver',
            branches: [],
            allBranches: false,
            ...form,
          }),
        });
      } else if (vehicle) {
        await apiFetch(`/admin/vehicles/${vehicle.id}`, { method: 'PATCH', body });
      } else {
        await apiFetch('/admin/vehicles', { method: 'POST', body });
      }
      onSaved();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setServerCode(code);
      setServerError(creatingAccount ? driverErrorMessage(code) : vehicleErrorMessage(code));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const errs = validateVehicleForm(form);
    setErrors(errs);
    let accountHasError = false;
    if (creatingAccount) {
      const userErrs = validateUserForm(
        { ...account, role: 'driver', branches: [], allBranches: false },
        true,
      );
      const nextAccountErrors = {
        name: userErrs.name,
        username: userErrs.username,
        password: userErrs.password,
      };
      setAccountErrors(nextAccountErrors);
      accountHasError = Object.values(nextAccountErrors).some(Boolean);
    }
    if (Object.keys(errs).length > 0 || accountHasError) return;
    void save();
  };

  const retryable = serverCode === 'NETWORK_ERROR' || serverCode === 'DB_ERROR';

  return (
    <div className="fixed inset-0 z-50 bg-sidebar-navy/70 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="vehicle-form-title"
        className="w-full max-w-lg bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-xl flex flex-col max-h-[calc(100dvh-2rem)]"
      >
        <header className="shrink-0 flex items-start justify-between gap-gutter-md px-6 py-4 border-b border-light-outline-variant">
          <div>
            <h2 id="vehicle-form-title" className="font-headline text-headline-sm text-light-on-surface">
              {vehicle ? 'Edit Profil Kendaraan' : 'Tambah Kendaraan Baru'}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              Data tersinkronisasi ke aplikasi mobile driver.
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup modal"
            onClick={onClose}
            className="inline-flex items-center justify-center w-8 h-8 rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface shrink-0"
          >
            <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        {serverError && (
          <div role="alert" className="mx-6 mt-4 flex items-start gap-gutter-sm p-3.5 rounded bg-light-error-container text-light-on-error-container">
            <span className="material-symbols-outlined text-headline-sm shrink-0" aria-hidden="true">
              error
            </span>
            <p className="font-body text-body-sm flex-1">{serverError}</p>
            {retryable && (
              <button
                type="button"
                onClick={() => void save()}
                disabled={submitting}
                className="font-label text-label-md underline underline-offset-2 disabled:opacity-60"
              >
                Coba Lagi
              </button>
            )}
          </div>
        )}

        <form id="vehicle-form" onSubmit={handleSubmit} noValidate className="min-h-0 flex-1 overscroll-contain p-6 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-gutter-md scroll-p-4">
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="vehicle-plate" className="font-label text-label-md text-light-on-surface">
              No. Polisi
            </label>
            <input
              id="vehicle-plate"
              type="text"
              value={form.plateNumber}
              onChange={setField('plateNumber')}
              className={MONO_INPUT_CLASS}
            />
            <FieldError message={errors.plateNumber} />
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="vehicle-brand" className="font-label text-label-md text-light-on-surface">
              Merek
            </label>
            <input
              id="vehicle-brand"
              type="text"
              value={form.brand}
              onChange={setField('brand')}
              className={INPUT_CLASS}
            />
            <FieldError message={errors.brand} />
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="vehicle-year" className="font-label text-label-md text-light-on-surface">
              Tahun
            </label>
            <input
              id="vehicle-year"
              type="text"
              inputMode="numeric"
              value={form.year}
              onChange={setField('year')}
              className={`${INPUT_CLASS} tabular-nums`}
            />
            <FieldError message={errors.year} />
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="vehicle-type" className="font-label text-label-md text-light-on-surface">
              Jenis
            </label>
            <input
              id="vehicle-type"
              type="text"
              value={form.vehicleType}
              onChange={setField('vehicleType')}
              className={INPUT_CLASS}
            />
            <FieldError message={errors.vehicleType} />
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="vehicle-transmission" className="font-label text-label-md text-light-on-surface">
              Transmisi
            </label>
            <select id="vehicle-transmission" value={form.transmission} onChange={setField('transmission')} className={INPUT_CLASS}>
              <option value="manual">Manual</option>
              <option value="matic">Matic</option>
            </select>
            <FieldError message={errors.transmission} />
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="vehicle-initial-km" className="font-label text-label-md text-light-on-surface">
              KM Awal
            </label>
            <input
              id="vehicle-initial-km"
              type="text"
              inputMode="numeric"
              value={form.initialKm}
              onChange={setField('initialKm')}
              className={`${INPUT_CLASS} tabular-nums`}
            />
            <FieldError message={errors.initialKm} />
          </div>

          <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
            <label htmlFor="vehicle-chassis" className="font-label text-label-md text-light-on-surface">
              No. Rangka
            </label>
            <input
              id="vehicle-chassis"
              type="text"
              value={form.chassisNumber}
              onChange={setField('chassisNumber')}
              className={MONO_INPUT_CLASS}
            />
            <FieldError message={errors.chassisNumber} />
          </div>

          {creatingAccount ? null : (
            <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
              <label htmlFor="vehicle-driver" className="font-label text-label-md text-light-on-surface">
                Driver (opsional)
              </label>
              <select id="vehicle-driver" value={form.driverId} onChange={setField('driverId')} className={INPUT_CLASS}>
                <option value="">— Tanpa driver —</option>
                {currentDriver.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
                {activeDrivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Satu driver hanya bisa ditugaskan ke satu kendaraan.
              </p>
            </div>
          )}

          {vehicle ? null : (
            <div className="sm:col-span-2 flex flex-col gap-gutter-md rounded border border-light-outline-variant bg-light-surface-container-low p-3">
              <label htmlFor="vehicle-with-account" className="flex items-center gap-2 font-label text-label-md text-light-on-surface">
                <input
                  id="vehicle-with-account"
                  type="checkbox"
                  className="h-4 w-4"
                  checked={withAccount}
                  onChange={(e) => setWithAccount(e.target.checked)}
                />
                Buat akun driver baru sekaligus
              </label>
              {withAccount ? (
                <>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Akun dan kendaraan disimpan bersama: jika salah satu gagal, keduanya batal.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                    <div className="flex flex-col gap-gutter-xs">
                      <label htmlFor="account-name" className="font-label text-label-md text-light-on-surface">Nama Driver</label>
                      <input id="account-name" value={account.name} onChange={setAccountField('name')} className={INPUT_CLASS} />
                      <FieldError message={accountErrors.name} />
                    </div>
                    <div className="flex flex-col gap-gutter-xs">
                      <label htmlFor="account-username" className="font-label text-label-md text-light-on-surface">Username</label>
                      <input id="account-username" value={account.username} onChange={setAccountField('username')} className={MONO_INPUT_CLASS} />
                      <FieldError message={accountErrors.username} />
                    </div>
                    <div className="flex flex-col gap-gutter-xs sm:col-span-2">
                      <label htmlFor="account-password" className="font-label text-label-md text-light-on-surface">Kata Sandi</label>
                      <input id="account-password" type="password" autoComplete="new-password" value={account.password} onChange={setAccountField('password')} placeholder="Minimal 6 karakter" className={INPUT_CLASS} />
                      <FieldError message={accountErrors.password} />
                    </div>
                    <div className="flex flex-col gap-gutter-xs">
                      <label htmlFor="account-branch" className="font-label text-label-md text-light-on-surface">Cabang</label>
                      <input id="account-branch" value={account.branch} onChange={setAccountField('branch')} placeholder="PT PULAU BARU JAYA" className={INPUT_CLASS} />
                    </div>
                    <div className="flex flex-col gap-gutter-xs">
                      <label htmlFor="account-area" className="font-label text-label-md text-light-on-surface">Area / Region</label>
                      <input id="account-area" value={account.area} onChange={setAccountField('area')} placeholder="KALIMANTAN SELATAN" className={INPUT_CLASS} />
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          )}

          <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
            <label htmlFor="vehicle-notes" className="font-label text-label-md text-light-on-surface">
              Keterangan
            </label>
            <textarea id="vehicle-notes" rows={3} value={form.notes} onChange={setField('notes')} className={INPUT_CLASS} />
            <FieldError message={errors.notes} />
          </div>
        </form>

        <footer className="shrink-0 flex items-center justify-end gap-gutter-sm px-6 py-4 bg-light-surface-container-low border-t border-light-outline-variant rounded-b-md">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low transition-colors duration-state-change"
          >
            <span className="font-label text-label-lg">Batal</span>
          </button>
          <button
            type="submit"
            form="vehicle-form"
            disabled={submitting}
            className="px-4 py-2 rounded bg-emerald text-on-emerald hover:bg-emerald-container hover:text-on-emerald-container transition-colors duration-state-change disabled:opacity-60 disabled:pointer-events-none"
          >
            <span className="font-label text-label-lg">{submitting ? 'Menyimpan…' : 'Simpan'}</span>
          </button>
        </footer>
      </div>
    </div>
  );
}
