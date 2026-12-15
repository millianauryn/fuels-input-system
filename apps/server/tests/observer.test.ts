// Uji role observer: scope cabang ditegakkan server (overview, riwayat,
// lookup user/kendaraan, foto), driver ditolak dari dashboard, observer tidak
// bisa menulis, dan superadmin tetap bisa mengoreksi angka + tanggal transaksi.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { hash } from 'bcryptjs';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../src/db';
import { auditLogs, refuels, userBranches, users, vehicles } from '../src/db/schema';
import { app } from '../src/index';

const SUPERADMIN_USERNAME = process.env.SUPERADMIN_USERNAME ?? '';
const SUPERADMIN_PASSWORD = process.env.SUPERADMIN_PASSWORD ?? '';
const PASSWORD = 'fixture-observer-password';
const RUN = randomUUID().slice(0, 8);

const BRANCH_A = `CABANG-A-${RUN}`;
const BRANCH_B = `CABANG-B-${RUN}`;

const DRIVER_A = randomUUID();
const DRIVER_B = randomUUID();
const VEHICLE_A = randomUUID();
const VEHICLE_B = randomUUID();
const REFUEL_A = randomUUID();
const REFUEL_B = randomUUID();
const OBSERVER_ONE = randomUUID();
const OBSERVER_ALL = randomUUID();
const OBSERVER_ONE_USERNAME = `OBS1${RUN}`;
const OBSERVER_ALL_USERNAME = `OBSALL${RUN}`;
const DRIVER_A_USERNAME = `DRVA${RUN}`;
const DRIVER_B_USERNAME = `DRVB${RUN}`;

const UPLOADS = resolve(import.meta.dir, '../../../uploads');

const request = (method: string, path: string, token?: string, payload?: unknown) =>
  app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: {
        ...(payload === undefined ? {} : { 'content-type': 'application/json' }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    }),
  );

const get = (path: string, token?: string) => request('GET', path, token);
const patch = (path: string, token: string, payload: unknown) =>
  request('PATCH', path, token, payload);

const login = async (username: string, password: string) => {
  const res = await app.handle(
    new Request('http://localhost/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    }),
  );
  return { status: res.status, body: (await res.json()) as { token: string } };
};

let tokenObserverOne = '';
let tokenObserverAll = '';
let tokenAdmin = '';

beforeAll(async () => {
  const passwordHash = await hash(PASSWORD, 10);
  await db.insert(users).values([
    { id: DRIVER_A, role: 'driver', name: 'Driver A', username: DRIVER_A_USERNAME, passwordHash, branch: BRANCH_A, active: true },
    { id: DRIVER_B, role: 'driver', name: 'Driver B', username: DRIVER_B_USERNAME, passwordHash, branch: BRANCH_B, active: true },
    { id: OBSERVER_ONE, role: 'observer', name: 'Observer A', username: OBSERVER_ONE_USERNAME, passwordHash, active: true },
    { id: OBSERVER_ALL, role: 'observer', name: 'Observer All', username: OBSERVER_ALL_USERNAME, passwordHash, allBranches: true, active: true },
  ]);
  await db.insert(userBranches).values({ id: randomUUID(), userId: OBSERVER_ONE, branch: BRANCH_A });
  await db.insert(vehicles).values([
    {
      id: VEHICLE_A,
      plateNumber: `OB A ${RUN}`,
      brand: 'Toyota',
      year: 2020,
      chassisNumber: `CHA-${RUN}`,
      vehicleType: 'MPV',
      transmission: 'matic',
      notes: '',
      initialKm: 0,
      driverId: DRIVER_A,
      active: true,
    },
    {
      id: VEHICLE_B,
      plateNumber: `OB B ${RUN}`,
      brand: 'Honda',
      year: 2021,
      chassisNumber: `CHB-${RUN}`,
      vehicleType: 'Pickup',
      transmission: 'manual',
      notes: '',
      initialKm: 0,
      driverId: DRIVER_B,
      active: true,
    },
  ]);
  const now = new Date();
  await db.insert(refuels).values([
    {
      id: REFUEL_A,
      vehicleId: VEHICLE_A,
      driverId: DRIVER_A,
      kmStart: 1000,
      kmEnd: 1100,
      liters: '10.00',
      cost: '100000',
      refuelAt: now,
      photoStart: `refuels/${REFUEL_A}/start.jpg`,
    },
    {
      id: REFUEL_B,
      vehicleId: VEHICLE_B,
      driverId: DRIVER_B,
      kmStart: 2000,
      kmEnd: 2200,
      liters: '20.00',
      cost: '200000',
      refuelAt: now,
      photoStart: `refuels/${REFUEL_B}/start.jpg`,
    },
  ]);

  tokenObserverOne = (await login(OBSERVER_ONE_USERNAME, PASSWORD)).body.token;
  tokenObserverAll = (await login(OBSERVER_ALL_USERNAME, PASSWORD)).body.token;
  tokenAdmin = (await login(SUPERADMIN_USERNAME, SUPERADMIN_PASSWORD)).body.token;
});

afterAll(async () => {
  const ids = [DRIVER_A, DRIVER_B, OBSERVER_ONE, OBSERVER_ALL, VEHICLE_A, VEHICLE_B, REFUEL_A, REFUEL_B];
  await db.delete(auditLogs).where(
    inArray(auditLogs.entityId, [DRIVER_A, REFUEL_A, OBSERVER_ONE]),
  );
  await db.delete(refuels).where(inArray(refuels.id, [REFUEL_A, REFUEL_B]));
  await db.delete(userBranches).where(inArray(userBranches.userId, [OBSERVER_ONE, OBSERVER_ALL]));
  await db.delete(vehicles).where(inArray(vehicles.id, [VEHICLE_A, VEHICLE_B]));
  await db.delete(users).where(inArray(users.id, ids.slice(0, 4)));
  await rm(resolve(UPLOADS, 'refuels', REFUEL_A), { recursive: true, force: true });
  await rm(resolve(UPLOADS, 'refuels', REFUEL_B), { recursive: true, force: true });
});

describe('observer scope', () => {
  test('overview hanya menghitung cabangnya', async () => {
    const res = await get('/admin/overview', tokenObserverOne);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      monthSpend: number;
      perDriver: { vehicleId: string }[];
    };
    expect(body.perDriver.map((r) => r.vehicleId)).toEqual([VEHICLE_A]);
    expect(body.monthSpend).toBe(100000);
  });

  test('riwayat hanya baris cabangnya; all_branches melihat semua', async () => {
    const scoped = (await (await get('/refuels', tokenObserverOne)).json()) as { id: string }[];
    expect(scoped.map((r) => r.id)).toContain(REFUEL_A);
    expect(scoped.map((r) => r.id)).not.toContain(REFUEL_B);

    const all = (await (await get('/refuels', tokenObserverAll)).json()) as { id: string }[];
    expect(all.map((r) => r.id)).toEqual(expect.arrayContaining([REFUEL_A, REFUEL_B]));
  });

  test('lookup user dan kendaraan ikut dibatasi', async () => {
    const usersBody = (await (await get('/admin/users', tokenObserverOne)).json()) as { id: string }[];
    expect(usersBody.map((u) => u.id)).toContain(DRIVER_A);
    expect(usersBody.map((u) => u.id)).not.toContain(DRIVER_B);

    const vehiclesBody = (await (await get('/admin/vehicles', tokenObserverOne)).json()) as { id: string }[];
    expect(vehiclesBody.map((v) => v.id)).toContain(VEHICLE_A);
    expect(vehiclesBody.map((v) => v.id)).not.toContain(VEHICLE_B);
  });

  test('foto: cabangnya boleh, cabang lain 404', async () => {
    await mkdir(resolve(UPLOADS, 'refuels', REFUEL_A), { recursive: true });
    await mkdir(resolve(UPLOADS, 'refuels', REFUEL_B), { recursive: true });
    await writeFile(resolve(UPLOADS, 'refuels', REFUEL_A, 'start.jpg'), new Uint8Array([0xff, 0xd8]));
    await writeFile(resolve(UPLOADS, 'refuels', REFUEL_B, 'start.jpg'), new Uint8Array([0xff, 0xd8]));

    expect((await get(`/uploads/refuels/${REFUEL_A}/start.jpg`, tokenObserverOne)).status).toBe(200);
    expect((await get(`/uploads/refuels/${REFUEL_B}/start.jpg`, tokenObserverOne)).status).toBe(404);
  });

  test('observer tidak bisa menulis', async () => {
    expect(
      (await patch(`/admin/users/${DRIVER_A}`, tokenObserverOne, { name: 'Hacked' })).status,
    ).toBe(403);
    expect(
      (await patch(`/admin/refuels/${REFUEL_A}`, tokenObserverOne, { kmEnd: 1200 })).status,
    ).toBe(403);
    expect(
      (await patch(`/vehicles/${VEHICLE_A}`, tokenObserverOne, { notes: 'x' })).status,
    ).toBe(403);
  });

  test('/me membawa scope cabang', async () => {
    const res = await get('/me', tokenObserverOne);
    const body = (await res.json()) as {
      user: { branches: string[]; allBranches: boolean };
    };
    expect(body.user.allBranches).toBe(false);
    expect(body.user.branches).toEqual([BRANCH_A]);
  });
});

describe('kelola observer', () => {
  test('superadmin bisa menyimpan form edit observer', async () => {
    const res = await patch(`/admin/users/${OBSERVER_ONE}`, tokenAdmin, {
      name: 'Observer A',
      username: OBSERVER_ONE_USERNAME,
      role: 'observer',
      branch: '',
      area: '',
      branches: [BRANCH_A],
      allBranches: false,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { allBranches: boolean };
    expect(body.allBranches).toBe(false);
  });
});

describe('superadmin edit transaksi', () => {
  test('koreksi angka + tanggal tercatat di audit', async () => {
    const refuelAt = new Date('2026-12-01T03:00:00.000Z').toISOString();
    const res = await patch(`/admin/refuels/${REFUEL_A}`, tokenAdmin, {
      kmStart: 1000,
      kmEnd: 1150,
      liters: 12.5,
      cost: 150000,
      refuelAt,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { kmEnd: number; liters: string; cost: string };
    expect(body.kmEnd).toBe(1150);
    expect(Number(body.liters)).toBe(12.5);
    expect(Number(body.cost)).toBe(150000);

    const [log] = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.entityId, REFUEL_A));
    expect(log?.action).toBe('update');
    expect(log?.changes.kmEnd).toEqual({ before: 1100, after: 1150 });
  });

  test('arsip menyembunyikan transaksi, bisa dikembalikan, observer ditolak', async () => {
    const archive = (id: string, token: string, archived: boolean) =>
      patch(`/admin/refuels/${id}/archive`, token, { archived });
    const ids = async (path: string, token: string) =>
      ((await (await get(path, token)).json()) as { id: string }[]).map((r) => r.id);

    expect((await archive(REFUEL_B, tokenAdmin, true)).status).toBe(200);
    expect(await ids('/refuels', tokenObserverAll)).not.toContain(REFUEL_B);
    // Hanya superadmin yang boleh meminta arsip.
    expect(await ids('/refuels?includeArchived=1', tokenAdmin)).toContain(REFUEL_B);
    expect(await ids('/refuels?includeArchived=1', tokenObserverAll)).not.toContain(REFUEL_B);
    expect((await archive(REFUEL_B, tokenObserverOne, true)).status).toBe(403);

    expect((await archive(REFUEL_B, tokenAdmin, false)).status).toBe(200);
    expect(await ids('/refuels', tokenObserverAll)).toContain(REFUEL_B);
  });

  test('km akhir <= km awal ditolak, driver juga ditolak', async () => {
    expect(
      (await patch(`/admin/refuels/${REFUEL_A}`, tokenAdmin, { kmEnd: 900 })).status,
    ).toBe(422);

    const driverToken = (await login(DRIVER_A_USERNAME, PASSWORD)).body.token;
    expect(
      (await patch(`/admin/refuels/${REFUEL_A}`, driverToken, { kmEnd: 1200 })).status,
    ).toBe(403);
  });
});
