import { drizzle } from 'drizzle-orm/mysql2';
import mysql from 'mysql2/promise';
import * as schema from './schema';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL belum diisi (salin .env.example ke .env).');

export const db = drizzle(mysql.createPool(url), { schema, mode: 'default' });

export type User = typeof schema.users.$inferSelect;
export type Vehicle = typeof schema.vehicles.$inferSelect;
export type Refuel = typeof schema.refuels.$inferSelect;
export type ProfileEditCode = typeof schema.profileEditCodes.$inferSelect;
export type AuditLog = typeof schema.auditLogs.$inferSelect;
export type AppConfig = typeof schema.appConfig.$inferSelect;
