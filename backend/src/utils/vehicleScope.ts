import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../middleware/errorHandler';
import { AuthUser } from '../types/common';

type DbClient = Prisma.TransactionClient | typeof prisma;

/** Resolves the single currently assigned vehicle for a Driver (BR-02). */
export const getActiveAssignedVehicle = async (
  driverId: number,
  db: DbClient = prisma,
) => {
  const assignment = await db.vehicleDriverAssignment.findFirst({
    where: {
      driverId,
      assignedTo: null,
    },
    include: {
      vehicle: true,
    },
  });

  return assignment?.vehicle ?? null;
};

/** Ensures the caller owns (Owner) or is currently assigned to (Driver) the target vehicle (BR-01, BR-02). */
export const assertVehicleAccess = async (
  user: AuthUser,
  vehicleId: number,
  db: DbClient = prisma,
) => {
  const vehicle = await db.vehicle.findUnique({
    where: { id: vehicleId },
  });

  if (!vehicle || vehicle.ownerId !== user.ownerId) {
    throw new AppError(404, 'NOT_FOUND', 'Vehicle not found');
  }

  if (user.role === 'DRIVER') {
    if (!user.driverId) {
      throw new AppError(403, 'FORBIDDEN', 'Driver profile not found');
    }
    const activeAssignment = await db.vehicleDriverAssignment.findFirst({
      where: {
        vehicleId: vehicle.id,
        driverId: user.driverId,
        assignedTo: null,
      },
    });
    if (!activeAssignment) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Drivers can only access the vehicle currently assigned to them',
      );
    }
  }

  return vehicle;
};

/** Parses positive integer route params like :id. */
export const parseIdParam = (raw: string | string[] | undefined, label = 'ID'): number => {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', `Invalid ${label}`);
  }
  return parsed;
};
