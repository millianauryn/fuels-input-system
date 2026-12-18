// Uji auth: login, /me, dan logAudit. Memakai MariaDB dev (DATABASE_URL sama
// dengan skrip seed); fixture driver + kendaraan dibuat di beforeAll dan
// dibersihkan di afterAll.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { hash } from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { Elysia } from 'elysia';
import { logAudit } from '../src/db/audit';
import { db } from '../src/db';
import { auditLogs, users, vehicles } from '../src/db/schema';
import { app } from '../src/index';
import { authPlugin, requireAdmin } from '../src/plugins/auth';

const SUPERADMIN_USERNAME = process.env.SUPERADMIN_USERNAME ?? '';
const SUPERADMIN_PASSWORD = process.env.SUPERADMIN_PASSWORD ?? '';

type LoginBody = {
  token: string;
  user: { id: string; name: string; username: string; role: string; allBranches?: boolean; branches?: string[] };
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
const DELETED_ID = randomUUID();
const DELETED_PHONE = `+6283333${RUN}`;

// Rute uji-only untuk guard requireAdmin; tidak ditambahkan ke app produksi.
// authPlugin ikut dipasang di instance yang sama: `requireAdmin` hanya membaca
// `user` hasil derive, jadi tanpa authPlugin di induk semua request 401.
const adminProbe = new Elysia()
  .use(authPlugin)
  .use(requireAdmin)
  .get('/admin-probe', ({ user }) => ({ user }));

const setActive = (id: string, active: boolean) =>
  db.update(users).set({ active }).where(eq(users.id, id));

const login = (username: string, password: string) =>
  app.handle(
    new Request('http://localhost/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    }),
  );

const me = (token?: string) =>
  app.handle(
    new Request('http://localhost/me', {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    }),
  );

const adminProbeRequest = (token?: string) =>
  adminProbe.handle(
    new Request('http://localhost/admin-probe', {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    }),
  );

beforeAll(async () => {
  await db.insert(users).values({
    id: DRIVER_ID,
    role: 'driver',
    name: 'Driver Fixture',
    username: DRIVER_PHONE,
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
    username: INACTIVE_PHONE,
    passwordHash: await hash(DRIVER_PASSWORD, 10),
    active: true,
  });
  // User ketiga: barisnya dihapus oleh uji (j).
  await db.insert(users).values({
    id: DELETED_ID,
    role: 'driver',
    name: 'Driver Dihapus',
    username: DELETED_PHONE,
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
  await db.delete(users).where(eq(users.id, DELETED_ID));
});

describe('POST /auth/login', () => {
  test('(a) kredensial benar → 200 + token + role superadmin', async () => {
    const res = await login(SUPERADMIN_USERNAME, SUPERADMIN_PASSWORD);
    expect(res.status).toBe(200);
    const body = (await res.json()) as LoginBody;
    expect(typeof body.token).toBe('string');
    expect(body.token.length).toBeGreaterThan(0);
    expect(body.user).toEqual({
      id: expect.any(String),
      name: expect.any(String),
      username: SUPERADMIN_USERNAME,
      role: 'superadmin',
      allBranches: false,
      branches: [],
    });
  });

  test('(b) password salah → 401 WRONG_CREDENTIALS', async () => {
    const res = await login(SUPERADMIN_USERNAME, 'password-salah');
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ code: 'WRONG_CREDENTIALS' });
  });

  test('(b2) TRUST_PROXY=1: rate limit login memakai X-Forwarded-For, bukan IP socket', async () => {
    const prevTrust = process.env.TRUST_PROXY;
    process.env.TRUST_PROXY = '1';
    const loginWithIp = (forwardedFor: string) =>
      app.handle(
        new Request('http://localhost/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-forwarded-for': forwardedFor },
          body: JSON.stringify({ username: DRIVER_PHONE, password: 'password-salah' }),
        }),
      );
    try {
      // Habiskan kuota satu IP forward: 10 kegagalan.
      for (let i = 0; i < 10; i++) {
        const res = await loginWithIp('203.0.113.7');
        expect(res.status).toBe(401);
      }
      // Percobaan ke-11 dari IP forward berbeda tidak ikut terkunci.
      const otherIp = await loginWithIp('203.0.113.9');
      expect(otherIp.status).toBe(401);
      expect(await otherIp.json()).toEqual({ code: 'WRONG_CREDENTIALS' });
    } finally {
      if (prevTrust === undefined) delete process.env.TRUST_PROXY;
      else process.env.TRUST_PROXY = prevTrust;
    }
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
      user: { id: DRIVER_ID, name: 'Driver Fixture', username: DRIVER_PHONE, role: 'driver', branch: '', area: '', allBranches: false, branches: [] },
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
    const { token } = (await (await login(SUPERADMIN_USERNAME, SUPERADMIN_PASSWORD)).json()) as LoginBody;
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

  test('(j) baris user sudah dihapus → 401', async () => {
    const loginRes = await login(DELETED_PHONE, DRIVER_PASSWORD);
    expect(loginRes.status).toBe(200);
    const { token } = (await loginRes.json()) as LoginBody;

    await db.delete(users).where(eq(users.id, DELETED_ID));
    const res = await me(token);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ code: 'UNAUTHORIZED' });
  });

  test('(k) kendaraan nonaktif tidak disajikan sebagai kendaraan driver → vehicle null', async () => {
    const { token } = (await (await login(DRIVER_PHONE, DRIVER_PASSWORD)).json()) as LoginBody;
    await db.update(vehicles).set({ active: false }).where(eq(vehicles.id, VEHICLE_ID));

    const res = await me(token);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: LoginBody['user']; vehicle: unknown };
    expect(body.user.id).toBe(DRIVER_ID);
    expect(body.vehicle).toBeNull();

    await db.update(vehicles).set({ active: true }).where(eq(vehicles.id, VEHICLE_ID));
  });
});

describe('POST /me/password', () => {
  const changePassword = (token: string | undefined, body: unknown) =>
    app.handle(
      new Request('http://localhost/me/password', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      }),
    );

  test('(o) kata sandi lama salah → 401 WRONG_PASSWORD', async () => {
    const { token } = (await (await login(DRIVER_PHONE, DRIVER_PASSWORD)).json()) as LoginBody;
    const res = await changePassword(token, {
      currentPassword: 'salah',
      newPassword: 'password-baru',
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ code: 'WRONG_PASSWORD' });
  });

  test('(p) kata sandi baru kurang dari 6 karakter → 422 VALIDATION_ERROR', async () => {
    const { token } = (await (await login(DRIVER_PHONE, DRIVER_PASSWORD)).json()) as LoginBody;
    const res = await changePassword(token, { currentPassword: DRIVER_PASSWORD, newPassword: '123' });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ code: 'VALIDATION_ERROR' });
  });

  test('(q) ganti kata sandi → 200; login memakai kata sandi baru berhasil', async () => {
    const { token } = (await (await login(DRIVER_PHONE, DRIVER_PASSWORD)).json()) as LoginBody;
    const res = await changePassword(token, {
      currentPassword: DRIVER_PASSWORD,
      newPassword: 'password-baru',
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    expect((await login(DRIVER_PHONE, 'password-baru')).status).toBe(200);
    expect((await login(DRIVER_PHONE, DRIVER_PASSWORD)).status).toBe(401);

    // Token yang terbit sebelum ganti sandi langsung batal.
    const oldTokenRes = await app.handle(
      new Request('http://localhost/me', { headers: { authorization: `Bearer ${token}` } }),
    );
    expect(oldTokenRes.status).toBe(401);

    // Kembalikan agar fixture lain tetap memakai kata sandi semula.
    await db
      .update(users)
      .set({ passwordHash: await hash(DRIVER_PASSWORD, 10) })
      .where(eq(users.id, DRIVER_ID));
  });

  test('(r) tebakan password lama berulang → akhirnya 429 RATE_LIMITED', async () => {
    const { token } = (await (await login(DRIVER_PHONE, DRIVER_PASSWORD)).json()) as LoginBody;
    let sawRateLimited = false;
    for (let i = 0; i < 6; i++) {
      const res = await changePassword(token, {
        currentPassword: 'masih-salah',
        newPassword: 'password-baru',
      });
      if (res.status === 429) {
        expect(await res.json()).toEqual({ code: 'RATE_LIMITED' });
        sawRateLimited = true;
        break;
      }
      expect(res.status).toBe(401);
    }
    expect(sawRateLimited).toBe(true);
  });
});

describe('requireAdmin', () => {  test('(l) token driver → 403 FORBIDDEN', async () => {
    const { token } = (await (await login(DRIVER_PHONE, DRIVER_PASSWORD)).json()) as LoginBody;
    const res = await adminProbeRequest(token);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ code: 'FORBIDDEN' });
  });

  test('(m) token superadmin → 200', async () => {
    const { token } = (await (await login(SUPERADMIN_USERNAME, SUPERADMIN_PASSWORD)).json()) as LoginBody;
    const res = await adminProbeRequest(token);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { role: string } };
    expect(body.user.role).toBe('superadmin');
  });

  test('(n) tanpa token → 401 UNAUTHORIZED', async () => {
    const res = await adminProbeRequest();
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
