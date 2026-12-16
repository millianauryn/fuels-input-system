// Uji retensi foto: foto lebih dari 2 tahun dari waktu pengisian dihapus
// dari storage server, baris transaksi tetap ada dengan path foto null.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { hash } from 'bcryptjs';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../src/db';
import { auditLogs, refuels, users, vehicles } from '../src/db/schema';
import { cleanupExpiredPhotos } from '../src/photoRetention';
import { deleteUpload, readUploadObject, saveUpload } from '../src/upload';

const RUN = randomUUID().slice(0, 8);
const ADMIN = randomUUID();
const DRIVER = randomUUID();
const VEHICLE = randomUUID();
const OLD = randomUUID();
const RECENT = randomUUID();
const UPLOADS = resolve(import.meta.dir, '../../../uploads');

const yearsAgo = (years: number) => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - years);
  return d;
};

const photoPath = (id: string, slot: string) => `refuels/${id}/${slot}.jpg`;

async function seedPhotoFile(path: string) {
  await saveUpload(new File(['photo'], 'x.jpg', { type: 'image/jpeg' }), path);
  const target = resolve(UPLOADS, path);
  await mkdir(resolve(target, '..'), { recursive: true });
  await writeFile(target, 'photo');
}

beforeAll(async () => {
  const passwordHash = await hash('fixture-password', 10);
  await db.insert(users).values([
    { id: ADMIN, role: 'superadmin', name: 'Admin', username: `ADM${RUN}`, passwordHash, active: true },
    { id: DRIVER, role: 'driver', name: 'Driver', username: `DRV${RUN}`, passwordHash, active: true },
  ]);
  await db.insert(vehicles).values({
    id: VEHICLE,
    plateNumber: `PR ${RUN}`,
    brand: 'Toyota',
    year: 2020,
    chassisNumber: `CH-${RUN}`,
    vehicleType: 'MPV',
    transmission: 'matic',
    notes: '',
    initialKm: 0,
    driverId: DRIVER,
    active: true,
  });
  await db.insert(refuels).values([
    {
      id: OLD,
      vehicleId: VEHICLE,
      driverId: DRIVER,
      kmStart: 1000,
      kmEnd: 1100,
      liters: '10.00',
      cost: '100000',
      refuelAt: yearsAgo(3),
      photoStart: photoPath(OLD, 'start'),
      photoEnd: photoPath(OLD, 'end'),
      photoReceipt: photoPath(OLD, 'receipt'),
    },
    {
      id: RECENT,
      vehicleId: VEHICLE,
      driverId: DRIVER,
      kmStart: 2000,
      kmEnd: 2100,
      liters: '20.00',
      cost: '200000',
      refuelAt: yearsAgo(1),
      photoStart: photoPath(RECENT, 'start'),
    },
  ]);
  for (const slot of ['start', 'end', 'receipt']) await seedPhotoFile(photoPath(OLD, slot));
  await seedPhotoFile(photoPath(RECENT, 'start'));
});

afterAll(async () => {
  await db.delete(auditLogs).where(eq(auditLogs.entityId, OLD));
  await db.delete(refuels).where(inArray(refuels.id, [OLD, RECENT]));
  await db.delete(vehicles).where(eq(vehicles.id, VEHICLE));
  await db.delete(users).where(inArray(users.id, [ADMIN, DRIVER]));
  for (const path of [
    photoPath(OLD, 'start'),
    photoPath(OLD, 'end'),
    photoPath(OLD, 'receipt'),
    photoPath(RECENT, 'start'),
  ]) {
    await deleteUpload(path).catch(() => {});
  }
});

describe('photo retention', () => {
  test('foto >2 tahun terhapus dari storage, path dikosongkan, transaksi tetap ada', async () => {
    const result = await cleanupExpiredPhotos(new Date());
    expect(result.updatedRefuels).toBe(1);
    expect(result.deletedPhotos).toBe(3);

    const [old] = await db.select().from(refuels).where(eq(refuels.id, OLD));
    expect(old).toBeDefined();
    expect(old?.photoStart).toBeNull();
    expect(old?.photoEnd).toBeNull();
    expect(old?.photoReceipt).toBeNull();

    const [recent] = await db.select().from(refuels).where(eq(refuels.id, RECENT));
    expect(recent?.photoStart).toBe(photoPath(RECENT, 'start'));

    expect(await readUploadObject(photoPath(OLD, 'start'))).toBeNull();
    expect(existsSync(resolve(UPLOADS, photoPath(OLD, 'start')))).toBe(false);
    expect(existsSync(resolve(UPLOADS, photoPath(RECENT, 'start')))).toBe(true);

    const logs = await db.select().from(auditLogs).where(eq(auditLogs.entityId, OLD));
    expect(logs).toHaveLength(1);
    expect(logs[0]?.action).toBe('delete');
  });
});
