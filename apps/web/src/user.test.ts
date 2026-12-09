import { describe, expect, test } from 'bun:test';
import { validateUserForm, userErrorMessage, type UserFormValues } from './user';

const VALID: UserFormValues = {
  name: 'Budi Santoso',
  phone: '0812-3456-7890',
  password: 'rahasia123',
  role: 'driver',
};

describe('validateUserForm', () => {
  test('form lengkap (create) → tanpa error', () => {
    expect(validateUserForm(VALID, true)).toEqual({});
    expect(validateUserForm({ ...VALID, role: 'superadmin' }, true)).toEqual({});
  });

  test('field wajib kosong (create) → error per field', () => {
    const errors = validateUserForm({ ...VALID, name: '', phone: '', password: '' }, true);
    expect(errors.name).toBe('Nama wajib diisi.');
    expect(errors.phone).toBe('No. HP wajib diisi.');
    expect(errors.password).toBe('Kata sandi wajib diisi.');
  });

  test('spasi saja dihitung kosong (trim dulu)', () => {
    const errors = validateUserForm({ ...VALID, name: '   ', phone: ' ' }, true);
    expect(errors.name).toBe('Nama wajib diisi.');
    expect(errors.phone).toBe('No. HP wajib diisi.');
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
    expect(userErrorMessage('PHONE_TAKEN')).toBe('No. HP sudah terdaftar.');
    expect(userErrorMessage('VALIDATION_ERROR')).toBe('Periksa kembali isian.');
    expect(userErrorMessage('NETWORK_ERROR')).toBe('Tidak dapat terhubung ke server. Periksa koneksi Anda.');
    expect(userErrorMessage('DB_ERROR')).toBe('Terjadi kesalahan pada server. Coba beberapa saat lagi.');
    expect(userErrorMessage('SELF_LOCKOUT')).toBe('Tidak bisa menonaktifkan atau menurunkan akun sendiri.');
  });

  test('kode tak dikenal → pesan fallback', () => {
    expect(userErrorMessage('UNKNOWN')).toBe('Gagal menyimpan user. Coba lagi.');
  });
});
