import { Router } from 'express';
import authRouter from './auth.routes';
import {
  activityRouter,
  alertRouter,
  auditLogRouter,
  customerRouter,
  notificationRouter,
  vendorRouter,
} from './directory.routes';
import driverRouter from './driver.routes';
import expenseRouter from './expense.routes';
import fileRouter from './file.routes';
import { emiRouter, loanRouter, reportRouter } from './finance.routes';
import {
  documentRouter,
  insuranceRouter,
  maintenanceRouter,
  permitRouter,
  serviceRouter,
  tyreRouter,
} from './fleetOps.routes';
import fuelRouter from './fuel.routes';
import healthRouter from './health.routes';
import tripRouter from './trip.routes';
import vehicleRouter from './vehicle.routes';

const rootRouter = Router();
const v1Router = Router();

rootRouter.use('/health', healthRouter);

v1Router.use('/health', healthRouter);
v1Router.use('/auth', authRouter);
v1Router.use('/vehicles', vehicleRouter);
v1Router.use('/drivers', driverRouter);
v1Router.use('/trips', tripRouter);
v1Router.use('/expenses', expenseRouter);
v1Router.use('/fuel-records', fuelRouter);
v1Router.use('/maintenance-records', maintenanceRouter);
v1Router.use('/service-records', serviceRouter);
v1Router.use('/insurance', insuranceRouter);
v1Router.use('/permits', permitRouter);
v1Router.use('/documents', documentRouter);
v1Router.use('/tyres', tyreRouter);
v1Router.use('/loans', loanRouter);
v1Router.use('/emi-payments', emiRouter);
v1Router.use('/reports', reportRouter);
v1Router.use('/customers', customerRouter);
v1Router.use('/vendors', vendorRouter);
v1Router.use('/notifications', notificationRouter);
v1Router.use('/activity-feed', activityRouter);
v1Router.use('/audit-logs', auditLogRouter);
v1Router.use('/alerts', alertRouter);
v1Router.use('/files', fileRouter);

rootRouter.use('/api/v1', v1Router);

export default rootRouter;
