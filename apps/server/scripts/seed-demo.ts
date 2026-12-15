// Seed demo LOKAL: tiga akun driver + kendaraan + contoh pengisian untuk uji coba.
// JANGAN dijalankan di produksi (kata sandi contoh diketahui publik).
// Idempoten: username / nomor polisi / pengisian yang sudah ada dilewati.
import { randomUUID } from 'node:crypto';
import { hash } from 'bcryptjs';
import { eq, and } from 'drizzle-orm';
import { db } from '../src/db';
import { refuels, userBranches, users, vehicles } from '../src/db/schema';

type Demo = {
  name: string;
  username: string;
  branch: string;
  area: string;
  plateNumber: string;
  brand: string;
  year: number;
  chassisNumber: string;
  vehicleType: string;
  transmission: 'manual' | 'matic';
  notes: string;
  initialKm: number;
  // Titik kota untuk contoh pengisian.
  latitude: string;
  longitude: string;
};

const PASSWORD = 'driver123';
const DEMOS: Demo[] = [
  {
    name: 'Budi Santoso',
    username: 'DRIVER1',
    branch: 'PT PULAU BARU JAYA',
    area: 'KALIMANTAN SELATAN',
    plateNumber: 'B 1234 XYZ',
    brand: 'Toyota',
    year: 2020,
    chassisNumber: 'MHFXW42G8K2345678',
    vehicleType: 'Pick Up Bak Terbuka',
    transmission: 'manual',
    notes: 'Unit demo Kalimantan Selatan.',
    initialKm: 45000,
    latitude: '-3.3186000',
    longitude: '114.5944000',
  },
  {
    name: 'Andi Pratama',
    username: 'DRIVER2',
    branch: 'PT KAHAYAN NIAGA UTAMA',
    area: 'KALIMANTAN TENGAH',
    plateNumber: 'KH 2024 AB',
    brand: 'Mitsubishi',
    year: 2022,
    chassisNumber: 'MHMFG1FG2NK123456',
    vehicleType: 'Pick Up Bak Terbuka',
    transmission: 'manual',
    notes: 'Unit demo Kalimantan Tengah.',
    initialKm: 52000,
    latitude: '-2.2096000',
    longitude: '113.9108000',
  },
  {
    name: 'Rahmat Hidayat',
    username: 'DRIVER3',
    branch: 'PT PULAU BARU MANDIRI',
    area: 'KALIMANTAN TIMUR',
    plateNumber: 'KT 8890 CD',
    brand: 'Isuzu',
    year: 2021,
    chassisNumber: 'MHYTFS85FMJ654321',
    vehicleType: 'Truk Tangki',
    transmission: 'manual',
    notes: 'Unit demo Kalimantan Timur.',
    initialKm: 61000,
    latitude: '-0.5022000',
    longitude: '117.1536000',
  },
];

for (const DEMO of DEMOS) {
  let driverId: string;
  const [driver] = await db.select().from(users).where(eq(users.username, DEMO.username));
  if (!driver) {
    driverId = randomUUID();
    await db.insert(users).values({
      id: driverId,
      role: 'driver',
      name: DEMO.name,
      username: DEMO.username,
      passwordHash: await hash(PASSWORD, 10),
      branch: DEMO.branch,
      area: DEMO.area,
      active: true,
    });
    console.log(`driver demo ${DEMO.username} dibuat`);
  } else {
    driverId = driver.id;
    if (driver.branch !== DEMO.branch || driver.area !== DEMO.area) {
      await db
        .update(users)
        .set({ branch: DEMO.branch, area: DEMO.area })
        .where(eq(users.id, driverId));
      console.log(`driver demo ${DEMO.username} dilengkapi cabang & area`);
    } else {
      console.log(`driver demo ${DEMO.username} sudah ada, dilewati`);
    }
  }

  let vehicleId: string;
  const [existingVehicle] = await db
    .select()
    .from(vehicles)
    .where(eq(vehicles.plateNumber, DEMO.plateNumber));
  if (existingVehicle) {
    vehicleId = existingVehicle.id;
    console.log(`kendaraan ${DEMO.plateNumber} sudah ada, dilewati`);
  } else {
    vehicleId = randomUUID();
    await db.insert(vehicles).values({
      id: vehicleId,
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

  // Dua contoh pengisian per kendaraan (hanya jika belum ada).
  const existingRefuels = await db.select().from(refuels).where(eq(refuels.vehicleId, vehicleId));
  if (existingRefuels.length > 0) {
    console.log(`pengisian ${DEMO.plateNumber} sudah ada (${existingRefuels.length}), dilewati`);
  } else {
    const now = Date.now();
    const rows = [
      { kmStart: DEMO.initialKm, kmEnd: DEMO.initialKm + 120, liters: '10.50', cost: '150000', at: new Date(now - 3 * 24 * 3600 * 1000) },
      { kmStart: DEMO.initialKm + 120, kmEnd: DEMO.initialKm + 260, liters: '11.20', cost: '160500', at: new Date(now - 1 * 24 * 3600 * 1000) },
    ];
    for (const row of rows) {
      await db.insert(refuels).values({
        id: randomUUID(),
        vehicleId,
        driverId,
        kmStart: row.kmStart,
        kmEnd: row.kmEnd,
        liters: row.liters,
        cost: row.cost,
        refuelAt: row.at,
        latitude: DEMO.latitude,
        longitude: DEMO.longitude,
      });
    }
    console.log(`2 pengisian contoh dibuat untuk ${DEMO.plateNumber}`);
  }
}

// Akun observer demo: satu dibatasi ke satu cabang, satu untuk semua cabang.
const OBSERVERS = [
  { username: 'OBSERVER1', name: 'Siti Rahma', branch: 'PT PULAU BARU JAYA', allBranches: false },
  { username: 'OBSERVER2', name: 'Agus Wijaya', branch: null, allBranches: true },
] as const;
for (const OBS of OBSERVERS) {
  const [existing] = await db.select().from(users).where(eq(users.username, OBS.username));
  let observerId = existing?.id;
  if (!observerId) {
    observerId = randomUUID();
    await db.insert(users).values({
      id: observerId,
      role: 'observer',
      name: OBS.name,
      username: OBS.username,
      passwordHash: await hash(PASSWORD, 10),
      allBranches: OBS.allBranches,
      active: true,
    });
    console.log(`observer demo ${OBS.username} dibuat`);
  }
  if (OBS.branch) {
    const [link] = await db
      .select()
      .from(userBranches)
      .where(and(eq(userBranches.userId, observerId), eq(userBranches.branch, OBS.branch)));
    if (!link) {
      await db
        .insert(userBranches)
        .values({ id: randomUUID(), userId: observerId, branch: OBS.branch });
      console.log(`observer demo ${OBS.username} ditugaskan ke ${OBS.branch}`);
    }
  }
}

process.exit(0);
