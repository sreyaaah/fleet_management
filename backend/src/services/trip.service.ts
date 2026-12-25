import { Prisma, TripStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../middleware/errorHandler';
import { AuthUser } from '../types/common';
import { createNotification, recordActivityLog } from '../utils/audit';
import { parseDateOnly } from '../utils/date';
import { PaginationParams, toPaginatedResponse } from '../utils/pagination';
import { getActiveAssignedVehicle } from '../utils/vehicleScope';

const ensureTripAccess = async (user: AuthUser, tripId: number) => {
  const trip = await prisma.trip.findUnique({
    where: { id: tripId },
    include: {
      vehicle: true,
      driver: { select: { id: true, name: true } },
      customer: { select: { id: true, name: true, company: true } },
      incomes: { orderBy: { createdAt: 'desc' } },
      expenses: { orderBy: { createdAt: 'desc' } },
    },
  });

  if (!trip || trip.vehicle.ownerId !== user.ownerId) {
    throw new AppError(404, 'NOT_FOUND', 'Trip not found');
  }

  if (user.role === 'DRIVER') {
    if (!user.driverId || trip.driverId !== user.driverId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only access your own trips');
    }
    const activeVehicle = await getActiveAssignedVehicle(user.driverId);
    if (!activeVehicle || activeVehicle.id !== trip.vehicleId) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Trip does not belong to your currently assigned vehicle',
      );
    }
  }

  return trip;
};

export const listTrips = async (
  user: AuthUser,
  pagination: PaginationParams,
  filters: { status?: TripStatus; vehicleId?: number; driverId?: number },
) => {
  const where: Prisma.TripWhereInput = {
    vehicle: { ownerId: user.ownerId },
    ...(filters.status ? { status: filters.status } : {}),
  };

  if (user.role === 'DRIVER') {
    where.driverId = user.driverId;
    const activeVehicle = user.driverId
      ? await getActiveAssignedVehicle(user.driverId)
      : null;
    where.vehicleId = activeVehicle ? activeVehicle.id : -1;
  } else {
    if (filters.vehicleId) where.vehicleId = filters.vehicleId;
    if (filters.driverId) where.driverId = filters.driverId;
  }

  const [rows, total] = await Promise.all([
    prisma.trip.findMany({
      where,
      skip: pagination.skip,
      take: pagination.take,
      orderBy: [{ date: 'desc' }, { id: 'desc' }],
      include: {
        vehicle: { select: { id: true, registrationNumber: true, model: true } },
        driver: { select: { id: true, name: true } },
        customer: { select: { id: true, name: true } },
        _count: { select: { incomes: true, expenses: true } },
      },
    }),
    prisma.trip.count({ where }),
  ]);

  return toPaginatedResponse(rows, pagination, total);
};

export const createTrip = async (
  user: AuthUser,
  input: {
    vehicle_id?: number;
    driver_id?: number;
    date?: string;
    starting_km: number;
    from_location: string;
    to_location: string;
    customer_id?: number;
  },
) => {
  let targetVehicleId = input.vehicle_id;
  let targetDriverId = input.driver_id;

  if (user.role === 'DRIVER') {
    const activeVehicle = await getActiveAssignedVehicle(user.driverId!);
    if (!activeVehicle) {
      throw new AppError(400, 'VALIDATION_ERROR', 'No vehicle is currently assigned to you');
    }
    if (targetVehicleId !== undefined && targetVehicleId !== activeVehicle.id) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Drivers can only start trips for their currently assigned vehicle',
      );
    }
    targetVehicleId = activeVehicle.id;
    targetDriverId = user.driverId!;
  } else {
    if (!targetVehicleId) {
      throw new AppError(400, 'VALIDATION_ERROR', 'vehicle_id is required');
    }
    const vehicle = await prisma.vehicle.findFirst({
      where: { id: targetVehicleId, ownerId: user.ownerId },
    });
    if (!vehicle) {
      throw new AppError(404, 'NOT_FOUND', 'Vehicle not found');
    }
    if (!targetDriverId) {
      const assignment = await prisma.vehicleDriverAssignment.findFirst({
        where: { vehicleId: targetVehicleId, assignedTo: null },
      });
      if (!assignment) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'driver_id is required when no driver is assigned to this vehicle',
        );
      }
      targetDriverId = assignment.driverId;
    } else {
      const driver = await prisma.driver.findFirst({
        where: { id: targetDriverId, ownerId: user.ownerId },
      });
      if (!driver) {
        throw new AppError(404, 'NOT_FOUND', 'Driver not found');
      }
    }
  }

  const vehicle = await prisma.vehicle.findUnique({ where: { id: targetVehicleId } });
  if (!vehicle) {
    throw new AppError(404, 'NOT_FOUND', 'Vehicle not found');
  }

  if (input.customer_id) {
    const customer = await prisma.customer.findFirst({
      where: { id: input.customer_id, ownerId: user.ownerId },
    });
    if (!customer) {
      throw new AppError(404, 'NOT_FOUND', 'Customer not found');
    }
  }

  // BR-06 odometer check
  if (input.starting_km < vehicle.currentOdometer) {
    const owner = await prisma.owner.findUnique({ where: { id: user.ownerId } });
    await prisma.$transaction(async (tx) => {
      await recordActivityLog(tx, {
        userId: user.userId,
        action: 'TRIP_ODOMETER_LOWER_FLAGGED',
        entityType: 'vehicle',
        entityId: vehicle.id,
        oldValue: { currentOdometer: vehicle.currentOdometer },
        newValue: { attemptedStartingKm: input.starting_km },
      });
      if (owner) {
        await createNotification(
          tx,
          owner.userId,
          'ODOMETER_ANOMALY',
          `Trip start KM (${input.starting_km}) is lower than current odometer (${vehicle.currentOdometer}) on ${vehicle.registrationNumber}`,
        );
      }
    });

    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `Starting KM (${input.starting_km}) cannot be lower than current odometer (${vehicle.currentOdometer})`,
    );
  }

  const tripDate = input.date ? parseDateOnly(input.date) : parseDateOnly(new Date().toISOString().slice(0, 10));

  return prisma.$transaction(async (tx) => {
    const trip = await tx.trip.create({
      data: {
        vehicleId: targetVehicleId!,
        driverId: targetDriverId!,
        date: tripDate,
        startingKm: input.starting_km,
        fromLocation: input.from_location,
        toLocation: input.to_location,
        customerId: input.customer_id ?? null,
        status: 'ACTIVE',
      },
      include: {
        vehicle: { select: { id: true, registrationNumber: true, model: true } },
        driver: { select: { id: true, name: true } },
      },
    });

    if (input.starting_km > vehicle.currentOdometer) {
      await tx.vehicle.update({
        where: { id: vehicle.id },
        data: { currentOdometer: input.starting_km },
      });
    }

    await recordActivityLog(tx, {
      userId: user.userId,
      action: 'CREATE_TRIP',
      entityType: 'trip',
      entityId: trip.id,
      newValue: {
        vehicleId: trip.vehicleId,
        driverId: trip.driverId,
        startingKm: trip.startingKm,
      },
    });

    return trip;
  });
};

export const getTripDetail = async (user: AuthUser, tripId: number) => {
  const trip = await ensureTripAccess(user, tripId);

  const totalIncome = trip.incomes.reduce((sum, item) => sum + Number(item.amount), 0);
  const approvedExpenses = trip.expenses
    .filter((e) => e.status === 'APPROVED')
    .reduce((sum, e) => sum + Number(e.amount), 0);
  const pendingExpenses = trip.expenses
    .filter((e) => e.status === 'PENDING')
    .reduce((sum, e) => sum + Number(e.amount), 0);

  return {
    ...trip,
    summary: {
      total_income: totalIncome,
      approved_expenses: approvedExpenses,
      pending_expenses: pendingExpenses,
      ...(user.role === 'OWNER' ? { trip_margin: totalIncome - approvedExpenses } : {}),
    },
  };
};

export const updateTripStatus = async (
  user: AuthUser,
  tripId: number,
  input: { status: TripStatus; ending_km?: number },
) => {
  const trip = await ensureTripAccess(user, tripId);

  if (input.ending_km !== undefined && input.ending_km < trip.startingKm) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `Ending KM (${input.ending_km}) cannot be less than starting KM (${trip.startingKm})`,
    );
  }

  if (input.ending_km !== undefined && input.ending_km < trip.vehicle.currentOdometer) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `Ending KM (${input.ending_km}) cannot be lower than current odometer (${trip.vehicle.currentOdometer})`,
    );
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.trip.update({
      where: { id: trip.id },
      data: {
        status: input.status,
        ...(input.ending_km !== undefined ? { endingKm: input.ending_km } : {}),
      },
    });

    if (input.ending_km !== undefined && input.ending_km > trip.vehicle.currentOdometer) {
      await tx.vehicle.update({
        where: { id: trip.vehicleId },
        data: { currentOdometer: input.ending_km },
      });
    }

    if (input.status === 'COMPLETED') {
      const owner = await tx.owner.findUnique({ where: { id: user.ownerId } });
      if (owner && user.role === 'DRIVER') {
        await createNotification(
          tx,
          owner.userId,
          'TRIP_COMPLETED',
          `Trip #${trip.id} (${trip.fromLocation} -> ${trip.toLocation}) completed by ${trip.driver.name}`,
        );
      }
    }

    await recordActivityLog(tx, {
      userId: user.userId,
      action: 'UPDATE_TRIP_STATUS',
      entityType: 'trip',
      entityId: trip.id,
      oldValue: { status: trip.status, endingKm: trip.endingKm },
      newValue: { status: updated.status, endingKm: updated.endingKm },
    });

    return updated;
  });
};

export const addTripIncome = async (
  user: AuthUser,
  tripId: number,
  input: {
    amount: number;
    income_type: string;
    payment_status: string;
    notes?: string;
  },
) => {
  const trip = await ensureTripAccess(user, tripId);

  return prisma.$transaction(async (tx) => {
    const income = await tx.tripIncome.create({
      data: {
        tripId: trip.id,
        amount: input.amount,
        incomeType: input.income_type,
        paymentStatus: input.payment_status,
        notes: input.notes ?? null,
      },
    });

    if (user.role === 'DRIVER') {
      const owner = await tx.owner.findUnique({ where: { id: user.ownerId } });
      if (owner) {
        await createNotification(
          tx,
          owner.userId,
          'INCOME_RECORDED',
          `Driver ${trip.driver.name} recorded income of ${input.amount} on trip #${trip.id}`,
        );
      }
    }

    await recordActivityLog(tx, {
      userId: user.userId,
      action: 'ADD_TRIP_INCOME',
      entityType: 'trip_income',
      entityId: income.id,
      newValue: { tripId: trip.id, amount: input.amount, incomeType: input.income_type },
    });

    return income;
  });
};
