import * as fuelService from '../services/fuel.service';
import { asyncHandler } from '../utils/asyncHandler';
import { parsePagination } from '../utils/pagination';

export const createFuelRecordController = asyncHandler(async (req, res) => {
  const record = await fuelService.createFuelRecord(req.user!, req.body, req.file?.filename);
  res.status(201).json(record);
});

export const listFuelRecordsController = asyncHandler(async (req, res) => {
  const pagination = parsePagination(req.query as Record<string, unknown>);
  const vehicleId = req.query.vehicle_id ? Number(req.query.vehicle_id) : undefined;
  const result = await fuelService.listFuelRecords(req.user!.ownerId, pagination, vehicleId);
  res.status(200).json(result);
});
