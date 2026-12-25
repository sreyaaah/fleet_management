import * as authService from '../services/auth.service';
import { asyncHandler } from '../utils/asyncHandler';
import { parseIdParam } from '../utils/vehicleScope';

export const loginController = asyncHandler(async (req, res) => {
  const { mobileNumber, password } = req.body as {
    mobileNumber: string;
    password?: string;
  };
  const result = await authService.login(mobileNumber, password);
  res.status(200).json(result);
});

export const verifyOtpController = asyncHandler(async (req, res) => {
  const { mobileNumber, otp } = req.body as {
    mobileNumber: string;
    otp: string;
  };
  const session = await authService.verifyOtp(mobileNumber, otp);
  res.status(200).json(session);
});

export const refreshController = asyncHandler(async (req, res) => {
  const { refreshToken } = req.body as { refreshToken: string };
  const session = await authService.refreshSession(refreshToken);
  res.status(200).json(session);
});

export const logoutController = asyncHandler(async (req, res) => {
  const { refreshToken } = (req.body ?? {}) as { refreshToken?: string };
  await authService.logoutSession(req.user!.userId, refreshToken);
  res.status(200).json({ message: 'Logged out successfully' });
});

export const revokeDriverSessionsController = asyncHandler(async (req, res) => {
  const driverId = parseIdParam(req.params.driverId, 'driverId');
  await authService.revokeDriverSessions(req.user!.ownerId, driverId);
  res.status(200).json({ message: 'Driver sessions revoked' });
});
