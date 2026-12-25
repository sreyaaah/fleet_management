import { Router } from 'express';
import {
  assignDriverController,
  createVehicleController,
  getVehicleDetailController,
  getVehicleHistoryController,
  getVehicleProfitabilityController,
  listVehiclesController,
  updateOdometerController,
  updateVehicleController,
} from '../controllers/vehicle.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import {
  assignDriverSchema,
  createVehicleSchema,
  updateOdometerSchema,
  updateVehicleSchema,
} from '../validators/vehicle.validator';

const vehicleRouter = Router();

vehicleRouter.use(authenticate);

vehicleRouter.get('/', requireRole('OWNER'), listVehiclesController);
vehicleRouter.post('/', requireRole('OWNER'), validateBody(createVehicleSchema), createVehicleController);
vehicleRouter.get('/:id', requireRole('OWNER'), getVehicleDetailController);
vehicleRouter.put('/:id', requireRole('OWNER'), validateBody(updateVehicleSchema), updateVehicleController);
vehicleRouter.post(
  '/:id/assign-driver',
  requireRole('OWNER'),
  validateBody(assignDriverSchema),
  assignDriverController,
);
vehicleRouter.get('/:id/history', requireRole('OWNER'), getVehicleHistoryController);
vehicleRouter.get('/:id/profitability', requireRole('OWNER'), getVehicleProfitabilityController);
vehicleRouter.post(
  '/:id/odometer',
  requireRole('DRIVER'),
  validateBody(updateOdometerSchema),
  updateOdometerController,
);

export default vehicleRouter;
