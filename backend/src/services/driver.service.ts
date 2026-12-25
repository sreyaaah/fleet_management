import { prisma } from '../config/prisma';
import { AppError } from '../middleware/errorHandler';
import { AuthUser } from '../types/common';
import { recordActivityLog } from '../utils/audit';
import { hashPassword } from '../utils/crypto';
import { PaginationParams, toPaginatedResponse } from '../utils/pagination';
import { getActiveAssignedVehicle } from '../utils/vehicleScope';

export const listDrivers = async (ownerId: number, pagination: PaginationParams) => {
  const where = { ownerId };
  const [rows, total] = await Promise.all([
    prisma.driver.findMany({
      where,
      skip: pagination.skip,
      take: pagination.take,
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, mobileNumber: true, status: true } },
        assignments: {
          where: { assignedTo: null },
          include: {
            vehicle: {
              select: {
                id: true,
                registrationNumber: true,
                manufacturer: true,
                model: true,
                status: true,
              },
            },
          },
          take: 1,
        },
      },
    }),
    prisma.driver.count({ where }),
  ]);

  const data = rows.map((d) => ({
    ...d,
    mobile_number: d.user.mobileNumber,
    assigned_vehicle: d.assignments[0]?.vehicle ?? null,
    assignments: undefined,
  }));

  return toPaginatedResponse(data, pagination, total);
};

export const createDriver = async (
  user: AuthUser,
  input: {
    mobile_number: string;
    password?: string;
    name: string;
    license_number?: string;
    vehicle_id?: number;
  },
) => {
  const passwordHash = input.password ? await hashPassword(input.password) : null;

  return prisma.$transaction(async (tx) => {
    const createdUser = await tx.user.create({
      data: {
        mobileNumber: input.mobile_number.trim(),
        passwordHash,
        role: 'DRIVER',
        status: 'ACTIVE',
      },
    });

    const driver = await tx.driver.create({
      data: {
        userId: createdUser.id,
        ownerId: user.ownerId,
        name: input.name,
        licenseNumber: input.license_number ?? null,
        activeStatus: true,
      },
    });

    if (input.vehicle_id) {
      const vehicle = await tx.vehicle.findFirst({
        where: { id: input.vehicle_id, ownerId: user.ownerId },
      });
      if (!vehicle) {
        throw new AppError(404, 'NOT_FOUND', 'Vehicle not found');
      }

      await tx.vehicleDriverAssignment.updateMany({
        where: { vehicleId: vehicle.id, assignedTo: null },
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
      action: 'CREATE_DRIVER',
      entityType: 'driver',
      entityId: driver.id,
      newValue: { name: driver.name, mobileNumber: createdUser.mobileNumber },
    });

    return {
      ...driver,
      mobile_number: createdUser.mobileNumber,
    };
  });
};

export const updateDriver = async (
  user: AuthUser,
  driverId: number,
  input: { name?: string; license_number?: string | null },
) => {
  const existing = await prisma.driver.findFirst({
    where: { id: driverId, ownerId: user.ownerId },
  });
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Driver not found');
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.driver.update({
      where: { id: driverId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.license_number !== undefined ? { licenseNumber: input.license_number } : {}),
      },
    });

    await recordActivityLog(tx, {
      userId: user.userId,
      action: 'UPDATE_DRIVER',
      entityType: 'driver',
      entityId: driverId,
      oldValue: { name: existing.name, licenseNumber: existing.licenseNumber },
      newValue: { name: updated.name, licenseNumber: updated.licenseNumber },
    });

    return updated;
  });
};

export const updateDriverStatus = async (
  user: AuthUser,
  driverId: number,
  activeStatus: boolean,
) => {
  const existing = await prisma.driver.findFirst({
    where: { id: driverId, ownerId: user.ownerId },
  });
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Driver not found');
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.driver.update({
      where: { id: driverId },
      data: { activeStatus },
    });

    await tx.user.update({
      where: { id: existing.userId },
      data: { status: activeStatus ? 'ACTIVE' : 'INACTIVE' },
    });

    if (!activeStatus) {
      await tx.refreshToken.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await recordActivityLog(tx, {
      userId: user.userId,
      action: 'UPDATE_DRIVER_STATUS',
      entityType: 'driver',
      entityId: driverId,
      oldValue: { activeStatus: existing.activeStatus },
      newValue: { activeStatus },
    });

    return updated;
  });
};

export const getDriverActivity = async (ownerId: number, driverId: number) => {
  const driver = await prisma.driver.findFirst({
    where: { id: driverId, ownerId },
    include: {
      user: { select: { mobileNumber: true } },
    },
  });
  if (!driver) {
    throw new AppError(404, 'NOT_FOUND', 'Driver not found');
  }

  const [assignedVehicle, tripCount, recentTrips, recentExpenses] = await Promise.all([
    getActiveAssignedVehicle(driver.id),
    prisma.trip.count({ where: { driverId } }),
    prisma.trip.findMany({
      where: { driverId },
      orderBy: [{ date: 'desc' }, { id: 'desc' }],
      take: 10,
      include: { vehicle: { select: { id: true, registrationNumber: true } } },
    }),
    prisma.tripExpense.findMany({
      where: { driverId },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
  ]);

  return {
    driver: {
      id: driver.id,
      name: driver.name,
      mobile_number: driver.user.mobileNumber,
      license_number: driver.licenseNumber,
      active_status: driver.activeStatus,
    },
    assigned_vehicle: assignedVehicle,
    total_trips: tripCount,
    recent_trips: recentTrips,
    recent_expenses: recentExpenses,
  };
};

export const getMyAssignedVehicle = async (driverId: number) => {
  const vehicle = await getActiveAssignedVehicle(driverId);
  if (!vehicle) {
    throw new AppError(404, 'NOT_FOUND', 'No vehicle is currently assigned to you');
  }
  return vehicle;
};

export const getMyProfile = async (driverId: number) => {
  const driver = await prisma.driver.findUnique({
    where: { id: driverId },
    include: {
      user: { select: { id: true, mobileNumber: true, role: true, status: true } },
    },
  });
  if (!driver) {
    throw new AppError(404, 'NOT_FOUND', 'Driver profile not found');
  }

  const assignedVehicle = await getActiveAssignedVehicle(driver.id);

  return {
    id: driver.id,
    user_id: driver.userId,
    name: driver.name,
    mobile_number: driver.user.mobileNumber,
    license_number: driver.licenseNumber,
    active_status: driver.activeStatus,
    assigned_vehicle: assignedVehicle,
  };
};

export const updateMyProfile = async (
  driverId: number,
  input: { name?: string; license_number?: string | null },
) => {
  return prisma.driver.update({
    where: { id: driverId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.license_number !== undefined ? { licenseNumber: input.license_number } : {}),
    },
  });
};

export const listMyExpenses = async (driverId: number, pagination: PaginationParams) => {
  const where = { driverId };
  const [rows, total] = await Promise.all([
    prisma.tripExpense.findMany({
      where,
      skip: pagination.skip,
      take: pagination.take,
      orderBy: [{ date: 'desc' }, { id: 'desc' }],
      include: {
        trip: { select: { id: true, fromLocation: true, toLocation: true, date: true } },
        vehicle: { select: { id: true, registrationNumber: true } },
      },
    }),
    prisma.tripExpense.count({ where }),
  ]);

  return toPaginatedResponse(rows, pagination, total);
};
