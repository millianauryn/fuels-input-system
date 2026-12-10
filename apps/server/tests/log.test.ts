// Log error tidak boleh membocorkan parameter query / nilai duplikat.
import { describe, expect, test } from 'bun:test';
import { safeErrorMessage } from '../src/log';

describe('safeErrorMessage', () => {
  test('drops the params line with PII from DrizzleQueryError', () => {
    const err = new Error(
      "Failed query: INSERT INTO `users` (`username`, `password_hash`) VALUES (?, ?)\nparams: 'secret@x','hash'",
    );
    err.name = 'DrizzleQueryError';

    const out = safeErrorMessage(err);

    expect(out).toBe(
      'DrizzleQueryError: Failed query: INSERT INTO `users` (`username`, `password_hash`) VALUES (?, ?)',
    );
    expect(out).not.toContain('params');
    expect(out).not.toContain('secret@x');
  });

  test('strips params written on the first line', () => {
    const out = safeErrorMessage(new Error('gagal params: rahasia'));
    expect(out).toBe('Error: gagal');
  });

  test('handles non-Error values and keeps only the first line', () => {
    expect(safeErrorMessage('boom\nparams: x')).toBe('Error: boom');
    expect(safeErrorMessage({ a: 1 })).toBe('Error: [object Object]');
  });
});
