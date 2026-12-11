// Siap produksi: akun di-buat lewat admin web (superadmin POST /admin/users),
// lalu driver login di mobile memakai username + password + GET /me.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../src/db';
import { auditLogs, users, vehicles } from '../src/db/schema';
import { app } from '../src/index';

const RUN = randomUUID().slice(0, 8).toLowerCase();
const PASSWORD = 'web-driver-password';
let driverId = '';
let vehicleId = '';
let adminToken = '';

async function login(username: string, password: string) {
  const res = await app.handle(
    new Request('http://localhost/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    }),
  );
  return { status: res.status, body: (await res.json()) as { token?: string; user?: { id: string }; code?: string } };
}

async function admin(method: string, path: string, body: unknown) {
  return app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${adminToken}` },
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(async () => {
  const adminLogin = await login(process.env.SUPERADMIN_USERNAME ?? '', process.env.SUPERADMIN_PASSWORD ?? '');
  expect(adminLogin.status).toBe(200);
  adminToken = adminLogin.body.token ?? '';
});

afterAll(async () => {
  if (driverId) {
    await db.delete(auditLogs).where(eq(auditLogs.entityId, driverId));
    await db.delete(vehicles).where(eq(vehicles.driverId, driverId));
    await db.delete(users).where(eq(users.id, driverId));
  }
  if (vehicleId) await db.delete(vehicles).where(eq(vehicles.id, vehicleId));
});

test('web admin membuat driver + kendaraan → mobile login username + /me', async () => {
  // Shape persis dari apps/web UserFormModal + server POST /admin/users.
  const userRes = await admin('POST', '/admin/users', {
    name: `Web Driver ${RUN}`,
    username: `web_driver_${RUN}`, // huruf kecil saat dibuat
    password: PASSWORD,
    role: 'driver',
  });
  expect(userRes.status).toBe(201);
  const userBody = (await userRes.json()) as { id: string };
  driverId = userBody.id;

  const vehicleRes = await admin('POST', '/admin/vehicles', {
    plateNumber: `B ${RUN.slice(0, 4)} X`.toUpperCase(),
    brand: 'Toyota',
    year: 2024,
    chassisNumber: `CHASSIS${RUN}`.toUpperCase(),
    vehicleType: 'Pickup',
    transmission: 'matic',
    notes: 'Dibuat lewat web',
    initialKm: 1500,
    driverId,
  });
  expect(vehicleRes.status).toBe(201);
  vehicleId = ((await vehicleRes.json()) as { id: string }).id;

  // Mobile `useAuthStore.login()` meng-`.trim().toUpperCase()` + server matching case-insensitive.
  const mobileUsername = `WEB_DRIVER_${RUN}`.toUpperCase();
  const mobileLogin = await login(mobileUsername, PASSWORD);
  expect(mobileLogin.status).toBe(200);
  expect(mobileLogin.body.user?.id).toBe(driverId);
  expect(mobileLogin.body.token).toBeTruthy();

  const meRes = await app.handle(
    new Request('http://localhost/me', { headers: { authorization: `Bearer ${mobileLogin.body.token}` } }),
  );
  expect(meRes.status).toBe(200);
  const me = (await meRes.json()) as { user: { id: string; username: string; role: string }; vehicle: { id: string; plateNumber: string; driverId: string } };
  expect(me.user.id).toBe(driverId);
  expect(me.user.role).toBe('driver');
  expect(me.vehicle.id).toBe(vehicleId);
  expect(me.vehicle.driverId).toBe(driverId);
});
