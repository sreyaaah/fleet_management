import { VehicleStatus } from '@prisma/client';
import * as vehicleService from '../services/vehicle.service';
import { asyncHandler } from '../utils/asyncHandler';
import { parsePagination } from '../utils/pagination';
import { parseIdParam } from '../utils/vehicleScope';

export const listVehiclesController = asyncHandler(async (req, res) => {
  const pagination = parsePagination(req.query as Record<string, unknown>);
  const status = req.query.status as VehicleStatus | undefined;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const result = await vehicleService.listVehicles(req.user!.ownerId, pagination, {
    status,
    search,
  });
  res.status(200).json(result);
});

export const createVehicleController = asyncHandler(async (req, res) => {
  const vehicle = await vehicleService.createVehicle(req.user!, req.body);
  res.status(201).json(vehicle);
});

export const getVehicleDetailController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'vehicle id');
  const vehicle = await vehicleService.getVehicleDetail(req.user!.ownerId, id);
  res.status(200).json(vehicle);
});

export const updateVehicleController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'vehicle id');
  const updated = await vehicleService.updateVehicle(req.user!, id, req.body);
  res.status(200).json(updated);
});

export const assignDriverController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'vehicle id');
  const { driver_id } = req.body as { driver_id: number };
  const assignment = await vehicleService.assignDriverToVehicle(req.user!, id, driver_id);
  res.status(200).json(assignment);
});

export const getVehicleHistoryController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'vehicle id');
  const pagination = parsePagination(req.query as Record<string, unknown>);
  const result = await vehicleService.getVehicleHistory(req.user!.ownerId, id, pagination);
  res.status(200).json(result);
});

export const getVehicleProfitabilityController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'vehicle id');
  const from = typeof req.query.from === 'string' ? req.query.from : undefined;
  const to = typeof req.query.to === 'string' ? req.query.to : undefined;
  const result = await vehicleService.getVehicleProfitability(
    req.user!.ownerId,
    id,
    from,
    to,
  );
  res.status(200).json(result);
});

export const updateOdometerController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'vehicle id');
  const { odometer } = req.body as { odometer: number };
  const updated = await vehicleService.updateVehicleOdometer(req.user!, id, odometer);
  res.status(200).json(updated);
});
