import { Router } from 'express';
import {
  createDriverController,
  getDriverActivityController,
  getMyProfileController,
  getMyVehicleController,
  listDriversController,
  listMyExpensesController,
  updateDriverController,
  updateDriverStatusController,
  updateMyProfileController,
} from '../controllers/driver.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import {
  createDriverSchema,
  updateDriverProfileSchema,
  updateDriverSchema,
  updateDriverStatusSchema,
} from '../validators/driver.validator';

const driverRouter = Router();

driverRouter.use(authenticate);

// Driver self-service routes registered before /:id routes
driverRouter.get('/me/vehicle', requireRole('DRIVER'), getMyVehicleController);
driverRouter.get('/me/profile', requireRole('DRIVER'), getMyProfileController);
driverRouter.put(
  '/me/profile',
  requireRole('DRIVER'),
  validateBody(updateDriverProfileSchema),
  updateMyProfileController,
);
driverRouter.get('/me/expenses', requireRole('DRIVER'), listMyExpensesController);

// Owner driver management routes
driverRouter.get('/', requireRole('OWNER'), listDriversController);
driverRouter.post('/', requireRole('OWNER'), validateBody(createDriverSchema), createDriverController);
driverRouter.put('/:id', requireRole('OWNER'), validateBody(updateDriverSchema), updateDriverController);
driverRouter.patch(
  '/:id/status',
  requireRole('OWNER'),
  validateBody(updateDriverStatusSchema),
  updateDriverStatusController,
);
driverRouter.get('/:id/activity', requireRole('OWNER'), getDriverActivityController);

export default driverRouter;
