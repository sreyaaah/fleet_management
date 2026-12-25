import { TyreStatus } from '@prisma/client';
import { z } from 'zod';

export const createMaintenanceSchema = z.object({
  vehicle_id: z.coerce.number().int().positive(),
  date: z.string().trim().min(8),
  type: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500).optional(),
  cost: z.coerce.number().nonnegative(),
  odometer: z.coerce.number().int().nonnegative().optional(),
  vendor_id: z.coerce.number().int().positive().optional(),
});

export const createServiceSchema = z.object({
  vehicle_id: z.coerce.number().int().positive(),
  service_date: z.string().trim().min(8),
  service_type: z.string().trim().min(1).max(80),
  vendor_id: z.coerce.number().int().positive().optional(),
  cost: z.coerce.number().nonnegative(),
  odometer: z.coerce.number().int().nonnegative(),
  next_service_date: z.string().trim().optional(),
  next_service_km: z.coerce.number().int().nonnegative().optional(),
});

export const createInsuranceSchema = z.object({
  vehicle_id: z.coerce.number().int().positive(),
  provider: z.string().trim().min(1).max(100),
  policy_number: z.string().trim().min(1).max(80),
  start_date: z.string().trim().min(8),
  expiry_date: z.string().trim().min(8),
  premium: z.coerce.number().nonnegative(),
  document_url: z.string().trim().max(500).optional(),
  renewal_status: z.string().trim().max(40).default('ACTIVE'),
});

export const createPermitSchema = z.object({
  vehicle_id: z.coerce.number().int().positive(),
  document_type: z.string().trim().min(1).max(80),
  document_number: z.string().trim().min(1).max(80),
  issue_date: z.string().trim().min(8),
  expiry_date: z.string().trim().min(8),
  document_url: z.string().trim().max(500).optional(),
  status: z.string().trim().max(40).default('ACTIVE'),
});

export const createDocumentSchema = z.object({
  vehicle_id: z.coerce.number().int().positive(),
  document_type: z.string().trim().min(1).max(80),
  document_url: z.string().trim().max(500).optional(),
});

export const createTyreSchema = z.object({
  vehicle_id: z.coerce.number().int().positive(),
  tyre_number: z.string().trim().min(1).max(60),
  position: z.string().trim().min(1).max(50),
  brand: z.string().trim().min(1).max(80),
  purchase_date: z.string().trim().min(8),
  purchase_cost: z.coerce.number().nonnegative(),
  installation_km: z.coerce.number().int().nonnegative(),
  current_km: z.coerce.number().int().nonnegative(),
  replacement_date: z.string().trim().optional(),
  status: z.nativeEnum(TyreStatus).default('ACTIVE'),
});
