// Uji kode edit profil + PATCH kendaraan: kode sekali-pakai hanya dikonsumsi
// saat PATCH sukses (atomik dengan update), diff audit hanya field yang berubah,
// dan batas peran driver ditegakkan. Fixture: driver A + VA, driver B + VB,
// superadmin dari seed, kode-kode berumur 15 menit.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { hash } from 'bcryptjs';
import mysql from 'mysql2/promise';
import { and, eq, inArray, or } from 'drizzle-orm';
import { db } from '../src/db';
import { auditLogs, profileEditCodes, users, vehicles } from '../src/db/schema';
import { app } from '../src/index';

const SUPERADMIN_USERNAME = process.env.SUPERADMIN_USERNAME ?? '';
const SUPERADMIN_PASSWORD = process.env.SUPERADMIN_PASSWORD ?? '';
const DATABASE_URL = process.env.DATABASE_URL ?? '';
const PASSWORD = 'fixture-profile-password';

// Sufiks acak per run supaya dua `bun test` paralel tidak berebut fixture.
const RUN = randomUUID().slice(0, 8);
const DRIVER_A = randomUUID();
const PHONE_A = `+6286666${RUN}`;
const DRIVER_B = randomUUID();
const PHONE_B = `+6287777${RUN}`;
const VEHICLE_A = randomUUID();
const PLATE_A = `B 6666 ${RUN}`;
const VEHICLE_B = randomUUID();
const PLATE_B = `B 7777 ${RUN}`;

// Kode 6 digit unik per run: 4 digit dasar + 2 digit nomor kasus.
const CODE_BASE = String(Math.floor(1000 + Math.random() * 9000));
const code = (n: number) => `${CODE_BASE}${String(n).padStart(2, '0')}`;
const CODE_VALIDATE = code(1);
const CODE_EDIT = code(2);
const CODE_EXPIRED = code(3);
const CODE_MISMATCH = code(4);
const CODE_FORBIDDEN_KM = code(5);
const CODE_NOOP = code(6);
const CODE_FOREIGN = code(7);
const CODE_RACE = code(8);
const CODE_FORBIDDEN_DRIVER = code(9);
const CODE_PLATE = code(10);
const CODE_GLOBAL = code(11);
const CODE_WRONG = code(99);

type LoginBody = { token: string; user: { id: string; role: string } };
type VehicleBody = {
  id: string;
  plateNumber: string;
  brand: string;
  notes: string;
  initialKm: number;
  driverId: string | null;
};

let tokenA = '';
let tokenB = '';
let tokenAdmin = '';
let adminId = '';

const login = async (username: string, password: string) => {
  const res = await app.handle(
    new Request('http://localhost/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    }),
  );
  expect(res.status).toBe(200);
  return (await res.json()) as LoginBody;
};

const json = (method: string, path: string, token: string, payload?: unknown) =>
  app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    }),
  );

const validate = (token: string, payload: unknown) =>
  json('POST', '/profile-codes/validate', token, payload);

const patch = (token: string, payload: unknown) =>
  json('PATCH', `/vehicles/${VEHICLE_A}`, token, payload);

const codeRow = async (value: string) => {
  const [row] = await db
    .select()
    .from(profileEditCodes)
    .where(eq(profileEditCodes.code, value));
  return row;
};

const vehicleRow = async () => {
  const [row] = await db.select().from(vehicles).where(eq(vehicles.id, VEHICLE_A));
  return row;
};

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
  ]);
  await db.insert(vehicles).values([
    {
      id: VEHICLE_A,
      plateNumber: PLATE_A,
      brand: 'Daihatsu',
      year: 2021,
      chassisNumber: `CHASSIS-PA-${RUN}`,
      vehicleType: 'MPV',
      transmission: 'manual',
      notes: 'fixture A',
      initialKm: 10000,
      driverId: DRIVER_A,
      active: true,
    },
    {
      id: VEHICLE_B,
      plateNumber: PLATE_B,
      brand: 'Suzuki',
      year: 2018,
      chassisNumber: `CHASSIS-PB-${RUN}`,
      vehicleType: 'LCGC',
      transmission: 'matic',
      notes: 'fixture B',
      initialKm: 5000,
      driverId: DRIVER_B,
      active: true,
    },
  ]);

  tokenA = (await login(PHONE_A, PASSWORD)).token;
  tokenB = (await login(PHONE_B, PASSWORD)).token;
  const admin = await login(SUPERADMIN_USERNAME, SUPERADMIN_PASSWORD);
  tokenAdmin = admin.token;
  adminId = admin.user.id;

  const in15m = () => new Date(Date.now() + 15 * 60_000);
  await db.insert(profileEditCodes).values([
    { id: randomUUID(), vehicleId: VEHICLE_A, code: CODE_VALIDATE, issuedBy: adminId, expiresAt: in15m() },
    { id: randomUUID(), vehicleId: VEHICLE_A, code: CODE_EDIT, issuedBy: adminId, expiresAt: in15m() },
    {
      id: randomUUID(),
      vehicleId: VEHICLE_A,
      code: CODE_EXPIRED,
      issuedBy: adminId,
      expiresAt: new Date(Date.now() - 60_000),
    },
    { id: randomUUID(), vehicleId: VEHICLE_B, code: CODE_MISMATCH, issuedBy: adminId, expiresAt: in15m() },
    { id: randomUUID(), vehicleId: VEHICLE_A, code: CODE_FORBIDDEN_KM, issuedBy: adminId, expiresAt: in15m() },
    { id: randomUUID(), vehicleId: VEHICLE_A, code: CODE_NOOP, issuedBy: adminId, expiresAt: in15m() },
    { id: randomUUID(), vehicleId: VEHICLE_A, code: CODE_FOREIGN, issuedBy: adminId, expiresAt: in15m() },
    { id: randomUUID(), vehicleId: VEHICLE_A, code: CODE_RACE, issuedBy: adminId, expiresAt: in15m() },
    { id: randomUUID(), vehicleId: VEHICLE_A, code: CODE_FORBIDDEN_DRIVER, issuedBy: adminId, expiresAt: in15m() },
    { id: randomUUID(), vehicleId: VEHICLE_A, code: CODE_PLATE, issuedBy: adminId, expiresAt: in15m() },
    // Kode global: vehicle_id NULL berlaku untuk semua kendaraan.
    { id: randomUUID(), vehicleId: null, code: CODE_GLOBAL, issuedBy: adminId, expiresAt: in15m() },
  ]);
});

afterAll(async () => {
  // FK: kode dan audit lebih dulu, lalu kendaraan, terakhir user.
  await db
    .delete(profileEditCodes)
    .where(
      or(
        inArray(profileEditCodes.vehicleId, [VEHICLE_A, VEHICLE_B]),
        eq(profileEditCodes.code, CODE_GLOBAL),
      ),
    );
  await db.delete(auditLogs).where(inArray(auditLogs.entityId, [VEHICLE_A, VEHICLE_B]));
  await db.delete(vehicles).where(inArray(vehicles.id, [VEHICLE_A, VEHICLE_B]));
  await db.delete(users).where(inArray(users.id, [DRIVER_A, DRIVER_B]));
});

describe('POST /profile-codes/validate', () => {
  test('(a) kode benar → {ok:true} dan used_at tetap NULL', async () => {
    const res = await validate(tokenA, { code: CODE_VALIDATE, vehicleId: VEHICLE_A });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect((await codeRow(CODE_VALIDATE)).usedAt).toBeNull();
  });

  test('(b) kode salah / kedaluwarsa / vehicle mismatch → 422 CODE_INVALID yang sama', async () => {
    const payloads = [
      { code: CODE_WRONG, vehicleId: VEHICLE_A },
      { code: CODE_EXPIRED, vehicleId: VEHICLE_A },
      { code: CODE_MISMATCH, vehicleId: VEHICLE_A },
    ];
    for (const payload of payloads) {
      const res = await validate(tokenA, payload);
      expect(res.status).toBe(422);
      expect(await res.json()).toEqual({ code: 'CODE_INVALID' });
    }
  });
});

describe('PATCH /vehicles/:id', () => {
  test('(c) driver + kode valid → 200, brand berubah, kode terkonsumsi, audit tercatat', async () => {
    const res = await patch(tokenA, { code: CODE_EDIT, brand: 'Toyota' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as VehicleBody;
    expect(body.id).toBe(VEHICLE_A);
    expect(body.brand).toBe('Toyota');
    // Field yang tidak dikirim tidak berubah.
    expect(body.plateNumber).toBe(PLATE_A);

    expect((await codeRow(CODE_EDIT)).usedAt).not.toBeNull();

    const [audit] = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityId, VEHICLE_A), eq(auditLogs.actorId, DRIVER_A)));
    expect(audit).toMatchObject({ entity: 'vehicle', action: 'update', actorRole: 'driver' });
    expect(audit.changes).toEqual({ brand: { before: 'Daihatsu', after: 'Toyota' } });
  });

  test('(d) PATCH ulang dengan kode yang sudah dipakai → 422 CODE_INVALID', async () => {
    const res = await patch(tokenA, { code: CODE_EDIT, brand: 'Honda' });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ code: 'CODE_INVALID' });
    expect((await vehicleRow()).brand).toBe('Toyota');
  });

  test('(e) driver PATCH tanpa field code → 422 CODE_INVALID', async () => {
    const res = await patch(tokenA, { brand: 'Honda' });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ code: 'CODE_INVALID' });
    expect((await vehicleRow()).brand).toBe('Toyota');
  });

  test('(f) driver PATCH initialKm / driverId → 422 FIELD_FORBIDDEN, kode tidak terkonsumsi', async () => {
    const km = await patch(tokenA, { code: CODE_FORBIDDEN_KM, initialKm: 1 });
    expect(km.status).toBe(422);
    expect(await km.json()).toEqual({ code: 'FIELD_FORBIDDEN' });
    expect((await codeRow(CODE_FORBIDDEN_KM)).usedAt).toBeNull();

    const driver = await patch(tokenA, { code: CODE_FORBIDDEN_DRIVER, driverId: DRIVER_B });
    expect(driver.status).toBe(422);
    expect(await driver.json()).toEqual({ code: 'FIELD_FORBIDDEN' });
    expect((await codeRow(CODE_FORBIDDEN_DRIVER)).usedAt).toBeNull();

    expect((await vehicleRow()).initialKm).toBe(10000);
    expect((await vehicleRow()).driverId).toBe(DRIVER_A);
  });

  test('(g) superadmin PATCH tanpa code → 200 + audit row actor superadmin', async () => {
    const res = await patch(tokenAdmin, { notes: 'catatan admin', initialKm: 20000 });
    expect(res.status).toBe(200);
    const body = (await res.json()) as VehicleBody;
    expect(body.notes).toBe('catatan admin');
    expect(body.initialKm).toBe(20000);

    const [audit] = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityId, VEHICLE_A), eq(auditLogs.actorId, adminId)));
    expect(audit.actorRole).toBe('superadmin');
    expect(audit.action).toBe('update');
    expect(audit.changes).toEqual({
      notes: { before: 'fixture A', after: 'catatan admin' },
      initialKm: { before: 10000, after: 20000 },
    });
  });

  test('(h) superadmin PATCH driverId ke driver yang sudah punya kendaraan lain → 422 DRIVER_TAKEN', async () => {
    const res = await patch(tokenAdmin, { driverId: DRIVER_B });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ code: 'DRIVER_TAKEN' });
    expect((await vehicleRow()).driverId).toBe(DRIVER_A);
  });

  test('(i) driver lain: validate dan PATCH kendaraan bukan miliknya → 403 FORBIDDEN', async () => {
    const v = await validate(tokenB, { code: CODE_FOREIGN, vehicleId: VEHICLE_A });
    expect(v.status).toBe(403);
    expect(await v.json()).toEqual({ code: 'FORBIDDEN' });

    const p = await patch(tokenB, { code: CODE_FOREIGN, brand: 'Honda' });
    expect(p.status).toBe(403);
    expect(await p.json()).toEqual({ code: 'FORBIDDEN' });
    expect((await vehicleRow()).brand).toBe('Toyota');
    expect((await codeRow(CODE_FOREIGN)).usedAt).toBeNull();
  });

  test('(j) kode valid tanpa field yang berubah → 200 tanpa audit row', async () => {
    const before = (await db.select().from(auditLogs).where(eq(auditLogs.entityId, VEHICLE_A))).length;
    const res = await patch(tokenA, { code: CODE_NOOP });
    expect(res.status).toBe(200);
    const body = (await res.json()) as VehicleBody;
    expect(body.id).toBe(VEHICLE_A);
    const after = (await db.select().from(auditLogs).where(eq(auditLogs.entityId, VEHICLE_A))).length;
    expect(after).toBe(before);
    // Tidak ada perubahan nyata: kode tidak boleh hangus.
    expect((await codeRow(CODE_NOOP)).usedAt).toBeNull();
  });

  test('(k) dua PATCH paralel dengan kode sama → hanya satu sukses, satu audit row baru', async () => {
    const before = (await db.select().from(auditLogs).where(eq(auditLogs.entityId, VEHICLE_A))).length;
    const payload = { code: CODE_RACE, vehicleType: 'SUV' };
    const [first, second] = await Promise.all([patch(tokenA, payload), patch(tokenA, payload)]);
    expect([first.status, second.status].sort()).toEqual([200, 422]);
    expect((await codeRow(CODE_RACE)).usedAt).not.toBeNull();
    const rows = await db.select().from(auditLogs).where(eq(auditLogs.entityId, VEHICLE_A));
    expect(rows.length).toBe(before + 1);
    expect((await vehicleRow()).vehicleType).toBe('SUV');
  });

  test('(l) konflik driverId asli (bukan pre-check) → 422 DRIVER_TAKEN', async () => {
    const DRIVER_C = randomUUID();
    const conn = await mysql.createConnection(DATABASE_URL);
    try {
      await db.insert(users).values({
        id: DRIVER_C,
        role: 'driver',
        name: 'Driver C',
        username: `+6287999${RUN}`,
        passwordHash: 'x',
        active: true,
      });

      // Baris konflik belum di-commit: pre-check rute tidak melihatnya, jadi
      // UPDATE rute menabrak unique index dan menunggu kunci baris ini.
      await conn.beginTransaction();
      await conn.execute('UPDATE vehicles SET driver_id = ? WHERE id = ?', [DRIVER_C, VEHICLE_B]);

      const pending = patch(tokenAdmin, { driverId: DRIVER_C });

      // Beri waktu request mencapai UPDATE: polling yang terus-menerus bisa
      // membuat event loop Bun kelaparan (catatan sama di task-6 report).
      await new Promise((resolvePromise) => setTimeout(resolvePromise, 500));

      const deadline = Date.now() + 5000;
      let waiting = false;
      while (!waiting && Date.now() < deadline) {
        const [rows] = await conn.query('SELECT trx_state FROM information_schema.innodb_trx');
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
      expect(await res.json()).toEqual({ code: 'DRIVER_TAKEN' });
    } finally {
      await conn.rollback().catch(() => {});
      await conn.end();
      await db.update(vehicles).set({ driverId: DRIVER_A }).where(eq(vehicles.id, VEHICLE_A));
      await db.update(vehicles).set({ driverId: DRIVER_B }).where(eq(vehicles.id, VEHICLE_B));
      await db.delete(users).where(eq(users.id, DRIVER_C));
    }
  }, 15000);

  test('(m) driver PATCH plate duplikat → 422 PLATE_TAKEN, kode tidak terkonsumsi', async () => {
    const res = await patch(tokenA, { code: CODE_PLATE, plateNumber: PLATE_B });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ code: 'PLATE_TAKEN' });
    expect((await codeRow(CODE_PLATE)).usedAt).toBeNull();
    expect((await vehicleRow()).plateNumber).toBe(PLATE_A);
  });

  test('(n) kode global (vehicle_id NULL) diterima PATCH', async () => {
    const res = await patch(tokenA, { code: CODE_GLOBAL, notes: 'dari kode global' });
    expect(res.status).toBe(200);
    expect(((await res.json()) as VehicleBody).notes).toBe('dari kode global');
    expect((await codeRow(CODE_GLOBAL)).usedAt).not.toBeNull();
  });
});
