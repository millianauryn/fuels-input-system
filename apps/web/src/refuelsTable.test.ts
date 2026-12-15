import { describe, expect, test } from 'bun:test';
import {
  photosComplete,
  photosMissingCount,
  refuelDistance,
  refuelEfficiency,
  refuelErrorMessage,
  type RefuelRow,
} from './refuelsTable';

const ROW: RefuelRow = {
  id: 'r1',
  vehicleId: 'v1',
  driverId: 'u1',
  kmStart: 45210,
  kmEnd: 45580,
  liters: '32.15',
  cost: '321500',
  photoStart: 'refuels/r1/start.jpg',
  photoEnd: 'refuels/r1/end.jpg',
  photoReceipt: 'refuels/r1/receipt.jpg',
  latitude: '-3.3166700',
  longitude: '114.5900000',
  refuelAt: '2026-12-07T07:20:00.000Z',
  status: 'normal',
  createdAt: '2026-12-07T07:25:00.000Z',
};

describe('refuelDistance', () => {
  test('kmEnd - kmStart', () => {
    expect(refuelDistance(45210, 45580)).toBe(370);
    expect(refuelDistance(100, 100)).toBe(0);
  });
});

describe('refuelEfficiency', () => {
  test('jarak / liter', () => {
    expect(refuelEfficiency(370, 32.15)).toBeCloseTo(11.51, 2);
    expect(refuelEfficiency(500, 40)).toBe(12.5);
  });

  test('liter 0 → null (pembagian nol bukan efisiensi)', () => {
    expect(refuelEfficiency(370, 0)).toBeNull();
    expect(refuelEfficiency(0, 0)).toBeNull();
  });
});

describe('photosComplete / photosMissingCount', () => {
  test('tiga foto terisi → lengkap', () => {
    expect(photosComplete(ROW)).toBe(true);
    expect(photosMissingCount(ROW)).toBe(0);
  });

  test('satu slot null → 1 belum lengkap', () => {
    const row = { ...ROW, photoReceipt: null };
    expect(photosComplete(row)).toBe(false);
    expect(photosMissingCount(row)).toBe(1);
  });

  test('semua slot null → 3 belum lengkap', () => {
    const row = { ...ROW, photoStart: null, photoEnd: null, photoReceipt: null };
    expect(photosComplete(row)).toBe(false);
    expect(photosMissingCount(row)).toBe(3);
  });
});

describe('refuelErrorMessage', () => {
  test('pemetaan kode error server → teks Indonesia', () => {
    expect(refuelErrorMessage('VALIDATION_ERROR')).toBe('Periksa kembali isian.');
    expect(refuelErrorMessage('NETWORK_ERROR')).toBe('Tidak dapat terhubung ke server. Periksa koneksi Anda.');
    expect(refuelErrorMessage('DB_ERROR')).toBe('Terjadi kesalahan pada server. Coba beberapa saat lagi.');
  });

  test('kode tak dikenal → pesan fallback', () => {
    expect(refuelErrorMessage('UNKNOWN')).toBe('Gagal memproses transaksi. Coba lagi.');
  });
});
