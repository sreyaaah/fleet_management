import { Router } from 'express';
import {
  loginController,
  logoutController,
  refreshController,
  revokeDriverSessionsController,
  verifyOtpController,
} from '../controllers/auth.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { authRateLimiter } from '../middleware/rateLimit';
import { validateBody } from '../middleware/validate';
import {
  loginSchema,
  logoutSchema,
  refreshTokenSchema,
  verifyOtpSchema,
} from '../validators/auth.validator';

const authRouter = Router();

authRouter.post('/login', authRateLimiter, validateBody(loginSchema), loginController);
authRouter.post('/verify-otp', authRateLimiter, validateBody(verifyOtpSchema), verifyOtpController);
authRouter.post('/refresh', validateBody(refreshTokenSchema), refreshController);
authRouter.post('/logout', authenticate, validateBody(logoutSchema), logoutController);
authRouter.post(
  '/drivers/:driverId/revoke-sessions',
  authenticate,
  requireRole('OWNER'),
  revokeDriverSessionsController,
);

export default authRouter;
