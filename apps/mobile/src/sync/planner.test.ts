// Planner murni: tidak menyentuh SQLite/native module, jadi bisa diuji di bun.
/// <reference types="bun-types" />
import { describe, expect, it } from 'bun:test';
import {
  classifySyncError,
  getExpectedKmStartFromRows,
  planSyncBatch,
  refuelInputError,
  resolveExpectedKmStart,
  type KmRow,
  type LocalRefuel,
  type OutboxPhoto,
} from './planner';

const refuel = (
  id: string,
  refuelAt: string,
  syncStatus: LocalRefuel['syncStatus'] = 'pending',
  createdAt = refuelAt,
): LocalRefuel => ({ id, refuelAt, createdAt, syncStatus });

const photo = (
  id: string,
  refuelId: string,
  slot: OutboxPhoto['slot'],
  status: OutboxPhoto['status'] = 'pending',
): OutboxPhoto => ({ id, refuelId, slot, status });

const threePhotos = (refuelId: string, status: OutboxPhoto['status'] = 'pending') => [
  photo(`${refuelId}-start`, refuelId, 'start', status),
  photo(`${refuelId}-end`, refuelId, 'end', status),
  photo(`${refuelId}-receipt`, refuelId, 'receipt', status),
];

describe('planSyncBatch', () => {
  it('sends pending refuels FIFO, then their photos in start,end,receipt order', () => {
    // Input sengaja tidak terurut: planner yang harus mengurutkan.
    const pending = [refuel('r2', '2026-12-02T00:00:00.000Z'), refuel('r1', '2026-12-01T00:00:00.000Z'), refuel('r3', '2026-12-03T00:00:00.000Z')];
    const outbox = [...threePhotos('r1'), ...threePhotos('r2'), ...threePhotos('r3'), photo('r2-done', 'r2', 'start', 'done')];

    const batch = planSyncBatch(pending, outbox);

    expect(batch.refuels).toEqual(['r1', 'r2', 'r3']);
    expect(batch.photos).toEqual([
      { refuelId: 'r1', slot: 'start' },
      { refuelId: 'r1', slot: 'end' },
      { refuelId: 'r1', slot: 'receipt' },
      { refuelId: 'r2', slot: 'start' },
      { refuelId: 'r2', slot: 'end' },
      { refuelId: 'r2', slot: 'receipt' },
      { refuelId: 'r3', slot: 'start' },
      { refuelId: 'r3', slot: 'end' },
      { refuelId: 'r3', slot: 'receipt' },
    ]);
  });

  it('includes pending photos of already-synced refuels without resending the refuel', () => {
    const pending = [refuel('r2', '2026-12-02T00:00:00.000Z')];
    const outbox = [
      photo('r1-end', 'r1', 'end'),
      ...threePhotos('r2'),
      photo('r1-start', 'r1', 'start', 'done'),
    ];

    const batch = planSyncBatch([refuel('r1', '2026-12-01T00:00:00.000Z', 'synced'), ...pending], outbox);

    expect(batch.refuels).toEqual(['r2']);
    expect(batch.photos).toEqual([
      { refuelId: 'r1', slot: 'end' },
      { refuelId: 'r2', slot: 'start' },
      { refuelId: 'r2', slot: 'end' },
      { refuelId: 'r2', slot: 'receipt' },
    ]);
  });

  it('excludes failed refuels and their photos', () => {
    const pending = [refuel('r1', '2026-12-01T00:00:00.000Z', 'failed'), refuel('r2', '2026-12-02T00:00:00.000Z')];
    const outbox = [...threePhotos('r1'), ...threePhotos('r2')];

    const batch = planSyncBatch(pending, outbox);

    expect(batch.refuels).toEqual(['r2']);
    expect(batch.photos).toEqual(threePhotos('r2').map(({ refuelId, slot }) => ({ refuelId, slot })));
  });

  it('handles a failed photo slot on a synced refuel: only pending photos are sent, refuel is not resent', () => {
    const pending = [refuel('r1', '2026-12-01T00:00:00.000Z', 'synced')];
    const outbox = [photo('r1-start', 'r1', 'start', 'done'), photo('r1-end', 'r1', 'end'), photo('r1-receipt', 'r1', 'receipt', 'done')];

    const batch = planSyncBatch(pending, outbox);

    expect(batch.refuels).toEqual([]);
    expect(batch.photos).toEqual([{ refuelId: 'r1', slot: 'end' }]);
  });

  it('respects the limit for refuels and includes photos only for refuels sent or already synced', () => {
    const pending = [
      refuel('r1', '2026-12-01T00:00:00.000Z'),
      refuel('r2', '2026-12-02T00:00:00.000Z'),
      refuel('r3', '2026-12-03T00:00:00.000Z'),
    ];
    const outbox = [...threePhotos('r0'), ...threePhotos('r1'), ...threePhotos('r2'), ...threePhotos('r3')];

    const batch = planSyncBatch([refuel('r0', '2026-11-30T00:00:00.000Z', 'synced'), ...pending], outbox, 2);

    expect(batch.refuels).toEqual(['r1', 'r2']);
    expect(batch.photos.map((p) => p.refuelId)).toEqual(['r0', 'r0', 'r0', 'r1', 'r1', 'r1', 'r2', 'r2', 'r2']);
  });

  it('orders by refuel_at then created_at', () => {
    const pending = [refuel('b', '2026-12-01T00:00:00.000Z', 'pending', '2026-12-01T00:00:02.000Z'), refuel('a', '2026-12-01T00:00:00.000Z', 'pending', '2026-12-01T00:00:01.000Z'), refuel('c', '2026-11-30T23:59:59.000Z')];

    expect(planSyncBatch(pending, []).refuels).toEqual(['c', 'a', 'b']);
  });

  it('returns empty lists for empty input', () => {
    expect(planSyncBatch([], [])).toEqual({ refuels: [], photos: [] });
  });
});

const kmRow = (
  kmEnd: number,
  refuelAt: string,
  syncStatus: LocalRefuel['syncStatus'],
): KmRow => ({
  kmEnd,
  refuelAt,
  createdAt: refuelAt,
  syncStatus,
});

describe('getExpectedKmStartFromRows', () => {
  const row = kmRow;

  it('returns initialKm when there is no row', () => {
    expect(getExpectedKmStartFromRows([], 1500)).toBe(1500);
  });

  it('returns km_end of the last pending or synced row, excluding failed rows', () => {
    const rows = [
      row(1200, '2026-12-01T00:00:00.000Z', 'synced'),
      row(1300, '2026-12-02T00:00:00.000Z', 'pending'),
      row(9000, '2026-12-03T00:00:00.000Z', 'failed'),
    ];

    expect(getExpectedKmStartFromRows(rows, 1000)).toBe(1300);
  });

  it('ignores input order: FIFO by refuel_at then created_at', () => {
    const rows = [
      row(1300, '2026-12-02T00:00:00.000Z', 'pending'),
      row(1200, '2026-12-01T00:00:00.000Z', 'synced'),
    ];

    expect(getExpectedKmStartFromRows(rows, 1000)).toBe(1300);
  });

  it('falls back to initialKm when every row failed', () => {
    expect(getExpectedKmStartFromRows([row(9000, '2026-12-01T00:00:00.000Z', 'failed')], 1500)).toBe(1500);
  });
});

describe('resolveExpectedKmStart', () => {
  it('prefers the local chain without calling the server when a pending/synced row exists', async () => {
    let calls = 0;
    const result = await resolveExpectedKmStart(
      [kmRow(1300, '2026-12-01T00:00:00.000Z', 'synced')],
      1000,
      async () => {
        calls += 1;
        return 9000;
      },
    );

    expect(result).toBe(1300);
    expect(calls).toBe(0);
  });

  it('fetches /vehicles/:id/last-refuel when the local chain is empty', async () => {
    const calls: string[] = [];
    const result = await resolveExpectedKmStart([], 1000, async () => {
      calls.push('/vehicles/v1/last-refuel');
      return 9000;
    });

    expect(result).toBe(9000);
    expect(calls).toEqual(['/vehicles/v1/last-refuel']);
  });

  it('fetches the server chain when every local row failed', async () => {
    let calls = 0;
    const result = await resolveExpectedKmStart(
      [kmRow(9000, '2026-12-01T00:00:00.000Z', 'failed')],
      1000,
      async () => {
        calls += 1;
        return 8500;
      },
    );

    expect(result).toBe(8500);
    expect(calls).toBe(1);
  });

  it('falls back to initialKm when the server has no refuel or is unreachable', async () => {
    expect(await resolveExpectedKmStart([], 1500, async () => null)).toBe(1500);
    expect(
      await resolveExpectedKmStart([], 1500, async () => {
        throw new Error('offline');
      }),
    ).toBe(1500);
  });
});

describe('refuelInputError', () => {
  const valid = { kmStart: 1000, kmEnd: 1200, liters: 10, cost: 100_000 };

  it('accepts a valid input', () => {
    expect(refuelInputError(valid)).toBeNull();
  });

  it('rejects km_end not greater than km_start', () => {
    expect(refuelInputError({ ...valid, kmEnd: 1000 })).toBe('KM_END_INVALID');
    expect(refuelInputError({ ...valid, kmEnd: 900 })).toBe('KM_END_INVALID');
  });

  it('rejects negative or zero values', () => {
    expect(refuelInputError({ ...valid, kmStart: -1 })).toBe('VALIDATION_ERROR');
    // km_end <= km_start diperiksa lebih dulu; pesan KM lebih spesifik.
    expect(refuelInputError({ ...valid, kmEnd: 0 })).toBe('KM_END_INVALID');
    expect(refuelInputError({ ...valid, liters: 0 })).toBe('VALIDATION_ERROR');
    expect(refuelInputError({ ...valid, cost: -1 })).toBe('VALIDATION_ERROR');
  });
});

describe('classifySyncError', () => {
  it('treats connection and server-side failures as transient', () => {
    expect(classifySyncError('NETWORK_ERROR', 0)).toBe('transient');
    expect(classifySyncError('DB_ERROR', 500)).toBe('transient');
    expect(classifySyncError('INTERNAL_ERROR', 500)).toBe('transient');
    expect(classifySyncError('UNKNOWN', 502)).toBe('transient');
    expect(classifySyncError('SOMETHING_NEW', 503)).toBe('transient');
  });

  it('treats record rejections as permanent', () => {
    expect(classifySyncError('KM_START_MISMATCH', 422)).toBe('permanent');
    expect(classifySyncError('KM_END_INVALID', 422)).toBe('permanent');
    expect(classifySyncError('VALIDATION_ERROR', 422)).toBe('permanent');
    expect(classifySyncError('FORBIDDEN', 403)).toBe('permanent');
    expect(classifySyncError('NOT_FOUND', 404)).toBe('permanent');
    expect(classifySyncError('FILE_TOO_LARGE', 413)).toBe('permanent');
  });

  it('stops on an invalid session', () => {
    expect(classifySyncError('UNAUTHORIZED', 401)).toBe('stop');
  });
});
