import { z } from 'zod';

// km_start >= 0 karena pengisian pertama memakai initial_km (bisa 0), km_end harus > 0.
export const RefuelInputSchema = z.object({
  id: z.uuid(),
  vehicleId: z.uuid(),
  kmStart: z.int().nonnegative(),
  kmEnd: z.int().positive(),
  liters: z.number().positive(),
  cost: z.int().nonnegative(),
  refuelAt: z.iso.datetime({ offset: true }),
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
  plateNumber: z.string(),
  brand: z.string(),
  year: z.int(),
  chassisNumber: z.string(),
  vehicleType: z.string(),
  transmission: z.enum(['manual', 'matic']),
  notes: z.string(),
  initialKm: z.int().nonnegative(),
  driverId: z.uuid().nullable(),
});

export const AppConfigSchema = z.object({
  minNativeVersion: z.int(),
  latestNativeVersion: z.int(),
  apkUrl: z.string(),
});

export type RefuelStatus = 'normal' | 'perlu_cek';

export type AuditAction = 'create' | 'update' | 'delete' | 'unlock_profile' | 'flag';
