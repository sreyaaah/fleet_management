import { Router } from 'express';
import {
  createCustomerController,
  createVendorController,
  getActivityFeedController,
  listAuditLogsController,
  listCustomersController,
  listNotificationsController,
  listVendorsController,
  markNotificationReadController,
  triggerAlertsController,
} from '../controllers/directory.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { createCustomerSchema, createVendorSchema } from '../validators/directory.validator';

export const customerRouter = Router();
customerRouter.use(authenticate, requireRole('OWNER'));
customerRouter.get('/', listCustomersController);
customerRouter.post('/', validateBody(createCustomerSchema), createCustomerController);

export const vendorRouter = Router();
vendorRouter.use(authenticate, requireRole('OWNER'));
vendorRouter.get('/', listVendorsController);
vendorRouter.post('/', validateBody(createVendorSchema), createVendorController);

export const notificationRouter = Router();
notificationRouter.use(authenticate, requireRole('OWNER', 'DRIVER'));
notificationRouter.get('/', listNotificationsController);
notificationRouter.patch('/:id/read', markNotificationReadController);

export const activityRouter = Router();
activityRouter.use(authenticate, requireRole('OWNER'));
activityRouter.get('/', getActivityFeedController);

export const auditLogRouter = Router();
auditLogRouter.use(authenticate, requireRole('OWNER'));
auditLogRouter.get('/', listAuditLogsController);

export const alertRouter = Router();
alertRouter.use(authenticate, requireRole('OWNER'));
alertRouter.post('/run', triggerAlertsController);
