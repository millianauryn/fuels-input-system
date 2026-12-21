// Endpoint pembuatan driver + kendaraan harus atomik.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../src/db';
import { auditLogs, users, vehicles } from '../src/db/schema';
import { app } from '../src/index';

const RUN = randomUUID().slice(0, 8);
const PASSWORD = 'combined-driver-password';
const USERNAME = `driver-${RUN}`;
const PLATE = `B 9001 ${RUN}`;
const BRANCH = `CABANG-${RUN}`;
const AREA = `AREA-${RUN}`;
const otherUsername = `driver2-${RUN}`;
const otherPlate = `B 9002 ${RUN}`;
let tokenAdmin = '';
const createdUserIds: string[] = [];
const createdVehicleIds: string[] = [];

async function loginAdmin() {
  const res = await app.handle(
    new Request('http://localhost/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        username: process.env.SUPERADMIN_USERNAME ?? '',
        password: process.env.SUPERADMIN_PASSWORD ?? '',
      }),
    }),
  );
  return (await res.json()) as { token: string };
}

function body(username: string, plateNumber: string) {
  return {
    name: `Driver ${RUN}`,
    username,
    password: PASSWORD,
    branch: BRANCH,
    area: AREA,
    vehicle: {
      plateNumber,
      brand: 'Toyota',
      year: 2024,
      chassisNumber: `CHASSIS-${RUN}`,
      vehicleType: 'Pickup',
      transmission: 'matic',
      notes: 'Dibuat bersama akun driver.',
      initialKm: 1500,
    },
  };
}

async function post(payload: unknown) {
  return app.handle(
    new Request('http://localhost/admin/drivers', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdmin}` },
      body: JSON.stringify(payload),
    }),
  );
}

beforeAll(async () => {
  tokenAdmin = (await loginAdmin()).token;
});

afterAll(async () => {
  if (createdVehicleIds.length) {
    await db.delete(auditLogs).where(inArray(auditLogs.entityId, createdVehicleIds));
  }
  if (createdUserIds.length) {
    await db.delete(auditLogs).where(inArray(auditLogs.entityId, createdUserIds));
    await db.delete(vehicles).where(inArray(vehicles.driverId, createdUserIds));
    await db.delete(users).where(inArray(users.id, createdUserIds));
  }
});

test('POST /admin/drivers membuat user + vehicle dalam satu transaksi', async () => {
  const res = await post(body(USERNAME, PLATE));
  expect(res.status).toBe(201);
  const result = (await res.json()) as { user: { id: string; role: string }; vehicle: { id: string; driverId: string } };
  expect(result.user.role).toBe('driver');
  expect(result.vehicle.driverId).toBe(result.user.id);
  createdUserIds.push(result.user.id);
  createdVehicleIds.push(result.vehicle.id);

  const [user] = await db.select().from(users).where(eq(users.id, result.user.id));
  const [vehicle] = await db.select().from(vehicles).where(eq(vehicles.id, result.vehicle.id));
  expect(user.username).toBe(USERNAME);
  expect(user.branch).toBe(BRANCH);
  expect(user.area).toBe(AREA);
  expect(vehicle.plateNumber).toBe(PLATE);
});

test('username duplikat → 422 + tidak ada vehicle baru', async () => {
  const res = await post(body(USERNAME, otherPlate));
  expect(res.status).toBe(422);
  expect(await res.json()).toEqual({ code: 'USERNAME_TAKEN' });
  const [[vehicle]] = await Promise.all([
    db.select().from(vehicles).where(eq(vehicles.plateNumber, otherPlate)),
  ]);
  expect(vehicle).toBeUndefined();
});

test('plate duplikat → 422 + tidak ada user baru', async () => {
  const res = await post(body(otherUsername, PLATE));
  expect(res.status).toBe(422);
  expect(await res.json()).toEqual({ code: 'PLATE_TAKEN' });
  const [[user]] = await Promise.all([
    db.select().from(users).where(eq(users.username, otherUsername)),
  ]);
  expect(user).toBeUndefined();
});

test('body tidak valid → 422 VALIDATION_ERROR', async () => {
  const res = await post({ ...body(`invalid-${RUN}`, `B 9099 ${RUN}`), password: 'short' });
  expect(res.status).toBe(422);
  expect(await res.json()).toEqual({ code: 'VALIDATION_ERROR' });
});
