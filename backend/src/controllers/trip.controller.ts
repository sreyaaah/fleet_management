import { TripStatus } from '@prisma/client';
import * as expenseService from '../services/expense.service';
import * as tripService from '../services/trip.service';
import { asyncHandler } from '../utils/asyncHandler';
import { parsePagination } from '../utils/pagination';
import { parseIdParam } from '../utils/vehicleScope';

export const listTripsController = asyncHandler(async (req, res) => {
  const pagination = parsePagination(req.query as Record<string, unknown>);
  const status = req.query.status as TripStatus | undefined;
  const vehicleId = req.query.vehicle_id ? Number(req.query.vehicle_id) : undefined;
  const driverId = req.query.driver_id ? Number(req.query.driver_id) : undefined;
  const result = await tripService.listTrips(req.user!, pagination, {
    status,
    vehicleId,
    driverId,
  });
  res.status(200).json(result);
});

export const createTripController = asyncHandler(async (req, res) => {
  const trip = await tripService.createTrip(req.user!, req.body);
  res.status(201).json(trip);
});

export const getTripDetailController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'trip id');
  const trip = await tripService.getTripDetail(req.user!, id);
  res.status(200).json(trip);
});

export const updateTripStatusController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'trip id');
  const updated = await tripService.updateTripStatus(req.user!, id, req.body);
  res.status(200).json(updated);
});

export const addTripIncomeController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'trip id');
  const income = await tripService.addTripIncome(req.user!, id, req.body);
  res.status(201).json(income);
});

export const addTripExpenseController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'trip id');
  const expense = await expenseService.addTripExpense(
    req.user!,
    id,
    req.body,
    req.file?.filename,
  );
  res.status(201).json(expense);
});
