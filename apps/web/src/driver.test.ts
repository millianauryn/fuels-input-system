import { describe, expect, test } from 'bun:test';
import {
  driverCreateBody,
  driverErrorMessage,
  validateDriverForm,
  type DriverFormValues,
} from './driver';

const VALID: DriverFormValues = {
  name: 'Driver Satu',
  username: 'DRIVER1',
  password: 'rahasia123',
  role: 'driver',
  branch: '',
  area: '',
  branches: [],
  allBranches: false,
  plateNumber: 'B 1234 ABC',
  brand: 'Toyota',
  year: '2024',
  chassisNumber: 'CHASSIS123',
  vehicleType: 'Pickup',
  transmission: 'matic',
  notes: 'Unit driver',
  initialKm: '1500',
  driverId: '',
};

describe('validateDriverForm', () => {
  test('form driver + kendaraan lengkap → tanpa error', () => {
    expect(validateDriverForm(VALID)).toEqual({});
  });

  test('field user dan kendaraan wajib → error per field', () => {
    const errors = validateDriverForm({ ...VALID, name: '', username: '', plateNumber: '', initialKm: '' });
    expect(errors.name).toBe('Nama wajib diisi.');
    expect(errors.username).toBe('Username wajib diisi.');
    expect(errors.plateNumber).toBe('No. polisi wajib diisi.');
    expect(errors.initialKm).toBe('KM awal wajib diisi.');
  });

  test('password minimal 6 karakter', () => {
    expect(validateDriverForm({ ...VALID, password: 'abc' }).password).toBe('Kata sandi minimal 6 karakter.');
  });

  test('tahun dan KM awal harus angka bulat', () => {
    expect(validateDriverForm({ ...VALID, year: '20.5' }).year).toBe('Tahun harus angka bulat.');
    expect(validateDriverForm({ ...VALID, initialKm: '-1' }).initialKm).toBe('KM awal harus angka bulat >= 0.');
  });
});

describe('driverCreateBody', () => {
  test('mengirim cabang dan area akun (di-trim)', () => {
    const body = driverCreateBody({
      ...VALID,
      branch: ' PT PULAU BARU JAYA ',
      area: ' KALIMANTAN SELATAN ',
    });
    expect(body).toMatchObject({
      branch: 'PT PULAU BARU JAYA',
      area: 'KALIMANTAN SELATAN',
    });
  });
});

describe('driverErrorMessage', () => {
  test('kode server dipetakan ke bahasa Indonesia', () => {
    expect(driverErrorMessage('USERNAME_TAKEN')).toBe('Username sudah terdaftar.');
    expect(driverErrorMessage('PLATE_TAKEN')).toBe('No. polisi sudah terdaftar.');
    expect(driverErrorMessage('VALIDATION_ERROR')).toBe('Periksa kembali isian.');
    expect(driverErrorMessage('UNKNOWN')).toBe('Gagal menyimpan driver. Coba lagi.');
  });
});
