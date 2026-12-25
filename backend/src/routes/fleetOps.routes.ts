import { Router } from 'express';
import {
  createDocumentController,
  createInsuranceController,
  createMaintenanceController,
  createPermitController,
  createServiceController,
  createTyreController,
  listDocumentsController,
  listInsuranceController,
  listMaintenanceController,
  listPermitsController,
  listServiceController,
  listTyresController,
} from '../controllers/fleetOps.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { uploadDocument } from '../middleware/upload';
import { validateBody } from '../middleware/validate';
import {
  createDocumentSchema,
  createInsuranceSchema,
  createMaintenanceSchema,
  createPermitSchema,
  createServiceSchema,
  createTyreSchema,
} from '../validators/fleetOps.validator';

export const maintenanceRouter = Router();
maintenanceRouter.use(authenticate, requireRole('OWNER'));
maintenanceRouter.get('/', listMaintenanceController);
maintenanceRouter.post('/', validateBody(createMaintenanceSchema), createMaintenanceController);

export const serviceRouter = Router();
serviceRouter.use(authenticate, requireRole('OWNER'));
serviceRouter.get('/', listServiceController);
serviceRouter.post('/', validateBody(createServiceSchema), createServiceController);

export const insuranceRouter = Router();
insuranceRouter.use(authenticate, requireRole('OWNER'));
insuranceRouter.get('/', listInsuranceController);
insuranceRouter.post(
  '/',
  uploadDocument.single('document'),
  validateBody(createInsuranceSchema),
  createInsuranceController,
);

export const permitRouter = Router();
permitRouter.use(authenticate, requireRole('OWNER'));
permitRouter.get('/', listPermitsController);
permitRouter.post(
  '/',
  uploadDocument.single('document'),
  validateBody(createPermitSchema),
  createPermitController,
);

export const documentRouter = Router();
documentRouter.use(authenticate);
documentRouter.get('/', requireRole('OWNER', 'DRIVER'), listDocumentsController);
documentRouter.post(
  '/',
  requireRole('OWNER'),
  uploadDocument.single('document'),
  validateBody(createDocumentSchema),
  createDocumentController,
);

export const tyreRouter = Router();
tyreRouter.use(authenticate, requireRole('OWNER'));
tyreRouter.get('/', listTyresController);
tyreRouter.post('/', validateBody(createTyreSchema), createTyreController);
