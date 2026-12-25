import { Request } from 'express';
import * as fleetOpsService from '../services/fleetOps.service';
import { asyncHandler } from '../utils/asyncHandler';
import { parsePagination } from '../utils/pagination';

const getVehicleFilter = (req: Request): number | undefined =>
  req.query.vehicle_id ? Number(req.query.vehicle_id) : undefined;

export const listMaintenanceController = asyncHandler(async (req, res) => {
  const result = await fleetOpsService.listMaintenanceRecords(
    req.user!.ownerId,
    parsePagination(req.query as Record<string, unknown>),
    getVehicleFilter(req),
  );
  res.status(200).json(result);
});

export const createMaintenanceController = asyncHandler(async (req, res) => {
  const created = await fleetOpsService.createMaintenanceRecord(req.user!, req.body);
  res.status(201).json(created);
});

export const listServiceController = asyncHandler(async (req, res) => {
  const result = await fleetOpsService.listServiceRecords(
    req.user!.ownerId,
    parsePagination(req.query as Record<string, unknown>),
    getVehicleFilter(req),
  );
  res.status(200).json(result);
});

export const createServiceController = asyncHandler(async (req, res) => {
  const created = await fleetOpsService.createServiceRecord(req.user!, req.body);
  res.status(201).json(created);
});

export const listInsuranceController = asyncHandler(async (req, res) => {
  const result = await fleetOpsService.listInsurance(
    req.user!.ownerId,
    parsePagination(req.query as Record<string, unknown>),
    getVehicleFilter(req),
  );
  res.status(200).json(result);
});

export const createInsuranceController = asyncHandler(async (req, res) => {
  const created = await fleetOpsService.createInsurance(req.user!, req.body, req.file?.filename);
  res.status(201).json(created);
});

export const listPermitsController = asyncHandler(async (req, res) => {
  const result = await fleetOpsService.listPermits(
    req.user!.ownerId,
    parsePagination(req.query as Record<string, unknown>),
    getVehicleFilter(req),
  );
  res.status(200).json(result);
});

export const createPermitController = asyncHandler(async (req, res) => {
  const created = await fleetOpsService.createPermit(req.user!, req.body, req.file?.filename);
  res.status(201).json(created);
});

export const listDocumentsController = asyncHandler(async (req, res) => {
  const result = await fleetOpsService.listDocuments(
    req.user!,
    parsePagination(req.query as Record<string, unknown>),
    getVehicleFilter(req),
  );
  res.status(200).json(result);
});

export const createDocumentController = asyncHandler(async (req, res) => {
  const created = await fleetOpsService.createDocument(req.user!, req.body, req.file?.filename);
  res.status(201).json(created);
});

export const listTyresController = asyncHandler(async (req, res) => {
  const result = await fleetOpsService.listTyres(
    req.user!.ownerId,
    parsePagination(req.query as Record<string, unknown>),
    getVehicleFilter(req),
  );
  res.status(200).json(result);
});

export const createTyreController = asyncHandler(async (req, res) => {
  const created = await fleetOpsService.createTyre(req.user!, req.body);
  res.status(201).json(created);
});
