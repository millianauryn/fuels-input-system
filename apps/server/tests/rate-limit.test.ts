// Production hardening: rate limiting + password policy. Rate limit in-memory per proses.
import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { hash } from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db } from '../src/db';
import { auditLogs, users } from '../src/db/schema';
import { app } from '../src/index';
import { hitRateLimit, resetRateLimit } from '../src/rateLimit';

const RUN = randomUUID().slice(0, 8);
const DRIVER_ID = randomUUID();
const DRIVER_PHONE = `+6289999${RUN}`;
const PASSWORD = 'rate-limit-password';

async function cleanup() {
  await db.delete(auditLogs).where(eq(auditLogs.entityId, DRIVER_ID));
  await db.delete(users).where(eq(users.id, DRIVER_ID));
}

afterAll(cleanup);

describe('rateLimit core', () => {
  beforeEach(() => resetRateLimit());

  test('mengizinkan N hit pertama, menolak hit N+1, mengisolasi key', () => {
    expect(hitRateLimit('a', 3, 60_000)).toBe(true);
    expect(hitRateLimit('a', 3, 60_000)).toBe(true);
    expect(hitRateLimit('a', 3, 60_000)).toBe(true);
    expect(hitRateLimit('a', 3, 60_000)).toBe(false);
    expect(hitRateLimit('b', 3, 60_000)).toBe(true);
  });

  test('resetRateLimit membuka kuota lagi', () => {
    expect(hitRateLimit('a', 1, 60_000)).toBe(true);
    expect(hitRateLimit('a', 1, 60_000)).toBe(false);
    resetRateLimit();
    expect(hitRateLimit('a', 1, 60_000)).toBe(true);
  });

  test('jendela kedaluwarsa membuka kuota', () => {
    expect(hitRateLimit('a', 1, 1)).toBe(true);
    expect(hitRateLimit('a', 1, 1)).toBe(false);
    Bun.sleepSync(2);
    expect(hitRateLimit('a', 1, 1)).toBe(true);
  });
});

describe('login rate limit', () => {
  beforeEach(async () => {
    resetRateLimit();
    await cleanup();
    await db.insert(users).values({
      id: DRIVER_ID,
      role: 'driver',
      name: `Rate ${RUN}`,
      username: DRIVER_PHONE,
      passwordHash: await hash(PASSWORD, 10),
      active: true,
    });
  });

  test('POST /auth/login → 429 RATE_LIMITED setelah batas percobaan per username', async () => {
    const login = () =>
      app.handle(
        new Request('http://localhost/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: DRIVER_PHONE, password: 'salah-password' }),
        }),
      );

    // Batas: 10 per 15 menit. Sebelum batas: 401, bukan 429.
    for (let i = 0; i < 10; i++) {
      const res = await login();
      expect(res.status).toBe(401);
    }
    const res = await login();
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ code: 'RATE_LIMITED' });
  });

  test('percobaan login benar memakai kuota, tetap login sebelum batas', async () => {
    const res = await app.handle(
      new Request('http://localhost/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: ` ${DRIVER_PHONE} `, password: PASSWORD }), // trim
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ user: { username: DRIVER_PHONE, role: 'driver' } });
  });
});

describe('profile-code rate limit', () => {
  beforeEach(async () => {
    resetRateLimit();
    await cleanup();
    await db.insert(users).values({
      id: DRIVER_ID,
      role: 'driver',
      name: `Rate ${RUN}`,
      username: DRIVER_PHONE,
      passwordHash: await hash(PASSWORD, 10),
      active: true,
    });
  });

  test('POST /profile-codes/validate → 429 RATE_LIMITED setelah batas per driver+kendaraan', async () => {
    const login = await app.handle(
      new Request('http://localhost/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: DRIVER_PHONE, password: PASSWORD }),
      }),
    );
    expect(login.status).toBe(200);
    const token = ((await login.json()) as { token: string }).token;
    const vehicleId = randomUUID();

    const attempt = () =>
      app.handle(
        new Request('http://localhost/profile-codes/validate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ code: '123456', vehicleId }),
        }),
      );

    // Batas: 5 per 15 menit per (driver + kendaraan). Sebelum batas: 403, bukan 429.
    for (let i = 0; i < 5; i++) {
      const res = await attempt();
      expect(res.status).toBe(403);
    }
    const res = await attempt();
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ code: 'RATE_LIMITED' });
  });
});

describe('admin password policy', () => {
  // superadmin token diambil dari login admin (seed env). Hanya jalan kalau env ada.
  const ADMIN_PHONE = process.env.SUPERADMIN_USERNAME ?? '';
  const ADMIN_PASSWORD = process.env.SUPERADMIN_PASSWORD ?? '';
  let token = '';
  let createdId = '';

  beforeEach(async () => {
    resetRateLimit();
    if (!token && ADMIN_PHONE && ADMIN_PASSWORD) {
      const res = await app.handle(
        new Request('http://localhost/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: ADMIN_PHONE, password: ADMIN_PASSWORD }),
        }),
      );
      if (res.status === 200) token = ((await res.json()) as { token: string }).token;
    }
  });

  afterAll(async () => {
    if (createdId) await db.delete(users).where(eq(users.id, createdId));
  });

  test('POST /admin/users menolak password < 6 karakter → VALIDATION_ERROR', async () => {
    if (!token) return; // env admin tak tersedia; skip
    const username = `+6288888${RUN}`;
    const res = await app.handle(
      new Request('http://localhost/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: 'Short', username, password: '12345', role: 'driver' }),
      }),
    );
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ code: 'VALIDATION_ERROR' });
  });
});

