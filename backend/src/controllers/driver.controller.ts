import * as driverService from '../services/driver.service';
import { asyncHandler } from '../utils/asyncHandler';
import { parsePagination } from '../utils/pagination';
import { parseIdParam } from '../utils/vehicleScope';

export const listDriversController = asyncHandler(async (req, res) => {
  const pagination = parsePagination(req.query as Record<string, unknown>);
  const result = await driverService.listDrivers(req.user!.ownerId, pagination);
  res.status(200).json(result);
});

export const createDriverController = asyncHandler(async (req, res) => {
  const created = await driverService.createDriver(req.user!, req.body);
  res.status(201).json(created);
});

export const updateDriverController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'driver id');
  const updated = await driverService.updateDriver(req.user!, id, req.body);
  res.status(200).json(updated);
});

export const updateDriverStatusController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'driver id');
  const { active_status } = req.body as { active_status: boolean };
  const updated = await driverService.updateDriverStatus(req.user!, id, active_status);
  res.status(200).json(updated);
});

export const getDriverActivityController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'driver id');
  const activity = await driverService.getDriverActivity(req.user!.ownerId, id);
  res.status(200).json(activity);
});

export const getMyVehicleController = asyncHandler(async (req, res) => {
  const vehicle = await driverService.getMyAssignedVehicle(req.user!.driverId!);
  res.status(200).json(vehicle);
});

export const getMyProfileController = asyncHandler(async (req, res) => {
  const profile = await driverService.getMyProfile(req.user!.driverId!);
  res.status(200).json(profile);
});

export const updateMyProfileController = asyncHandler(async (req, res) => {
  const updated = await driverService.updateMyProfile(req.user!.driverId!, req.body);
  res.status(200).json(updated);
});

export const listMyExpensesController = asyncHandler(async (req, res) => {
  const pagination = parsePagination(req.query as Record<string, unknown>);
  const result = await driverService.listMyExpenses(req.user!.driverId!, pagination);
  res.status(200).json(result);
});
