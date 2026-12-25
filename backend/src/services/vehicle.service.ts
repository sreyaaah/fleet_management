import { Prisma, VehicleStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../middleware/errorHandler';
import { AuthUser } from '../types/common';
import { createNotification, recordActivityLog } from '../utils/audit';
import { parseDateOnly } from '../utils/date';
import { PaginationParams, toPaginatedResponse } from '../utils/pagination';
import { assertVehicleAccess } from '../utils/vehicleScope';

export const listVehicles = async (
  ownerId: number,
  pagination: PaginationParams,
  filters: { status?: VehicleStatus; search?: string },
) => {
  const where: Prisma.VehicleWhereInput = {
    ownerId,
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.search
      ? {
          OR: [
            { registrationNumber: { contains: filters.search, mode: 'insensitive' } },
            { manufacturer: { contains: filters.search, mode: 'insensitive' } },
            { model: { contains: filters.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.vehicle.findMany({
      where,
      skip: pagination.skip,
      take: pagination.take,
      orderBy: { createdAt: 'desc' },
      include: {
        driverAssignments: {
          where: { assignedTo: null },
          include: {
            driver: { select: { id: true, name: true, activeStatus: true } },
          },
          take: 1,
        },
      },
    }),
    prisma.vehicle.count({ where }),
  ]);

  const data = rows.map((v) => ({
    ...v,
    assigned_driver: v.driverAssignments[0]?.driver ?? null,
    driverAssignments: undefined,
  }));

  return toPaginatedResponse(data, pagination, total);
};

export const createVehicle = async (
  user: AuthUser,
  input: {
    registration_number: string;
    type: string;
    manufacturer: string;
    model: string;
    purchase_date?: string;
    purchase_price?: number;
    current_odometer: number;
    status: VehicleStatus;
    driver_id?: number;
  },
) => {
  return prisma.$transaction(async (tx) => {
    const vehicle = await tx.vehicle.create({
      data: {
        ownerId: user.ownerId,
        registrationNumber: input.registration_number.toUpperCase(),
        type: input.type,
        manufacturer: input.manufacturer,
        model: input.model,
        purchaseDate: input.purchase_date ? parseDateOnly(input.purchase_date) : null,
        purchasePrice: input.purchase_price ?? null,
        currentOdometer: input.current_odometer,
        status: input.status,
      },
    });

    if (input.driver_id) {
      const driver = await tx.driver.findFirst({
        where: { id: input.driver_id, ownerId: user.ownerId },
      });
      if (!driver) {
        throw new AppError(404, 'NOT_FOUND', 'Driver not found');
      }

      await tx.vehicleDriverAssignment.updateMany({
        where: { driverId: driver.id, assignedTo: null },
        data: { assignedTo: new Date() },
      });

      await tx.vehicleDriverAssignment.create({
        data: {
          vehicleId: vehicle.id,
          driverId: driver.id,
        },
      });
    }

    await recordActivityLog(tx, {
      userId: user.userId,
      action: 'CREATE_VEHICLE',
      entityType: 'vehicle',
      entityId: vehicle.id,
      newValue: { registrationNumber: vehicle.registrationNumber, status: vehicle.status },
    });

    return vehicle;
  });
};

export const getVehicleDetail = async (ownerId: number, vehicleId: number) => {
  const vehicle = await prisma.vehicle.findFirst({
    where: { id: vehicleId, ownerId },
    include: {
      driverAssignments: {
        where: { assignedTo: null },
        include: {
          driver: {
            select: {
              id: true,
              name: true,
              licenseNumber: true,
              activeStatus: true,
              user: { select: { mobileNumber: true } },
            },
          },
        },
        take: 1,
      },
      insurances: { orderBy: { expiryDate: 'desc' }, take: 3 },
      permits: { orderBy: { expiryDate: 'desc' }, take: 3 },
      serviceRecords: { orderBy: { serviceDate: 'desc' }, take: 3 },
      tyres: { where: { status: { in: ['ACTIVE', 'WORN'] } } },
      loans: {
        include: {
          emiPayments: {
            where: { paymentStatus: { in: ['PENDING', 'OVERDUE'] } },
            orderBy: { dueDate: 'asc' },
            take: 3,
          },
        },
      },
    },
  });

  if (!vehicle) {
    throw new AppError(404, 'NOT_FOUND', 'Vehicle not found');
  }

  return {
    ...vehicle,
    assigned_driver: vehicle.driverAssignments[0]?.driver ?? null,
    driverAssignments: undefined,
  };
};

export const updateVehicle = async (
  user: AuthUser,
  vehicleId: number,
  input: {
    registration_number?: string;
    type?: string;
    manufacturer?: string;
    model?: string;
    purchase_date?: string | null;
    purchase_price?: number | null;
    current_odometer?: number;
    status?: VehicleStatus;
  },
) => {
  const existing = await prisma.vehicle.findFirst({
    where: { id: vehicleId, ownerId: user.ownerId },
  });
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Vehicle not found');
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.vehicle.update({
      where: { id: vehicleId },
      data: {
        ...(input.registration_number !== undefined
          ? { registrationNumber: input.registration_number.toUpperCase() }
          : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.manufacturer !== undefined ? { manufacturer: input.manufacturer } : {}),
        ...(input.model !== undefined ? { model: input.model } : {}),
        ...(input.purchase_date !== undefined
          ? { purchaseDate: input.purchase_date ? parseDateOnly(input.purchase_date) : null }
          : {}),
        ...(input.purchase_price !== undefined ? { purchasePrice: input.purchase_price } : {}),
        ...(input.current_odometer !== undefined
          ? { currentOdometer: input.current_odometer }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
    });

    await recordActivityLog(tx, {
      userId: user.userId,
      action: 'UPDATE_VEHICLE',
      entityType: 'vehicle',
      entityId: vehicleId,
      oldValue: { status: existing.status, currentOdometer: existing.currentOdometer },
      newValue: { status: updated.status, currentOdometer: updated.currentOdometer },
    });

    return updated;
  });
};

/** Reassigns a driver to a vehicle while preserving historical trip ownership (BR-03). */
export const assignDriverToVehicle = async (
  user: AuthUser,
  vehicleId: number,
  driverId: number,
) => {
  return prisma.$transaction(async (tx) => {
    const [vehicle, driver] = await Promise.all([
      tx.vehicle.findFirst({ where: { id: vehicleId, ownerId: user.ownerId } }),
      tx.driver.findFirst({ where: { id: driverId, ownerId: user.ownerId } }),
    ]);

    if (!vehicle) {
      throw new AppError(404, 'NOT_FOUND', 'Vehicle not found');
    }
    if (!driver) {
      throw new AppError(404, 'NOT_FOUND', 'Driver not found');
    }

    const now = new Date();
    const previousVehicleAssignment = await tx.vehicleDriverAssignment.findFirst({
      where: { vehicleId, assignedTo: null },
    });

    await tx.vehicleDriverAssignment.updateMany({
      where: {
        OR: [{ vehicleId }, { driverId }],
        assignedTo: null,
      },
      data: { assignedTo: now },
    });

    const assignment = await tx.vehicleDriverAssignment.create({
      data: {
        vehicleId,
        driverId,
        assignedFrom: now,
      },
      include: {
        vehicle: { select: { id: true, registrationNumber: true } },
        driver: { select: { id: true, name: true } },
      },
    });

    await recordActivityLog(tx, {
      userId: user.userId,
      action: 'ASSIGN_DRIVER',
      entityType: 'vehicle',
      entityId: vehicleId,
      oldValue: { driverId: previousVehicleAssignment?.driverId ?? null },
      newValue: { driverId },
    });

    return assignment;
  });
};

export const getVehicleHistory = async (
  ownerId: number,
  vehicleId: number,
  pagination: PaginationParams,
) => {
  const vehicle = await prisma.vehicle.findFirst({
    where: { id: vehicleId, ownerId },
  });
  if (!vehicle) {
    throw new AppError(404, 'NOT_FOUND', 'Vehicle not found');
  }

  const [trips, total] = await Promise.all([
    prisma.trip.findMany({
      where: { vehicleId },
      skip: pagination.skip,
      take: pagination.take,
      orderBy: [{ date: 'desc' }, { id: 'desc' }],
      include: {
        driver: { select: { id: true, name: true } },
        incomes: true,
        expenses: true,
      },
    }),
    prisma.trip.count({ where: { vehicleId } }),
  ]);

  return toPaginatedResponse(trips, pagination, total);
};

export const getVehicleProfitability = async (
  ownerId: number,
  vehicleId: number,
  from?: string,
  to?: string,
) => {
  const vehicle = await prisma.vehicle.findFirst({
    where: { id: vehicleId, ownerId },
  });
  if (!vehicle) {
    throw new AppError(404, 'NOT_FOUND', 'Vehicle not found');
  }

  const dateFilter: Prisma.DateTimeFilter | undefined =
    from || to
      ? {
          ...(from ? { gte: parseDateOnly(from) } : {}),
          ...(to ? { lte: parseDateOnly(to) } : {}),
        }
      : undefined;

  const [incomeAgg, approvedExpenseAgg, pendingExpenseAgg, maintenanceAgg, fuelAgg] =
    await Promise.all([
      prisma.tripIncome.aggregate({
        where: {
          trip: {
            vehicleId,
            ...(dateFilter ? { date: dateFilter } : {}),
          },
        },
        _sum: { amount: true },
      }),
      prisma.tripExpense.aggregate({
        where: {
          vehicleId,
          status: 'APPROVED',
          ...(dateFilter ? { date: dateFilter } : {}),
        },
        _sum: { amount: true },
      }),
      prisma.tripExpense.aggregate({
        where: {
          vehicleId,
          status: 'PENDING',
          ...(dateFilter ? { date: dateFilter } : {}),
        },
        _sum: { amount: true },
      }),
      prisma.maintenanceRecord.aggregate({
        where: {
          vehicleId,
          ...(dateFilter ? { date: dateFilter } : {}),
        },
        _sum: { cost: true },
      }),
      prisma.fuelRecord.aggregate({
        where: {
          vehicleId,
          ...(dateFilter ? { date: dateFilter } : {}),
        },
        _sum: { cost: true },
      }),
    ]);

  const totalIncome = Number(incomeAgg._sum.amount ?? 0);
  const approvedTripExpenses = Number(approvedExpenseAgg._sum.amount ?? 0);
  const pendingTripExpenses = Number(pendingExpenseAgg._sum.amount ?? 0);
  const maintenanceCost = Number(maintenanceAgg._sum.cost ?? 0);
  const fuelCost = Number(fuelAgg._sum.cost ?? 0);
  const totalApprovedExpenses = approvedTripExpenses + maintenanceCost + fuelCost;

  return {
    vehicle_id: vehicle.id,
    registration_number: vehicle.registrationNumber,
    total_income: totalIncome,
    approved_trip_expenses: approvedTripExpenses,
    pending_trip_expenses: pendingTripExpenses,
    maintenance_cost: maintenanceCost,
    fuel_cost: fuelCost,
    total_expenses: totalApprovedExpenses,
    operating_profit: totalIncome - totalApprovedExpenses,
  };
};

/** Validates and updates odometer reading (BR-02, BR-06, TC-07). */
export const updateVehicleOdometer = async (
  user: AuthUser,
  vehicleId: number,
  newReading: number,
) => {
  const vehicle = await assertVehicleAccess(user, vehicleId);

  if (newReading < vehicle.currentOdometer) {
    const owner = await prisma.owner.findUnique({ where: { id: user.ownerId } });
    await prisma.$transaction(async (tx) => {
      await recordActivityLog(tx, {
        userId: user.userId,
        action: 'ODOMETER_LOWER_FLAGGED',
        entityType: 'vehicle',
        entityId: vehicle.id,
        oldValue: { currentOdometer: vehicle.currentOdometer },
        newValue: { attemptedOdometer: newReading },
      });
      if (owner) {
        await createNotification(
          tx,
          owner.userId,
          'ODOMETER_ANOMALY',
          `Driver submitted lower odometer (${newReading} km vs ${vehicle.currentOdometer} km) for ${vehicle.registrationNumber}`,
        );
      }
    });

    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `Odometer reading (${newReading}) cannot be lower than current reading (${vehicle.currentOdometer})`,
    );
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.vehicle.update({
      where: { id: vehicle.id },
      data: { currentOdometer: newReading },
    });

    await recordActivityLog(tx, {
      userId: user.userId,
      action: 'UPDATE_ODOMETER',
      entityType: 'vehicle',
      entityId: vehicle.id,
      oldValue: { currentOdometer: vehicle.currentOdometer },
      newValue: { currentOdometer: newReading },
    });

    return updated;
  });
};
