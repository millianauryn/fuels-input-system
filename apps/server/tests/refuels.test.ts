// Uji endpoint pengisian: idempotensi by id, integritas KM awal, unggah foto per
// slot, dan baca yang dibatasi driver. Fixture: driver A + VA (initial_km 10000),
// driver B + VB (tanpa pengisian).
//
// Urutan blok uji mengikuti ketergantungan state: (k) last-refuel VA harus
// dijalankan saat (a) masih satu-satunya pengisian (km_end 10500), jadi sebelum
// (d) menambah pengisian kedua.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { hash } from 'bcryptjs';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../src/db';
import { auditLogs, refuels, users, vehicles } from '../src/db/schema';
import { app } from '../src/index';
import { readUploadObject } from '../src/upload';

const SUPERADMIN_USERNAME = process.env.SUPERADMIN_USERNAME ?? '';
const SUPERADMIN_PASSWORD = process.env.SUPERADMIN_PASSWORD ?? '';
const PASSWORD = 'fixture-refuel-password';

// Sufiks acak per run supaya dua `bun test` paralel tidak berebut fixture.
const RUN = randomUUID().slice(0, 8);
const DRIVER_A = randomUUID();
const PHONE_A = `+6284444${RUN}`;
const VEHICLE_A = randomUUID();
const PLATE_A = `B 4444 ${RUN}`;
const DRIVER_B = randomUUID();
const PHONE_B = `+6285555${RUN}`;
const VEHICLE_B = randomUUID();
const PLATE_B = `B 5555 ${RUN}`;
const DRIVER_C = randomUUID();
const PHONE_C = `+6289999${RUN}`;
const VEHICLE_C = randomUUID();
const PLATE_C = `B 9999 ${RUN}`;

const REFUEL_1 = randomUUID();
const REFUEL_2 = randomUUID();

const BASE_TIME = Date.now();
const at = (minutes: number) => new Date(BASE_TIME + minutes * 60_000).toISOString();

// Folder uploads/ di root repo (di-gitignore).
const UPLOADS = resolve(import.meta.dir, '../../../uploads');

type Body = {
  id: string;
  vehicleId: string;
  kmStart: number;
  kmEnd: number;
  liters: number;
  cost: number;
  refuelAt: string;
};

const body = (over: Partial<Body> = {}): Body => ({
  id: REFUEL_1,
  vehicleId: VEHICLE_A,
  kmStart: 10000,
  kmEnd: 10500,
  liters: 40,
  cost: 800000,
  refuelAt: at(0),
  ...over,
});

let tokenA = '';
let tokenB = '';
let tokenC = '';
let tokenAdmin = '';
// Body balasan (a), dipakai ulang oleh (b) untuk membuktikan balasan identik.
let firstBody: unknown;

const login = async (username: string, password: string) => {
  const res = await app.handle(
    new Request('http://localhost/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    }),
  );
  expect(res.status).toBe(200);
  return (await res.json()) as { token: string };
};

const post = (path: string, token: string, payload: unknown) =>
  app.handle(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    }),
  );

const get = (path: string, token: string) =>
  app.handle(new Request(`http://localhost${path}`, { headers: { authorization: `Bearer ${token}` } }));

const upload = (id: string, slot: string, token: string, file: File) => {
  const form = new FormData();
  form.append('file', file);
  return app.handle(
    new Request(`http://localhost/refuels/${id}/photos/${slot}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: form,
    }),
  );
};

const jpeg = (bytes = 4) => {
  const data = new Uint8Array(Math.max(bytes, 4)).fill(0xff);
  // Header JPEG valid: verifikasi magic bytes server lolos.
  data.set([0xff, 0xd8, 0xff, 0xe0]);
  return new File([data], 'foto.jpg', { type: 'image/jpeg' });
};

const rowsById = async (id: string) => db.select().from(refuels).where(eq(refuels.id, id));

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
  ]);
  await db.insert(vehicles).values([
    {
      id: VEHICLE_A,
      plateNumber: PLATE_A,
      brand: 'Toyota',
      year: 2020,
      chassisNumber: `CHASSIS-A-${RUN}`,
      vehicleType: 'MPV',
      transmission: 'matic',
      notes: 'fixture A',
      initialKm: 10000,
      driverId: DRIVER_A,
      active: true,
    },
    {
      id: VEHICLE_B,
      plateNumber: PLATE_B,
      brand: 'Daihatsu',
      year: 2019,
      chassisNumber: `CHASSIS-B-${RUN}`,
      vehicleType: 'LCGC',
      transmission: 'manual',
      notes: 'fixture B',
      initialKm: 5000,
      driverId: DRIVER_B,
      active: true,
    },
    {
      id: VEHICLE_C,
      plateNumber: PLATE_C,
      brand: 'Honda',
      year: 2018,
      chassisNumber: `CHASSIS-C-${RUN}`,
      vehicleType: 'SUV',
      transmission: 'matic',
      notes: 'fixture C',
      initialKm: 0,
      driverId: DRIVER_C,
      active: true,
    },
  ]);
  tokenA = (await login(PHONE_A, PASSWORD)).token;
  tokenB = (await login(PHONE_B, PASSWORD)).token;
  tokenC = (await login(PHONE_C, PASSWORD)).token;
  tokenAdmin = (await login(SUPERADMIN_USERNAME, SUPERADMIN_PASSWORD)).token;
});

afterAll(async () => {
  // Audit foto (timpa) punya FK ke users sebagai aktor; hapus lebih dulu.
  await db.delete(auditLogs).where(inArray(auditLogs.actorId, [DRIVER_A, DRIVER_B, DRIVER_C]));
  // refuels punya FK ke vehicles dan users, jadi dihapus lebih dulu.
  await db.delete(refuels).where(inArray(refuels.vehicleId, [VEHICLE_A, VEHICLE_B, VEHICLE_C]));
  await db.delete(vehicles).where(inArray(vehicles.id, [VEHICLE_A, VEHICLE_B, VEHICLE_C]));
  await db.delete(users).where(inArray(users.id, [DRIVER_A, DRIVER_B, DRIVER_C]));
  for (const id of [REFUEL_1, REFUEL_2]) {
    await rm(resolve(UPLOADS, 'refuels', id), { recursive: true, force: true });
  }
});

describe('POST /refuels — pembuatan', () => {
  test('(a) pengisian pertama dengan kmStart == initial_km → 201', async () => {
    const res = await post('/refuels', tokenA, body());
    expect(res.status).toBe(201);
    firstBody = await res.json();
    expect(firstBody).toMatchObject({
      id: REFUEL_1,
      vehicleId: VEHICLE_A,
      driverId: DRIVER_A,
      kmStart: 10000,
      kmEnd: 10500,
      status: 'normal',
      photoStart: null,
      photoEnd: null,
      photoReceipt: null,
    });
    expect(Number((firstBody as Body).liters)).toBe(40);
    expect(Number((firstBody as Body).cost)).toBe(800000);
    expect((await rowsById(REFUEL_1)).length).toBe(1);
  });

  test('(b) POST ulang body sama (id sama) → 200, tetap satu baris', async () => {
    const res = await post('/refuels', tokenA, body());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(firstBody);
    expect((await rowsById(REFUEL_1)).length).toBe(1);
  });

  test('(c) kmEnd <= kmStart → 422 KM_END_INVALID, tanpa baris baru', async () => {
    const id = randomUUID();
    const res = await post('/refuels', tokenA, body({ id, kmStart: 10500, kmEnd: 10500 }));
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ code: 'KM_END_INVALID' });
    expect((await rowsById(id)).length).toBe(0);
  });

  test('(q) kendaraan nonaktif milik sendiri → 403 FORBIDDEN', async () => {
    await db.update(vehicles).set({ active: false }).where(eq(vehicles.id, VEHICLE_C));
    try {
      const id = randomUUID();
      const res = await post(
        '/refuels',
        tokenC,
        body({ id, vehicleId: VEHICLE_C, kmStart: 0, kmEnd: 100, refuelAt: at(5) }),
      );
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ code: 'FORBIDDEN' });
      expect((await rowsById(id)).length).toBe(0);
    } finally {
      await db.update(vehicles).set({ active: true }).where(eq(vehicles.id, VEHICLE_C));
    }
  });

  test('(r) initial_km 0: pengisian pertama km_start 0 → 201', async () => {
    const id = randomUUID();
    const res = await post(
      '/refuels',
      tokenC,
      body({ id, vehicleId: VEHICLE_C, kmStart: 0, kmEnd: 100, refuelAt: at(6) }),
    );
    expect(res.status).toBe(201);
    expect((await rowsById(id)).length).toBe(1);
  });

  test('(s2) refuelAt lebih dari 24 jam di masa depan → 422 VALIDATION_ERROR', async () => {
    const id = randomUUID();
    const res = await post(
      '/refuels',
      tokenC,
      body({ id, vehicleId: VEHICLE_C, kmStart: 100, kmEnd: 200, refuelAt: at(60 * 24 * 2) }),
    );
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ code: 'VALIDATION_ERROR' });
    expect((await rowsById(id)).length).toBe(0);
  });
});

describe('GET /vehicles/:id/last-refuel', () => {
  test('(k) km_end pengisian terakhir; null bila belum ada pengisian', async () => {
    const mine = await get(`/vehicles/${VEHICLE_A}/last-refuel`, tokenA);
    expect(mine.status).toBe(200);
    expect(await mine.json()).toEqual({ kmEnd: 10500 });

    const empty = await get(`/vehicles/${VEHICLE_B}/last-refuel`, tokenB);
    expect(empty.status).toBe(200);
    expect(await empty.json()).toEqual({ kmEnd: null });

    const foreign = await get(`/vehicles/${VEHICLE_B}/last-refuel`, tokenA);
    expect(foreign.status).toBe(403);
    expect(await foreign.json()).toEqual({ code: 'FORBIDDEN' });
  });

  test('(k2) pengisian terarsip tidak dihitung sebagai last-refuel', async () => {
    await db.insert(refuels).values({
      id: randomUUID(),
      vehicleId: VEHICLE_B,
      driverId: DRIVER_B,
      kmStart: 5000,
      kmEnd: 777777,
      liters: '10.00',
      cost: '100000',
      refuelAt: new Date(),
      archivedAt: new Date(),
    });
    const res = await get(`/vehicles/${VEHICLE_B}/last-refuel`, tokenB);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ kmEnd: null });
  });
});

describe('POST /refuels — KM awal manual', () => {
  test('(d) kmStart berbeda dari km_end sebelumnya tetap diterima', async () => {
    const manual = await post(
      '/refuels',
      tokenA,
      body({ id: REFUEL_2, kmStart: 10400, kmEnd: 10900, refuelAt: at(1) }),
    );
    expect(manual.status).toBe(201);
    const row = (await manual.json()) as { kmStart: number; kmEnd: number };
    expect(row.kmStart).toBe(10400);
    expect(row.kmEnd).toBe(10900);
    expect((await rowsById(REFUEL_2)).length).toBe(1);
  });
});

describe('POST /refuels — otorisasi dan body', () => {
  test('(e) driver B mengisi kendaraan driver A → 403', async () => {
    const id = randomUUID();
    const res = await post(
      '/refuels',
      tokenB,
      body({ id, kmStart: 11000, kmEnd: 11500, refuelAt: at(2) }),
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ code: 'FORBIDDEN' });
    expect((await rowsById(id)).length).toBe(0);
  });

  test('(f) superadmin mengisi → 403', async () => {
    const id = randomUUID();
    const res = await post(
      '/refuels',
      tokenAdmin,
      body({ id, kmStart: 11000, kmEnd: 11500, refuelAt: at(2) }),
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ code: 'FORBIDDEN' });
    expect((await rowsById(id)).length).toBe(0);
  });

  test('(l) body tidak valid (liters negatif) → 422 VALIDATION_ERROR', async () => {
    const id = randomUUID();
    const res = await post('/refuels', tokenA, body({ id, liters: -5 }));
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ code: 'VALIDATION_ERROR' });
    expect((await rowsById(id)).length).toBe(0);
  });
});

describe('POST /refuels/:id/photos/:slot', () => {
  test('(g) unggah slot receipt → 200, file di disk, kolom terisi', async () => {
    const res = await upload(REFUEL_1, 'receipt', tokenA, jpeg());
    expect(res.status).toBe(200);
    // File bisa tersimpan di disk atau di object storage (SeaweedFS) tergantung env.
    expect(
      existsSync(resolve(UPLOADS, 'refuels', REFUEL_1, 'receipt.jpg')) ||
        (await readUploadObject(`refuels/${REFUEL_1}/receipt.jpg`)) !== null,
    ).toBe(true);
    const [row] = await rowsById(REFUEL_1);
    expect(row.photoReceipt).toBe(`refuels/${REFUEL_1}/receipt.jpg`);
  });

  test('(h) unggah ulang slot yang sama → 200 tanpa error', async () => {
    const res = await upload(REFUEL_1, 'receipt', tokenA, jpeg(8));
    expect(res.status).toBe(200);
    const [row] = await rowsById(REFUEL_1);
    expect(row.photoReceipt).toBe(`refuels/${REFUEL_1}/receipt.jpg`);
  });

  test('(i) slot tidak dikenal → 422', async () => {
    const res = await upload(REFUEL_1, 'zzz', tokenA, jpeg());
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ code: 'VALIDATION_ERROR' });
  });

  test('(m) foto lebih dari 5 MB → 413 FILE_TOO_LARGE, tidak ditulis', async () => {
    const res = await upload(REFUEL_1, 'start', tokenA, jpeg(5 * 1024 * 1024 + 1));
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ code: 'FILE_TOO_LARGE' });
    expect(existsSync(resolve(UPLOADS, 'refuels', REFUEL_1, 'start.jpg'))).toBe(false);
    const [row] = await rowsById(REFUEL_1);
    expect(row.photoStart).toBeNull();
  });

  test('(n) content-type bukan jpeg/png → 422, tidak ditulis', async () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'catatan.txt', { type: 'text/plain' });
    const res = await upload(REFUEL_1, 'end', tokenA, file);
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ code: 'VALIDATION_ERROR' });
    expect(existsSync(resolve(UPLOADS, 'refuels', REFUEL_1, 'end.jpg'))).toBe(false);
  });

  test('(n2) MIME jpeg dipalsukan tapi isi bukan gambar → 422, tidak ditulis', async () => {
    const file = new File([new TextEncoder().encode('bukan gambar')], 'palsu.jpg', {
      type: 'image/jpeg',
    });
    const res = await upload(REFUEL_1, 'end', tokenA, file);
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ code: 'VALIDATION_ERROR' });
    expect(existsSync(resolve(UPLOADS, 'refuels', REFUEL_1, 'end.jpg'))).toBe(false);
  });

  test('(s) id refuel tidak ada → 404 NOT_FOUND', async () => {
    const res = await upload(randomUUID(), 'start', tokenA, jpeg());
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ code: 'NOT_FOUND' });
  });

  test('(t) record milik driver lain → 403 FORBIDDEN', async () => {
    const res = await upload(REFUEL_1, 'end', tokenB, jpeg());
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ code: 'FORBIDDEN' });
    expect(existsSync(resolve(UPLOADS, 'refuels', REFUEL_1, 'end.jpg'))).toBe(false);
  });

  test('(u) unggah foto ke record terarsip → 403 FORBIDDEN', async () => {
    const archivedId = randomUUID();
    await db.insert(refuels).values({
      id: archivedId,
      vehicleId: VEHICLE_A,
      driverId: DRIVER_A,
      kmStart: 10000,
      kmEnd: 10100,
      liters: '5.00',
      cost: '50000',
      refuelAt: new Date(),
      archivedAt: new Date(),
    });
    const res = await upload(archivedId, 'start', tokenA, jpeg());
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ code: 'FORBIDDEN' });
  });

  test('(v) menimpa foto yang sudah ada → audit update oleh driver tercatat', async () => {
    const countBefore = (
      await db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.entityId, REFUEL_1))
    ).filter((r) => r.actorId === DRIVER_A && r.action === 'update').length;

    const res = await upload(REFUEL_1, 'receipt', tokenA, jpeg(10));
    expect(res.status).toBe(200);

    const rows = (
      await db.select().from(auditLogs).where(eq(auditLogs.entityId, REFUEL_1))
    ).filter((r) => r.actorId === DRIVER_A && r.action === 'update');
    expect(rows.length).toBe(countBefore + 1);
    expect(rows[rows.length - 1]?.changes).toEqual({
      photoReceipt: {
        before: `refuels/${REFUEL_1}/receipt.jpg`,
        after: `refuels/${REFUEL_1}/receipt.jpg`,
      },
    });
  });
});

describe('GET /refuels', () => {
  test('(j) driver hanya melihat miliknya; vehicleId milik driver lain → kosong', async () => {
    const res = await get('/refuels', tokenA);
    expect(res.status).toBe(200);
    const rows = (await res.json()) as Array<Body & { driverId: string; photoReceipt: string | null }>;
    expect(rows.length).toBe(2);
    expect(rows.every((r) => r.vehicleId === VEHICLE_A && r.driverId === DRIVER_A)).toBe(true);
    // refuel_at desc: pengisian kedua lebih baru.
    expect(rows.map((r) => r.id)).toEqual([REFUEL_2, REFUEL_1]);
    expect(rows[1].photoReceipt).toBe(`refuels/${REFUEL_1}/receipt.jpg`);

    const other = await get(`/refuels?vehicleId=${VEHICLE_B}`, tokenA);
    expect(other.status).toBe(200);
    expect(await other.json()).toEqual([]);
  });

  test('(o) filter from/to pada refuel_at; tanggal tidak valid → 422', async () => {
    const filtered = await get(`/refuels?from=${encodeURIComponent(at(1))}`, tokenA);
    expect(filtered.status).toBe(200);
    const rows = (await filtered.json()) as Array<{ id: string }>;
    expect(rows.map((r) => r.id)).toEqual([REFUEL_2]);

    const toOnly = await get(`/refuels?to=${encodeURIComponent(at(0))}`, tokenA);
    expect(toOnly.status).toBe(200);
    expect(((await toOnly.json()) as Array<{ id: string }>).map((r) => r.id)).toEqual([REFUEL_1]);

    const invalid = await get('/refuels?from=bukan-tanggal', tokenA);
    expect(invalid.status).toBe(422);
    expect(await invalid.json()).toEqual({ code: 'VALIDATION_ERROR' });
  });
});

describe('POST /refuels — retry bersamaan', () => {
  test('(p) dua POST identik paralel → satu baris, 201 lalu 200', async () => {
    const id = randomUUID();
    const payload = body({ id, kmStart: 11000, kmEnd: 11500, refuelAt: at(3) });
    const [first, second] = await Promise.all([
      post('/refuels', tokenA, payload),
      post('/refuels', tokenA, payload),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 201]);
    expect((await rowsById(id)).length).toBe(1);
  });
});
