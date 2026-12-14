// Seed demo LOKAL: satu akun driver + satu kendaraan lengkap untuk uji coba.
// JANGAN dijalankan di produksi (kata sandi contoh diketahui publik).
// Idempoten: username / nomor polisi yang sudah ada dilewati.
import { randomUUID } from 'node:crypto';
import { hash } from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db } from '../src/db';
import { users, vehicles } from '../src/db/schema';

const DEMO = {
  name: 'Budi Santoso',
  username: 'DRIVER1',
  password: 'driver123',
  branch: 'PT PULAU BARU JAYA',
  area: 'KALIMANTAN SELATAN',
  plateNumber: 'B 1234 XYZ',
  brand: 'Toyota',
  year: 2020,
  chassisNumber: 'MHFXW42G8K2345678',
  vehicleType: 'Pick Up Bak Terbuka',
  transmission: 'manual' as const,
  notes: 'Unit demo untuk uji lokal.',
  initialKm: 45000,
};

let driverId: string;
const [driver] = await db.select().from(users).where(eq(users.username, DEMO.username));
if (!driver) {
  driverId = randomUUID();
  await db.insert(users).values({
    id: driverId,
    role: 'driver',
    name: DEMO.name,
    username: DEMO.username,
    passwordHash: await hash(DEMO.password, 10),
    branch: DEMO.branch,
    area: DEMO.area,
    active: true,
  });
  console.log(`driver demo ${DEMO.username} dibuat`);
} else {
  driverId = driver.id;
  if (!driver.branch || !driver.area) {
    await db
      .update(users)
      .set({ branch: DEMO.branch, area: DEMO.area })
      .where(eq(users.id, driverId));
    console.log(`driver demo ${DEMO.username} dilengkapi cabang & area`);
  } else {
    console.log(`driver demo ${DEMO.username} sudah ada, dilewati`);
  }
}

const [existingVehicle] = await db
  .select()
  .from(vehicles)
  .where(eq(vehicles.plateNumber, DEMO.plateNumber));
if (existingVehicle) {
  console.log(`kendaraan ${DEMO.plateNumber} sudah ada, dilewati`);
} else {
  await db.insert(vehicles).values({
    id: randomUUID(),
    plateNumber: DEMO.plateNumber,
    brand: DEMO.brand,
    year: DEMO.year,
    chassisNumber: DEMO.chassisNumber,
    vehicleType: DEMO.vehicleType,
    transmission: DEMO.transmission,
    notes: DEMO.notes,
    initialKm: DEMO.initialKm,
    driverId,
    active: true,
  });
  console.log(`kendaraan ${DEMO.plateNumber} dibuat untuk ${DEMO.username}`);
}

process.exit(0);
