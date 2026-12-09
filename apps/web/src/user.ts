// Helper murni user: validasi form + pemetaan pesan error server.
// Dipisah dari komponen agar bisa dites unit tanpa React.

// Baris `GET /admin/users` (Task 6); password hash tidak pernah dikirim.
export type UserRow = {
  id: string;
  name: string;
  phone: string;
  role: 'superadmin' | 'driver';
  active: boolean;
  createdAt: string;
};

// Semua nilai form sebagai string (isi input mentah).
export type UserFormValues = {
  name: string;
  phone: string;
  password: string;
  role: string;
};

export type UserFormErrors = {
  name?: string;
  phone?: string;
  password?: string;
  role?: string;
};

const isBlank = (value: string): boolean => value.trim() === '';

// isCreate: password wajib saat membuat user; saat edit kosong = tidak diubah.
// Panjang password dihitung tanpa trim — spasi bagian dari sandi sebenarnya.
export function validateUserForm(form: UserFormValues, isCreate: boolean): UserFormErrors {
  const errors: UserFormErrors = {};

  if (isBlank(form.name)) errors.name = 'Nama wajib diisi.';
  if (isBlank(form.phone)) errors.phone = 'No. HP wajib diisi.';

  if (isCreate && form.password === '') errors.password = 'Kata sandi wajib diisi.';
  else if (form.password !== '' && form.password.length < 6) {
    errors.password = 'Kata sandi minimal 6 karakter.';
  }

  if (form.role !== 'driver' && form.role !== 'superadmin') errors.role = 'Pilih role.';

  return errors;
}

// Pesan error submit per kode server (kontrak Task 6); dipakai form + toggle.
export function userErrorMessage(code: string): string {
  switch (code) {
    case 'PHONE_TAKEN':
      return 'No. HP sudah terdaftar.';
    case 'VALIDATION_ERROR':
      return 'Periksa kembali isian.';
    case 'NETWORK_ERROR':
      return 'Tidak dapat terhubung ke server. Periksa koneksi Anda.';
    case 'DB_ERROR':
      return 'Terjadi kesalahan pada server. Coba beberapa saat lagi.';
    case 'SELF_LOCKOUT':
      return 'Tidak bisa menonaktifkan atau menurunkan akun sendiri.';
    default:
      return 'Gagal menyimpan user. Coba lagi.';
  }
}
