// Logika gerbang pembaruan murni: tanpa React Native/native module, bisa diuji di bun.
/// <reference types="bun-types" />
import { describe, expect, it } from 'bun:test';
import { nativeVersionOf, needsForcedUpdate, needsNativeUpdate, versionFromSources, type AppConfig } from './gate';

const cfg = (minNativeVersion: number): AppConfig => ({
  minNativeVersion,
  latestNativeVersion: minNativeVersion,
  apkUrl: 'http://localhost:3000/uploads/apk/app.apk',
});

describe('needsForcedUpdate', () => {
  it('blocks when the current build is below the minimum', () => {
    expect(needsForcedUpdate(1, cfg(2))).toBe(true);
  });

  it('allows when the current build is equal or newer', () => {
    expect(needsForcedUpdate(2, cfg(2))).toBe(false);
    expect(needsForcedUpdate(3, cfg(2))).toBe(false);
    expect(needsForcedUpdate(1, cfg(1))).toBe(false);
  });

  it('never blocks when the minimum is 0', () => {
    expect(needsForcedUpdate(1, cfg(0))).toBe(false);
  });
});

describe('needsNativeUpdate', () => {
  it('offers update when a newer native build exists without forcing it', () => {
    expect(needsNativeUpdate(1, { ...cfg(1), latestNativeVersion: 2 })).toBe(true);
    expect(needsNativeUpdate(2, { ...cfg(1), latestNativeVersion: 2 })).toBe(false);
    expect(needsNativeUpdate(3, { ...cfg(1), latestNativeVersion: 2 })).toBe(false);
  });
});

describe('nativeVersionOf', () => {
  it('prefers the android versionCode over the version string', () => {
    expect(nativeVersionOf({ android: { versionCode: 7 }, version: '1.0.0' })).toBe(7);
  });

  it('falls back to the leading integer of version', () => {
    expect(nativeVersionOf({ version: '3.2.1' })).toBe(3);
  });

  it('defaults to 1 when nothing usable is available', () => {
    expect(nativeVersionOf(null)).toBe(1);
    expect(nativeVersionOf(undefined)).toBe(1);
    expect(nativeVersionOf({})).toBe(1);
    expect(nativeVersionOf({ android: { versionCode: 0 }, version: 'nol' })).toBe(1);
    expect(nativeVersionOf({ android: { versionCode: Number.NaN }, version: '' })).toBe(1);
  });
});

describe('versionFromSources', () => {
  it('prefers the native platform manifest over expoConfig', () => {
    expect(
      versionFromSources({
        platform: { android: { versionCode: 9 } },
        expoConfig: { android: { versionCode: 4 }, version: '4.0.0' },
      }),
    ).toBe(9);
  });

  it('falls back to expoConfig android versionCode when the manifest is absent', () => {
    expect(versionFromSources({ expoConfig: { android: { versionCode: 4 } } })).toBe(4);
    expect(versionFromSources({ platform: { android: { versionCode: 0 } }, expoConfig: { android: { versionCode: 4 } } })).toBe(4);
  });

  it('falls back to the version string, then 1', () => {
    expect(versionFromSources({ expoConfig: { version: '3.2.1' } })).toBe(3);
    expect(versionFromSources({})).toBe(1);
    expect(versionFromSources({ platform: null, expoConfig: null })).toBe(1);
  });
});
