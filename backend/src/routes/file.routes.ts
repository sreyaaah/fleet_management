import fs from 'fs';
import path from 'path';
import { Request, Response, Router } from 'express';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { authenticate } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { asyncHandler } from '../utils/asyncHandler';
import { getActiveAssignedVehicle } from '../utils/vehicleScope';

const fileRouter = Router();

fileRouter.use(authenticate);

/** Serves uploaded receipts/documents via authenticated proxy after ownership verification (Doc 16 §4). */
fileRouter.get('/:folder/:filename', asyncHandler(async (req: Request, res: Response) => {
  const folder = String(req.params.folder);
  const filename = path.basename(String(req.params.filename));

  if (folder !== 'receipts' && folder !== 'documents') {
    throw new AppError(404, 'NOT_FOUND', 'File not found');
  }

  const protectedUrl = `/api/v1/files/${folder}/${filename}`;
  const user = req.user!;

  let authorized = false;
  if (folder === 'receipts') {
    const [expense, fuel] = await Promise.all([
      prisma.tripExpense.findFirst({
        where: { receiptUrl: protectedUrl, vehicle: { ownerId: user.ownerId } },
      }),
      prisma.fuelRecord.findFirst({
        where: { receiptUrl: protectedUrl, vehicle: { ownerId: user.ownerId } },
      }),
    ]);

    if (user.role === 'OWNER') {
      authorized = Boolean(expense || fuel);
    } else if (user.driverId) {
      authorized =
        expense?.driverId === user.driverId || fuel?.driverId === user.driverId;
    }
  } else {
    const [doc, ins, permit] = await Promise.all([
      prisma.document.findFirst({
        where: { documentUrl: protectedUrl, vehicle: { ownerId: user.ownerId } },
      }),
      prisma.insurance.findFirst({
        where: { documentUrl: protectedUrl, vehicle: { ownerId: user.ownerId } },
      }),
      prisma.permit.findFirst({
        where: { documentUrl: protectedUrl, vehicle: { ownerId: user.ownerId } },
      }),
    ]);

    if (user.role === 'OWNER') {
      authorized = Boolean(doc || ins || permit);
    } else if (user.driverId) {
      const assigned = await getActiveAssignedVehicle(user.driverId);
      const targetVehicleId = doc?.vehicleId ?? ins?.vehicleId ?? permit?.vehicleId;
      authorized = Boolean(assigned && targetVehicleId === assigned.id);
    }
  }

  if (!authorized) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this file');
  }

  const filePath = path.join(env.uploadDir, folder, filename);
  if (!fs.existsSync(filePath)) {
    throw new AppError(404, 'NOT_FOUND', 'File not found');
  }

  res.sendFile(filePath);
}));

export default fileRouter;
