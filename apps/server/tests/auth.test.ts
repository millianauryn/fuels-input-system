// Uji auth: login, /me, dan logAudit. Memakai MariaDB dev (DATABASE_URL sama
// dengan skrip seed); fixture driver + kendaraan dibuat di beforeAll dan
// dibersihkan di afterAll.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { hash } from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { logAudit } from '../src/db/audit';
import { db } from '../src/db';
import { auditLogs, users, vehicles } from '../src/db/schema';
import { app } from '../src/index';

const SUPERADMIN_PHONE = process.env.SUPERADMIN_PHONE ?? '';
const SUPERADMIN_PASSWORD = process.env.SUPERADMIN_PASSWORD ?? '';

type LoginBody = {
  token: string;
  user: { id: string; name: string; phone: string; role: string };
};

// Sufiks acak per run: dua `bun test` paralel tidak berebut fixture yang sama.
const RUN = randomUUID().slice(0, 8);
const DRIVER_ID = randomUUID();
const DRIVER_PHONE = `+6281111${RUN}`;
const DRIVER_PASSWORD = 'fixture-driver-password';
const VEHICLE_ID = randomUUID();
const PLATE = `B 1111 ${RUN}`;
const INACTIVE_ID = randomUUID();
const INACTIVE_PHONE = `+6282222${RUN}`;

const setActive = (id: string, active: boolean) =>
  db.update(users).set({ active }).where(eq(users.id, id));

const login = (phone: string, password: string) =>
  app.handle(
    new Request('http://localhost/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ phone, password }),
    }),
  );

const me = (token?: string) =>
  app.handle(
    new Request('http://localhost/me', {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    }),
  );

beforeAll(async () => {
  await db.insert(users).values({
    id: DRIVER_ID,
    role: 'driver',
    name: 'Driver Fixture',
    phone: DRIVER_PHONE,
    passwordHash: await hash(DRIVER_PASSWORD, 10),
    active: true,
  });
  await db.insert(vehicles).values({
    id: VEHICLE_ID,
    plateNumber: PLATE,
    brand: 'Toyota',
    year: 2020,
    chassisNumber: 'CHASSIS-FIXTURE-1',
    vehicleType: 'MPV',
    transmission: 'matic',
    notes: 'fixture',
    initialKm: 45000,
    driverId: DRIVER_ID,
    active: true,
  });
  // User kedua tanpa kendaraan; `active` di-toggle oleh uji (h) dan (i).
  await db.insert(users).values({
    id: INACTIVE_ID,
    role: 'driver',
    name: 'Driver Nonaktif',
    phone: INACTIVE_PHONE,
    passwordHash: await hash(DRIVER_PASSWORD, 10),
    active: true,
  });
});

afterAll(async () => {
  // audit_logs punya FK ke users, jadi dihapus lebih dulu.
  await db.delete(auditLogs).where(eq(auditLogs.actorId, DRIVER_ID));
  await db.delete(vehicles).where(eq(vehicles.id, VEHICLE_ID));
  await db.delete(users).where(eq(users.id, DRIVER_ID));
  await db.delete(users).where(eq(users.id, INACTIVE_ID));
});

describe('POST /auth/login', () => {
  test('(a) kredensial benar → 200 + token + role superadmin', async () => {
    const res = await login(SUPERADMIN_PHONE, SUPERADMIN_PASSWORD);
    expect(res.status).toBe(200);
    const body = (await res.json()) as LoginBody;
    expect(typeof body.token).toBe('string');
    expect(body.token.length).toBeGreaterThan(0);
    expect(body.user).toEqual({
      id: expect.any(String),
      name: expect.any(String),
      phone: SUPERADMIN_PHONE,
      role: 'superadmin',
    });
  });

  test('(b) password salah → 401 WRONG_CREDENTIALS', async () => {
    const res = await login(SUPERADMIN_PHONE, 'password-salah');
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ code: 'WRONG_CREDENTIALS' });
  });

  test('(h) user nonaktif → 401 WRONG_CREDENTIALS', async () => {
    await setActive(INACTIVE_ID, false);
    const res = await login(INACTIVE_PHONE, DRIVER_PASSWORD);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ code: 'WRONG_CREDENTIALS' });
  });
});

describe('GET /me', () => {
  test('(c) tanpa token → 401', async () => {
    const res = await me();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ code: 'UNAUTHORIZED' });
  });

  test('(d) token driver dengan kendaraan ter-assign → user + vehicle terisi', async () => {
    const loginRes = await login(DRIVER_PHONE, DRIVER_PASSWORD);
    expect(loginRes.status).toBe(200);
    const { token, user } = (await loginRes.json()) as LoginBody;
    expect(user.role).toBe('driver');

    const res = await me(token);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      user: { id: DRIVER_ID, name: 'Driver Fixture', phone: DRIVER_PHONE, role: 'driver' },
      vehicle: {
        id: VEHICLE_ID,
        plateNumber: PLATE,
        brand: 'Toyota',
        year: 2020,
        chassisNumber: 'CHASSIS-FIXTURE-1',
        vehicleType: 'MPV',
        transmission: 'matic',
        notes: 'fixture',
        initialKm: 45000,
        driverId: DRIVER_ID,
      },
    });
  });

  test('(e) token superadmin → vehicle null', async () => {
    const { token } = (await (await login(SUPERADMIN_PHONE, SUPERADMIN_PASSWORD)).json()) as LoginBody;
    const res = await me(token);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: LoginBody['user']; vehicle: unknown };
    expect(body.user.role).toBe('superadmin');
    expect(body.vehicle).toBeNull();
  });

  test('(f) token invalid → 401', async () => {
    const res = await me('bukan-token-jwt');
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ code: 'UNAUTHORIZED' });
  });

  test('(i) token sah tapi user dinonaktifkan setelah token terbit → 401', async () => {
    await setActive(INACTIVE_ID, true);
    const loginRes = await login(INACTIVE_PHONE, DRIVER_PASSWORD);
    expect(loginRes.status).toBe(200);
    const { token } = (await loginRes.json()) as LoginBody;

    await setActive(INACTIVE_ID, false);
    const res = await me(token);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ code: 'UNAUTHORIZED' });
  });
});

describe('logAudit', () => {
  test('(g) menyimpan baris audit_logs dengan changes JSON', async () => {
    await logAudit(DRIVER_ID, 'driver', 'vehicle', VEHICLE_ID, 'update', {
      notes: { before: 'fixture', after: 'fixture baru' },
    });
    const [row] = await db.select().from(auditLogs).where(eq(auditLogs.entityId, VEHICLE_ID));
    expect(row.actorId).toBe(DRIVER_ID);
    expect(row.actorRole).toBe('driver');
    expect(row.entity).toBe('vehicle');
    expect(row.action).toBe('update');
    expect(row.changes).toEqual({ notes: { before: 'fixture', after: 'fixture baru' } });
  });
});
