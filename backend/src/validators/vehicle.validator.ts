import { VehicleStatus } from '@prisma/client';
import { z } from 'zod';

export const createVehicleSchema = z.object({
  registration_number: z.string().trim().min(3).max(30),
  type: z.string().trim().min(2).max(50),
  manufacturer: z.string().trim().min(2).max(80),
  model: z.string().trim().min(1).max(80),
  purchase_date: z.string().trim().optional(),
  purchase_price: z.coerce.number().nonnegative().optional(),
  current_odometer: z.coerce.number().int().nonnegative().default(0),
  status: z.nativeEnum(VehicleStatus).default('ACTIVE'),
  driver_id: z.coerce.number().int().positive().optional(),
});

export const updateVehicleSchema = z.object({
  registration_number: z.string().trim().min(3).max(30).optional(),
  type: z.string().trim().min(2).max(50).optional(),
  manufacturer: z.string().trim().min(2).max(80).optional(),
  model: z.string().trim().min(1).max(80).optional(),
  purchase_date: z.string().trim().nullable().optional(),
  purchase_price: z.coerce.number().nonnegative().nullable().optional(),
  current_odometer: z.coerce.number().int().nonnegative().optional(),
  status: z.nativeEnum(VehicleStatus).optional(),
});

export const assignDriverSchema = z.object({
  driver_id: z.coerce.number().int().positive(),
});

export const updateOdometerSchema = z.object({
  odometer: z.coerce.number().int().nonnegative(),
});
