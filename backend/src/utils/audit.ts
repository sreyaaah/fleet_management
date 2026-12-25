import { Prisma } from '@prisma/client';

type DbClient = Prisma.TransactionClient;

export interface AuditLogInput {
  userId: number;
  action: string;
  entityType: string;
  entityId: number;
  oldValue?: unknown;
  newValue?: unknown;
}

/** Appends an immutable audit trail entry inside the caller's transaction (BR-08). */
export const recordActivityLog = async (
  tx: DbClient,
  input: AuditLogInput,
): Promise<void> => {
  await tx.activityLog.create({
    data: {
      userId: input.userId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      oldValue:
        input.oldValue === undefined
          ? undefined
          : (input.oldValue as Prisma.InputJsonValue),
      newValue:
        input.newValue === undefined
          ? undefined
          : (input.newValue as Prisma.InputJsonValue),
    },
  });
};

export const createNotification = async (
  tx: DbClient,
  userId: number,
  type: string,
  message: string,
): Promise<void> => {
  await tx.notification.create({
    data: {
      userId,
      type,
      message,
    },
  });
};
