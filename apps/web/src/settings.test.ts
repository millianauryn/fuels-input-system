import { describe, expect, test } from 'bun:test';
import { appConfigErrorMessage, validateAppConfig, type AppConfigForm } from './settings';

const VALID: AppConfigForm = {
  minNativeVersion: '1',
  latestNativeVersion: '3',
  apkUrl: 'https://contoh.id/catat-bbm.apk',
};

describe('validateAppConfig', () => {
  test('form lengkap → tanpa error', () => {
    expect(validateAppConfig(VALID)).toEqual({});
    expect(validateAppConfig({ ...VALID, apkUrl: '' })).toEqual({});
    expect(validateAppConfig({ ...VALID, apkUrl: '  ' })).toEqual({});
    expect(validateAppConfig({ ...VALID, minNativeVersion: '0' })).toEqual({});
  });

  test('versi wajib bilangan bulat 0 atau lebih', () => {
    for (const value of ['', '-1', '1.5', 'abc']) {
      const errors = validateAppConfig({ ...VALID, minNativeVersion: value, latestNativeVersion: value });
      expect(errors.minNativeVersion).toBeDefined();
      expect(errors.latestNativeVersion).toBeDefined();
    }
  });

  test('apkUrl kosong boleh; non-kosong wajib http(s)', () => {
    expect(validateAppConfig({ ...VALID, apkUrl: 'http://localhost:3000/apk/app.apk' }).apkUrl).toBeUndefined();
    expect(validateAppConfig({ ...VALID, apkUrl: 'ftp://contoh.id/app.apk' }).apkUrl).toBeDefined();
    expect(validateAppConfig({ ...VALID, apkUrl: 'contoh.id/app.apk' }).apkUrl).toBeDefined();
  });

  test('spasi di sekitar nilai tidak membuat validasi gagal', () => {
    expect(
      validateAppConfig({ minNativeVersion: ' 2 ', latestNativeVersion: ' 4 ', apkUrl: ' https://x.id/a.apk ' }),
    ).toEqual({});
  });
});

describe('appConfigErrorMessage', () => {
  test('kode server dikenal → pesan khusus', () => {
    expect(appConfigErrorMessage('VALIDATION_ERROR')).toContain('tidak valid');
    expect(appConfigErrorMessage('FORBIDDEN')).toContain('akses');
    expect(appConfigErrorMessage('DB_ERROR')).toContain('server');
    expect(appConfigErrorMessage('NETWORK_ERROR')).toContain('koneksi');
    expect(appConfigErrorMessage('SOMETHING_ELSE')).toContain('Gagal');
  });
});
