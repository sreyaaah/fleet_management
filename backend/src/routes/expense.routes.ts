import { Router } from 'express';
import {
  approveExpenseController,
  editPendingExpenseController,
  getExpenseDetailController,
  listExpensesController,
  ownerEditExpenseController,
  rejectExpenseController,
  requestCorrectionController,
} from '../controllers/expense.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import {
  approveRejectExpenseSchema,
  editPendingExpenseSchema,
  ownerEditExpenseSchema,
  requestCorrectionSchema,
} from '../validators/expense.validator';

const expenseRouter = Router();

expenseRouter.use(authenticate);

expenseRouter.get('/', requireRole('OWNER'), listExpensesController);
expenseRouter.get('/:id', requireRole('OWNER', 'DRIVER'), getExpenseDetailController);
expenseRouter.patch(
  '/:id',
  requireRole('DRIVER'),
  validateBody(editPendingExpenseSchema),
  editPendingExpenseController,
);
expenseRouter.post(
  '/:id/approve',
  requireRole('OWNER'),
  validateBody(approveRejectExpenseSchema),
  approveExpenseController,
);
expenseRouter.post(
  '/:id/reject',
  requireRole('OWNER'),
  validateBody(approveRejectExpenseSchema),
  rejectExpenseController,
);
expenseRouter.post(
  '/:id/request-correction',
  requireRole('DRIVER'),
  validateBody(requestCorrectionSchema),
  requestCorrectionController,
);
expenseRouter.put(
  '/:id/owner-edit',
  requireRole('OWNER'),
  validateBody(ownerEditExpenseSchema),
  ownerEditExpenseController,
);

export default expenseRouter;
