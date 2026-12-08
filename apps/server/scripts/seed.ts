// Seed idempoten: superadmin dari env + satu baris app_config. Jalankan ulang aman.
import { randomUUID } from 'node:crypto';
import { hash } from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db } from '../src/db';
import { appConfig, users } from '../src/db/schema';

const phone = process.env.SUPERADMIN_PHONE;
const password = process.env.SUPERADMIN_PASSWORD;
if (!phone || !password) {
  throw new Error('SUPERADMIN_PHONE dan SUPERADMIN_PASSWORD wajib diisi.');
}

const [existingUser] = await db.select().from(users).where(eq(users.phone, phone));
if (existingUser) {
  console.log(`superadmin ${phone} sudah ada, dilewati`);
} else {
  await db.insert(users).values({
    id: randomUUID(),
    role: 'superadmin',
    name: 'Super Admin',
    phone,
    passwordHash: await hash(password, 10),
    active: true,
  });
  console.log(`superadmin ${phone} dibuat`);
}

const [existingConfig] = await db.select().from(appConfig).where(eq(appConfig.id, '1'));
if (existingConfig) {
  console.log("app_config id='1' sudah ada, dilewati");
} else {
  await db.insert(appConfig).values({
    id: '1',
    minNativeVersion: 1,
    latestNativeVersion: 1,
    apkUrl: '',
  });
  console.log("app_config id='1' dibuat");
}

process.exit(0);
