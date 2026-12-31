// Helper murni form ganti password sendiri: validasi + pesan error server.
// Dipisah dari komponen agar bisa diuji unit tanpa React.

export type ChangePasswordValues = {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
};

export type ChangePasswordErrors = Partial<Record<keyof ChangePasswordValues, string>>;

export function validateChangePasswordForm(form: ChangePasswordValues): ChangePasswordErrors {
  const errors: ChangePasswordErrors = {};
  if (form.currentPassword === '') errors.currentPassword = 'Kata sandi lama wajib diisi.';
  if (form.newPassword.length < 6) errors.newPassword = 'Kata sandi baru minimal 6 karakter.';
  else if (form.newPassword !== form.confirmPassword) {
    errors.confirmPassword = 'Konfirmasi kata sandi tidak sama.';
  }
  return errors;
}

export function changePasswordErrorMessage(code: string): string {
  switch (code) {
    case 'WRONG_PASSWORD':
      return 'Kata sandi lama salah.';
    case 'VALIDATION_ERROR':
      return 'Kata sandi baru minimal 6 karakter.';
    case 'RATE_LIMITED':
      return 'Terlalu banyak percobaan. Coba lagi dalam beberapa menit.';
    case 'NETWORK_ERROR':
      return 'Tidak dapat terhubung ke server. Periksa koneksi Anda.';
    case 'DB_ERROR':
      return 'Terjadi kesalahan pada server. Coba beberapa saat lagi.';
    default:
      return 'Gagal mengubah kata sandi. Coba lagi.';
  }
}
