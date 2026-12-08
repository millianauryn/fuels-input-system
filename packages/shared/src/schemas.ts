import { z } from 'zod';

export const RefuelInputSchema = z.object({
  id: z.uuid(),
  vehicleId: z.uuid(),
  kmStart: z.int().positive(),
  kmEnd: z.int().positive(),
  liters: z.number().positive(),
  cost: z.int().nonnegative(),
  refuelAt: z.iso.datetime(),
});

export type RefuelInput = z.infer<typeof RefuelInputSchema>;

// Runtime guard for photo slots; a type alias alone cannot reject an upload payload.
export const PhotoSlotSchema = z.enum(['start', 'end', 'receipt']);
export type PhotoSlot = z.infer<typeof PhotoSlotSchema>;

export type Role = 'superadmin' | 'driver';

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
