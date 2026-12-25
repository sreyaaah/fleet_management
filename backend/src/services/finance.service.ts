import { EmiPaymentStatus, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { AppError } from '../middleware/errorHandler';
import { AuthUser } from '../types/common';
import { recordActivityLog } from '../utils/audit';
import { addDays, addMonths, parseDateOnly } from '../utils/date';
import { PaginationParams, toPaginatedResponse } from '../utils/pagination';
import { assertVehicleAccess } from '../utils/vehicleScope';

export const listLoans = async (
  ownerId: number,
  pagination: PaginationParams,
  vehicleId?: number,
) => {
  const where = { vehicle: { ownerId }, ...(vehicleId ? { vehicleId } : {}) };
  const [rows, total] = await Promise.all([
    prisma.loan.findMany({
      where,
      skip: pagination.skip,
      take: pagination.take,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        vehicle: { select: { id: true, registrationNumber: true, model: true } },
        _count: { select: { emiPayments: true } },
      },
    }),
    prisma.loan.count({ where }),
  ]);

  return toPaginatedResponse(rows, pagination, total);
};

export const createLoan = async (
  user: AuthUser,
  input: {
    vehicle_id: number;
    lender: string;
    principal_amount: number;
    outstanding_amount?: number;
    interest_rate: number;
    start_date: string;
    end_date: string;
    emi_amount: number;
    tenure_months?: number;
  },
) => {
  await assertVehicleAccess(user, input.vehicle_id);

  const startDate = parseDateOnly(input.start_date);
  const endDate = parseDateOnly(input.end_date);
  if (endDate < startDate) {
    throw new AppError(400, 'VALIDATION_ERROR', 'end_date cannot be before start_date');
  }

  const monthDiff =
    (endDate.getUTCFullYear() - startDate.getUTCFullYear()) * 12 +
    (endDate.getUTCMonth() - startDate.getUTCMonth()) +
    1;
  const totalEmis = Math.min(Math.max(input.tenure_months ?? monthDiff, 1), 240);

  return prisma.$transaction(async (tx) => {
    const loan = await tx.loan.create({
      data: {
        vehicleId: input.vehicle_id,
        lender: input.lender,
        principalAmount: input.principal_amount,
        outstandingAmount: input.outstanding_amount ?? input.principal_amount,
        interestRate: input.interest_rate,
        startDate,
        endDate,
        emiAmount: input.emi_amount,
      },
    });

    const emiRows = Array.from({ length: totalEmis }, (_, idx) => ({
      loanId: loan.id,
      dueDate: addMonths(startDate, idx),
      amount: input.emi_amount,
      paymentStatus: 'PENDING' as EmiPaymentStatus,
    }));

    await tx.emiPayment.createMany({ data: emiRows });

    await recordActivityLog(tx, {
      userId: user.userId,
      action: 'CREATE_LOAN',
      entityType: 'loan',
      entityId: loan.id,
      newValue: {
        vehicleId: loan.vehicleId,
        lender: loan.lender,
        principalAmount: Number(loan.principalAmount),
        emiCount: totalEmis,
      },
    });

    return tx.loan.findUnique({
      where: { id: loan.id },
      include: { emiPayments: { orderBy: { dueDate: 'asc' } } },
    });
  });
};

export const getLoanEmiSchedule = async (ownerId: number, loanId: number) => {
  const loan = await prisma.loan.findFirst({
    where: { id: loanId, vehicle: { ownerId } },
    include: {
      vehicle: { select: { id: true, registrationNumber: true } },
      emiPayments: { orderBy: { dueDate: 'asc' } },
    },
  });

  if (!loan) {
    throw new AppError(404, 'NOT_FOUND', 'Loan not found');
  }

  return loan;
};

export const updateEmiPayment = async (
  user: AuthUser,
  emiId: number,
  input: { payment_status: EmiPaymentStatus; paid_date?: string },
) => {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.emiPayment.findUnique({
      where: { id: emiId },
      include: {
        loan: {
          include: { vehicle: { select: { ownerId: true } } },
        },
      },
    });

    if (!existing || existing.loan.vehicle.ownerId !== user.ownerId) {
      throw new AppError(404, 'NOT_FOUND', 'EMI payment not found');
    }

    if (existing.paymentStatus === 'PAID' && input.payment_status === 'PAID') {
      throw new AppError(409, 'CONFLICT', 'EMI payment is already marked as PAID');
    }

    const paidDate =
      input.payment_status === 'PAID'
        ? input.paid_date
          ? parseDateOnly(input.paid_date)
          : parseDateOnly(new Date().toISOString().slice(0, 10))
        : null;

    const updated = await tx.emiPayment.update({
      where: { id: emiId },
      data: {
        paymentStatus: input.payment_status,
        paidDate,
      },
    });

    if (existing.paymentStatus !== 'PAID' && input.payment_status === 'PAID') {
      const nextOutstanding = Math.max(
        0,
        Number(existing.loan.outstandingAmount) - Number(existing.amount),
      );
      await tx.loan.update({
        where: { id: existing.loanId },
        data: { outstandingAmount: nextOutstanding },
      });
    }

    await recordActivityLog(tx, {
      userId: user.userId,
      action: 'UPDATE_EMI_PAYMENT',
      entityType: 'emi_payment',
      entityId: emiId,
      oldValue: { paymentStatus: existing.paymentStatus },
      newValue: { paymentStatus: updated.paymentStatus, paidDate: updated.paidDate },
    });

    return updated;
  });
};

export const getDashboardSummary = async (ownerId: number) => {
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const monthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0));
  const alertCutoff = addDays(parseDateOnly(now.toISOString().slice(0, 10)), env.alertDaysAhead);

  const [
    vehicles,
    monthlyIncome,
    monthlyApprovedExpenses,
    monthlyFuel,
    monthlyMaintenance,
    pendingExpensesCount,
    loans,
    upcomingEmis,
    expiringInsurance,
    expiringPermits,
    upcomingServices,
    incomesByVehicle,
    approvedExpensesByVehicle,
    fuelByVehicle,
    maintenanceByVehicle,
  ] = await Promise.all([
    prisma.vehicle.findMany({
      where: { ownerId },
      select: { id: true, registrationNumber: true, model: true, status: true },
    }),
    prisma.tripIncome.aggregate({
      where: { trip: { vehicle: { ownerId }, date: { gte: monthStart, lte: monthEnd } } },
      _sum: { amount: true },
    }),
    prisma.tripExpense.aggregate({
      where: {
        vehicle: { ownerId },
        status: 'APPROVED',
        date: { gte: monthStart, lte: monthEnd },
      },
      _sum: { amount: true },
    }),
    prisma.fuelRecord.aggregate({
      where: { vehicle: { ownerId }, date: { gte: monthStart, lte: monthEnd } },
      _sum: { cost: true },
    }),
    prisma.maintenanceRecord.aggregate({
      where: { vehicle: { ownerId }, date: { gte: monthStart, lte: monthEnd } },
      _sum: { cost: true },
    }),
    prisma.tripExpense.count({
      where: { vehicle: { ownerId }, status: 'PENDING' },
    }),
    prisma.loan.aggregate({
      where: { vehicle: { ownerId } },
      _sum: { outstandingAmount: true, emiAmount: true },
    }),
    prisma.emiPayment.findMany({
      where: {
        loan: { vehicle: { ownerId } },
        paymentStatus: { in: ['PENDING', 'OVERDUE'] },
        dueDate: { lte: alertCutoff },
      },
      include: { loan: { include: { vehicle: { select: { id: true, registrationNumber: true } } } } },
      orderBy: { dueDate: 'asc' },
    }),
    prisma.insurance.findMany({
      where: { vehicle: { ownerId }, expiryDate: { lte: alertCutoff } },
      include: { vehicle: { select: { id: true, registrationNumber: true } } },
      orderBy: { expiryDate: 'asc' },
    }),
    prisma.permit.findMany({
      where: { vehicle: { ownerId }, expiryDate: { lte: alertCutoff } },
      include: { vehicle: { select: { id: true, registrationNumber: true } } },
      orderBy: { expiryDate: 'asc' },
    }),
    prisma.serviceRecord.findMany({
      where: { vehicle: { ownerId }, nextServiceDate: { lte: alertCutoff } },
      include: { vehicle: { select: { id: true, registrationNumber: true } } },
      orderBy: { nextServiceDate: 'asc' },
    }),
    prisma.tripIncome.findMany({
      where: { trip: { vehicle: { ownerId }, date: { gte: monthStart, lte: monthEnd } } },
      select: { amount: true, trip: { select: { vehicleId: true } } },
    }),
    prisma.tripExpense.groupBy({
      by: ['vehicleId'],
      where: {
        vehicle: { ownerId },
        status: 'APPROVED',
        date: { gte: monthStart, lte: monthEnd },
      },
      _sum: { amount: true },
    }),
    prisma.fuelRecord.groupBy({
      by: ['vehicleId'],
      where: { vehicle: { ownerId }, date: { gte: monthStart, lte: monthEnd } },
      _sum: { cost: true },
    }),
    prisma.maintenanceRecord.groupBy({
      by: ['vehicleId'],
      where: { vehicle: { ownerId }, date: { gte: monthStart, lte: monthEnd } },
      _sum: { cost: true },
    }),
  ]);

  const counts = {
    total: vehicles.length,
    active: vehicles.filter((v) => v.status === 'ACTIVE').length,
    maintenance: vehicles.filter((v) => v.status === 'MAINTENANCE').length,
    inactive: vehicles.filter((v) => v.status === 'INACTIVE').length,
    sold: vehicles.filter((v) => v.status === 'SOLD').length,
  };

  const incomeTotal = Number(monthlyIncome._sum.amount ?? 0);
  const expenseTotal =
    Number(monthlyApprovedExpenses._sum.amount ?? 0) +
    Number(monthlyFuel._sum.cost ?? 0) +
    Number(monthlyMaintenance._sum.cost ?? 0);

  const vehicleIncomeMap = new Map<number, number>();
  for (const row of incomesByVehicle) {
    const vid = row.trip.vehicleId;
    vehicleIncomeMap.set(vid, (vehicleIncomeMap.get(vid) ?? 0) + Number(row.amount));
  }

  const vehicleExpenseMap = new Map<number, number>();
  for (const row of approvedExpensesByVehicle) {
    vehicleExpenseMap.set(
      row.vehicleId,
      (vehicleExpenseMap.get(row.vehicleId) ?? 0) + Number(row._sum.amount ?? 0),
    );
  }
  for (const row of fuelByVehicle) {
    vehicleExpenseMap.set(
      row.vehicleId,
      (vehicleExpenseMap.get(row.vehicleId) ?? 0) + Number(row._sum.cost ?? 0),
    );
  }
  for (const row of maintenanceByVehicle) {
    vehicleExpenseMap.set(
      row.vehicleId,
      (vehicleExpenseMap.get(row.vehicleId) ?? 0) + Number(row._sum.cost ?? 0),
    );
  }

  const vehiclePerformance = vehicles.map((v) => {
    const inc = vehicleIncomeMap.get(v.id) ?? 0;
    const exp = vehicleExpenseMap.get(v.id) ?? 0;
    return {
      vehicle_id: v.id,
      registration_number: v.registrationNumber,
      model: v.model,
      income: inc,
      expenses: exp,
      profit: inc - exp,
    };
  });

  return {
    fleet: counts,
    monthly_finance: {
      income: incomeTotal,
      expenses: expenseTotal,
      operating_profit: incomeTotal - expenseTotal,
      pending_approvals: pendingExpensesCount,
    },
    loans: {
      total_outstanding: Number(loans._sum.outstandingAmount ?? 0),
      monthly_emi_total: Number(loans._sum.emiAmount ?? 0),
      due_emis_count: upcomingEmis.length,
    },
    alerts: {
      insurance_expiring: expiringInsurance,
      permits_expiring: expiringPermits,
      services_due: upcomingServices,
      emis_due: upcomingEmis,
    },
    vehicle_performance: vehiclePerformance,
  };
};

export const getProfitabilityReport = async (
  ownerId: number,
  from?: string,
  to?: string,
) => {
  const dateFilter: Prisma.DateTimeFilter | undefined =
    from || to
      ? {
          ...(from ? { gte: parseDateOnly(from) } : {}),
          ...(to ? { lte: parseDateOnly(to) } : {}),
        }
      : undefined;

  const [vehicles, drivers, incomes, approvedExpenses, fuelRecords, maintenanceRecords] =
    await Promise.all([
      prisma.vehicle.findMany({
        where: { ownerId },
        select: { id: true, registrationNumber: true, model: true },
      }),
      prisma.driver.findMany({
        where: { ownerId },
        select: { id: true, name: true },
      }),
      prisma.tripIncome.findMany({
        where: {
          trip: {
            vehicle: { ownerId },
            ...(dateFilter ? { date: dateFilter } : {}),
          },
        },
        select: {
          amount: true,
          trip: { select: { vehicleId: true, driverId: true } },
        },
      }),
      prisma.tripExpense.findMany({
        where: {
          vehicle: { ownerId },
          status: 'APPROVED', // BR-07: only Approved expenses
          ...(dateFilter ? { date: dateFilter } : {}),
        },
        select: { amount: true, vehicleId: true, driverId: true },
      }),
      prisma.fuelRecord.findMany({
        where: {
          vehicle: { ownerId },
          ...(dateFilter ? { date: dateFilter } : {}),
        },
        select: { cost: true, vehicleId: true, driverId: true },
      }),
      prisma.maintenanceRecord.findMany({
        where: {
          vehicle: { ownerId },
          ...(dateFilter ? { date: dateFilter } : {}),
        },
        select: { cost: true, vehicleId: true },
      }),
    ]);

  let totalIncome = 0;
  let totalExpenses = 0;

  const vIncome = new Map<number, number>();
  const vExpense = new Map<number, number>();
  const dIncome = new Map<number, number>();
  const dExpense = new Map<number, number>();

  for (const row of incomes) {
    const amt = Number(row.amount);
    totalIncome += amt;
    vIncome.set(row.trip.vehicleId, (vIncome.get(row.trip.vehicleId) ?? 0) + amt);
    dIncome.set(row.trip.driverId, (dIncome.get(row.trip.driverId) ?? 0) + amt);
  }

  for (const row of approvedExpenses) {
    const amt = Number(row.amount);
    totalExpenses += amt;
    vExpense.set(row.vehicleId, (vExpense.get(row.vehicleId) ?? 0) + amt);
    dExpense.set(row.driverId, (dExpense.get(row.driverId) ?? 0) + amt);
  }

  for (const row of fuelRecords) {
    const amt = Number(row.cost);
    totalExpenses += amt;
    vExpense.set(row.vehicleId, (vExpense.get(row.vehicleId) ?? 0) + amt);
    if (row.driverId) {
      dExpense.set(row.driverId, (dExpense.get(row.driverId) ?? 0) + amt);
    }
  }

  for (const row of maintenanceRecords) {
    const amt = Number(row.cost);
    totalExpenses += amt;
    vExpense.set(row.vehicleId, (vExpense.get(row.vehicleId) ?? 0) + amt);
  }

  return {
    period: { from: from ?? null, to: to ?? null },
    totals: {
      total_income: totalIncome,
      total_expenses: totalExpenses,
      operating_profit: totalIncome - totalExpenses,
    },
    by_vehicle: vehicles.map((v) => {
      const inc = vIncome.get(v.id) ?? 0;
      const exp = vExpense.get(v.id) ?? 0;
      return {
        vehicle_id: v.id,
        registration_number: v.registrationNumber,
        model: v.model,
        income: inc,
        expenses: exp,
        profit: inc - exp,
      };
    }),
    by_driver: drivers.map((d) => {
      const inc = dIncome.get(d.id) ?? 0;
      const exp = dExpense.get(d.id) ?? 0;
      return {
        driver_id: d.id,
        name: d.name,
        income: inc,
        expenses: exp,
        margin: inc - exp,
      };
    }),
  };
};
