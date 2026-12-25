import { TyreStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../middleware/errorHandler';
import { buildProtectedFileUrl } from '../middleware/upload';
import { AuthUser } from '../types/common';
import { recordActivityLog } from '../utils/audit';
import { parseDateOnly } from '../utils/date';
import { PaginationParams, toPaginatedResponse } from '../utils/pagination';
import { assertVehicleAccess, getActiveAssignedVehicle } from '../utils/vehicleScope';

const assertVendorOwnership = async (ownerId: number, vendorId?: number) => {
  if (!vendorId) return;
  const vendor = await prisma.vendor.findFirst({ where: { id: vendorId, ownerId } });
  if (!vendor) {
    throw new AppError(404, 'NOT_FOUND', 'Vendor not found');
  }
};

export const listMaintenanceRecords = async (
  ownerId: number,
  pagination: PaginationParams,
  vehicleId?: number,
) => {
  const where = { vehicle: { ownerId }, ...(vehicleId ? { vehicleId } : {}) };
  const [rows, total] = await Promise.all([
    prisma.maintenanceRecord.findMany({
      where,
      skip: pagination.skip,
      take: pagination.take,
      orderBy: [{ date: 'desc' }, { id: 'desc' }],
      include: {
        vehicle: { select: { id: true, registrationNumber: true } },
        vendor: { select: { id: true, name: true } },
      },
    }),
    prisma.maintenanceRecord.count({ where }),
  ]);
  return toPaginatedResponse(rows, pagination, total);
};

export const createMaintenanceRecord = async (
  user: AuthUser,
  input: {
    vehicle_id: number;
    date: string;
    type: string;
    description?: string;
    cost: number;
    odometer?: number;
    vendor_id?: number;
  },
) => {
  await assertVehicleAccess(user, input.vehicle_id);
  await assertVendorOwnership(user.ownerId, input.vendor_id);

  return prisma.$transaction(async (tx) => {
    const created = await tx.maintenanceRecord.create({
      data: {
        vehicleId: input.vehicle_id,
        date: parseDateOnly(input.date),
        type: input.type,
        description: input.description ?? null,
        cost: input.cost,
        odometer: input.odometer ?? null,
        vendorId: input.vendor_id ?? null,
      },
    });
    await recordActivityLog(tx, {
      userId: user.userId,
      action: 'CREATE_MAINTENANCE_RECORD',
      entityType: 'maintenance_record',
      entityId: created.id,
      newValue: { vehicleId: created.vehicleId, type: created.type, cost: Number(created.cost) },
    });
    return created;
  });
};

export const listServiceRecords = async (
  ownerId: number,
  pagination: PaginationParams,
  vehicleId?: number,
) => {
  const where = { vehicle: { ownerId }, ...(vehicleId ? { vehicleId } : {}) };
  const [rows, total] = await Promise.all([
    prisma.serviceRecord.findMany({
      where,
      skip: pagination.skip,
      take: pagination.take,
      orderBy: [{ serviceDate: 'desc' }, { id: 'desc' }],
      include: {
        vehicle: { select: { id: true, registrationNumber: true } },
        vendor: { select: { id: true, name: true } },
      },
    }),
    prisma.serviceRecord.count({ where }),
  ]);
  return toPaginatedResponse(rows, pagination, total);
};

export const createServiceRecord = async (
  user: AuthUser,
  input: {
    vehicle_id: number;
    service_date: string;
    service_type: string;
    vendor_id?: number;
    cost: number;
    odometer: number;
    next_service_date?: string;
    next_service_km?: number;
  },
) => {
  await assertVehicleAccess(user, input.vehicle_id);
  await assertVendorOwnership(user.ownerId, input.vendor_id);

  return prisma.$transaction(async (tx) => {
    const created = await tx.serviceRecord.create({
      data: {
        vehicleId: input.vehicle_id,
        serviceDate: parseDateOnly(input.service_date),
        serviceType: input.service_type,
        vendorId: input.vendor_id ?? null,
        cost: input.cost,
        odometer: input.odometer,
        nextServiceDate: input.next_service_date ? parseDateOnly(input.next_service_date) : null,
        nextServiceKm: input.next_service_km ?? null,
      },
    });
    await recordActivityLog(tx, {
      userId: user.userId,
      action: 'CREATE_SERVICE_RECORD',
      entityType: 'service_record',
      entityId: created.id,
      newValue: {
        vehicleId: created.vehicleId,
        serviceType: created.serviceType,
        nextServiceDate: created.nextServiceDate,
      },
    });
    return created;
  });
};

export const listInsurance = async (
  ownerId: number,
  pagination: PaginationParams,
  vehicleId?: number,
) => {
  const where = { vehicle: { ownerId }, ...(vehicleId ? { vehicleId } : {}) };
  const [rows, total] = await Promise.all([
    prisma.insurance.findMany({
      where,
      skip: pagination.skip,
      take: pagination.take,
      orderBy: [{ expiryDate: 'asc' }, { id: 'desc' }],
      include: { vehicle: { select: { id: true, registrationNumber: true } } },
    }),
    prisma.insurance.count({ where }),
  ]);
  return toPaginatedResponse(rows, pagination, total);
};

export const createInsurance = async (
  user: AuthUser,
  input: {
    vehicle_id: number;
    provider: string;
    policy_number: string;
    start_date: string;
    expiry_date: string;
    premium: number;
    document_url?: string;
    renewal_status: string;
  },
  uploadedFilename?: string,
) => {
  await assertVehicleAccess(user, input.vehicle_id);
  const documentUrl = uploadedFilename
    ? buildProtectedFileUrl('documents', uploadedFilename)
    : (input.document_url ?? null);

  return prisma.$transaction(async (tx) => {
    const created = await tx.insurance.create({
      data: {
        vehicleId: input.vehicle_id,
        provider: input.provider,
        policyNumber: input.policy_number,
        startDate: parseDateOnly(input.start_date),
        expiryDate: parseDateOnly(input.expiry_date),
        premium: input.premium,
        documentUrl,
        renewalStatus: input.renewal_status,
      },
    });
    await recordActivityLog(tx, {
      userId: user.userId,
      action: 'CREATE_INSURANCE',
      entityType: 'insurance',
      entityId: created.id,
      newValue: { vehicleId: created.vehicleId, policyNumber: created.policyNumber },
    });
    return created;
  });
};

export const listPermits = async (
  ownerId: number,
  pagination: PaginationParams,
  vehicleId?: number,
) => {
  const where = { vehicle: { ownerId }, ...(vehicleId ? { vehicleId } : {}) };
  const [rows, total] = await Promise.all([
    prisma.permit.findMany({
      where,
      skip: pagination.skip,
      take: pagination.take,
      orderBy: [{ expiryDate: 'asc' }, { id: 'desc' }],
      include: { vehicle: { select: { id: true, registrationNumber: true } } },
    }),
    prisma.permit.count({ where }),
  ]);
  return toPaginatedResponse(rows, pagination, total);
};

export const createPermit = async (
  user: AuthUser,
  input: {
    vehicle_id: number;
    document_type: string;
    document_number: string;
    issue_date: string;
    expiry_date: string;
    document_url?: string;
    status: string;
  },
  uploadedFilename?: string,
) => {
  await assertVehicleAccess(user, input.vehicle_id);
  const documentUrl = uploadedFilename
    ? buildProtectedFileUrl('documents', uploadedFilename)
    : (input.document_url ?? null);

  return prisma.$transaction(async (tx) => {
    const created = await tx.permit.create({
      data: {
        vehicleId: input.vehicle_id,
        documentType: input.document_type,
        documentNumber: input.document_number,
        issueDate: parseDateOnly(input.issue_date),
        expiryDate: parseDateOnly(input.expiry_date),
        documentUrl,
        status: input.status,
      },
    });
    await recordActivityLog(tx, {
      userId: user.userId,
      action: 'CREATE_PERMIT',
      entityType: 'permit',
      entityId: created.id,
      newValue: { vehicleId: created.vehicleId, documentNumber: created.documentNumber },
    });
    return created;
  });
};

export const listDocuments = async (
  user: AuthUser,
  pagination: PaginationParams,
  vehicleId?: number,
) => {
  let targetVehicleId = vehicleId;
  if (user.role === 'DRIVER') {
    const assigned = await getActiveAssignedVehicle(user.driverId!);
    if (!assigned) {
      return toPaginatedResponse([], pagination, 0);
    }
    if (targetVehicleId !== undefined && targetVehicleId !== assigned.id) {
      throw new AppError(403, 'FORBIDDEN', 'Drivers can only view documents for their assigned vehicle');
    }
    targetVehicleId = assigned.id;
  }

  const where = {
    vehicle: { ownerId: user.ownerId },
    ...(targetVehicleId ? { vehicleId: targetVehicleId } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.document.findMany({
      where,
      skip: pagination.skip,
      take: pagination.take,
      orderBy: [{ uploadedAt: 'desc' }, { id: 'desc' }],
      include: { vehicle: { select: { id: true, registrationNumber: true } } },
    }),
    prisma.document.count({ where }),
  ]);
  return toPaginatedResponse(rows, pagination, total);
};

export const createDocument = async (
  user: AuthUser,
  input: {
    vehicle_id: number;
    document_type: string;
    document_url?: string;
  },
  uploadedFilename?: string,
) => {
  await assertVehicleAccess(user, input.vehicle_id);
  const documentUrl = uploadedFilename
    ? buildProtectedFileUrl('documents', uploadedFilename)
    : input.document_url;

  if (!documentUrl) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Either a document file upload or document_url is required');
  }

  return prisma.document.create({
    data: {
      vehicleId: input.vehicle_id,
      documentType: input.document_type,
      documentUrl,
    },
  });
};

export const listTyres = async (
  ownerId: number,
  pagination: PaginationParams,
  vehicleId?: number,
) => {
  const where = { vehicle: { ownerId }, ...(vehicleId ? { vehicleId } : {}) };
  const [rows, total] = await Promise.all([
    prisma.tyre.findMany({
      where,
      skip: pagination.skip,
      take: pagination.take,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: { vehicle: { select: { id: true, registrationNumber: true } } },
    }),
    prisma.tyre.count({ where }),
  ]);
  return toPaginatedResponse(rows, pagination, total);
};

export const createTyre = async (
  user: AuthUser,
  input: {
    vehicle_id: number;
    tyre_number: string;
    position: string;
    brand: string;
    purchase_date: string;
    purchase_cost: number;
    installation_km: number;
    current_km: number;
    replacement_date?: string;
    status: TyreStatus;
  },
) => {
  await assertVehicleAccess(user, input.vehicle_id);

  return prisma.tyre.create({
    data: {
      vehicleId: input.vehicle_id,
      tyreNumber: input.tyre_number,
      position: input.position,
      brand: input.brand,
      purchaseDate: parseDateOnly(input.purchase_date),
      purchaseCost: input.purchase_cost,
      installationKm: input.installation_km,
      currentKm: input.current_km,
      replacementDate: input.replacement_date ? parseDateOnly(input.replacement_date) : null,
      status: input.status,
    },
  });
};
