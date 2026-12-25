import { VendorCategory } from '@prisma/client';
import { runDeadlineAlerts } from '../services/alert.service';
import * as directoryService from '../services/directory.service';
import { asyncHandler } from '../utils/asyncHandler';
import { parsePagination } from '../utils/pagination';
import { parseIdParam } from '../utils/vehicleScope';

export const listCustomersController = asyncHandler(async (req, res) => {
  const result = await directoryService.listCustomers(
    req.user!.ownerId,
    parsePagination(req.query as Record<string, unknown>),
  );
  res.status(200).json(result);
});

export const createCustomerController = asyncHandler(async (req, res) => {
  const created = await directoryService.createCustomer(req.user!.ownerId, req.body);
  res.status(201).json(created);
});

export const listVendorsController = asyncHandler(async (req, res) => {
  const category = req.query.category as VendorCategory | undefined;
  const result = await directoryService.listVendors(
    req.user!.ownerId,
    parsePagination(req.query as Record<string, unknown>),
    category,
  );
  res.status(200).json(result);
});

export const createVendorController = asyncHandler(async (req, res) => {
  const created = await directoryService.createVendor(req.user!.ownerId, req.body);
  res.status(201).json(created);
});

export const listNotificationsController = asyncHandler(async (req, res) => {
  const result = await directoryService.listNotifications(
    req.user!.userId,
    parsePagination(req.query as Record<string, unknown>),
  );
  res.status(200).json(result);
});

export const markNotificationReadController = asyncHandler(async (req, res) => {
  const id = parseIdParam(req.params.id, 'notification id');
  const updated = await directoryService.markNotificationRead(req.user!.userId, id);
  res.status(200).json(updated);
});

export const getActivityFeedController = asyncHandler(async (req, res) => {
  const result = await directoryService.getActivityFeed(
    req.user!.ownerId,
    parsePagination(req.query as Record<string, unknown>),
  );
  res.status(200).json(result);
});

export const listAuditLogsController = asyncHandler(async (req, res) => {
  const result = await directoryService.listAuditLogs(
    req.user!,
    parsePagination(req.query as Record<string, unknown>),
  );
  res.status(200).json(result);
});

export const triggerAlertsController = asyncHandler(async (req, res) => {
  const createdCount = await runDeadlineAlerts(req.user!.ownerId);
  res.status(200).json({ alerts_generated: createdCount });
});
