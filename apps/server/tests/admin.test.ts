// Uji endpoint admin: guard superadmin, manajemen user/kendaraan tanpa hard
// delete, KPI armada bulan berjalan, kode edit profil, flag pengisian, audit
// logs, dan app config. Fixture memakai sufiks acak per run; cleanup mengikuti
// urutan FK dan app_config dikembalikan seperti semula.
//
// Asumsi kalibrasi KPI: tidak ada pengisian bulan berjalan selain fixture OV_*
// (pengisian fixture lain sengaja ditaruh bulan lalu), jadi angka global bisa
// di-assert persis.
import { afterAll, beforeAll, describe, expect, spyOn, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { hash } from 'bcryptjs';
import mysql from 'mysql2/promise';
import { and, eq, gte, inArray, or } from 'drizzle-orm';
import { db } from '../src/db';
import { isDuplicate } from '../src/db/duplicates';
import { appConfig, auditLogs, profileEditCodes, refuels, users, vehicles } from '../src/db/schema';
import { app } from '../src/index';
import { objectStorageEnabled } from '../src/upload';

const SUPERADMIN_USERNAME = process.env.SUPERADMIN_USERNAME ?? '';
const SUPERADMIN_PASSWORD = process.env.SUPERADMIN_PASSWORD ?? '';
const DATABASE_URL = process.env.DATABASE_URL ?? '';
const PASSWORD = 'fixture-admin-password';

// Sufiks acak per run supaya dua `bun test` paralel tidak berebut fixture.
const RUN = randomUUID().slice(0, 8);

const DRIVER_A = randomUUID();
const PHONE_A = `+6288881${RUN}`;
const DRIVER_B = randomUUID();
const PHONE_B = `+6288882${RUN}`;
const DRIVER_C = randomUUID();
const PHONE_C = `+6288883${RUN}`;

const VEHICLE_A = randomUUID();
const PLATE_A = `B 8881 ${RUN}`;
const VEHICLE_B = randomUUID();
const PLATE_B = `B 8882 ${RUN}`;

// Kendaraan khusus uji KPI.
const OV_DRIVER = randomUUID();
const OV_PHONE = `+6288884${RUN}`;
const OV_VEHICLE = randomUUID();
const OV_PLATE = `B 8884 ${RUN}`;
const OV_R1 = randomUUID();
const OV_R2 = randomUUID();
const OV_R3 = randomUUID();
const OV_LAST = randomUUID();

// Pengisian untuk uji flag status (bulan lalu, tidak masuk KPI).
const FLAG_REFUEL = randomUUID();

const TEST_START = new Date();
const NOW = new Date();
const MONTH_START = new Date(NOW.getFullYear(), NOW.getMonth(), 1);
// Waktu pengisian dijamin berada di bulan berjalan, juga saat test jalan
// beberapa menit setelah pergantian bulan.
const BASE_MS = Math.max(
  MONTH_START.getTime(),
  Math.floor((NOW.getTime() - 4 * 60_000) / 1000) * 1000,
);
const monthAt = (n: number) => new Date(BASE_MS + n * 60_000);
const LAST_MONTH = new Date(MONTH_START.getTime() - 86_400_000);
const sec = (value: Date | string) => Math.floor(new Date(value).getTime() / 1000);

const UPLOADS = resolve(import.meta.dir, '../../../uploads');

type LoginBody = { token: string; user: { id: string; role: string } };
type UserBody = {
  id: string;
  name: string;
  username: string;
  role: string;
  active: boolean;
  createdAt: string;
};
type VehicleBody = {
  id: string;
  plateNumber: string;
  brand: string;
  year: number;
  chassisNumber: string;
  vehicleType: string;
  transmission: string;
  notes: string;
  initialKm: number;
  driverId: string | null;
  driverName?: string | null;
  active: boolean;
};
type OverviewBody = {
  monthSpend: number;
  monthLiters: number;
  avgEfficiency: number | null;
  perDriver: {
    vehicleId: string;
    driverId: string | null;
    driverName: string | null;
    plateNumber: string | null;
    vehicleBrand: string | null;
    vehicleType: string | null;
    totalKm: number;
    totalLiters: number;
    totalSpend: number;
    avgEfficiency: number | null;
    lastRefuelAt: string | null;
    pendingPhotos: number;
  }[];
};

let tokenA = '';
let tokenB = '';
let tokenAdmin = '';
let adminId = '';
let originalConfig: { minNativeVersion: number; latestNativeVersion: number; apkUrl: string };

// Id yang dibuat lewat API selama test, ikut dibersihkan.
const createdUserIds: string[] = [];
const createdVehicleIds: string[] = [];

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
const post = (path: string, token: string, payload: unknown) =>
  request('POST', path, token, payload);
const patch = (path: string, token: string, payload: unknown) =>
  request('PATCH', path, token, payload);

// Body mentah: untuk menguji error PARSE.
const raw = (method: string, path: string, token: string, body: string) =>
  app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body,
    }),
  );

const login = async (username: string, password: string) => {
  const res = await app.handle(
    new Request('http://localhost/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    }),
  );
  return { status: res.status, body: (await res.json()) as LoginBody };
};

const vehicleFixture = (
  id: string,
  plateNumber: string,
  driverId: string | null,
  over: Partial<typeof vehicles.$inferInsert> = {},
): typeof vehicles.$inferInsert => ({
  id,
  plateNumber,
  brand: 'Toyota',
  year: 2020,
  chassisNumber: `CHASSIS-${id.slice(0, 8)}`,
  vehicleType: 'MPV',
  transmission: 'matic',
  notes: 'fixture',
  initialKm: 10000,
  driverId,
  active: true,
  ...over,
});

const refuelFixture = (
  id: string,
  vehicleId: string,
  driverId: string,
  kmStart: number,
  kmEnd: number,
  liters: string,
  cost: string,
  refuelAt: Date,
  photos = true,
): typeof refuels.$inferInsert => ({
  id,
  vehicleId,
  driverId,
  kmStart,
  kmEnd,
  liters,
  cost,
  refuelAt,
  photoStart: photos ? 'start.jpg' : null,
  photoEnd: photos ? 'end.jpg' : null,
  photoReceipt: photos ? 'receipt.jpg' : null,
});

beforeAll(async () => {
  await db.insert(users).values([
    {
      id: DRIVER_A,
      role: 'driver',
      name: 'Driver A',
      username: PHONE_A,
      passwordHash: await hash(PASSWORD, 10),
      active: true,
    },
    {
      id: DRIVER_B,
      role: 'driver',
      name: 'Driver B',
      username: PHONE_B,
      passwordHash: await hash(PASSWORD, 10),
      active: true,
    },
    {
      id: DRIVER_C,
      role: 'driver',
      name: 'Driver C',
      username: PHONE_C,
      passwordHash: await hash(PASSWORD, 10),
      active: true,
    },
    {
      id: OV_DRIVER,
      role: 'driver',
      name: 'Overview Driver',
      username: OV_PHONE,
      passwordHash: await hash(PASSWORD, 10),
      active: true,
    },
  ]);
  await db.insert(vehicles).values([
    vehicleFixture(VEHICLE_A, PLATE_A, DRIVER_A),
    vehicleFixture(VEHICLE_B, PLATE_B, DRIVER_B),
    vehicleFixture(OV_VEHICLE, OV_PLATE, OV_DRIVER, {
      brand: 'Honda',
      initialKm: 1000,
    }),
  ]);

  // Tiga pengisian bulan berjalan: 100 km/10.5 L, 150 km/15 L, 50 km/5 L.
  await db.insert(refuels).values([
    refuelFixture(OV_R1, OV_VEHICLE, OV_DRIVER, 1000, 1100, '10.50', '100000', monthAt(1)),
    refuelFixture(OV_R2, OV_VEHICLE, OV_DRIVER, 1100, 1250, '15.00', '150000', monthAt(2)),
    refuelFixture(OV_R3, OV_VEHICLE, OV_DRIVER, 1250, 1300, '5.00', '50000', monthAt(3), false),
    // Bulan lalu: di luar window KPI.
    refuelFixture(OV_LAST, OV_VEHICLE, OV_DRIVER, 900, 1000, '9.00', '90000', LAST_MONTH),
    refuelFixture(FLAG_REFUEL, VEHICLE_A, DRIVER_A, 500, 600, '5.00', '50000', LAST_MONTH),
  ]);

  tokenA = (await login(PHONE_A, PASSWORD)).body.token;
  tokenB = (await login(PHONE_B, PASSWORD)).body.token;
  const admin = await login(SUPERADMIN_USERNAME, SUPERADMIN_PASSWORD);
  tokenAdmin = admin.body.token;
  adminId = admin.body.user.id;

  const [config] = await db.select().from(appConfig).where(eq(appConfig.id, '1'));
  originalConfig = {
    minNativeVersion: config.minNativeVersion,
    latestNativeVersion: config.latestNativeVersion,
    apkUrl: config.apkUrl,
  };
});

afterAll(async () => {
  const userIds = [DRIVER_A, DRIVER_B, DRIVER_C, OV_DRIVER, ...createdUserIds];
  const vehicleIds = [VEHICLE_A, VEHICLE_B, OV_VEHICLE, ...createdVehicleIds];
  const refuelIds = [OV_R1, OV_R2, OV_R3, OV_LAST, FLAG_REFUEL];

  // FK: kode dan audit lebih dulu, lalu pengisian, kendaraan, terakhir user.
  await db.delete(profileEditCodes).where(inArray(profileEditCodes.vehicleId, vehicleIds));
  await db
    .delete(auditLogs)
    .where(
      or(
        inArray(auditLogs.entityId, [...userIds, ...vehicleIds, ...refuelIds]),
        inArray(auditLogs.actorId, userIds),
        // Audit app_config ber-entityId '1': batasi ke run ini.
        and(
          eq(auditLogs.entityId, '1'),
          eq(auditLogs.actorId, adminId),
          gte(auditLogs.createdAt, TEST_START),
        ),
      ),
    );
  await db.delete(refuels).where(inArray(refuels.vehicleId, vehicleIds));
  await db.delete(vehicles).where(inArray(vehicles.id, vehicleIds));
  await db.delete(users).where(inArray(users.id, userIds));

  await db.update(appConfig).set(originalConfig).where(eq(appConfig.id, '1'));
  await rm(resolve(UPLOADS, 'refuels', FLAG_REFUEL), { recursive: true, force: true });
});

describe('guard admin', () => {
  test('(a) tanpa token → 401 UNAUTHORIZED', async () => {
    const res = await get('/admin/users');
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ code: 'UNAUTHORIZED' });
  });

  test('(b) token driver → 403 FORBIDDEN di semua grup admin', async () => {
    const calls = [
      await get('/admin/users', tokenA),
      await get('/admin/vehicles', tokenA),
      await get('/admin/overview', tokenA),
      await get('/admin/audit-logs', tokenA),
      await post('/admin/users', tokenA, {
        name: 'X',
        username: `+6280000${RUN}`,
        password: 'x',
        role: 'driver',
      }),
      await post('/admin/profile-codes', tokenA, { vehicleId: VEHICLE_A }),
      await patch(`/admin/refuels/${FLAG_REFUEL}/status`, tokenA, { status: 'normal' }),
      await patch('/admin/app-config', tokenA, { minNativeVersion: 1 }),
    ];
    for (const res of calls) {
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ code: 'FORBIDDEN' });
    }
  });
});

describe('global onError + batas body', () => {
  test('(c) route tidak dikenal → 404 {code:NOT_FOUND}', async () => {
    const res = await get('/tidak-ada');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ code: 'NOT_FOUND' });
  });

  test('(d) body admin tidak valid → 422 VALIDATION_ERROR (onError global)', async () => {
    const res = await post('/admin/users', tokenAdmin, {
      name: 'X',
      username: `+6280001${RUN}`,
      password: 'x',
      role: 123,
    });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ code: 'VALIDATION_ERROR' });
  });

  test('(e) JSON rusak ke route admin → 422 VALIDATION_ERROR (PARSE global)', async () => {
    const res = await raw('POST', '/admin/users', tokenAdmin, '{rusak');
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ code: 'VALIDATION_ERROR' });
  });

  test('(f) onError route tetap menang: login body rusak → 401 WRONG_CREDENTIALS', async () => {
    const res = await raw('POST', '/auth/login', '', '{rusak');
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ code: 'WRONG_CREDENTIALS' });
  });

  test('(g) maxRequestBodySize dikonfigurasi 10 MB', () => {
    const serve = app.config.serve as { maxRequestBodySize?: number } | undefined;
    expect(serve?.maxRequestBodySize).toBe(10 * 1024 * 1024);
  });
});

describe('users admin', () => {
  let createdUserId = '';
  const PHONE_NEW = `+6289999${RUN}`;

  test('(h) POST driver → 201, login lulus, username di-trim; duplikat → USERNAME_TAKEN', async () => {
    const res = await post('/admin/users', tokenAdmin, {
      name: 'User Baru',
      username: `  ${PHONE_NEW}  `,
      password: 'password-baru',
      role: 'driver',
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as UserBody;
    createdUserId = body.id;
    createdUserIds.push(body.id);
    expect(body).toMatchObject({
      name: 'User Baru',
      username: PHONE_NEW,
      role: 'driver',
      active: true,
    });
    expect('passwordHash' in body).toBe(false);

    const logged = await login(PHONE_NEW, 'password-baru');
    expect(logged.status).toBe(200);

    // Trim juga diterapkan saat cek duplikat.
    const dup = await post('/admin/users', tokenAdmin, {
      name: 'User Duplikat',
      username: ` ${PHONE_NEW} `,
      password: 'lain',
      role: 'driver',
    });
    expect(dup.status).toBe(422);
    expect(await dup.json()).toEqual({ code: 'USERNAME_TAKEN' });
  });

  test('(i) POST role tidak valid → 422 VALIDATION_ERROR', async () => {
    const res = await post('/admin/users', tokenAdmin, {
      name: 'X',
      username: `+6280002${RUN}`,
      password: 'x',
      role: 'bukan-role',
    });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ code: 'VALIDATION_ERROR' });
  });

  test('(j) PATCH reset password → login password baru; active=false → login 401', async () => {
    const reset = await patch(`/admin/users/${createdUserId}`, tokenAdmin, {
      password: 'password-reset',
    });
    expect(reset.status).toBe(200);
    expect((await login(PHONE_NEW, 'password-reset')).status).toBe(200);
    expect((await login(PHONE_NEW, 'password-baru')).status).toBe(401);

    const [audit] = await db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.entityId, createdUserId),
          eq(auditLogs.entity, 'user'),
          eq(auditLogs.action, 'update'),
        ),
      );
    expect(audit.changes).toHaveProperty('password_changed');
    const serialized = JSON.stringify(audit.changes);
    expect(serialized).not.toContain('password-reset');
    expect(serialized).not.toContain('$2');

    const deactivate = await patch(`/admin/users/${createdUserId}`, tokenAdmin, { active: false });
    expect(deactivate.status).toBe(200);
    const blocked = await login(PHONE_NEW, 'password-reset');
    expect(blocked.status).toBe(401);
    expect((blocked.body as unknown as { code: string }).code).toBe('WRONG_CREDENTIALS');

    const reactivate = await patch(`/admin/users/${createdUserId}`, tokenAdmin, { active: true });
    expect(reactivate.status).toBe(200);
    expect((await login(PHONE_NEW, 'password-reset')).status).toBe(200);
  });

  test('(k) PATCH username konflik → USERNAME_TAKEN; user hilang → 404', async () => {
    const res = await patch(`/admin/users/${createdUserId}`, tokenAdmin, { username: PHONE_A });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ code: 'USERNAME_TAKEN' });

    const missing = await patch(`/admin/users/${randomUUID()}`, tokenAdmin, { name: 'X' });
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ code: 'NOT_FOUND' });
  });

  test('(k2) PATCH akun sendiri: active:false / role turun → 422 SELF_LOCKOUT; nama tetap boleh', async () => {
    const deactivate = await patch(`/admin/users/${adminId}`, tokenAdmin, { active: false });
    expect(deactivate.status).toBe(422);
    expect(await deactivate.json()).toEqual({ code: 'SELF_LOCKOUT' });

    const demote = await patch(`/admin/users/${adminId}`, tokenAdmin, { role: 'driver' });
    expect(demote.status).toBe(422);
    expect(await demote.json()).toEqual({ code: 'SELF_LOCKOUT' });

    // Patch diri yang aman tetap boleh (nama); fixture superadmin dipulihkan
    // dan audit run ini dibersihkan supaya dev DB tidak bocor nama test.
    const [self] = await db.select({ name: users.name }).from(users).where(eq(users.id, adminId));
    try {
      const rename = await patch(`/admin/users/${adminId}`, tokenAdmin, { name: 'Rename Diri' });
      expect(rename.status).toBe(200);
      expect(((await rename.json()) as UserBody).name).toBe('Rename Diri');
    } finally {
      await db.update(users).set({ name: self.name }).where(eq(users.id, adminId));
      await db.delete(auditLogs).where(
        and(
          eq(auditLogs.entityId, adminId),
          eq(auditLogs.actorId, adminId),
          gte(auditLogs.createdAt, TEST_START),
        ),
      );
    }
  });

  test('(l) GET list tanpa password hash + filter role', async () => {
    const res = await get('/admin/users', tokenAdmin);
    expect(res.status).toBe(200);
    const list = (await res.json()) as UserBody[];
    for (const row of list) expect('passwordHash' in row).toBe(false);
    expect(list.some((row) => row.id === createdUserId)).toBe(true);

    const filtered = await get('/admin/users?role=driver', tokenAdmin);
    expect(filtered.status).toBe(200);
    const drivers = (await filtered.json()) as UserBody[];
    expect(drivers.length).toBeGreaterThan(0);
    expect(drivers.every((row) => row.role === 'driver')).toBe(true);
  });
});

describe('vehicles admin', () => {
  let createdVehicleId = '';

  test('(m) POST → 201 aktif; driver sudah punya kendaraan → DRIVER_TAKEN', async () => {
    const res = await post('/admin/vehicles', tokenAdmin, {
      plateNumber: `B 9001 ${RUN}`,
      brand: 'Suzuki',
      year: 2022,
      chassisNumber: `CH-NEW-${RUN}`,
      vehicleType: 'SUV',
      transmission: 'matic',
      notes: 'baru',
      initialKm: 500,
      driverId: null,
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as VehicleBody;
    createdVehicleId = body.id;
    createdVehicleIds.push(body.id);
    expect(body).toMatchObject({ initialKm: 500, driverId: null, active: true });

    const taken = await post('/admin/vehicles', tokenAdmin, {
      plateNumber: `B 9002 ${RUN}`,
      brand: 'Suzuki',
      year: 2022,
      chassisNumber: `CH-TAKEN-${RUN}`,
      vehicleType: 'SUV',
      transmission: 'matic',
      notes: '',
      initialKm: 0,
      driverId: DRIVER_A,
    });
    expect(taken.status).toBe(422);
    expect(await taken.json()).toEqual({ code: 'DRIVER_TAKEN' });
  });

  test('(n) POST plate duplikat → PLATE_TAKEN; driverId bukan driver → DRIVER_INVALID', async () => {
    const plate = await post('/admin/vehicles', tokenAdmin, {
      plateNumber: PLATE_A,
      brand: 'Suzuki',
      year: 2022,
      chassisNumber: `CH-DUP-${RUN}`,
      vehicleType: 'SUV',
      transmission: 'manual',
      notes: '',
      initialKm: 0,
      driverId: null,
    });
    expect(plate.status).toBe(422);
    expect(await plate.json()).toEqual({ code: 'PLATE_TAKEN' });

    const notDriver = await post('/admin/vehicles', tokenAdmin, {
      plateNumber: `B 9003 ${RUN}`,
      brand: 'Suzuki',
      year: 2022,
      chassisNumber: `CH-NOTDRIVER-${RUN}`,
      vehicleType: 'SUV',
      transmission: 'manual',
      notes: '',
      initialKm: 0,
      driverId: adminId,
    });
    expect(notDriver.status).toBe(422);
    expect(await notDriver.json()).toEqual({ code: 'DRIVER_INVALID' });
  });

  test('(o) PATCH initialKm + driverId + active, audit diff per field', async () => {
    const res = await patch(`/admin/vehicles/${createdVehicleId}`, tokenAdmin, {
      initialKm: 1500,
      driverId: DRIVER_C,
      active: false,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as VehicleBody;
    expect(body).toMatchObject({ initialKm: 1500, driverId: DRIVER_C, active: false });

    const [audit] = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityId, createdVehicleId), eq(auditLogs.action, 'update')));
    expect(audit.changes).toEqual({
      initialKm: { before: 500, after: 1500 },
      driverId: { before: null, after: DRIVER_C },
      active: { before: true, after: false },
    });
  });

  test('(p) PATCH driverTaken/plateTaken/driverInvalid → 422', async () => {
    const driver = await patch(`/admin/vehicles/${createdVehicleId}`, tokenAdmin, {
      driverId: DRIVER_A,
    });
    expect(driver.status).toBe(422);
    expect(await driver.json()).toEqual({ code: 'DRIVER_TAKEN' });

    const plate = await patch(`/admin/vehicles/${createdVehicleId}`, tokenAdmin, {
      plateNumber: PLATE_A,
    });
    expect(plate.status).toBe(422);
    expect(await plate.json()).toEqual({ code: 'PLATE_TAKEN' });

    const invalid = await patch(`/admin/vehicles/${createdVehicleId}`, tokenAdmin, {
      driverId: adminId,
    });
    expect(invalid.status).toBe(422);
    expect(await invalid.json()).toEqual({ code: 'DRIVER_INVALID' });
  });

  test('(q) GET list menyertakan driverName, initialKm, active, profil', async () => {
    const res = await get('/admin/vehicles', tokenAdmin);
    expect(res.status).toBe(200);
    const list = (await res.json()) as VehicleBody[];
    const row = list.find((item) => item.id === VEHICLE_A);
    expect(row).toMatchObject({
      plateNumber: PLATE_A,
      driverId: DRIVER_A,
      driverName: 'Driver A',
      initialKm: 10000,
      active: true,
      brand: 'Toyota',
      transmission: 'matic',
    });
  });
});

describe('overview KPI', () => {
  test('(r) angka bulan berjalan terkalibrasi; pengisian bulan lalu tidak dihitung', async () => {
    const res = await get('/admin/overview', tokenAdmin);
    expect(res.status).toBe(200);
    const body = (await res.json()) as OverviewBody;

    // KPI global mencakup seluruh DB bulan berjalan (di mesin dev ada data
    // lain), jadi hanya relasi terhadap fixture yang diassert di sini.
    // Angka terkalibrasi yang eksak ada di baris per-driver fixture di bawah.
    expect(body.monthSpend).toBeGreaterThanOrEqual(300000);
    expect(body.monthLiters).toBeGreaterThanOrEqual(30.5);
    expect(body.avgEfficiency).not.toBeNull();

    const row = body.perDriver.find((item) => item.driverId === OV_DRIVER);
    expect(row).toBeDefined();
    expect(row).toMatchObject({
      vehicleId: OV_VEHICLE,
      driverName: 'Overview Driver',
      plateNumber: OV_PLATE,
      vehicleBrand: 'Honda',
      vehicleType: 'MPV',
      totalKm: 300,
      totalLiters: 30.5,
      totalSpend: 300000,
      avgEfficiency: 9.84,
      pendingPhotos: 1,
    });
    expect(sec(row!.lastRefuelAt!)).toBe(sec(monthAt(3)));

    // Tidak ada baris per-driver ganda.
    const ids = body.perDriver.map((item) => item.driverId);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('profile codes admin', () => {
  test('(s) POST → kode 6 digit, tersimpan 15 menit, audit tanpa kode', async () => {
    const res = await post('/admin/profile-codes', tokenAdmin, { vehicleId: VEHICLE_A });
    expect(res.status).toBe(200);
    const { code } = (await res.json()) as { code: string };
    expect(code).toMatch(/^\d{6}$/);

    const [row] = await db
      .select()
      .from(profileEditCodes)
      .where(
        and(eq(profileEditCodes.vehicleId, VEHICLE_A), eq(profileEditCodes.code, code)),
      );
    expect(row).toBeDefined();
    expect(row.issuedBy).toBe(adminId);
    const minutes = (row.expiresAt.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(14);
    expect(minutes).toBeLessThan(16);

    const [audit] = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityId, VEHICLE_A), eq(auditLogs.action, 'unlock_profile')));
    expect(audit).toBeDefined();
    expect(audit.changes).toEqual({});
    expect(JSON.stringify(audit.changes)).not.toContain(code);
  });

  test('(t) kendaraan tidak ada → 404 NOT_FOUND', async () => {
    const res = await post('/admin/profile-codes', tokenAdmin, { vehicleId: randomUUID() });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ code: 'NOT_FOUND' });
  });
});

describe('refuels admin', () => {
  test('(u) flag status → perlu_cek + audit flag; status invalid → 422; id hilang → 404', async () => {
    const res = await patch(`/admin/refuels/${FLAG_REFUEL}/status`, tokenAdmin, {
      status: 'perlu_cek',
    });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { status: string }).status).toBe('perlu_cek');

    const [dbRow] = await db.select().from(refuels).where(eq(refuels.id, FLAG_REFUEL));
    expect(dbRow.status).toBe('perlu_cek');

    const [audit] = await db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.entityId, FLAG_REFUEL),
          eq(auditLogs.entity, 'refuel'),
          eq(auditLogs.action, 'flag'),
        ),
      );
    expect(audit.changes).toEqual({ status: { before: 'normal', after: 'perlu_cek' } });

    const invalid = await patch(`/admin/refuels/${FLAG_REFUEL}/status`, tokenAdmin, {
      status: 'rusak',
    });
    expect(invalid.status).toBe(422);
    expect(await invalid.json()).toEqual({ code: 'VALIDATION_ERROR' });

    const missing = await patch(`/admin/refuels/${randomUUID()}/status`, tokenAdmin, {
      status: 'normal',
    });
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ code: 'NOT_FOUND' });
  });
});

describe('audit logs admin', () => {
  const OLD = randomUUID();
  const NEW = randomUUID();
  const from = new Date(Date.now() - 3 * 3_600_000);
  const to = new Date(Date.now() - 30 * 60_000);

  beforeAll(async () => {
    await db.insert(auditLogs).values([
      {
        id: OLD,
        actorId: adminId,
        actorRole: 'superadmin',
        entity: 'vehicle',
        entityId: VEHICLE_A,
        action: 'update',
        changes: { notes: { before: 'a', after: 'b' } },
        createdAt: new Date(Date.now() - 2 * 3_600_000),
      },
      {
        id: NEW,
        actorId: adminId,
        actorRole: 'superadmin',
        entity: 'vehicle',
        entityId: VEHICLE_A,
        action: 'update',
        changes: { notes: { before: 'b', after: 'c' } },
        createdAt: new Date(Date.now() - 1 * 3_600_000),
      },
    ]);
  });

  test('(v) filter entity + window waktu, terbaru dulu', async () => {
    const res = await get(
      `/admin/audit-logs?entity=vehicle&from=${from.toISOString()}&to=${to.toISOString()}`,
      tokenAdmin,
    );
    expect(res.status).toBe(200);
    const rows = (await res.json()) as { id: string; actorName?: string; createdAt: string }[];
    // Tes lain boleh menambah baris vehicle di jendela yang sama; yang diuji
    // adalah urutan dua fixture ini, bukan isi global.
    expect(rows.filter((row) => row.id === NEW || row.id === OLD).map((row) => row.id)).toEqual([
      NEW,
      OLD,
    ]);
    expect(rows.find((row) => row.id === NEW)?.actorName).toBeTruthy();
  });

  test('(w) filter action, limit default/cap, parameter invalid', async () => {
    const flagged = await get('/admin/audit-logs?action=flag', tokenAdmin);
    expect(flagged.status).toBe(200);
    const rows = (await flagged.json()) as { action: string }[];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.action === 'flag')).toBe(true);

    const limited = await get('/admin/audit-logs?limit=1', tokenAdmin);
    expect(((await limited.json()) as unknown[]).length).toBe(1);

    const badFrom = await get('/admin/audit-logs?from=bukan-tanggal', tokenAdmin);
    expect(badFrom.status).toBe(422);
    expect(await badFrom.json()).toEqual({ code: 'VALIDATION_ERROR' });

    const badLimit = await get('/admin/audit-logs?limit=0', tokenAdmin);
    expect(badLimit.status).toBe(422);
    expect(await badLimit.json()).toEqual({ code: 'VALIDATION_ERROR' });
  });
});

describe('app config admin', () => {
  test('(x) PATCH minNativeVersion → response baru + audit diff; nilai negatif → 422', async () => {
    const next = originalConfig.minNativeVersion + 1;
    const nextLatest = Math.max(originalConfig.latestNativeVersion, next);
    const res = await patch('/admin/app-config', tokenAdmin, {
      minNativeVersion: next,
      latestNativeVersion: nextLatest,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      id: '1',
      minNativeVersion: next,
      latestNativeVersion: nextLatest,
      apkUrl: originalConfig.apkUrl,
    });

    const [audit] = await db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.entityId, '1'),
          eq(auditLogs.actorId, adminId),
          gte(auditLogs.createdAt, TEST_START),
        ),
      )
      .orderBy(auditLogs.createdAt);
    expect(audit.action).toBe('update');
    const expectedChanges: Record<string, { before: unknown; after: unknown }> = {
      minNativeVersion: { before: originalConfig.minNativeVersion, after: next },
    };
    if (nextLatest !== originalConfig.latestNativeVersion) {
      expectedChanges.latestNativeVersion = {
        before: originalConfig.latestNativeVersion,
        after: nextLatest,
      };
    }
    expect(audit.changes).toEqual(expectedChanges);

    const invalid = await patch('/admin/app-config', tokenAdmin, { minNativeVersion: -1 });
    expect(invalid.status).toBe(422);
    expect(await invalid.json()).toEqual({ code: 'VALIDATION_ERROR' });
  });

  test('(x2) hasil gabung tidak valid → 422: min>latest, apkUrl bukan URL http/https', async () => {
    const badCombo = await patch('/admin/app-config', tokenAdmin, {
      minNativeVersion: 999,
      latestNativeVersion: 1,
    });
    expect(badCombo.status).toBe(422);
    expect(await badCombo.json()).toEqual({ code: 'VALIDATION_ERROR' });

    const badUrl = await patch('/admin/app-config', tokenAdmin, { apkUrl: 'bukan-url' });
    expect(badUrl.status).toBe(422);
    expect(await badUrl.json()).toEqual({ code: 'VALIDATION_ERROR' });

    const badScheme = await patch('/admin/app-config', tokenAdmin, { apkUrl: 'ftp://x/app.apk' });
    expect(badScheme.status).toBe(422);
    expect(await badScheme.json()).toEqual({ code: 'VALIDATION_ERROR' });
  });
});

describe('role dari DB', () => {
  test('(y) promosi user langsung berlaku; demosi langsung menutup akses', async () => {
    // Token A diterbitkan saat role masih driver.
    await db.update(users).set({ role: 'superadmin' }).where(eq(users.id, DRIVER_A));
    const promoted = await get('/admin/users', tokenA);
    expect(promoted.status).toBe(200);

    await db.update(users).set({ role: 'driver' }).where(eq(users.id, DRIVER_A));
    const demoted = await get('/admin/users', tokenA);
    expect(demoted.status).toBe(403);
    expect(await demoted.json()).toEqual({ code: 'FORBIDDEN' });
  });
});

describe('unggah foto', () => {
  // Dengan object storage (SeaweedFS) target disk tidak dipakai; skenario
  // kegagalan filesystem tidak bisa disimulasikan dengan cara yang sama.
  test.skipIf(objectStorageEnabled())(
    '(z) kegagalan tulis filesystem → 500 UPLOAD_ERROR, bukan error default',
    async () => {
    // Target path dibuat sebagai direktori: writeFile pasti gagal (EISDIR/EPERM).
    const target = resolve(UPLOADS, 'refuels', FLAG_REFUEL, 'start.jpg');
    await mkdir(target, { recursive: true });
    // Log server wajib ada, tapi jangan mengotori output test.
    const logError = spyOn(console, 'error').mockImplementation(() => {});

    try {
      const form = new FormData();
      form.append(
        'file',
        new File([new Uint8Array([0xff, 0xd8, 0xff])], 'foto.jpg', { type: 'image/jpeg' }),
      );
      const res = await app.handle(
        new Request(`http://localhost/refuels/${FLAG_REFUEL}/photos/start`, {
          method: 'POST',
          headers: { authorization: `Bearer ${tokenA}` },
          body: form,
        }),
      );
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ code: 'UPLOAD_ERROR' });
      expect(logError).toHaveBeenCalled();
    } finally {
      logError.mockRestore();
      await rm(target, { recursive: true, force: true });
    }
  });
});

describe('unique violation asli', () => {
  const duplicateError = async (run: () => Promise<unknown>) => {
    try {
      await run();
    } catch (err) {
      return err;
    }
    throw new Error('insert seharusnya gagal');
  };

  test('(aa) isDuplicate membaca cause DrizzleQueryError + diskriminasi key', async () => {
    const phoneErr = await duplicateError(() =>
      db.insert(users).values({
        id: randomUUID(),
        role: 'driver',
        name: 'Dup',
        username: PHONE_A,
        passwordHash: 'x',
        active: true,
      }),
    );
    expect(isDuplicate(phoneErr, 'username')).toBe(true);
    expect(isDuplicate(phoneErr, 'driver_id')).toBe(false);

    const driverErr = await duplicateError(() =>
      db.insert(vehicles).values(vehicleFixture(randomUUID(), `B 9101 ${RUN}`, DRIVER_A)),
    );
    expect(isDuplicate(driverErr, 'driver_id')).toBe(true);
    expect(isDuplicate(driverErr, 'plate_number')).toBe(false);

    const plateErr = await duplicateError(() =>
      db.insert(vehicles).values(vehicleFixture(randomUUID(), PLATE_A, null)),
    );
    expect(isDuplicate(plateErr, 'plate_number')).toBe(true);
    expect(isDuplicate(plateErr, 'username')).toBe(false);
  });

  test('(ab) konflik username asli (bukan pre-check) → 422 USERNAME_TAKEN', async () => {
    const username = `+6287777${RUN}`;
    const holderId = randomUUID();
    const conn = await mysql.createConnection(DATABASE_URL);
    try {
      // Baris holder belum di-commit: pre-check rute tidak melihatnya, jadi
      // INSERT rute menabrak unique index dan menunggu kunci baris ini.
      await conn.beginTransaction();
      await conn.execute(
        `INSERT INTO users (id, role, name, username, password_hash, active, created_at, updated_at)
         VALUES (?, 'driver', 'Holder', ?, 'x', 1, NOW(), NOW())`,
        [holderId, username],
      );

      const pending = post('/admin/users', tokenAdmin, {
        name: 'Race User',
        username,
        password: 'race-password',
        role: 'driver',
      });

      // Beri waktu request memproses hash password sebelum transaksi insert;
      // tanpa jeda ini polling bisa mendahului transaksi (lihat catatan report).
      await new Promise((resolvePromise) => setTimeout(resolvePromise, 2000));

      const deadline = Date.now() + 5000;
      let waiting = false;
      while (!waiting && Date.now() < deadline) {
        const [rows] = await conn.query(
          'SELECT trx_state FROM information_schema.innodb_trx',
        );
        waiting = (rows as { trx_state: string }[]).some(
          (row) => row.trx_state === 'LOCK WAIT',
        );
        if (!waiting) await new Promise((resolvePromise) => setTimeout(resolvePromise, 50));
      }
      // Commit selalu dijalankan supaya request yang menunggu tidak menggantung.
      await conn.commit();
      const res = await pending;

      expect(waiting).toBe(true);
      expect(res.status).toBe(422);
      expect(await res.json()).toEqual({ code: 'USERNAME_TAKEN' });
    } finally {
      await conn.rollback().catch(() => {});
      await conn.end();
      const rows = await db.select({ id: users.id }).from(users).where(eq(users.username, username));
      const ids = rows.map((row) => row.id);
      if (ids.length > 0) {
        await db.delete(auditLogs).where(inArray(auditLogs.entityId, ids));
        await db.delete(users).where(inArray(users.id, ids));
      }
    }
  }, 15000);
});
