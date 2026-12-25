import { UserRole } from '@prisma/client';
import jwt, { SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { AppError } from '../middleware/errorHandler';
import {
  generateNumericOtp,
  generateOpaqueToken,
  hashToken,
  verifyPassword,
} from '../utils/crypto';
import { getActiveAssignedVehicle } from '../utils/vehicleScope';

const MAX_OTP_ATTEMPTS = 5;

const parseDurationToMs = (value: string, fallbackMs: number): number => {
  const match = /^(\d+)([smhd])$/.exec(value.trim());
  if (!match) return fallbackMs;
  const amount = Number(match[1]);
  const unit = match[2];
  const multipliers: Record<string, number> = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return amount * (multipliers[unit] ?? 1000);
};

const signAccessToken = (userId: number, role: UserRole): string =>
  jwt.sign(
    { sub: String(userId), role, type: 'access' },
    env.jwtAccessSecret,
    { expiresIn: env.jwtAccessExpiresIn as SignOptions['expiresIn'] },
  );

const buildAuthSession = async (userId: number) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      owner: true,
      driver: true,
    },
  });

  if (!user || user.status !== 'ACTIVE') {
    throw new AppError(401, 'UNAUTHENTICATED', 'Account is inactive or not found');
  }

  if (user.role === 'DRIVER' && (!user.driver || !user.driver.activeStatus)) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Driver account is deactivated');
  }

  const accessToken = signAccessToken(user.id, user.role);
  const rawRefreshToken = generateOpaqueToken();
  const refreshTtlMs = parseDurationToMs(env.jwtRefreshExpiresIn, 7 * 24 * 60 * 60 * 1000);

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(rawRefreshToken),
      expiresAt: new Date(Date.now() + refreshTtlMs),
    },
  });

  const assignedVehicle =
    user.role === 'DRIVER' && user.driver
      ? await getActiveAssignedVehicle(user.driver.id)
      : null;

  return {
    access_token: accessToken,
    refresh_token: rawRefreshToken,
    token_type: 'Bearer',
    expires_in: env.jwtAccessExpiresIn,
    role: user.role,
    user: {
      id: user.id,
      mobile_number: user.mobileNumber,
      role: user.role,
      owner_id: user.owner?.id ?? user.driver?.ownerId ?? null,
      driver_id: user.driver?.id ?? null,
      name: user.driver?.name ?? user.owner?.businessName ?? null,
      assigned_vehicle: assignedVehicle
        ? {
            id: assignedVehicle.id,
            registration_number: assignedVehicle.registrationNumber,
            manufacturer: assignedVehicle.manufacturer,
            model: assignedVehicle.model,
            current_odometer: assignedVehicle.currentOdometer,
            status: assignedVehicle.status,
          }
        : null,
    },
  };
};

export const login = async (mobileNumber: string, password?: string) => {
  const user = await prisma.user.findUnique({
    where: { mobileNumber },
    include: { driver: true },
  });

  if (!user || user.status !== 'ACTIVE') {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid mobile number or credentials');
  }

  if (user.role === 'DRIVER' && (!user.driver || !user.driver.activeStatus)) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Driver account is deactivated');
  }

  if (password !== undefined) {
    if (!user.passwordHash) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Password login is not enabled for this user');
    }
    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid mobile number or password');
    }
    return buildAuthSession(user.id);
  }

  const otp = generateNumericOtp(6);
  const expiresAt = new Date(Date.now() + env.otpExpiresMinutes * 60 * 1000);

  await prisma.$transaction(async (tx) => {
    await tx.otpCode.updateMany({
      where: { userId: user.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });

    await tx.otpCode.create({
      data: {
        userId: user.id,
        codeHash: hashToken(otp),
        expiresAt,
      },
    });
  });

  // In production, integrate SMS gateway here instead of returning dev_otp.
  if (env.nodeEnv !== 'production') {
    console.log(`[AuthOTP] Mobile ${mobileNumber} -> OTP: ${otp}`);
  }

  return {
    otp_sent: true,
    expires_in_minutes: env.otpExpiresMinutes,
    ...(env.nodeEnv !== 'production' ? { dev_otp: otp } : {}),
  };
};

export const verifyOtp = async (mobileNumber: string, otp: string) => {
  const user = await prisma.user.findUnique({
    where: { mobileNumber },
  });

  if (!user || user.status !== 'ACTIVE') {
    throw new AppError(401, 'INVALID_OTP', 'Invalid mobile number or OTP');
  }

  const latestOtp = await prisma.otpCode.findFirst({
    where: {
      userId: user.id,
      consumedAt: null,
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!latestOtp || latestOtp.expiresAt < new Date()) {
    throw new AppError(401, 'OTP_EXPIRED', 'OTP is invalid or has expired');
  }

  if (latestOtp.attempts >= MAX_OTP_ATTEMPTS) {
    throw new AppError(429, 'OTP_LOCKED', 'Maximum OTP attempts exceeded');
  }

  if (latestOtp.codeHash !== hashToken(otp)) {
    await prisma.otpCode.update({
      where: { id: latestOtp.id },
      data: { attempts: { increment: 1 } },
    });
    throw new AppError(401, 'INVALID_OTP', 'Invalid OTP');
  }

  await prisma.otpCode.update({
    where: { id: latestOtp.id },
    data: { consumedAt: new Date() },
  });

  return buildAuthSession(user.id);
};

export const refreshSession = async (rawRefreshToken: string) => {
  const tokenRecord = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(rawRefreshToken) },
  });

  if (!tokenRecord || tokenRecord.revokedAt || tokenRecord.expiresAt < new Date()) {
    throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token is invalid or expired');
  }

  await prisma.refreshToken.update({
    where: { id: tokenRecord.id },
    data: { revokedAt: new Date() },
  });

  return buildAuthSession(tokenRecord.userId);
};

export const logoutSession = async (userId: number, rawRefreshToken?: string): Promise<void> => {
  if (rawRefreshToken) {
    await prisma.refreshToken.updateMany({
      where: {
        userId,
        tokenHash: hashToken(rawRefreshToken),
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    return;
  }

  await prisma.refreshToken.updateMany({
    where: {
      userId,
      revokedAt: null,
    },
    data: { revokedAt: new Date() },
  });
};

export const revokeDriverSessions = async (ownerId: number, driverId: number): Promise<void> => {
  const driver = await prisma.driver.findFirst({
    where: { id: driverId, ownerId },
  });

  if (!driver) {
    throw new AppError(404, 'NOT_FOUND', 'Driver not found');
  }

  await prisma.refreshToken.updateMany({
    where: { userId: driver.userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
};
