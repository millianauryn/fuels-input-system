// Helper murni form pembuatan driver + kendaraan. Validasi menggabungkan
// aturan user dan vehicle tanpa React supaya bisa diuji langsung.
import { validateUserForm, type UserFormValues } from './user';
import { validateVehicleForm, type VehicleFormValues } from './vehicle';

export type DriverFormValues = UserFormValues & VehicleFormValues;
export type DriverFormErrors = Partial<Record<keyof DriverFormValues, string>>;

export const EMPTY_DRIVER_FORM: DriverFormValues = {
  name: '',
  username: '',
  password: '',
  role: 'driver',
  branch: '',
  area: '',
  branches: [],
  allBranches: false,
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

export function validateDriverForm(form: DriverFormValues): DriverFormErrors {
  const userErrors = validateUserForm({ ...form, role: 'driver' }, true);
  const vehicleErrors = validateVehicleForm(form);
  return { ...userErrors, ...vehicleErrors };
}

export function driverErrorMessage(code: string): string {
  switch (code) {
    case 'USERNAME_TAKEN':
      return 'Username sudah terdaftar.';
    case 'PLATE_TAKEN':
      return 'No. polisi sudah terdaftar.';
    case 'VALIDATION_ERROR':
      return 'Periksa kembali isian.';
    case 'NETWORK_ERROR':
      return 'Tidak dapat terhubung ke server. Periksa koneksi Anda.';
    case 'DB_ERROR':
      return 'Terjadi kesalahan pada server. Coba beberapa saat lagi.';
    default:
      return 'Gagal menyimpan driver. Coba lagi.';
  }
}

export function driverCreateBody(form: DriverFormValues) {
  return {
    name: form.name.trim(),
    username: form.username.trim(),
    password: form.password,
    branch: form.branch.trim(),
    area: form.area.trim(),
    vehicle: {
      plateNumber: form.plateNumber.trim(),
      brand: form.brand.trim(),
      year: Number(form.year.trim()),
      chassisNumber: form.chassisNumber.trim(),
      vehicleType: form.vehicleType.trim(),
      transmission: form.transmission as 'manual' | 'matic',
      notes: form.notes.trim(),
      initialKm: Number(form.initialKm.trim()),
    },
  };
}
