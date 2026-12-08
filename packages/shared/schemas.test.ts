import { describe, expect, test } from 'bun:test';
import type { RefuelInput } from './src/index';
import { PhotoSlotSchema, RefuelInputSchema } from './src/index';

const validInput: RefuelInput = {
  id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
  vehicleId: '9f8b3d42-1c7e-4a55-8e22-6d0f1a3b9c77',
  kmStart: 45210,
  kmEnd: 45280,
  liters: 32.15,
  cost: 321500,
  refuelAt: '2026-12-08T10:30:00.000Z',
};

describe('RefuelInputSchema', () => {
  test('parses a valid refuel input', () => {
    expect(RefuelInputSchema.parse(validInput)).toEqual(validInput);
  });

  test('accepts kmStart 0 for the first refuel from initial_km', () => {
    expect(RefuelInputSchema.safeParse({ ...validInput, kmStart: 0 }).success).toBe(true);
  });

  test('rejects a negative kmStart', () => {
    expect(RefuelInputSchema.safeParse({ ...validInput, kmStart: -1 }).success).toBe(false);
  });

  test('accepts a WIB offset datetime', () => {
    expect(
      RefuelInputSchema.safeParse({ ...validInput, refuelAt: '2026-12-08T10:30:00+07:00' }).success,
    ).toBe(true);
  });

  test('rejects a negative cost', () => {
    expect(RefuelInputSchema.safeParse({ ...validInput, cost: -1 }).success).toBe(false);
  });
});

describe('PhotoSlotSchema', () => {
  test('rejects an unknown photo slot', () => {
    expect(PhotoSlotSchema.safeParse('unknown').success).toBe(false);
  });
});
