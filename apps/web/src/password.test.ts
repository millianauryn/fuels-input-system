import { describe, expect, test } from 'bun:test';
import {
  changePasswordErrorMessage,
  validateChangePasswordForm,
  type ChangePasswordValues,
} from './password';

const VALID: ChangePasswordValues = {
  currentPassword: 'rahasia123',
  newPassword: 'baru123',
  confirmPassword: 'baru123',
};

describe('validateChangePasswordForm', () => {
  test('form lengkap dan cocok → tanpa error', () => {
    expect(validateChangePasswordForm(VALID)).toEqual({});
  });

  test('password lama wajib diisi', () => {
    expect(validateChangePasswordForm({ ...VALID, currentPassword: '' }).currentPassword).toBe(
      'Kata sandi lama wajib diisi.',
    );
  });

  test('password baru minimal 6 karakter', () => {
    expect(
      validateChangePasswordForm({ ...VALID, newPassword: 'abc', confirmPassword: 'abc' }).newPassword,
    ).toBe('Kata sandi baru minimal 6 karakter.');
  });

  test('konfirmasi harus sama dengan password baru', () => {
    const errors = validateChangePasswordForm({ ...VALID, confirmPassword: 'beda' });
    expect(errors.confirmPassword).toBe('Konfirmasi kata sandi tidak sama.');
    expect(errors.newPassword).toBeUndefined();
  });
});

describe('changePasswordErrorMessage', () => {
  test('kode server dipetakan ke bahasa Indonesia', () => {
    expect(changePasswordErrorMessage('WRONG_PASSWORD')).toBe('Kata sandi lama salah.');
    expect(changePasswordErrorMessage('VALIDATION_ERROR')).toBe(
      'Kata sandi baru minimal 6 karakter.',
    );
    expect(changePasswordErrorMessage('RATE_LIMITED')).toBe(
      'Terlalu banyak percobaan. Coba lagi dalam beberapa menit.',
    );
    expect(changePasswordErrorMessage('NETWORK_ERROR')).toBe(
      'Tidak dapat terhubung ke server. Periksa koneksi Anda.',
    );
    expect(changePasswordErrorMessage('UNKNOWN')).toBe('Gagal mengubah kata sandi. Coba lagi.');
  });
});
