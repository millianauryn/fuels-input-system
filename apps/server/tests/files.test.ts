// Uji konfigurasi publik dan penyajian file (uploads/APK).
// Fixture memakai sufiks acak per run; cleanup menghapus file yang dibuat dan
// mengembalikan app_config seperti semula.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { hash } from 'bcryptjs';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../src/db';
import { appConfig, refuels, users, vehicles } from '../src/db/schema';
import { app } from '../src/index';

const PASSWORD = 'fixture-files-password';
const RUN = randomUUID().slice(0, 8);
const DRIVER = randomUUID();
const PHONE = `+6286666${RUN}`;
const DRIVER_B = randomUUID();
const PHONE_B = `+6286667${RUN}`;
const VEHICLE = randomUUID();
const PLATE = `B 6666 ${RUN}`;
const SUPERADMIN_USERNAME = process.env.SUPERADMIN_USERNAME ?? '';
const SUPERADMIN_PASSWORD = process.env.SUPERADMIN_PASSWORD ?? '';

// Folder uploads/ di root repo (di-gitignore).
const UPLOADS = resolve(import.meta.dir, '../../../uploads');
const REFUEL_ID = randomUUID();
const RECEIPT = resolve(UPLOADS, 'refuels', REFUEL_ID, 'receipt.jpg');
const APK_NAME = `foo-${RUN}.apk`;
const APK = resolve(UPLOADS, 'apk', APK_NAME);
const APK_OTHER = resolve(UPLOADS, 'apk', `foo-${RUN}.jpg`);
// File "rahasia" di luar uploads/: tidak boleh tersaji lewat traversal apa pun.
const OUTSIDE_DIR = resolve(import.meta.dir, `.tmp-${RUN}`);
const OUTSIDE = resolve(OUTSIDE_DIR, 'secret.txt');

const RECEIPT_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const APK_BYTES = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);


let token = '';
let tokenB = '';
let tokenAdmin = '';
let originalConfig: { minNativeVersion: number; latestNativeVersion: number; apkUrl: string };

const get = (path: string, headers: Record<string, string> = {}) =>
  app.handle(new Request(`http://localhost${path}`, { headers }));

const json = async (res: Response) => (await res.json()) as unknown;

beforeAll(async () => {
  await db.insert(users).values([
    {
      id: DRIVER,
      role: 'driver',
      name: 'Files Driver',
      username: PHONE,
      passwordHash: await hash(PASSWORD, 10),
      active: true,
    },
    {
      id: DRIVER_B,
      role: 'driver',
      name: 'Files Driver B',
      username: PHONE_B,
      passwordHash: await hash(PASSWORD, 10),
      active: true,
    },
  ]);
  await db.insert(vehicles).values({
    id: VEHICLE,
    plateNumber: PLATE,
    brand: 'Toyota',
    year: 2020,
    chassisNumber: `CHASSIS-FILES-${RUN}`,
    vehicleType: 'MPV',
    transmission: 'matic',
    notes: 'fixture files',
    initialKm: 0,
    driverId: DRIVER,
    active: true,
  });
  // Pengisian pemilik file; sengaja bulan lalu supaya tidak menggeser KPI
  // bulan berjalan yang di-assert persis oleh admin.test.ts.
  await db.insert(refuels).values({
    id: REFUEL_ID,
    vehicleId: VEHICLE,
    driverId: DRIVER,
    kmStart: 0,
    kmEnd: 10,
    liters: '1.00',
    cost: '10000',
    refuelAt: new Date(Date.now() - 40 * 86_400_000),
  });

  const login = async (username: string, password: string) => {
    const res = await app.handle(
      new Request('http://localhost/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username, password }),
      }),
    );
    expect(res.status).toBe(200);
    return ((await res.json()) as { token: string }).token;
  };
  token = await login(PHONE, PASSWORD);
  tokenB = await login(PHONE_B, PASSWORD);
  tokenAdmin = await login(SUPERADMIN_USERNAME, SUPERADMIN_PASSWORD);

  await mkdir(resolve(UPLOADS, 'refuels', REFUEL_ID), { recursive: true });
  await writeFile(RECEIPT, RECEIPT_BYTES);
  await mkdir(resolve(UPLOADS, 'apk'), { recursive: true });
  await writeFile(APK, APK_BYTES);
  await writeFile(APK_OTHER, APK_BYTES);
  await mkdir(OUTSIDE_DIR, { recursive: true });
  await writeFile(OUTSIDE, 'rahasia');

  const [config] = await db.select().from(appConfig).where(eq(appConfig.id, '1'));
  originalConfig = {
    minNativeVersion: config.minNativeVersion,
    latestNativeVersion: config.latestNativeVersion,
    apkUrl: config.apkUrl,
  };
});

afterAll(async () => {
  await db.update(appConfig).set(originalConfig).where(eq(appConfig.id, '1'));
  // FK: refuels → vehicles → users.
  await db.delete(refuels).where(eq(refuels.id, REFUEL_ID));
  await db.delete(vehicles).where(eq(vehicles.id, VEHICLE));
  await db.delete(users).where(inArray(users.id, [DRIVER, DRIVER_B]));
  await rm(resolve(UPLOADS, 'refuels', REFUEL_ID), { recursive: true, force: true });
  await rm(APK, { force: true });
  await rm(APK_OTHER, { force: true });
  await rm(OUTSIDE_DIR, { recursive: true, force: true });
});

describe('GET /config', () => {
  test('(a) tanpa token → 200 isi app_config; update baris ikut; restore', async () => {
    const known = { minNativeVersion: 1, latestNativeVersion: 1, apkUrl: '' };
    await db.update(appConfig).set(known).where(eq(appConfig.id, '1'));
    try {
      const res = await get('/config');
      expect(res.status).toBe(200);
      expect(await json(res)).toEqual(known);

      const updated = {
        minNativeVersion: 3,
        latestNativeVersion: 4,
        apkUrl: '/public/apk/foo.apk',
      };
      await db.update(appConfig).set(updated).where(eq(appConfig.id, '1'));
      const res2 = await get('/config');
      expect(res2.status).toBe(200);
      expect(await json(res2)).toEqual(updated);
    } finally {
      await db.update(appConfig).set(originalConfig).where(eq(appConfig.id, '1'));
    }
  });
});

describe('GET /uploads', () => {
  const path = `/uploads/refuels/${REFUEL_ID}/receipt.jpg`;

  test('(b) tanpa token → 401 UNAUTHORIZED; token driver → 200 bytes', async () => {
    const noToken = await get(path);
    expect(noToken.status).toBe(401);
    expect(await json(noToken)).toEqual({ code: 'UNAUTHORIZED' });

    const res = await get(path, { authorization: `Bearer ${token}` });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type') ?? '').toContain('image/jpeg');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(RECEIPT_BYTES);
  });

  test('(b2) token sah tapi file hilang → 404 NOT_FOUND', async () => {
    const res = await get(`/uploads/refuels/${REFUEL_ID}/hilang.jpg`, {
      authorization: `Bearer ${token}`,
    });
    expect(res.status).toBe(404);
    expect(await json(res)).toEqual({ code: 'NOT_FOUND' });
  });
});

describe('path traversal', () => {
  // Target selalu file di luar uploads/ yang benar-benar ada.
  const variants = (prefix: string) => [
    `${prefix}/..%2Fapps%2Fserver%2Ftests%2F.tmp-${RUN}%2Fsecret.txt`,
    `${prefix}/%2e%2e%2fapps%2Fserver%2Ftests%2F.tmp-${RUN}%2Fsecret.txt`,
    `${prefix}/..%5Capps%5Cserver%5Ctests%5C.tmp-${RUN}%5Csecret.txt`,
    `${prefix}/....//apps/server/tests/.tmp-${RUN}/secret.txt`,
    `${prefix}/%2Fetc%2Fpasswd`,
    // Path absolut penuh ke file rahasia.
    `${prefix}/${encodeURIComponent(OUTSIDE)}`,
  ];

  const check = async (prefix: string, headers: Record<string, string>) => {
    for (const path of variants(prefix)) {
      const res = await get(path, headers);
      expect({ path, status: res.status }).toEqual({ path, status: 404 });
      expect(await res.text()).not.toContain('rahasia');
    }
  };

  test('(c1) /uploads menolak semua bentuk traversal', async () => {
    await check('/uploads', { authorization: `Bearer ${token}` });
  });

  test('(c3) /public/apk menolak traversal dan hanya melayani .apk', async () => {
    await check('/public/apk', {});

    const notApk = await get(`/public/apk/foo-${RUN}.jpg`);
    expect(notApk.status).toBe(404);
  });
});

describe('GET /public/apk', () => {
  test('(d) file .apk tanpa token → 200 APK bytes + content-type APK', async () => {
    const res = await get(`/public/apk/${APK_NAME}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type') ?? '').toContain(
      'application/vnd.android.package-archive',
    );
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(APK_BYTES);
  });
});

describe('GET /uploads — pembatasan peran', () => {
  const path = `/uploads/refuels/${REFUEL_ID}/receipt.jpg`;

  test('(f) driver hanya file miliknya; driver lain 404; superadmin 200', async () => {
    const own = await get(path, { authorization: `Bearer ${token}` });
    expect(own.status).toBe(200);

    const other = await get(path, { authorization: `Bearer ${tokenB}` });
    expect(other.status).toBe(404);
    expect(await json(other)).toEqual({ code: 'NOT_FOUND' });

    const admin = await get(path, { authorization: `Bearer ${tokenAdmin}` });
    expect(admin.status).toBe(200);
    expect(new Uint8Array(await admin.arrayBuffer())).toEqual(RECEIPT_BYTES);
  });

  test('(g) driver tidak bisa membaca apk/ lewat /uploads', async () => {
    const apk = await get(`/uploads/apk/${APK_NAME}`, { authorization: `Bearer ${token}` });
    expect(apk.status).toBe(404);
    expect(await json(apk)).toEqual({ code: 'NOT_FOUND' });
  });

  test('(h) id refuel tak dikenal → 404 walau file ada; path tanpa slot → 404', async () => {
    const unknownId = randomUUID();
    await mkdir(resolve(UPLOADS, 'refuels', unknownId), { recursive: true });
    await writeFile(resolve(UPLOADS, 'refuels', unknownId, 'receipt.jpg'), RECEIPT_BYTES);
    try {
      const unknown = await get(`/uploads/refuels/${unknownId}/receipt.jpg`, {
        authorization: `Bearer ${token}`,
      });
      expect(unknown.status).toBe(404);
    } finally {
      await rm(resolve(UPLOADS, 'refuels', unknownId), { recursive: true, force: true });
    }

    const noSlot = await get(`/uploads/refuels/${REFUEL_ID}`, {
      authorization: `Bearer ${token}`,
    });
    expect(noSlot.status).toBe(404);
  });
});
