import * as expenseService from '../services/expense.service';
import { asyncHandler } from '../utils/asyncHandler';
import { parsePagination } from '../utils/pagination';
import { parseIdParam } from '../utils/vehicleScope';

export const listExpensesController = asyncHandler(async (req, res) => {
  const pagination = parsePagination(req.query as Record<string, unknown>);
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const vehicleId = req.query.vehicle_id ? Number(req.query.vehicle_id) : undefined;
  const tripId = req.query.trip_id ? Number(req.query.trip_id) : undefined;

  const result = await expenseService.listExpenses(req.user!.ownerId, pagination, {
    status,
    vehicleId,
    tripId,
  });
  res.status(200).json(result);
});

export const getExpenseDetailController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'expense id');
  const expense = await expenseService.getExpenseDetail(req.user!, id);
  res.status(200).json(expense);
});

export const editPendingExpenseController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'expense id');
  const updated = await expenseService.editPendingExpense(req.user!, id, req.body);
  res.status(200).json(updated);
});

export const approveExpenseController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'expense id');
  const { remarks } = (req.body ?? {}) as { remarks?: string };
  const result = await expenseService.approveExpense(req.user!, id, remarks);
  res.status(200).json(result);
});

export const rejectExpenseController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'expense id');
  const { remarks } = (req.body ?? {}) as { remarks?: string };
  const result = await expenseService.rejectExpense(req.user!, id, remarks);
  res.status(200).json(result);
});

export const requestCorrectionController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'expense id');
  const { remarks } = req.body as { remarks: string };
  const result = await expenseService.requestCorrection(req.user!, id, remarks);
  res.status(200).json(result);
});

export const ownerEditExpenseController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'expense id');
  const updated = await expenseService.ownerEditExpense(req.user!, id, req.body);
  res.status(200).json(updated);
});
