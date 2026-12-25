import { Router } from 'express';
import {
  createFuelRecordController,
  listFuelRecordsController,
} from '../controllers/fuel.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { uploadReceipt } from '../middleware/upload';
import { validateBody } from '../middleware/validate';
import { createFuelRecordSchema } from '../validators/fuel.validator';

const fuelRouter = Router();

fuelRouter.use(authenticate);

fuelRouter.get('/', requireRole('OWNER'), listFuelRecordsController);
fuelRouter.post(
  '/',
  requireRole('DRIVER', 'OWNER'),
  uploadReceipt.single('receipt'),
  validateBody(createFuelRecordSchema),
  createFuelRecordController,
);

export default fuelRouter;
