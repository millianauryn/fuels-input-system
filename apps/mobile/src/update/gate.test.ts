// Logika gerbang pembaruan murni: tanpa React Native/native module, bisa diuji di bun.
/// <reference types="bun-types" />
import { describe, expect, it } from 'bun:test';
import { nativeVersionOf, needsForcedUpdate, type AppConfig } from './gate';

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
