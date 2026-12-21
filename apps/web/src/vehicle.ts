// Helper murni kendaraan: validasi form + pemetaan pesan error server.
// Dipisah dari komponen agar bisa dites unit tanpa React.
// `notes` wajib diisi di klien (schema shared hanya menuntut string non-null).

// Baris `GET /admin/vehicles` (Task 6); createdAt serialisasi ISO string.
export type VehicleRow = {
  id: string;
  plateNumber: string;
  brand: string;
  year: number;
  chassisNumber: string;
  vehicleType: string;
  transmission: 'manual' | 'matic';
  notes: string;
  initialKm: number;
  driverId: string | null;
  driverName: string | null;
  active: boolean;
  createdAt: string;
};

// Opsi dropdown driver dari `GET /admin/users?role=driver` (Task 6).
export type DriverOption = {
  id: string;
  name: string;
  username: string;
  role: string;
  active: boolean;
  createdAt: string;
};

// Semua nilai form sebagai string (isi input mentah); driverId '' = tanpa driver.
export type VehicleFormValues = {
  plateNumber: string;
  brand: string;
  year: string;
  chassisNumber: string;
  vehicleType: string;
  transmission: string;
  notes: string;
  initialKm: string;
  driverId: string;
};

export type VehicleFormErrors = {
  plateNumber?: string;
  brand?: string;
  year?: string;
  chassisNumber?: string;
  vehicleType?: string;
  transmission?: string;
  notes?: string;
  initialKm?: string;
};

const REQUIRED_MESSAGES = {
  plateNumber: 'No. polisi wajib diisi.',
  brand: 'Merek wajib diisi.',
  chassisNumber: 'No. rangka wajib diisi.',
  vehicleType: 'Jenis kendaraan wajib diisi.',
  notes: 'Keterangan wajib diisi.',
} as const;

const isBlank = (value: string): boolean => value.trim() === '';
// Regex daripada Number(): menolak '1e3' dan '20.5' tanpa trik float.
const isInt = (value: string): boolean => /^-?\d+$/.test(value.trim());
const isNonNegativeInt = (value: string): boolean => /^\d+$/.test(value.trim());

export function validateVehicleForm(form: VehicleFormValues): VehicleFormErrors {
  const errors: VehicleFormErrors = {};

  for (const [field, message] of Object.entries(REQUIRED_MESSAGES)) {
    if (isBlank(form[field as keyof typeof REQUIRED_MESSAGES])) {
      (errors as Record<string, string>)[field] = message;
    }
  }

  if (isBlank(form.year)) errors.year = 'Tahun wajib diisi.';
  else if (!isInt(form.year)) errors.year = 'Tahun harus angka bulat.';

  if (isBlank(form.initialKm)) errors.initialKm = 'KM awal wajib diisi.';
  else if (!isNonNegativeInt(form.initialKm)) errors.initialKm = 'KM awal harus angka bulat >= 0.';

  if (form.transmission !== 'manual' && form.transmission !== 'matic') {
    errors.transmission = 'Pilih transmisi.';
  }

  return errors;
}

// Pesan error submit per kode server (kontrak Task 6); dipakai form + toggle.
export function vehicleErrorMessage(code: string): string {
  switch (code) {
    case 'PLATE_TAKEN':
      return 'No. polisi sudah terdaftar.';
    case 'DRIVER_TAKEN':
      return 'Driver sudah ditugaskan ke kendaraan lain.';
    case 'DRIVER_INVALID':
      return 'Pilih user dengan role driver.';
    case 'VALIDATION_ERROR':
      return 'Periksa kembali isian.';
    case 'NETWORK_ERROR':
      return 'Tidak dapat terhubung ke server. Periksa koneksi Anda.';
    case 'DB_ERROR':
      return 'Terjadi kesalahan pada server. Coba beberapa saat lagi.';
    case 'HAS_REFUELS':
      return 'Kendaraan punya riwayat BBM dan tidak bisa dihapus. Nonaktifkan saja.';
    default:
      return 'Gagal menyimpan kendaraan. Coba lagi.';
  }
}
