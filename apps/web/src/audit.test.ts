import { describe, expect, test } from 'bun:test';
import { formatChange, formatValue, renderChanges } from './audit';

describe('formatValue', () => {
  test('null/undefined → (kosong)', () => {
    expect(formatValue(null)).toBe('(kosong)');
    expect(formatValue(undefined)).toBe('(kosong)');
    expect(formatValue('')).toBe('(kosong)');
  });

  test('boolean → Ya/Tidak', () => {
    expect(formatValue(true)).toBe('Ya');
    expect(formatValue(false)).toBe('Tidak');
  });

  test('number & string apa adanya', () => {
    expect(formatValue(42)).toBe('42');
    expect(formatValue(12.5)).toBe('12.5');
    expect(formatValue('DA 8192 PB')).toBe('DA 8192 PB');
  });

  test('object → JSON', () => {
    expect(formatValue({ a: 1 })).toBe('{"a":1}');
  });
});

describe('formatChange', () => {
  test('field biasa: before → after lewat formatValue', () => {
    expect(formatChange('plateNumber', { before: 'B 1', after: 'B 2' })).toEqual({
      field: 'plateNumber',
      from: 'B 1',
      to: 'B 2',
    });
    expect(formatChange('active', { before: true, after: false })).toEqual({
      field: 'active',
      from: 'Ya',
      to: 'Tidak',
    });
  });

  test('status: label Indonesia Normal/Perlu Cek', () => {
    expect(formatChange('status', { before: 'normal', after: 'perlu_cek' })).toEqual({
      field: 'status',
      from: 'Normal',
      to: 'Perlu Cek',
    });
    expect(formatChange('status', { before: 'perlu_cek', after: 'normal' })).toEqual({
      field: 'status',
      from: 'Perlu Cek',
      to: 'Normal',
    });
  });

  test('status tak dikenal → nilai mentah', () => {
    expect(formatChange('status', { before: null, after: 'lain' })).toEqual({
      field: 'status',
      from: '(kosong)',
      to: 'lain',
    });
  });

  test('password_changed: tidak pernah menampilkan nilai sandi', () => {
    expect(formatChange('password_changed', { before: null, after: true })).toEqual({
      field: 'password_changed',
      from: '(kosong)',
      to: 'password di-reset',
    });
  });
});

describe('renderChanges', () => {
  test('null/kosong → tanpa baris', () => {
    expect(renderChanges(null)).toEqual([]);
    expect(renderChanges(undefined)).toEqual([]);
    expect(renderChanges({})).toEqual([]);
  });

  test('satu baris per field, urutan entri dipertahankan', () => {
    expect(
      renderChanges({
        plateNumber: { before: 'B 1', after: 'B 2' },
        active: { before: true, after: false },
        status: { before: 'normal', after: 'perlu_cek' },
      }),
    ).toEqual([
      { field: 'plateNumber', from: 'B 1', to: 'B 2' },
      { field: 'active', from: 'Ya', to: 'Tidak' },
      { field: 'status', from: 'Normal', to: 'Perlu Cek' },
    ]);
  });
});
