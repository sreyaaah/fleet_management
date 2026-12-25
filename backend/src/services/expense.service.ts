import { ExpenseStatus, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../middleware/errorHandler';
import { buildProtectedFileUrl } from '../middleware/upload';
import { AuthUser } from '../types/common';
import { createNotification, recordActivityLog } from '../utils/audit';
import { parseDateOnly } from '../utils/date';
import { PaginationParams, toPaginatedResponse } from '../utils/pagination';
import { getActiveAssignedVehicle } from '../utils/vehicleScope';

export const addTripExpense = async (
  user: AuthUser,
  tripId: number,
  input: {
    category: string;
    amount: number;
    notes?: string;
    date?: string;
    vendor_id?: number;
    idempotency_key?: string;
    receipt_url?: string;
  },
  uploadedFilename?: string,
) => {
  if (input.idempotency_key) {
    const existingByKey = await prisma.tripExpense.findUnique({
      where: { idempotencyKey: input.idempotency_key },
    });
    if (existingByKey) {
      return existingByKey;
    }
  }

  const trip = await prisma.trip.findUnique({
    where: { id: tripId },
    include: {
      vehicle: true,
      driver: true,
    },
  });

  if (!trip || trip.vehicle.ownerId !== user.ownerId) {
    throw new AppError(404, 'NOT_FOUND', 'Trip not found');
  }

  if (user.role === 'DRIVER') {
    if (trip.driverId !== user.driverId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only add expenses to your own trips');
    }
    const activeVehicle = await getActiveAssignedVehicle(user.driverId!);
    if (!activeVehicle || activeVehicle.id !== trip.vehicleId) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Trip does not belong to your currently assigned vehicle',
      );
    }
  }

  if (input.vendor_id) {
    const vendor = await prisma.vendor.findFirst({
      where: { id: input.vendor_id, ownerId: user.ownerId },
    });
    if (!vendor) {
      throw new AppError(404, 'NOT_FOUND', 'Vendor not found');
    }
  }

  const receiptUrl = uploadedFilename
    ? buildProtectedFileUrl('receipts', uploadedFilename)
    : (input.receipt_url ?? null);

  const expenseDate = input.date
    ? parseDateOnly(input.date)
    : parseDateOnly(new Date().toISOString().slice(0, 10));

  return prisma.$transaction(async (tx) => {
    const expense = await tx.tripExpense.create({
      data: {
        tripId: trip.id,
        driverId: trip.driverId,
        vehicleId: trip.vehicleId,
        vendorId: input.vendor_id ?? null,
        category: input.category,
        amount: input.amount,
        receiptUrl,
        status: 'PENDING', // BR-04: always starts Pending
        notes: input.notes ?? null,
        date: expenseDate,
        idempotencyKey: input.idempotency_key ?? null,
      },
    });

    if (user.role === 'DRIVER') {
      const owner = await tx.owner.findUnique({ where: { id: user.ownerId } });
      if (owner) {
        await createNotification(
          tx,
          owner.userId,
          'EXPENSE_SUBMITTED',
          `Driver ${trip.driver.name} submitted ${input.category} expense of ${input.amount} (${trip.vehicle.registrationNumber})`,
        );
      }
    }

    await recordActivityLog(tx, {
      userId: user.userId,
      action: 'SUBMIT_EXPENSE',
      entityType: 'trip_expense',
      entityId: expense.id,
      newValue: {
        tripId: trip.id,
        category: expense.category,
        amount: Number(expense.amount),
        status: expense.status,
      },
    });

    return expense;
  });
};

export const listExpenses = async (
  ownerId: number,
  pagination: PaginationParams,
  filters: { status?: string; vehicleId?: number; tripId?: number },
) => {
  const normalizedStatus = filters.status
    ? (filters.status.toUpperCase() as ExpenseStatus)
    : undefined;

  const where: Prisma.TripExpenseWhereInput = {
    vehicle: { ownerId },
    ...(normalizedStatus ? { status: normalizedStatus } : {}),
    ...(filters.vehicleId ? { vehicleId: filters.vehicleId } : {}),
    ...(filters.tripId ? { tripId: filters.tripId } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.tripExpense.findMany({
      where,
      skip: pagination.skip,
      take: pagination.take,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        driver: { select: { id: true, name: true } },
        vehicle: { select: { id: true, registrationNumber: true, model: true } },
        trip: { select: { id: true, fromLocation: true, toLocation: true, date: true } },
        approvals: { orderBy: { decisionDate: 'desc' }, take: 3 },
      },
    }),
    prisma.tripExpense.count({ where }),
  ]);

  return toPaginatedResponse(rows, pagination, total);
};

export const getExpenseDetail = async (user: AuthUser, expenseId: number) => {
  const expense = await prisma.tripExpense.findUnique({
    where: { id: expenseId },
    include: {
      driver: { select: { id: true, name: true, userId: true } },
      vehicle: { select: { id: true, ownerId: true, registrationNumber: true } },
      trip: { select: { id: true, fromLocation: true, toLocation: true, date: true } },
      approvals: {
        orderBy: { decisionDate: 'desc' },
        include: { reviewer: { select: { id: true, role: true } } },
      },
    },
  });

  if (!expense || expense.vehicle.ownerId !== user.ownerId) {
    throw new AppError(404, 'NOT_FOUND', 'Expense not found');
  }

  if (user.role === 'DRIVER' && expense.driverId !== user.driverId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only view your own expenses');
  }

  return expense;
};

/** Driver edits own Pending expense only (BR-04, BR-05, TC-06). */
export const editPendingExpense = async (
  user: AuthUser,
  expenseId: number,
  input: { category?: string; amount?: number; notes?: string | null; date?: string },
) => {
  const existing = await prisma.tripExpense.findUnique({
    where: { id: expenseId },
    include: { vehicle: { select: { ownerId: true } } },
  });

  if (!existing || existing.vehicle.ownerId !== user.ownerId) {
    throw new AppError(404, 'NOT_FOUND', 'Expense not found');
  }

  if (existing.driverId !== user.driverId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only edit your own expenses');
  }

  if (existing.status !== 'PENDING') {
    throw new AppError(
      403,
      'FORBIDDEN',
      `Cannot edit expense in ${existing.status} status; use request-correction for approved expenses`,
    );
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.tripExpense.update({
      where: { id: expenseId },
      data: {
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.amount !== undefined ? { amount: input.amount } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.date !== undefined ? { date: parseDateOnly(input.date) } : {}),
      },
    });

    await recordActivityLog(tx, {
      userId: user.userId,
      action: 'EDIT_PENDING_EXPENSE',
      entityType: 'trip_expense',
      entityId: expenseId,
      oldValue: { category: existing.category, amount: Number(existing.amount) },
      newValue: { category: updated.category, amount: Number(updated.amount) },
    });

    return updated;
  });
};

const decideExpense = async (
  user: AuthUser,
  expenseId: number,
  decision: 'APPROVED' | 'REJECTED',
  remarks?: string,
) => {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.tripExpense.findUnique({
      where: { id: expenseId },
      include: {
        vehicle: { select: { ownerId: true, registrationNumber: true } },
        driver: { select: { userId: true } },
      },
    });

    if (!existing || existing.vehicle.ownerId !== user.ownerId) {
      throw new AppError(404, 'NOT_FOUND', 'Expense not found');
    }

    if (existing.status === 'APPROVED' || existing.status === 'REJECTED') {
      throw new AppError(
        409,
        'CONFLICT',
        `Expense is already ${existing.status}`,
      );
    }

    const updated = await tx.tripExpense.update({
      where: { id: expenseId },
      data: { status: decision },
    });

    const approval = await tx.expenseApproval.create({
      data: {
        tripExpenseId: expenseId,
        reviewedBy: user.userId,
        decision,
        remarks: remarks ?? null,
      },
    });

    await createNotification(
      tx,
      existing.driver.userId,
      `EXPENSE_${decision}`,
      `Your ${existing.category} expense (${existing.amount}) for ${existing.vehicle.registrationNumber} was ${decision.toLowerCase()}`,
    );

    await recordActivityLog(tx, {
      userId: user.userId,
      action: `${decision}_EXPENSE`,
      entityType: 'trip_expense',
      entityId: expenseId,
      oldValue: { status: existing.status },
      newValue: { status: decision, remarks: remarks ?? null },
    });

    return { expense: updated, approval };
  });
};

export const approveExpense = (user: AuthUser, expenseId: number, remarks?: string) =>
  decideExpense(user, expenseId, 'APPROVED', remarks);

export const rejectExpense = (user: AuthUser, expenseId: number, remarks?: string) =>
  decideExpense(user, expenseId, 'REJECTED', remarks);

/** Driver requests correction on an Approved expense (FR-20, BR-05). */
export const requestCorrection = async (
  user: AuthUser,
  expenseId: number,
  remarks: string,
) => {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.tripExpense.findUnique({
      where: { id: expenseId },
      include: {
        vehicle: { select: { ownerId: true, registrationNumber: true } },
        driver: { select: { name: true } },
      },
    });

    if (!existing || existing.vehicle.ownerId !== user.ownerId) {
      throw new AppError(404, 'NOT_FOUND', 'Expense not found');
    }
    if (existing.driverId !== user.driverId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only request correction on your own expenses');
    }
    if (existing.status !== 'APPROVED') {
      throw new AppError(
        409,
        'CONFLICT',
        'Correction requests are only allowed on approved expenses',
      );
    }

    const updated = await tx.tripExpense.update({
      where: { id: expenseId },
      data: { status: 'CORRECTION_REQUESTED' },
    });

    await tx.expenseApproval.create({
      data: {
        tripExpenseId: expenseId,
        reviewedBy: user.userId,
        decision: 'CORRECTION_REQUESTED',
        remarks,
      },
    });

    const owner = await tx.owner.findUnique({ where: { id: user.ownerId } });
    if (owner) {
      await createNotification(
        tx,
        owner.userId,
        'EXPENSE_CORRECTION_REQUESTED',
        `Driver ${existing.driver.name} requested correction on expense #${expenseId} (${existing.vehicle.registrationNumber}): ${remarks}`,
      );
    }

    await recordActivityLog(tx, {
      userId: user.userId,
      action: 'REQUEST_EXPENSE_CORRECTION',
      entityType: 'trip_expense',
      entityId: expenseId,
      oldValue: { status: existing.status },
      newValue: { status: 'CORRECTION_REQUESTED', remarks },
    });

    return updated;
  });
};

/** Owner edits an approved/correction-requested expense with full audit log (FR-20, BR-08, TC-12). */
export const ownerEditExpense = async (
  user: AuthUser,
  expenseId: number,
  input: {
    category?: string;
    amount?: number;
    notes?: string | null;
    status?: 'PENDING' | 'APPROVED' | 'REJECTED';
    remarks?: string;
  },
) => {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.tripExpense.findUnique({
      where: { id: expenseId },
      include: { vehicle: { select: { ownerId: true } } },
    });

    if (!existing || existing.vehicle.ownerId !== user.ownerId) {
      throw new AppError(404, 'NOT_FOUND', 'Expense not found');
    }

    const updated = await tx.tripExpense.update({
      where: { id: expenseId },
      data: {
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.amount !== undefined ? { amount: input.amount } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
    });

    await recordActivityLog(tx, {
      userId: user.userId,
      action: 'OWNER_EDIT_EXPENSE',
      entityType: 'trip_expense',
      entityId: expenseId,
      oldValue: {
        category: existing.category,
        amount: Number(existing.amount),
        notes: existing.notes,
        status: existing.status,
      },
      newValue: {
        category: updated.category,
        amount: Number(updated.amount),
        notes: updated.notes,
        status: updated.status,
        remarks: input.remarks ?? null,
      },
    });

    return updated;
  });
};
