// Uji hapus permanen akun/kendaraan oleh superadmin: akun beserta kendaraan,
// seluruh transaksi BBM-nya, dan fotonya ikut terhapus (keputusan produk).
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { eq, inArray, or } from 'drizzle-orm';
import { db } from '../src/db';
import {
  auditLogs,
  profileEditCodes,
  refuels,
  userBranches,
  users,
  vehicles,
} from '../src/db/schema';
import { app } from '../src/index';
import { objectStorageEnabled } from '../src/upload';

const SUPERADMIN_USERNAME = process.env.SUPERADMIN_USERNAME ?? '';
const SUPERADMIN_PASSWORD = process.env.SUPERADMIN_PASSWORD ?? '';
const PASSWORD = 'fixture-delete-password';
const RUN = randomUUID().slice(0, 8);
const UPLOADS = resolve(import.meta.dir, '../../../uploads');

const USERNAME_1 = `del1-${RUN}`;
const PLATE_1 = `B 9201 ${RUN}`;
const USERNAME_2 = `del2-${RUN}`;
const PLATE_2 = `B 9202 ${RUN}`;
const USERNAME_4 = `del4-${RUN}`;
const PLATE_4 = `B 9204 ${RUN}`;

// Id asli dibuat server, diisi di beforeAll.
let driver1Id = '';
let vehicle1Id = '';
let driver2Id = '';
let vehicle2Id = '';
let driver4Id = '';
let vehicle4Id = '';
const refuel2Id = randomUUID();
const refuel4Id = randomUUID();
const photo2Path = `refuels/${refuel2Id}/start.jpg`;
const photo2File = resolve(UPLOADS, photo2Path);

let tokenAdmin = '';
let adminId = '';
let tokenDriver1 = '';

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

const post = (path: string, token: string, payload: unknown) =>
  request('POST', path, token, payload);
const del = (path: string, token?: string) => request('DELETE', path, token);

const login = async (username: string, password: string) => {
  const res = await post('/auth/login', '', { username, password });
  expect(res.status).toBe(200);
  return (await res.json()) as { token: string; user: { id: string } };
};

const createDriver = async (username: string, plate: string) => {
  const res = await post('/admin/drivers', tokenAdmin, {
    name: `Driver ${username}`,
    username,
    password: PASSWORD,
    branch: `CABANG-${RUN}`,
    area: `AREA-${RUN}`,
    vehicle: {
      plateNumber: plate,
      brand: 'Toyota',
      year: 2024,
      chassisNumber: `CH-${username}`,
      vehicleType: 'Pickup',
      transmission: 'matic',
      notes: 'fixture delete',
      initialKm: 100,
    },
  });
  expect(res.status).toBe(201);
  return (await res.json()) as { user: { id: string }; vehicle: { id: string } };
};

const insertRefuel = (id: string, vehicleId: string, driverId: string, photoStart?: string) =>
  db.insert(refuels).values({
    id,
    vehicleId,
    driverId,
    kmStart: 100,
    kmEnd: 200,
    liters: '10.00',
    cost: '100000',
    refuelAt: new Date(),
    photoStart: photoStart ?? null,
  });

beforeAll(async () => {
  const admin = await login(SUPERADMIN_USERNAME, SUPERADMIN_PASSWORD);
  tokenAdmin = admin.token;
  adminId = admin.user.id;

  const first = await createDriver(USERNAME_1, PLATE_1);
  driver1Id = first.user.id;
  vehicle1Id = first.vehicle.id;

  const second = await createDriver(USERNAME_2, PLATE_2);
  driver2Id = second.user.id;
  vehicle2Id = second.vehicle.id;

  const fourth = await createDriver(USERNAME_4, PLATE_4);
  driver4Id = fourth.user.id;
  vehicle4Id = fourth.vehicle.id;

  tokenDriver1 = (await login(USERNAME_1, PASSWORD)).token;
  await db.insert(userBranches).values({
    id: randomUUID(),
    userId: driver1Id,
    branch: `CABANG-${RUN}`,
  });
  await insertRefuel(refuel2Id, vehicle2Id, driver2Id, photo2Path);
  await insertRefuel(refuel4Id, vehicle4Id, driver4Id);
  await mkdir(resolve(UPLOADS, 'refuels', refuel2Id), { recursive: true });
  await writeFile(photo2File, new Uint8Array([0xff, 0xd8, 0xff, 0xe0]));
});

afterAll(async () => {
  const userIds = [driver1Id, driver2Id, driver4Id].filter(Boolean);
  const vehicleIds = [vehicle1Id, vehicle2Id, vehicle4Id].filter(Boolean);
  const refuelIds = [refuel2Id, refuel4Id];
  await db.delete(refuels).where(or(inArray(refuels.vehicleId, vehicleIds), inArray(refuels.id, refuelIds)));
  await db.delete(profileEditCodes).where(inArray(profileEditCodes.vehicleId, vehicleIds));
  await db
    .delete(auditLogs)
    .where(
      or(inArray(auditLogs.actorId, userIds), inArray(auditLogs.entityId, [...userIds, ...vehicleIds])),
    );
  await db.delete(userBranches).where(inArray(userBranches.userId, userIds));
  await db.delete(vehicles).where(inArray(vehicles.id, vehicleIds));
  await db.delete(users).where(inArray(users.id, userIds));
  await rm(resolve(UPLOADS, 'refuels', refuel2Id), { recursive: true, force: true });
});

describe('DELETE akun/kendaraan', () => {
  test('(a) bukan superadmin → 403 FORBIDDEN', async () => {
    const res = await del(`/admin/vehicles/${vehicle1Id}`, tokenDriver1);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ code: 'FORBIDDEN' });
  });

  test('(b) hapus akun sendiri → 422 SELF_DELETE', async () => {
    const res = await del(`/admin/users/${adminId}`, tokenAdmin);
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ code: 'SELF_DELETE' });
  });

  test('(c) hapus kendaraan tanpa riwayat → 200; kode profil ikut terhapus; audit delete tercatat', async () => {
    await db.insert(profileEditCodes).values({
      id: randomUUID(),
      vehicleId: vehicle1Id,
      code: '920101',
      issuedBy: adminId,
      expiresAt: new Date(Date.now() + 60_000),
    });

    const res = await del(`/admin/vehicles/${vehicle1Id}`, tokenAdmin);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, deletedRefuels: 0 });

    expect(await db.select().from(vehicles).where(eq(vehicles.id, vehicle1Id))).toEqual([]);
    expect(
      await db.select().from(profileEditCodes).where(eq(profileEditCodes.vehicleId, vehicle1Id)),
    ).toEqual([]);
    const auditRows = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.entityId, vehicle1Id));
    expect(auditRows.some((row) => row.action === 'delete')).toBe(true);
  });

  test('(d) akun tanpa kendaraan/riwayat → 200, user dan branch link hilang', async () => {
    const res = await del(`/admin/users/${driver1Id}`, tokenAdmin);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, deletedVehicles: 0, deletedRefuels: 0 });
    expect(await db.select().from(users).where(eq(users.id, driver1Id))).toEqual([]);
    expect(await db.select().from(userBranches).where(eq(userBranches.userId, driver1Id))).toEqual(
      [],
    );
  });

  test('(e) kendaraan dengan riwayat BBM → 200, transaksinya ikut terhapus', async () => {
    const res = await del(`/admin/vehicles/${vehicle2Id}`, tokenAdmin);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, deletedRefuels: 1 });
    expect(await db.select().from(vehicles).where(eq(vehicles.id, vehicle2Id))).toEqual([]);
    expect(await db.select().from(refuels).where(eq(refuels.id, refuel2Id))).toEqual([]);
  });

  test.skipIf(objectStorageEnabled())(
    '(f) foto server ikut terhapus saat kendaraan dengan riwayat dihapus',
    async () => {
      expect(await Bun.file(photo2File).exists()).toBe(false);
    },
  );

  test('(g) akun dengan riwayat BBM → 200, akun, kendaraan, dan transaksi hilang', async () => {
    const res = await del(`/admin/users/${driver4Id}`, tokenAdmin);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, deletedVehicles: 1, deletedRefuels: 1 });
    expect(await db.select().from(users).where(eq(users.id, driver4Id))).toEqual([]);
    expect(await db.select().from(vehicles).where(eq(vehicles.id, vehicle4Id))).toEqual([]);
    expect(await db.select().from(refuels).where(eq(refuels.id, refuel4Id))).toEqual([]);
  });

  test('(h) id tidak dikenal → 404 NOT_FOUND', async () => {
    const res = await del(`/admin/vehicles/${randomUUID()}`, tokenAdmin);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ code: 'NOT_FOUND' });
  });
});
