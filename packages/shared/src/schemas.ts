import { z } from 'zod';

// km_start >= 0 karena pengisian pertama memakai initial_km (bisa 0), km_end harus > 0.
// Batas atas mengikuti kapasitas kolom DB (decimal(10,2)/decimal(12,0)/int32) supaya
// input ekstrem ditolak 422 di sini, bukan error DB 500.
const INT32_MAX = 2_147_483_647;
// Toleransi jam HP meleset: refuelAt boleh maksimal 24 jam di depan waktu server.
const MAX_FUTURE_MS = 24 * 60 * 60 * 1000;
export const RefuelInputSchema = z.object({
  id: z.uuid(),
  vehicleId: z.uuid(),
  kmStart: z.int().nonnegative().max(INT32_MAX),
  kmEnd: z.int().positive().max(INT32_MAX),
  liters: z.number().positive().max(99_999_999.99),
  cost: z.int().nonnegative().max(999_999_999_999),
  refuelAt: z
    .iso.datetime({ offset: true })
    .refine((v) => Date.parse(v) <= Date.now() + MAX_FUTURE_MS, 'refuelAt di masa depan'),
  // Lokasi input; opsional agar sync lama tetap valid.
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
});

export type RefuelInput = z.infer<typeof RefuelInputSchema>;

// Runtime guard for photo slots; a type alias alone cannot reject an upload payload.
export const PhotoSlotSchema = z.enum(['start', 'end', 'receipt']);
export type PhotoSlot = z.infer<typeof PhotoSlotSchema>;

export type Role = 'superadmin' | 'driver' | 'observer';

export const VehicleProfileSchema = z.object({
  plateNumber: z.string().max(32),
  brand: z.string().max(255),
  year: z.int().min(1900).max(2100),
  chassisNumber: z.string().max(255),
  vehicleType: z.string().max(255),
  transmission: z.enum(['manual', 'matic']),
  notes: z.string(),
  initialKm: z.int().nonnegative().max(INT32_MAX),
  driverId: z.uuid().nullable(),
});

const isEmptyOrHttpUrl = (v: string): boolean => {
  if (v === '') return true;
  try {
    const url = new URL(v);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
};

export const AppConfigSchema = z
  .object({
    minNativeVersion: z.int().nonnegative().max(INT32_MAX),
    latestNativeVersion: z.int().nonnegative().max(INT32_MAX),
    apkUrl: z.string().max(255).refine(isEmptyOrHttpUrl, 'apkUrl harus kosong atau URL http/https'),
  })
  .refine((v) => v.minNativeVersion <= v.latestNativeVersion, 'minNativeVersion > latestNativeVersion');

export type RefuelStatus = 'normal' | 'perlu_cek';

export type AuditAction = 'create' | 'update' | 'delete' | 'unlock_profile' | 'flag';
