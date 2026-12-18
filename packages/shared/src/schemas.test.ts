import { describe, expect, test } from 'bun:test';
import { AppConfigSchema, RefuelInputSchema, VehicleProfileSchema } from './schemas';

const UUID = '123e4567-e89b-12d3-a456-426614174000';

const refuel = (over: Record<string, unknown> = {}) => ({
  id: UUID,
  vehicleId: UUID,
  kmStart: 1000,
  kmEnd: 1100,
  liters: 40,
  cost: 800000,
  refuelAt: new Date().toISOString(),
  ...over,
});

describe('RefuelInputSchema bounds', () => {
  test('accepts a normal refuel', () => {
    expect(RefuelInputSchema.safeParse(refuel()).success).toBe(true);
  });

  test('rejects liters/cost/km beyond DB column capacity', () => {
    expect(RefuelInputSchema.safeParse(refuel({ liters: 100_000_000 })).success).toBe(false);
    expect(RefuelInputSchema.safeParse(refuel({ cost: 1_000_000_000_000 })).success).toBe(false);
    expect(RefuelInputSchema.safeParse(refuel({ kmEnd: 2_147_483_648 })).success).toBe(false);
  });

  test('rejects refuelAt more than 24h in the future', () => {
    const future = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
    expect(RefuelInputSchema.safeParse(refuel({ refuelAt: future })).success).toBe(false);
  });
});

describe('VehicleProfileSchema bounds', () => {
  const vehicle = (over: Record<string, unknown> = {}) => ({
    plateNumber: 'B 1234 XY',
    brand: 'Toyota',
    year: 2020,
    chassisNumber: 'CH-1',
    vehicleType: 'Pickup',
    transmission: 'manual',
    notes: '',
    initialKm: 1000,
    driverId: UUID,
    ...over,
  });

  test('accepts a normal vehicle', () => {
    expect(VehicleProfileSchema.safeParse(vehicle()).success).toBe(true);
  });

  test('rejects overlong strings and implausible year', () => {
    expect(VehicleProfileSchema.safeParse(vehicle({ plateNumber: 'X'.repeat(33) })).success).toBe(false);
    expect(VehicleProfileSchema.safeParse(vehicle({ brand: 'X'.repeat(256) })).success).toBe(false);
    expect(VehicleProfileSchema.safeParse(vehicle({ year: 1800 })).success).toBe(false);
    expect(VehicleProfileSchema.safeParse(vehicle({ year: 2101 })).success).toBe(false);
  });
});

describe('AppConfigSchema', () => {
  test('rejects minNativeVersion greater than latestNativeVersion', () => {
    expect(
      AppConfigSchema.safeParse({ minNativeVersion: 5, latestNativeVersion: 2, apkUrl: '' }).success,
    ).toBe(false);
  });

  test('rejects apkUrl that is neither empty nor http/https URL', () => {
    expect(
      AppConfigSchema.safeParse({ minNativeVersion: 1, latestNativeVersion: 1, apkUrl: 'bukan-url' }).success,
    ).toBe(false);
    expect(
      AppConfigSchema.safeParse({ minNativeVersion: 1, latestNativeVersion: 1, apkUrl: 'ftp://x/app.apk' })
        .success,
    ).toBe(false);
  });

  test('accepts empty apkUrl and https apkUrl', () => {
    expect(
      AppConfigSchema.safeParse({ minNativeVersion: 1, latestNativeVersion: 2, apkUrl: '' }).success,
    ).toBe(true);
    expect(
      AppConfigSchema.safeParse({
        minNativeVersion: 1,
        latestNativeVersion: 2,
        apkUrl: 'https://contoh.com/app.apk',
      }).success,
    ).toBe(true);
  });
});
