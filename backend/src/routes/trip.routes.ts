import { Router } from 'express';
import {
  addTripExpenseController,
  addTripIncomeController,
  createTripController,
  getTripDetailController,
  listTripsController,
  updateTripStatusController,
} from '../controllers/trip.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { uploadReceipt } from '../middleware/upload';
import { validateBody } from '../middleware/validate';
import { createTripExpenseSchema } from '../validators/expense.validator';
import {
  createTripIncomeSchema,
  createTripSchema,
  updateTripStatusSchema,
} from '../validators/trip.validator';

const tripRouter = Router();

tripRouter.use(authenticate);

tripRouter.get('/', requireRole('OWNER', 'DRIVER'), listTripsController);
tripRouter.post('/', requireRole('OWNER', 'DRIVER'), validateBody(createTripSchema), createTripController);
tripRouter.get('/:id', requireRole('OWNER', 'DRIVER'), getTripDetailController);
tripRouter.patch(
  '/:id/status',
  requireRole('OWNER', 'DRIVER'),
  validateBody(updateTripStatusSchema),
  updateTripStatusController,
);
tripRouter.post(
  '/:id/income',
  requireRole('OWNER', 'DRIVER'),
  validateBody(createTripIncomeSchema),
  addTripIncomeController,
);
tripRouter.post(
  '/:id/expenses',
  requireRole('OWNER', 'DRIVER'),
  uploadReceipt.single('receipt'),
  validateBody(createTripExpenseSchema),
  addTripExpenseController,
);

export default tripRouter;
