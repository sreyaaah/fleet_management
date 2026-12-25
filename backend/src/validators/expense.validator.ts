import { z } from 'zod';

export const createTripExpenseSchema = z.object({
  category: z.string().trim().min(1).max(60),
  amount: z.coerce.number().positive(),
  notes: z.string().trim().max(500).optional(),
  date: z.string().trim().optional(),
  vendor_id: z.coerce.number().int().positive().optional(),
  idempotency_key: z.string().trim().max(120).optional(),
  receipt_url: z.string().trim().max(500).optional(),
});

export const editPendingExpenseSchema = z.object({
  category: z.string().trim().min(1).max(60).optional(),
  amount: z.coerce.number().positive().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  date: z.string().trim().optional(),
});

export const approveRejectExpenseSchema = z.object({
  remarks: z.string().trim().max(500).optional(),
});

export const requestCorrectionSchema = z.object({
  remarks: z.string().trim().min(2).max(500),
});

export const ownerEditExpenseSchema = z.object({
  category: z.string().trim().min(1).max(60).optional(),
  amount: z.coerce.number().positive().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional(),
  remarks: z.string().trim().max(500).optional(),
});
