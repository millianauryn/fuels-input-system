// Helper tampilan murni: tanpa React Native/native module, jadi bisa diuji di bun.
/// <reference types="bun-types" />
import { describe, expect, it } from 'bun:test';
import {
  fmtDateTime,
  fmtKmPerLiter,
  fmtNumber,
  photoSource,
  serverHealthLabel,
  syncBadgeLabel,
} from './display';

describe('fmtDateTime', () => {
  it('formats local time with Indonesian short month', () => {
    expect(fmtDateTime(new Date(2026, 11, 7, 8, 42))).toBe('07 Des 2026, 08:42');
    expect(fmtDateTime(new Date(2026, 0, 3, 14, 5))).toBe('03 Jan 2026, 14:05');
  });

  it('returns a dash for an invalid date', () => {
    expect(fmtDateTime(new Date(Number.NaN))).toBe('-');
  });
});

describe('fmtNumber', () => {
  it('groups thousands with dots', () => {
    expect(fmtNumber(45580)).toBe('45.580');
  });
});

describe('fmtKmPerLiter', () => {
  it('shows one comma decimal', () => {
    expect(fmtKmPerLiter(370, 32.15)).toBe('11,5 km/L');
  });

  it('is null without valid liters', () => {
    expect(fmtKmPerLiter(370, 0)).toBeNull();
    expect(fmtKmPerLiter(370, Number.NaN)).toBeNull();
  });
});

describe('syncBadgeLabel', () => {
  it('shows the pending count', () => {
    expect(syncBadgeLabel({ pending: 2, failed: 0 })).toBe('2 pengisian menunggu sinkron');
  });

  it('never hides failed records', () => {
    expect(syncBadgeLabel({ pending: 0, failed: 1 })).toBe('1 perlu perhatian');
    expect(syncBadgeLabel({ pending: 2, failed: 3 })).toBe(
      '2 pengisian menunggu sinkron • 3 perlu perhatian',
    );
  });

  it('is empty when the queue is clean', () => {
    expect(syncBadgeLabel({ pending: 0, failed: 0 })).toBe('');
  });
});

describe('serverHealthLabel', () => {
  it('shows latency only when the server answered', () => {
    expect(serverHealthLabel('online', 123.4)).toBe('Server terhubung • 123 ms');
    expect(serverHealthLabel('online', null)).toBe('Server terhubung');
  });

  it('distinguishes no internet from an unreachable server', () => {
    expect(serverHealthLabel('offline', null)).toBe('Tidak ada koneksi internet');
    expect(serverHealthLabel('unreachable', null)).toBe('Server tidak terjangkau');
  });

  it('is checking before the first answer', () => {
    expect(serverHealthLabel('checking', null)).toBe('Memeriksa server…');
  });
});

describe('photoSource', () => {
  const apiUrl = 'http://localhost:3000/';

  it('prefers the server file with a bearer header', () => {
    expect(
      photoSource({ serverPath: 'refuels/r1/start.jpg', localUri: 'file:///start.jpg', apiUrl, token: 't' }),
    ).toEqual({
      uri: 'http://localhost:3000/uploads/refuels/r1/start.jpg',
      headers: { Authorization: 'Bearer t' },
    });
  });

  it('falls back to the local outbox copy', () => {
    expect(photoSource({ serverPath: null, localUri: 'file:///start.jpg', apiUrl, token: 't' })).toEqual({
      uri: 'file:///start.jpg',
    });
  });

  it('is null when the slot has no photo', () => {
    expect(photoSource({ serverPath: null, localUri: null, apiUrl, token: null })).toBeNull();
  });

  it('omits headers without a token', () => {
    const source = photoSource({ serverPath: 'refuels/r1/start.jpg', localUri: null, apiUrl, token: null });
    expect(source?.uri).toBe('http://localhost:3000/uploads/refuels/r1/start.jpg');
    expect(source?.headers).toBeUndefined();
  });
});
