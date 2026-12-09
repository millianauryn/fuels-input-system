// Logika murni buka kunci profil: tanpa React Native/native module, bisa diuji di bun.
/// <reference types="bun-types" />
import { describe, expect, it } from 'bun:test';
import {
  changedFields,
  INITIAL_UNLOCK_STATE,
  isSixDigitCode,
  toProfileFields,
  unlockReducer,
  type ProfileFieldValues,
  type UnlockState,
} from './unlock';

const validating: UnlockState = { status: 'validating' };

describe('unlockReducer', () => {
  it('starts locked', () => {
    expect(INITIAL_UNLOCK_STATE).toEqual({ status: 'locked' });
  });

  it('locked + SUBMIT → validating', () => {
    expect(unlockReducer({ status: 'locked' }, { type: 'SUBMIT' })).toEqual({
      status: 'validating',
    });
  });

  it('validating + SUCCESS → unlocked', () => {
    expect(unlockReducer(validating, { type: 'SUCCESS' })).toEqual({ status: 'unlocked' });
  });

  it('validating + FAILURE → error dengan pesan', () => {
    expect(
      unlockReducer(validating, { type: 'FAILURE', message: 'Kode salah atau kedaluwarsa.' }),
    ).toEqual({ status: 'error', message: 'Kode salah atau kedaluwarsa.' });
  });

  it('error + SUBMIT → validating dan pesan dibersihkan (retry)', () => {
    expect(unlockReducer({ status: 'error', message: 'Kode salah.' }, { type: 'SUBMIT' })).toEqual({
      status: 'validating',
    });
  });

  it('error + CANCEL → locked', () => {
    expect(unlockReducer({ status: 'error', message: 'Kode salah.' }, { type: 'CANCEL' })).toEqual({
      status: 'locked',
    });
  });

  it('unlocked + CANCEL → locked', () => {
    expect(unlockReducer({ status: 'unlocked' }, { type: 'CANCEL' })).toEqual({
      status: 'locked',
    });
  });

  it('unlocked + RELOCK → locked', () => {
    expect(unlockReducer({ status: 'unlocked' }, { type: 'RELOCK' })).toEqual({
      status: 'locked',
    });
  });

  it('FIELDS_LOADED menyimpan nilai awal form tanpa mengubah status', () => {
    const fields = toProfileFields({
      plateNumber: 'B 1 XY',
      brand: 'Toyota',
      year: 2020,
      chassisNumber: 'CH-1',
      vehicleType: 'Pickup',
      transmission: 'manual',
      notes: '',
    });
    expect(unlockReducer({ status: 'locked' }, { type: 'FIELDS_LOADED', fields })).toEqual({
      status: 'locked',
      fields,
    });
  });
});

describe('isSixDigitCode', () => {
  it('accepts exactly six digits', () => {
    expect(isSixDigitCode('123456')).toBe(true);
    expect(isSixDigitCode('000000')).toBe(true);
  });

  it('rejects anything else', () => {
    for (const code of ['', '12345', '1234567', '12345a', '12 456', 'abcdef', '１２３４５６']) {
      expect(isSixDigitCode(code)).toBe(false);
    }
  });
});

const original: ProfileFieldValues = {
  plateNumber: 'B 1234 XY',
  brand: 'Toyota',
  year: '2020',
  chassisNumber: 'CH-1',
  vehicleType: 'Pickup',
  transmission: 'manual',
  notes: 'Unit gudang',
};

describe('changedFields', () => {
  it('is empty when nothing changed', () => {
    expect(changedFields(original, { ...original })).toEqual({});
  });

  it('returns only the edited text field, trimmed', () => {
    expect(changedFields(original, { ...original, plateNumber: '  B 9999 ZZ  ' })).toEqual({
      plateNumber: 'B 9999 ZZ',
    });
  });

  it('parses a changed year to a number', () => {
    expect(changedFields(original, { ...original, year: '2023' })).toEqual({ year: 2023 });
  });

  it('collects multiple changes including transmission', () => {
    expect(changedFields(original, { ...original, brand: 'Daihatsu', transmission: 'matic' })).toEqual(
      { brand: 'Daihatsu', transmission: 'matic' },
    );
  });

  it('keeps an invalid year as NaN so the server rejects it', () => {
    const patch = changedFields(original, { ...original, year: '' });
    expect(patch.year).toBeNaN();
  });
});

describe('toProfileFields', () => {
  it('stringifies year and copies the editable fields', () => {
    expect(
      toProfileFields({
        plateNumber: 'B 1 XY',
        brand: 'Toyota',
        year: 2020,
        chassisNumber: 'CH-1',
        vehicleType: 'Pickup',
        transmission: 'matic',
        notes: 'catatan',
      }),
    ).toEqual({
      plateNumber: 'B 1 XY',
      brand: 'Toyota',
      year: '2020',
      chassisNumber: 'CH-1',
      vehicleType: 'Pickup',
      transmission: 'matic',
      notes: 'catatan',
    });
  });
});
