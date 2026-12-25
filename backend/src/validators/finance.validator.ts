import { EmiPaymentStatus } from '@prisma/client';
import { z } from 'zod';

export const createLoanSchema = z.object({
  vehicle_id: z.coerce.number().int().positive(),
  lender: z.string().trim().min(1).max(120),
  principal_amount: z.coerce.number().positive(),
  outstanding_amount: z.coerce.number().nonnegative().optional(),
  interest_rate: z.coerce.number().nonnegative(),
  start_date: z.string().trim().min(8),
  end_date: z.string().trim().min(8),
  emi_amount: z.coerce.number().positive(),
  tenure_months: z.coerce.number().int().positive().max(240).optional(),
});

export const updateEmiPaymentSchema = z.object({
  payment_status: z.nativeEnum(EmiPaymentStatus).default('PAID'),
  paid_date: z.string().trim().optional(),
});
