import { z } from 'zod';

export const createFuelRecordSchema = z.object({
  vehicle_id: z.coerce.number().int().positive().optional(),
  trip_id: z.coerce.number().int().positive().optional(),
  date: z.string().trim().optional(),
  odometer: z.coerce.number().int().nonnegative(),
  quantity: z.coerce.number().positive(),
  cost: z.coerce.number().positive(),
  station: z.string().trim().max(120).optional(),
  receipt_url: z.string().trim().max(500).optional(),
});
