import { describe, expect, test } from 'bun:test';
import { ApiError, parseErrorCode, toApiError } from './api';

describe('parseErrorCode', () => {
  test('mengembalikan code string dari body error server', () => {
    expect(parseErrorCode({ code: 'WRONG_CREDENTIALS' })).toBe('WRONG_CREDENTIALS');
    expect(parseErrorCode({ code: 'DB_ERROR' })).toBe('DB_ERROR');
  });

  test('null saat body bukan object atau code bukan string', () => {
    expect(parseErrorCode(null)).toBeNull();
    expect(parseErrorCode(undefined)).toBeNull();
    expect(parseErrorCode('WRONG_CREDENTIALS')).toBeNull();
    expect(parseErrorCode({})).toBeNull();
    expect(parseErrorCode({ code: 401 })).toBeNull();
    expect(parseErrorCode({ code: '' })).toBeNull();
  });
});

describe('toApiError', () => {
  test('memakai code server dan status asli', () => {
    const err = toApiError(401, { code: 'WRONG_CREDENTIALS' });
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe('WRONG_CREDENTIALS');
    expect(err.status).toBe(401);
  });

  test('UNKNOWN saat body tidak berisi code', () => {
    expect(toApiError(500, null).code).toBe('UNKNOWN');
    expect(toApiError(500, { message: 'boom' }).code).toBe('UNKNOWN');
    expect(toApiError(502, 'gateway').status).toBe(502);
  });
});
