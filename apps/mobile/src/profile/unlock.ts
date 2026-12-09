// Logika murni buka kunci profil kendaraan: reducer status, validasi kode 6 digit,
// dan diff field form terhadap data kendaraan. Tanpa React Native supaya bisa diuji di bun.

export type UnlockStatus = 'locked' | 'validating' | 'unlocked' | 'error';

/** Nilai form edit profil; semua string karena berasal dari TextInput. */
export type ProfileFieldValues = {
  plateNumber: string;
  brand: string;
  year: string;
  chassisNumber: string;
  vehicleType: string;
  transmission: 'manual' | 'matic';
  notes: string;
};

export type UnlockState = {
  status: UnlockStatus;
  message?: string;
};

export type UnlockEvent =
  | { type: 'SUBMIT' }
  | { type: 'SUCCESS' }
  | { type: 'FAILURE'; message?: string }
  | { type: 'CANCEL' }
  | { type: 'RELOCK' };

export const INITIAL_UNLOCK_STATE: UnlockState = { status: 'locked' };

/**
 * Siklus buka kunci: locked → validating → unlocked | error.
 * Transisi dijaga oleh status saat ini; event yang tidak cocok diabaikan.
 * Visibilitas modal adalah state UI lokal layar, bukan state reducer.
 */
export function unlockReducer(state: UnlockState, event: UnlockEvent): UnlockState {
  switch (event.type) {
    case 'SUBMIT':
      return state.status === 'locked' || state.status === 'error'
        ? { status: 'validating' }
        : state;
    case 'SUCCESS':
      return state.status === 'validating' ? { status: 'unlocked' } : state;
    case 'FAILURE':
      return state.status === 'validating'
        ? { status: 'error', message: event.message }
        : state;
    case 'CANCEL':
      return { status: 'locked' };
    case 'RELOCK':
      return state.status === 'unlocked' ? { status: 'locked' } : state;
  }
}

/** Kode akses edit profil selalu tepat 6 digit angka. */
export function isSixDigitCode(code: string): boolean {
  return /^\d{6}$/.test(code);
}

/**
 * Validasi form edit sebelum PATCH. Skema server menerima string kosong,
 * jadi field wajib dicek di klien. Pesan per field dalam bahasa Indonesia.
 */
export function validateProfileForm(form: ProfileFieldValues): Record<string, string> {
  const errors: Record<string, string> = {};

  const requiredText = [
    ['plateNumber', 'Nomor polisi wajib diisi.'],
    ['brand', 'Merk kendaraan wajib diisi.'],
    ['chassisNumber', 'Nomor rangka wajib diisi.'],
    ['vehicleType', 'Jenis kendaraan wajib diisi.'],
    ['notes', 'Keterangan wajib diisi.'],
  ] as const;
  for (const [key, message] of requiredText) {
    if (!form[key].trim()) errors[key] = message;
  }

  const year = form.year.trim() === '' ? Number.NaN : Number(form.year);
  if (!Number.isInteger(year)) errors.year = 'Tahun tidak valid.';

  return errors;
}

/** Nilai form awal dari data kendaraan yang tersimpan. */
export function toProfileFields(vehicle: {
  plateNumber: string;
  brand: string;
  year: number;
  chassisNumber: string;
  vehicleType: string;
  transmission: 'manual' | 'matic';
  notes: string;
}): ProfileFieldValues {
  return {
    plateNumber: vehicle.plateNumber,
    brand: vehicle.brand,
    year: String(vehicle.year),
    chassisNumber: vehicle.chassisNumber,
    vehicleType: vehicle.vehicleType,
    transmission: vehicle.transmission,
    notes: vehicle.notes,
  };
}

export type ProfilePatch = {
  plateNumber?: string;
  brand?: string;
  year?: number;
  chassisNumber?: string;
  vehicleType?: string;
  transmission?: 'manual' | 'matic';
  notes?: string;
};

/**
 * Field yang benar-benar berubah. Teks dibandingkan dan dikirim setelah trim;
 * tahun dikirim sebagai angka sesuai skema server.
 */
export function changedFields(
  original: ProfileFieldValues,
  edited: ProfileFieldValues,
): ProfilePatch {
  const patch: ProfilePatch = {};

  const textKeys = [
    'plateNumber',
    'brand',
    'chassisNumber',
    'vehicleType',
    'notes',
  ] as const;
  for (const key of textKeys) {
    const value = edited[key].trim();
    if (value !== original[key].trim()) patch[key] = value;
  }

  if (edited.year.trim() !== original.year.trim()) {
    patch.year = Number.parseInt(edited.year, 10);
  }
  if (edited.transmission !== original.transmission) {
    patch.transmission = edited.transmission;
  }

  return patch;
}
