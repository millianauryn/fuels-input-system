// Logika murni buka kunci profil: tanpa React Native/native module, bisa diuji di bun.
/// <reference types="bun-types" />
import { describe, expect, it } from 'bun:test';
import {
  changedFields,
  INITIAL_UNLOCK_STATE,
  isSixDigitCode,
  toProfileFields,
  unlockReducer,
  validateProfileForm,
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

  it('error + SUBMIT → validating (retry)', () => {
    expect(unlockReducer({ status: 'error', message: 'Kode salah.' }, { type: 'SUBMIT' })).toEqual({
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

  it('CANCEL → locked dari validating, error, atau unlocked', () => {
    for (const state of [
      validating,
      { status: 'error', message: 'Kode salah.' } as UnlockState,
      { status: 'unlocked' } as UnlockState,
    ]) {
      expect(unlockReducer(state, { type: 'CANCEL' })).toEqual({ status: 'locked' });
    }
  });

  it('RELOCK hanya menutup form yang terbuka', () => {
    expect(unlockReducer({ status: 'unlocked' }, { type: 'RELOCK' })).toEqual({
      status: 'locked',
    });
    expect(unlockReducer(validating, { type: 'RELOCK' })).toEqual(validating);
  });

  it('ignores events that do not match the current status', () => {
    expect(unlockReducer({ status: 'locked' }, { type: 'SUCCESS' })).toEqual({ status: 'locked' });
    expect(unlockReducer({ status: 'locked' }, { type: 'FAILURE', message: 'x' })).toEqual({
      status: 'locked',
    });
    expect(unlockReducer({ status: 'unlocked' }, { type: 'SUBMIT' })).toEqual({
      status: 'unlocked',
    });
    expect(unlockReducer({ status: 'error', message: 'x' }, { type: 'FAILURE', message: 'y' })).toEqual(
      { status: 'error', message: 'x' },
    );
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

const validForm: ProfileFieldValues = {
  plateNumber: 'B 1234 XY',
  brand: 'Toyota',
  year: '2020',
  chassisNumber: 'CH-1',
  vehicleType: 'Pickup',
  transmission: 'manual',
  notes: 'Unit gudang',
};

describe('validateProfileForm', () => {
  it('accepts a complete form', () => {
    expect(validateProfileForm(validForm)).toEqual({});
  });

  it('requires each non-empty text field', () => {
    const keys = ['plateNumber', 'brand', 'chassisNumber', 'vehicleType', 'notes'] as const;
    for (const key of keys) {
      const errors = validateProfileForm({ ...validForm, [key]: '' });
      expect(Object.keys(errors)).toEqual([key]);
      expect(errors[key]).toBeTruthy();
    }
  });

  it('treats whitespace-only text as empty', () => {
    const errors = validateProfileForm({ ...validForm, plateNumber: '   ', notes: '\t' });
    expect(errors.plateNumber).toBeTruthy();
    expect(errors.notes).toBeTruthy();
  });

  it('rejects a blank or non-numeric year', () => {
    for (const year of ['', '   ', 'dua ribu', '20a0']) {
      const errors = validateProfileForm({ ...validForm, year });
      expect(errors.year).toBeTruthy();
    }
  });

  it('accepts a numeric year string', () => {
    expect(validateProfileForm({ ...validForm, year: '2023' })).toEqual({});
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
