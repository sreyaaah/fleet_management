import { TripStatus } from '@prisma/client';
import { z } from 'zod';

export const createTripSchema = z.object({
  vehicle_id: z.coerce.number().int().positive().optional(),
  driver_id: z.coerce.number().int().positive().optional(),
  date: z.string().trim().min(8).optional(),
  starting_km: z.coerce.number().int().nonnegative(),
  from_location: z.string().trim().min(1).max(150),
  to_location: z.string().trim().min(1).max(150),
  customer_id: z.coerce.number().int().positive().optional(),
});

export const updateTripStatusSchema = z.object({
  status: z.nativeEnum(TripStatus),
  ending_km: z.coerce.number().int().nonnegative().optional(),
});

export const createTripIncomeSchema = z.object({
  amount: z.coerce.number().positive(),
  income_type: z.string().trim().min(1).max(60),
  payment_status: z.string().trim().min(1).max(40).default('RECEIVED'),
  notes: z.string().trim().max(500).optional(),
});
