import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { addDays, parseDateOnly, toIsoDate } from '../utils/date';

const createAlertIfMissing = async (
  userId: number,
  type: string,
  message: string,
): Promise<boolean> => {
  const existing = await prisma.notification.findFirst({
    where: { userId, type, message, isRead: false },
  });
  if (existing) return false;

  await prisma.notification.create({
    data: { userId, type, message },
  });
  return true;
};

/** Evaluates compliance, service, and EMI deadlines within ALERT_DAYS_AHEAD (UC-10, Success Criterion #6). */
export const runDeadlineAlerts = async (ownerIdFilter?: number): Promise<number> => {
  const today = parseDateOnly(new Date().toISOString().slice(0, 10));
  const cutoff = addDays(today, env.alertDaysAhead);
  let createdCount = 0;

  const ownerScope = ownerIdFilter ? { id: ownerIdFilter } : {};

  const [insurances, permits, services, emis] = await Promise.all([
    prisma.insurance.findMany({
      where: {
        expiryDate: { lte: cutoff },
        vehicle: { owner: ownerScope },
      },
      include: {
        vehicle: { include: { owner: { select: { userId: true } } } },
      },
    }),
    prisma.permit.findMany({
      where: {
        expiryDate: { lte: cutoff },
        vehicle: { owner: ownerScope },
      },
      include: {
        vehicle: { include: { owner: { select: { userId: true } } } },
      },
    }),
    prisma.serviceRecord.findMany({
      where: {
        nextServiceDate: { lte: cutoff },
        vehicle: { owner: ownerScope },
      },
      include: {
        vehicle: { include: { owner: { select: { userId: true } } } },
      },
    }),
    prisma.emiPayment.findMany({
      where: {
        paymentStatus: { in: ['PENDING', 'OVERDUE'] },
        dueDate: { lte: cutoff },
        loan: { vehicle: { owner: ownerScope } },
      },
      include: {
        loan: {
          include: {
            vehicle: { include: { owner: { select: { userId: true } } } },
          },
        },
      },
    }),
  ]);

  for (const ins of insurances) {
    const msg = `Insurance (${ins.policyNumber}) for ${ins.vehicle.registrationNumber} expires on ${toIsoDate(ins.expiryDate)}`;
    if (await createAlertIfMissing(ins.vehicle.owner.userId, 'INSURANCE_EXPIRY', msg)) {
      createdCount += 1;
    }
  }

  for (const permit of permits) {
    const msg = `Permit (${permit.documentType} - ${permit.documentNumber}) for ${permit.vehicle.registrationNumber} expires on ${toIsoDate(permit.expiryDate)}`;
    if (await createAlertIfMissing(permit.vehicle.owner.userId, 'PERMIT_EXPIRY', msg)) {
      createdCount += 1;
    }
  }

  for (const svc of services) {
    if (!svc.nextServiceDate) continue;
    const msg = `Service (${svc.serviceType}) for ${svc.vehicle.registrationNumber} due on ${toIsoDate(svc.nextServiceDate)}`;
    if (await createAlertIfMissing(svc.vehicle.owner.userId, 'SERVICE_DUE', msg)) {
      createdCount += 1;
    }
  }

  for (const emi of emis) {
    const msg = `EMI of ${emi.amount} (${emi.loan.lender}) for ${emi.loan.vehicle.registrationNumber} due on ${toIsoDate(emi.dueDate)}`;
    if (await createAlertIfMissing(emi.loan.vehicle.owner.userId, 'EMI_DUE', msg)) {
      createdCount += 1;
    }
  }

  return createdCount;
};

export const startAlertScheduler = (): NodeJS.Timeout => {
  const intervalMs = 24 * 60 * 60 * 1000;
  const runSafely = async () => {
    try {
      await runDeadlineAlerts();
    } catch (err) {
      console.error('[AlertScheduler] Failed to generate deadline alerts:', err);
    }
  };

  setTimeout(runSafely, 5000).unref();
  const timer = setInterval(runSafely, intervalMs);
  timer.unref();
  return timer;
};
