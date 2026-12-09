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
  /** Nilai awal form saat data kendaraan dimuat. */
  fields?: ProfileFieldValues;
};

export type UnlockEvent =
  | { type: 'OPEN' }
  | { type: 'SUBMIT' }
  | { type: 'SUCCESS' }
  | { type: 'FAILURE'; message: string }
  | { type: 'CANCEL' }
  | { type: 'RELOCK' }
  | { type: 'FIELDS_LOADED'; fields: ProfileFieldValues };

export const INITIAL_UNLOCK_STATE: UnlockState = { status: 'locked' };

/**
 * Siklus buka kunci: locked → validating → unlocked | error.
 * Visibilitas modal adalah state UI lokal layar, bukan state reducer.
 */
export function unlockReducer(state: UnlockState, event: UnlockEvent): UnlockState {
  switch (event.type) {
    case 'OPEN':
      return state;
    case 'SUBMIT':
      return { ...state, status: 'validating', message: undefined };
    case 'SUCCESS':
      return { ...state, status: 'unlocked', message: undefined };
    case 'FAILURE':
      return { ...state, status: 'error', message: event.message };
    case 'CANCEL':
    case 'RELOCK':
      return { status: 'locked' };
    case 'FIELDS_LOADED':
      return { ...state, fields: event.fields };
  }
}

/** Kode akses edit profil selalu tepat 6 digit angka. */
export function isSixDigitCode(code: string): boolean {
  return /^\d{6}$/.test(code);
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
