// Logika form murni: tanpa React Native/native module, jadi bisa diuji di bun.
/// <reference types="bun-types" />
import { describe, expect, it } from 'bun:test';
import {
  fmtKm,
  fmtLiter,
  fmtRp,
  formatThousandsInput,
  jarakTempuh,
  nextRefuelAt,
  parseDecimalInput,
  parseIntInput,
  uuid4,
  validateRefuelForm,
  type RefuelFormValues,
} from './refuelForm';

const valid: RefuelFormValues = {
  kmStart: 45210,
  kmEnd: 45580,
  liters: 32.15,
  cost: 321500,
  photoStart: 'file:///start.jpg',
  photoEnd: 'file:///end.jpg',
  photoReceipt: 'file:///receipt.jpg',
};

describe('validateRefuelForm', () => {
  it('accepts a complete valid form', () => {
    expect(validateRefuelForm(valid)).toEqual({ ok: true });
  });

  it('rejects kmEnd <= kmStart on the kmEnd field', () => {
    for (const kmEnd of [45210, 45000]) {
      const result = validateRefuelForm({ ...valid, kmEnd });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors.kmEnd).toBeTruthy();
    }
  });

  it('rejects empty manual kmStart input', () => {
    const kmStart = parseIntInput('');
    expect(Number.isNaN(kmStart)).toBe(true);
    const result = validateRefuelForm({ ...valid, kmStart });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.kmStart).toBeTruthy();
  });

  it('accepts manual kmStart unrelated to previous kmEnd', () => {
    const result = validateRefuelForm({ ...valid, kmStart: 44000 });
    expect(result).toEqual({ ok: true });
  });

  it('rejects negative or fractional km on their fields', () => {
    const negativeStart = validateRefuelForm({ ...valid, kmStart: -1 });
    expect(negativeStart.ok).toBe(false);
    if (!negativeStart.ok) expect(negativeStart.errors.kmStart).toBeTruthy();

    const fractionalEnd = validateRefuelForm({ ...valid, kmEnd: 45210.5 });
    expect(fractionalEnd.ok).toBe(false);
    if (!fractionalEnd.ok) expect(fractionalEnd.errors.kmEnd).toBeTruthy();
  });

  it('rejects liters that are zero, negative or NaN', () => {
    for (const liters of [0, -1, Number.NaN]) {
      const result = validateRefuelForm({ ...valid, liters });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors.liters).toBeTruthy();
    }
  });

  it('rejects negative or fractional cost', () => {
    for (const cost of [-1, 1000.5, Number.NaN]) {
      const result = validateRefuelForm({ ...valid, cost });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors.cost).toBeTruthy();
    }
  });

  it('requires all three photos, including empty strings', () => {
    const missing = validateRefuelForm({
      ...valid,
      photoStart: undefined,
      photoEnd: '',
      photoReceipt: '   ',
    });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.errors.photoStart).toBeTruthy();
      expect(missing.errors.photoEnd).toBeTruthy();
      expect(missing.errors.photoReceipt).toBeTruthy();
    }
  });
});

describe('jarakTempuh', () => {
  it('is kmEnd - kmStart', () => {
    expect(jarakTempuh(45210, 45580)).toBe(370);
  });

  it('is 0 while the range is invalid', () => {
    expect(jarakTempuh(45580, 45210)).toBe(0);
    expect(jarakTempuh(45210, 45210)).toBe(0);
  });
});

describe('format Indonesia', () => {
  it('fmtRp groups thousands with dots', () => {
    expect(fmtRp(321500)).toBe('Rp 321.500');
    expect(fmtRp(0)).toBe('Rp 0');
  });

  it('fmtKm appends the km unit', () => {
    expect(fmtKm(45210)).toBe('45.210 km');
  });

  it('fmtLiter uses comma decimals', () => {
    expect(fmtLiter(32.15)).toBe('32,15 Liter');
    expect(fmtLiter(32)).toBe('32 Liter');
  });
});

describe('input parsing', () => {
  it('parseDecimalInput accepts comma decimals', () => {
    expect(parseDecimalInput('32,15')).toBe(32.15);
    expect(parseDecimalInput(' 32,15 ')).toBe(32.15);
    expect(parseDecimalInput('32.15')).toBe(32.15);
    expect(parseDecimalInput('')).toBeNaN();
  });

  it('parseIntInput strips grouping separators', () => {
    expect(parseIntInput('321.500')).toBe(321500);
    expect(parseIntInput('45.580')).toBe(45580);
    expect(parseIntInput('')).toBeNaN();
  });

  it('formatThousandsInput groups digits and round-trips through parseIntInput', () => {
    expect(formatThousandsInput('321500')).toBe('321.500');
    expect(formatThousandsInput('1500')).toBe('1.500');
    expect(formatThousandsInput('999')).toBe('999');
    expect(formatThousandsInput('')).toBe('');
    expect(parseIntInput(formatThousandsInput('1234567'))).toBe(1234567);
  });
});

describe('nextRefuelAt', () => {
  const now = new Date('2026-12-09T04:00:00.000Z');

  it('uses now when there is no earlier refuel', () => {
    expect(nextRefuelAt(null, now)).toBe(now.toISOString());
  });

  it('uses now when it is after the last refuel', () => {
    expect(nextRefuelAt('2026-12-09T03:00:00.000Z', now)).toBe(now.toISOString());
  });

  it('stays after the last refuel when the clock is equal or behind', () => {
    expect(nextRefuelAt(now.toISOString(), now)).toBe('2026-12-09T04:00:01.000Z');
    expect(nextRefuelAt('2026-12-09T05:00:00.000Z', now)).toBe('2026-12-09T05:00:01.000Z');
  });
});

describe('uuid4', () => {
  it('is a v4 UUID with the RFC variant nibble', () => {
    expect(uuid4()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('does not repeat', () => {
    expect(uuid4()).not.toBe(uuid4());
  });
});
