import { describe, expect, test } from 'bun:test';
import { groupBranchesByArea, validateUserForm, userErrorMessage, type UserFormValues } from './user';

const VALID: UserFormValues = {
  name: 'Budi Santoso',
  username: '0812-3456-7890',
  password: 'rahasia123',
  role: 'driver',
  branch: 'PT PULAU BARU JAYA',
  area: 'KALIMANTAN SELATAN',
  branches: [],
  allBranches: false,
};

describe('validateUserForm', () => {
  test('form lengkap (create) → tanpa error', () => {
    expect(validateUserForm(VALID, true)).toEqual({});
    expect(validateUserForm({ ...VALID, role: 'superadmin' }, true)).toEqual({});
  });

  test('field wajib kosong (create) → error per field', () => {
    const errors = validateUserForm({ ...VALID, name: '', username: '', password: '' }, true);
    expect(errors.name).toBe('Nama wajib diisi.');
    expect(errors.username).toBe('Username wajib diisi.');
    expect(errors.password).toBe('Kata sandi wajib diisi.');
  });

  test('spasi saja dihitung kosong (trim dulu)', () => {
    const errors = validateUserForm({ ...VALID, name: '   ', username: ' ' }, true);
    expect(errors.name).toBe('Nama wajib diisi.');
    expect(errors.username).toBe('Username wajib diisi.');
  });

  test('password minimal 6 karakter', () => {
    expect(validateUserForm({ ...VALID, password: 'abc12' }, true).password).toBe(
      'Kata sandi minimal 6 karakter.',
    );
    expect(validateUserForm({ ...VALID, password: 'abcdef' }, true).password).toBeUndefined();
  });

  test('edit: password kosong boleh (tidak diubah)', () => {
    expect(validateUserForm({ ...VALID, password: '' }, false)).toEqual({});
  });

  test('edit: password diisi tetap minimal 6 karakter', () => {
    expect(validateUserForm({ ...VALID, password: 'abc' }, false).password).toBe(
      'Kata sandi minimal 6 karakter.',
    );
  });

  test('role harus driver atau superadmin', () => {
    expect(validateUserForm({ ...VALID, role: '' }, true).role).toBe('Pilih role.');
    expect(validateUserForm({ ...VALID, role: 'admin' }, true).role).toBe('Pilih role.');
    expect(validateUserForm({ ...VALID, role: 'superadmin' }, true).role).toBeUndefined();
  });
});

describe('userErrorMessage', () => {
  test('pemetaan kode error server → teks Indonesia', () => {
    expect(userErrorMessage('USERNAME_TAKEN')).toBe('Username sudah terdaftar.');
    expect(userErrorMessage('VALIDATION_ERROR')).toBe('Periksa kembali isian.');
    expect(userErrorMessage('NETWORK_ERROR')).toBe('Tidak dapat terhubung ke server. Periksa koneksi Anda.');
    expect(userErrorMessage('DB_ERROR')).toBe('Terjadi kesalahan pada server. Coba beberapa saat lagi.');
    expect(userErrorMessage('SELF_LOCKOUT')).toBe('Tidak bisa menonaktifkan atau menurunkan akun sendiri.');
    expect(userErrorMessage('SELF_DELETE')).toBe('Tidak bisa menghapus akun sendiri.');
    expect(userErrorMessage('HAS_REFUELS')).toBe(
      'Akun punya riwayat BBM dan tidak bisa dihapus. Nonaktifkan saja.',
    );
    expect(userErrorMessage('HAS_HISTORY')).toBe(
      'Akun punya riwayat audit dan tidak bisa dihapus. Nonaktifkan saja.',
    );
  });

  test('kode tak dikenal → pesan fallback', () => {
    expect(userErrorMessage('UNKNOWN')).toBe('Gagal menyimpan user. Coba lagi.');
  });
});

describe('groupBranchesByArea', () => {
  test('empat Kalimantan dulu, lalu area lain; cabang unik dan terurut', () => {
    const groups = groupBranchesByArea([
      { branch: 'PT A', area: 'KALIMANTAN TIMUR' },
      { branch: 'PT B', area: 'KALIMANTAN SELATAN' },
      { branch: 'PT C', area: 'KALIMANTAN TENGAH' },
      { branch: 'PT D', area: 'KALIMANTAN UTARA' },
      { branch: 'PT E', area: '' },
      { branch: 'PT B', area: 'KALIMANTAN SELATAN' },
    ]);
    expect(groups.map((g) => g.area)).toEqual([
      'KALIMANTAN SELATAN',
      'KALIMANTAN TENGAH',
      'KALIMANTAN TIMUR',
      'KALIMANTAN UTARA',
      'Tanpa Area',
    ]);
    expect(groups[0].branches).toEqual(['PT B']);
  });
});
