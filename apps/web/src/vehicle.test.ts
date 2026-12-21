import { describe, expect, test } from 'bun:test';
import { validateVehicleForm, vehicleErrorMessage, type VehicleFormValues } from './vehicle';

const VALID: VehicleFormValues = {
  plateNumber: 'DA 8192 PB',
  brand: 'Mitsubishi L300',
  year: '2023',
  chassisNumber: 'MHML300P2023884910',
  vehicleType: 'Pick Up Bak Terbuka',
  transmission: 'manual',
  notes: 'Unit operasional distribusi dalam kota',
  initialKm: '45580',
  driverId: '',
};

describe('validateVehicleForm', () => {
  test('form lengkap → tanpa error', () => {
    expect(validateVehicleForm(VALID)).toEqual({});
    expect(validateVehicleForm({ ...VALID, driverId: 'uuid-driver' })).toEqual({});
  });

  test('field wajib kosong → error per field', () => {
    const errors = validateVehicleForm({
      ...VALID,
      plateNumber: '',
      brand: '',
      chassisNumber: '',
      vehicleType: '',
      notes: '',
    });
    expect(errors.plateNumber).toBe('No. polisi wajib diisi.');
    expect(errors.brand).toBe('Merek wajib diisi.');
    expect(errors.chassisNumber).toBe('No. rangka wajib diisi.');
    expect(errors.vehicleType).toBe('Jenis kendaraan wajib diisi.');
    expect(errors.notes).toBe('Keterangan wajib diisi.');
  });

  test('spasi saja dihitung kosong (trim dulu)', () => {
    const errors = validateVehicleForm({ ...VALID, plateNumber: '   ', notes: ' ' });
    expect(errors.plateNumber).toBe('No. polisi wajib diisi.');
    expect(errors.notes).toBe('Keterangan wajib diisi.');
  });

  test('tahun wajib angka bulat', () => {
    expect(validateVehicleForm({ ...VALID, year: '' }).year).toBe('Tahun wajib diisi.');
    expect(validateVehicleForm({ ...VALID, year: '20a3' }).year).toBe('Tahun harus angka bulat.');
    expect(validateVehicleForm({ ...VALID, year: '20.5' }).year).toBe('Tahun harus angka bulat.');
    expect(validateVehicleForm({ ...VALID, year: ' 2023 ' }).year).toBeUndefined();
  });

  test('transmisi harus manual atau matic', () => {
    expect(validateVehicleForm({ ...VALID, transmission: '' }).transmission).toBe('Pilih transmisi.');
    expect(validateVehicleForm({ ...VALID, transmission: 'auto' }).transmission).toBe('Pilih transmisi.');
    expect(validateVehicleForm({ ...VALID, transmission: 'matic' }).transmission).toBeUndefined();
  });

  test('KM awal wajib angka bulat >= 0', () => {
    expect(validateVehicleForm({ ...VALID, initialKm: '' }).initialKm).toBe('KM awal wajib diisi.');
    expect(validateVehicleForm({ ...VALID, initialKm: '-1' }).initialKm).toBe(
      'KM awal harus angka bulat >= 0.',
    );
    expect(validateVehicleForm({ ...VALID, initialKm: '1.5' }).initialKm).toBe(
      'KM awal harus angka bulat >= 0.',
    );
    expect(validateVehicleForm({ ...VALID, initialKm: '0' }).initialKm).toBeUndefined();
    expect(validateVehicleForm({ ...VALID, initialKm: ' 45000 ' }).initialKm).toBeUndefined();
  });

  test('driverId opsional — string apa pun tanpa error', () => {
    expect(validateVehicleForm({ ...VALID, driverId: '' })).toEqual({});
    expect(validateVehicleForm({ ...VALID, driverId: 'uuid-driver' })).toEqual({});
  });
});

describe('vehicleErrorMessage', () => {
  test('pemetaan kode error server → teks Indonesia', () => {
    expect(vehicleErrorMessage('PLATE_TAKEN')).toBe('No. polisi sudah terdaftar.');
    expect(vehicleErrorMessage('DRIVER_TAKEN')).toBe('Driver sudah ditugaskan ke kendaraan lain.');
    expect(vehicleErrorMessage('DRIVER_INVALID')).toBe('Pilih user dengan role driver.');
    expect(vehicleErrorMessage('VALIDATION_ERROR')).toBe('Periksa kembali isian.');
    expect(vehicleErrorMessage('NETWORK_ERROR')).toBe('Tidak dapat terhubung ke server. Periksa koneksi Anda.');
    expect(vehicleErrorMessage('DB_ERROR')).toBe('Terjadi kesalahan pada server. Coba beberapa saat lagi.');
    expect(vehicleErrorMessage('HAS_REFUELS')).toBe(
      'Kendaraan punya riwayat BBM dan tidak bisa dihapus. Nonaktifkan saja.',
    );
  });

  test('kode tak dikenal → pesan fallback', () => {
    expect(vehicleErrorMessage('UNKNOWN')).toBe('Gagal menyimpan kendaraan. Coba lagi.');
  });
});
