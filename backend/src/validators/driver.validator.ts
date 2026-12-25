import { z } from 'zod';

export const createDriverSchema = z.object({
  mobile_number: z.string().trim().min(8).max(20),
  password: z.string().min(6).optional(),
  name: z.string().trim().min(2).max(100),
  license_number: z.string().trim().max(50).optional(),
  vehicle_id: z.coerce.number().int().positive().optional(),
});

export const updateDriverSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  license_number: z.string().trim().max(50).nullable().optional(),
});

export const updateDriverStatusSchema = z.object({
  active_status: z.boolean(),
});

export const updateDriverProfileSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  license_number: z.string().trim().max(50).nullable().optional(),
});
