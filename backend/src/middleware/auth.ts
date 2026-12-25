import { UserRole } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { AppError } from './errorHandler';

interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  type: 'access';
}

/** Verifies the Bearer JWT access token and resolves the active user + role profile from DB. */
export const authenticate = async (
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      next(new AppError(401, 'UNAUTHENTICATED', 'Missing or invalid Authorization header'));
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    let decoded: AccessTokenPayload;
    try {
      decoded = jwt.verify(token, env.jwtAccessSecret) as AccessTokenPayload;
    } catch {
      next(new AppError(401, 'UNAUTHENTICATED', 'Access token is invalid or expired'));
      return;
    }

    if (decoded.type !== 'access') {
      next(new AppError(401, 'UNAUTHENTICATED', 'Invalid token type'));
      return;
    }

    const userId = Number(decoded.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      next(new AppError(401, 'UNAUTHENTICATED', 'Invalid token subject'));
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        owner: { select: { id: true } },
        driver: { select: { id: true, ownerId: true, activeStatus: true } },
      },
    });

    if (!user || user.status !== 'ACTIVE') {
      next(new AppError(401, 'UNAUTHENTICATED', 'User account is inactive or unavailable'));
      return;
    }

    if (user.role === 'OWNER') {
      if (!user.owner) {
        next(new AppError(403, 'FORBIDDEN', 'Owner profile is missing'));
        return;
      }
      req.user = {
        userId: user.id,
        role: user.role,
        mobileNumber: user.mobileNumber,
        ownerId: user.owner.id,
      };
      next();
      return;
    }

    if (!user.driver || !user.driver.activeStatus) {
      next(new AppError(401, 'UNAUTHENTICATED', 'Driver account is deactivated'));
      return;
    }

    req.user = {
      userId: user.id,
      role: user.role,
      mobileNumber: user.mobileNumber,
      ownerId: user.driver.ownerId,
      driverId: user.driver.id,
    };
    next();
  } catch (err) {
    next(err);
  }
};

/** Enforces role-based authorization server-side (BR-01). */
export const requireRole = (...allowedRoles: UserRole[]) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(
        new AppError(
          403,
          'FORBIDDEN',
          'You do not have permission to access this resource',
        ),
      );
      return;
    }
    next();
  };
};
