import { Request } from 'express';
import { rateLimit } from 'express-rate-limit';

/** Limits repeated login and OTP attempts per mobile number/IP to mitigate brute-force (Doc 16 §2, TC-11). */
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { keyGeneratorIpFallback: false },
  keyGenerator: (req: Request) => {
    const mobile =
      typeof req.body?.mobileNumber === 'string'
        ? req.body.mobileNumber.trim()
        : typeof req.body?.mobile_number === 'string'
          ? req.body.mobile_number.trim()
          : '';
    return mobile ? `mobile:${mobile}` : `ip:${req.ip ?? 'unknown'}`;
  },
  handler: (_req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many authentication attempts. Please try again later.',
      },
    });
  },
});
