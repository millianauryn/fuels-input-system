// Helper murni user: validasi form + pemetaan pesan error server.
// Dipisah dari komponen agar bisa dites unit tanpa React.

// Baris `GET /admin/users` (Task 6); password hash tidak pernah dikirim.
export type UserRow = {
  id: string;
  name: string;
  username: string;
  role: 'superadmin' | 'driver' | 'observer';
  branch: string;
  area: string;
  allBranches: boolean;
  branches: string[];
  active: boolean;
  createdAt: string;
};

// Semua nilai form sebagai string (isi input mentah), kecuali pilihan cabang.
export type UserFormValues = {
  name: string;
  username: string;
  password: string;
  role: string;
  branch: string;
  area: string;
  branches: string[];
  allBranches: boolean;
};

export type UserFormErrors = {
  name?: string;
  username?: string;
  password?: string;
  role?: string;
};

export type BranchOption = { branch: string; area: string };

// Urutan area yang dipakai form observer; area lain menyusul alfabetis.
const AREA_ORDER = [
  'KALIMANTAN SELATAN',
  'KALIMANTAN TENGAH',
  'KALIMANTAN TIMUR',
  'KALIMANTAN UTARA',
];

/** Kelompokkan cabang per area, empat Kalimantan dulu. */
export function groupBranchesByArea(
  options: BranchOption[],
): { area: string; branches: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const option of options) {
    const area = option.area.trim() || 'Tanpa Area';
    groups.set(area, [...(groups.get(area) ?? []), option.branch]);
  }
  const rank = (area: string) => {
    const index = AREA_ORDER.indexOf(area.toUpperCase());
    return index === -1 ? AREA_ORDER.length : index;
  };
  return [...groups.entries()]
    .map(([area, branches]) => ({
      area,
      branches: [...new Set(branches)].sort((a, b) => a.localeCompare(b)),
    }))
    .sort((a, b) => rank(a.area) - rank(b.area) || a.area.localeCompare(b.area));
}

const isBlank = (value: string): boolean => value.trim() === '';

// isCreate: password wajib saat membuat user; saat edit kosong = tidak diubah.
// Panjang password dihitung tanpa trim — spasi bagian dari sandi sebenarnya.
export function validateUserForm(form: UserFormValues, isCreate: boolean): UserFormErrors {
  const errors: UserFormErrors = {};

  if (isBlank(form.name)) errors.name = 'Nama wajib diisi.';
  if (isBlank(form.username)) errors.username = 'Username wajib diisi.';

  if (isCreate && form.password === '') errors.password = 'Kata sandi wajib diisi.';
  else if (form.password !== '' && form.password.length < 6) {
    errors.password = 'Kata sandi minimal 6 karakter.';
  }

  if (form.role !== 'driver' && form.role !== 'superadmin' && form.role !== 'observer') {
    errors.role = 'Pilih role.';
  }

  return errors;
}

// Pesan error submit per kode server (kontrak Task 6); dipakai form + toggle.
export function userErrorMessage(code: string): string {
  switch (code) {
    case 'USERNAME_TAKEN':
      return 'Username sudah terdaftar.';
    case 'VALIDATION_ERROR':
      return 'Periksa kembali isian.';
    case 'NETWORK_ERROR':
      return 'Tidak dapat terhubung ke server. Periksa koneksi Anda.';
    case 'DB_ERROR':
      return 'Terjadi kesalahan pada server. Coba beberapa saat lagi.';
    case 'SELF_LOCKOUT':
      return 'Tidak bisa menonaktifkan atau menurunkan akun sendiri.';
    case 'SELF_DELETE':
      return 'Tidak bisa menghapus akun sendiri.';
    case 'HAS_REFUELS':
      return 'Akun punya riwayat BBM dan tidak bisa dihapus. Nonaktifkan saja.';
    case 'HAS_HISTORY':
      return 'Akun punya riwayat audit dan tidak bisa dihapus. Nonaktifkan saja.';
    default:
      return 'Gagal menyimpan user. Coba lagi.';
  }
}
