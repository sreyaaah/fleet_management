import { Router } from 'express';
import {
  createLoanController,
  getDashboardSummaryController,
  getLoanEmiScheduleController,
  getProfitabilityReportController,
  listLoansController,
  updateEmiPaymentController,
} from '../controllers/finance.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { createLoanSchema, updateEmiPaymentSchema } from '../validators/finance.validator';

export const loanRouter = Router();
loanRouter.use(authenticate, requireRole('OWNER'));
loanRouter.get('/', listLoansController);
loanRouter.post('/', validateBody(createLoanSchema), createLoanController);
loanRouter.get('/:id/emi-schedule', getLoanEmiScheduleController);

export const emiRouter = Router();
emiRouter.use(authenticate, requireRole('OWNER'));
emiRouter.patch('/:id', validateBody(updateEmiPaymentSchema), updateEmiPaymentController);

export const reportRouter = Router();
reportRouter.use(authenticate, requireRole('OWNER'));
reportRouter.get('/summary', getDashboardSummaryController);
reportRouter.get('/profitability', getProfitabilityReportController);
