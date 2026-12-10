// Helper murni pengaturan update aplikasi mobile: validasi form + pesan error
// server. Dipisah dari komponen agar bisa dites unit tanpa React.

// Nilai form sebagai string (isi input mentah).
export type AppConfigForm = {
  minNativeVersion: string;
  latestNativeVersion: string;
  apkUrl: string;
};

export type AppConfigErrors = Partial<Record<keyof AppConfigForm, string>>;

const isNonNegativeInteger = (value: string) => /^\d+$/.test(value.trim());

/** Validasi klien; objek kosong = valid. apkUrl boleh kosong. */
export function validateAppConfig(form: AppConfigForm): AppConfigErrors {
  const errors: AppConfigErrors = {};
  if (!isNonNegativeInteger(form.minNativeVersion)) {
    errors.minNativeVersion = 'Isi bilangan bulat 0 atau lebih.';
  }
  if (!isNonNegativeInteger(form.latestNativeVersion)) {
    errors.latestNativeVersion = 'Isi bilangan bulat 0 atau lebih.';
  }
  const url = form.apkUrl.trim();
  if (url !== '' && !/^https?:\/\//i.test(url)) {
    errors.apkUrl = 'Gunakan URL http:// atau https://, atau kosongkan.';
  }
  return errors;
}

/** Pesan server → teks yang tampil di form. */
export function appConfigErrorMessage(code: string): string {
  switch (code) {
    case 'VALIDATION_ERROR':
      return 'Nilai tidak valid. Periksa nomor versi dan URL APK.';
    case 'FORBIDDEN':
      return 'Anda tidak punya akses untuk mengubah pengaturan ini.';
    case 'DB_ERROR':
      return 'Terjadi kesalahan pada server. Coba beberapa saat lagi.';
    case 'NETWORK_ERROR':
      return 'Tidak dapat terhubung ke server. Periksa koneksi Anda.';
    default:
      return 'Gagal menyimpan pengaturan. Coba lagi.';
  }
}
