import { VendorCategory } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../middleware/errorHandler';
import { AuthUser } from '../types/common';
import { PaginationParams, toPaginatedResponse } from '../utils/pagination';

export const listCustomers = async (ownerId: number, pagination: PaginationParams) => {
  const where = { ownerId };
  const [rows, total] = await Promise.all([
    prisma.customer.findMany({
      where,
      skip: pagination.skip,
      take: pagination.take,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
    prisma.customer.count({ where }),
  ]);
  return toPaginatedResponse(rows, pagination, total);
};

export const createCustomer = async (
  ownerId: number,
  input: {
    name: string;
    company?: string;
    phone?: string;
    email?: string;
    address?: string;
    outstanding_amount: number;
  },
) => {
  return prisma.customer.create({
    data: {
      ownerId,
      name: input.name,
      company: input.company ?? null,
      phone: input.phone ?? null,
      email: input.email ?? null,
      address: input.address ?? null,
      outstandingAmount: input.outstanding_amount,
    },
  });
};

export const listVendors = async (
  ownerId: number,
  pagination: PaginationParams,
  category?: VendorCategory,
) => {
  const where = { ownerId, ...(category ? { category } : {}) };
  const [rows, total] = await Promise.all([
    prisma.vendor.findMany({
      where,
      skip: pagination.skip,
      take: pagination.take,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
    prisma.vendor.count({ where }),
  ]);
  return toPaginatedResponse(rows, pagination, total);
};

export const createVendor = async (
  ownerId: number,
  input: {
    name: string;
    category: VendorCategory;
    phone?: string;
    address?: string;
  },
) => {
  return prisma.vendor.create({
    data: {
      ownerId,
      name: input.name,
      category: input.category,
      phone: input.phone ?? null,
      address: input.address ?? null,
    },
  });
};

export const listNotifications = async (userId: number, pagination: PaginationParams) => {
  const where = { userId };
  const [rows, total] = await Promise.all([
    prisma.notification.findMany({
      where,
      skip: pagination.skip,
      take: pagination.take,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
    prisma.notification.count({ where }),
  ]);
  return toPaginatedResponse(rows, pagination, total);
};

export const markNotificationRead = async (userId: number, notificationId: number) => {
  const existing = await prisma.notification.findFirst({
    where: { id: notificationId, userId },
  });
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Notification not found');
  }
  return prisma.notification.update({
    where: { id: notificationId },
    data: { isRead: true },
  });
};

export const getActivityFeed = async (ownerId: number, pagination: PaginationParams) => {
  const [expenses, trips, fuelRecords] = await Promise.all([
    prisma.tripExpense.findMany({
      where: { vehicle: { ownerId } },
      orderBy: { createdAt: 'desc' },
      take: 25,
      include: {
        driver: { select: { id: true, name: true } },
        vehicle: { select: { id: true, registrationNumber: true } },
      },
    }),
    prisma.trip.findMany({
      where: { vehicle: { ownerId } },
      orderBy: { updatedAt: 'desc' },
      take: 25,
      include: {
        driver: { select: { id: true, name: true } },
        vehicle: { select: { id: true, registrationNumber: true } },
      },
    }),
    prisma.fuelRecord.findMany({
      where: { vehicle: { ownerId } },
      orderBy: { createdAt: 'desc' },
      take: 25,
      include: {
        driver: { select: { id: true, name: true } },
        vehicle: { select: { id: true, registrationNumber: true } },
      },
    }),
  ]);

  const items = [
    ...expenses.map((e) => ({
      type: 'EXPENSE_SUBMITTED',
      entity_id: e.id,
      vehicle_registration: e.vehicle.registrationNumber,
      driver_name: e.driver.name,
      amount: Number(e.amount),
      status: e.status,
      timestamp: e.createdAt,
    })),
    ...trips.map((t) => ({
      type: t.status === 'COMPLETED' ? 'TRIP_COMPLETED' : 'TRIP_STARTED',
      entity_id: t.id,
      vehicle_registration: t.vehicle.registrationNumber,
      driver_name: t.driver.name,
      route: `${t.fromLocation} -> ${t.toLocation}`,
      status: t.status,
      timestamp: t.updatedAt,
    })),
    ...fuelRecords.map((f) => ({
      type: 'FUEL_RECORDED',
      entity_id: f.id,
      vehicle_registration: f.vehicle.registrationNumber,
      driver_name: f.driver?.name ?? 'Owner',
      amount: Number(f.cost),
      timestamp: f.createdAt,
    })),
  ].sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

  const total = items.length;
  const paged = items.slice(pagination.skip, pagination.skip + pagination.take);
  return toPaginatedResponse(paged, pagination, total);
};

export const listAuditLogs = async (user: AuthUser, pagination: PaginationParams) => {
  const driverUserIds = await prisma.driver.findMany({
    where: { ownerId: user.ownerId },
    select: { userId: true },
  });
  const allowedUserIds = [user.userId, ...driverUserIds.map((d) => d.userId)];

  const where = { userId: { in: allowedUserIds } };
  const [rows, total] = await Promise.all([
    prisma.activityLog.findMany({
      where,
      skip: pagination.skip,
      take: pagination.take,
      orderBy: [{ timestamp: 'desc' }, { id: 'desc' }],
      include: {
        user: { select: { id: true, mobileNumber: true, role: true } },
      },
    }),
    prisma.activityLog.count({ where }),
  ]);

  return toPaginatedResponse(rows, pagination, total);
};
