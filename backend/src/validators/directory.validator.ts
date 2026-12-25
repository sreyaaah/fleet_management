import { VendorCategory } from '@prisma/client';
import { z } from 'zod';

export const createCustomerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  company: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  email: z.string().trim().email().optional(),
  address: z.string().trim().max(300).optional(),
  outstanding_amount: z.coerce.number().nonnegative().default(0),
});

export const createVendorSchema = z.object({
  name: z.string().trim().min(1).max(120),
  category: z.nativeEnum(VendorCategory),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(300).optional(),
});
