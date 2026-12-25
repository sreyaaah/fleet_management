import * as financeService from '../services/finance.service';
import { asyncHandler } from '../utils/asyncHandler';
import { parsePagination } from '../utils/pagination';
import { parseIdParam } from '../utils/vehicleScope';

export const listLoansController = asyncHandler(async (req, res) => {
  const pagination = parsePagination(req.query as Record<string, unknown>);
  const vehicleId = req.query.vehicle_id ? Number(req.query.vehicle_id) : undefined;
  const result = await financeService.listLoans(req.user!.ownerId, pagination, vehicleId);
  res.status(200).json(result);
});

export const createLoanController = asyncHandler(async (req, res) => {
  const created = await financeService.createLoan(req.user!, req.body);
  res.status(201).json(created);
});

export const getLoanEmiScheduleController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'loan id');
  const schedule = await financeService.getLoanEmiSchedule(req.user!.ownerId, id);
  res.status(200).json(schedule);
});

export const updateEmiPaymentController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'emi id');
  const updated = await financeService.updateEmiPayment(req.user!, id, req.body);
  res.status(200).json(updated);
});

export const getDashboardSummaryController = asyncHandler(async (req, res) => {
  const summary = await financeService.getDashboardSummary(req.user!.ownerId);
  res.status(200).json(summary);
});

export const getProfitabilityReportController = asyncHandler(async (req, res) => {
  const from = typeof req.query.from === 'string' ? req.query.from : undefined;
  const to = typeof req.query.to === 'string' ? req.query.to : undefined;
  const report = await financeService.getProfitabilityReport(req.user!.ownerId, from, to);
  res.status(200).json(report);
});
