import { prisma } from '../config/prisma';
import { AppError } from '../middleware/errorHandler';
import { buildProtectedFileUrl } from '../middleware/upload';
import { AuthUser } from '../types/common';
import { createNotification, recordActivityLog } from '../utils/audit';
import { parseDateOnly } from '../utils/date';
import { PaginationParams, toPaginatedResponse } from '../utils/pagination';
import { assertVehicleAccess, getActiveAssignedVehicle } from '../utils/vehicleScope';

export const createFuelRecord = async (
  user: AuthUser,
  input: {
    vehicle_id?: number;
    trip_id?: number;
    date?: string;
    odometer: number;
    quantity: number;
    cost: number;
    station?: string;
    receipt_url?: string;
  },
  uploadedFilename?: string,
) => {
  let vehicleId = input.vehicle_id;

  if (user.role === 'DRIVER') {
    const activeVehicle = await getActiveAssignedVehicle(user.driverId!);
    if (!activeVehicle) {
      throw new AppError(400, 'VALIDATION_ERROR', 'No vehicle is currently assigned to you');
    }
    if (vehicleId !== undefined && vehicleId !== activeVehicle.id) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Drivers can only add fuel records for their currently assigned vehicle',
      );
    }
    vehicleId = activeVehicle.id;
  } else if (!vehicleId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'vehicle_id is required');
  }

  const vehicle = await assertVehicleAccess(user, vehicleId);

  if (input.odometer < vehicle.currentOdometer) {
    const owner = await prisma.owner.findUnique({ where: { id: user.ownerId } });
    await prisma.$transaction(async (tx) => {
      await recordActivityLog(tx, {
        userId: user.userId,
        action: 'FUEL_ODOMETER_LOWER_FLAGGED',
        entityType: 'vehicle',
        entityId: vehicle.id,
        oldValue: { currentOdometer: vehicle.currentOdometer },
        newValue: { attemptedOdometer: input.odometer },
      });
      if (owner) {
        await createNotification(
          tx,
          owner.userId,
          'FUEL_ODOMETER_ANOMALY',
          `Fuel entry odometer (${input.odometer}) is lower than current (${vehicle.currentOdometer}) for ${vehicle.registrationNumber}`,
        );
      }
    });

    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `Fuel odometer (${input.odometer}) cannot be lower than current odometer (${vehicle.currentOdometer})`,
    );
  }

  if (input.trip_id) {
    const trip = await prisma.trip.findFirst({
      where: { id: input.trip_id, vehicleId: vehicle.id },
    });
    if (!trip) {
      throw new AppError(404, 'NOT_FOUND', 'Trip not found for this vehicle');
    }
  }

  const receiptUrl = uploadedFilename
    ? buildProtectedFileUrl('receipts', uploadedFilename)
    : (input.receipt_url ?? null);

  const fuelDate = input.date
    ? parseDateOnly(input.date)
    : parseDateOnly(new Date().toISOString().slice(0, 10));

  return prisma.$transaction(async (tx) => {
    const record = await tx.fuelRecord.create({
      data: {
        vehicleId: vehicle.id,
        driverId: user.driverId ?? null,
        tripId: input.trip_id ?? null,
        date: fuelDate,
        odometer: input.odometer,
        quantity: input.quantity,
        cost: input.cost,
        station: input.station ?? null,
        receiptUrl,
      },
    });

    if (input.odometer > vehicle.currentOdometer) {
      await tx.vehicle.update({
        where: { id: vehicle.id },
        data: { currentOdometer: input.odometer },
      });
    }

    await recordActivityLog(tx, {
      userId: user.userId,
      action: 'CREATE_FUEL_RECORD',
      entityType: 'fuel_record',
      entityId: record.id,
      newValue: {
        vehicleId: vehicle.id,
        odometer: input.odometer,
        quantity: input.quantity,
        cost: input.cost,
      },
    });

    return record;
  });
};

export const listFuelRecords = async (
  ownerId: number,
  pagination: PaginationParams,
  vehicleId?: number,
) => {
  const where = {
    vehicle: { ownerId },
    ...(vehicleId ? { vehicleId } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.fuelRecord.findMany({
      where,
      skip: pagination.skip,
      take: pagination.take,
      orderBy: [{ date: 'desc' }, { id: 'desc' }],
      include: {
        vehicle: { select: { id: true, registrationNumber: true, model: true } },
        driver: { select: { id: true, name: true } },
      },
    }),
    prisma.fuelRecord.count({ where }),
  ]);

  return toPaginatedResponse(rows, pagination, total);
};
