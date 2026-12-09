import { describe, expect, test } from 'bun:test';
import { fmtDateTime, fmtKm, fmtKmPerLiter, fmtLiter, fmtRp } from './format';

describe('fmtRp', () => {
  test('rupiah dengan pemisah ribuan titik gaya Indonesia', () => {
    expect(fmtRp(18450000)).toBe('Rp 18.450.000');
    expect(fmtRp(452000)).toBe('Rp 452.000');
    expect(fmtRp(0)).toBe('Rp 0');
  });
});

describe('fmtLiter', () => {
  test('liter dengan pemisah Indonesia, desimal koma', () => {
    expect(fmtLiter(1845)).toBe('1.845 Liter');
    expect(fmtLiter(30.5)).toBe('30,5 Liter');
    expect(fmtLiter(0)).toBe('0 Liter');
  });
});

describe('fmtKm', () => {
  test('tanpa satuan — unit sudah ada di header kolom tabel', () => {
    expect(fmtKm(1234)).toBe('1.234');
    expect(fmtKm(0)).toBe('0');
  });
});

describe('fmtKmPerLiter', () => {
  test('efisiensi koma desimal dengan satuan km/L', () => {
    expect(fmtKmPerLiter(11.8)).toBe('11,8 km/L');
    expect(fmtKmPerLiter(9.84)).toBe('9,84 km/L');
  });

  test('null → em dash (belum bisa dihitung)', () => {
    expect(fmtKmPerLiter(null)).toBe('—');
  });
});

describe('fmtDateTime', () => {
  test('ISO UTC ditampilkan apa adanya tanpa konversi zona waktu', () => {
    expect(fmtDateTime('2026-12-07T08:42:00Z')).toBe('07 Des 2026, 08:42');
    expect(fmtDateTime('2026-01-31T23:05:00Z')).toBe('31 Jan 2026, 23:05');
  });

  test('null atau string bukan ISO → em dash', () => {
    expect(fmtDateTime(null)).toBe('—');
    expect(fmtDateTime('bukan-tanggal')).toBe('—');
    expect(fmtDateTime('')).toBe('—');
  });
});
