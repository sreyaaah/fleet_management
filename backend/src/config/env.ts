import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

const parsePositiveInt = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parsePositiveInt(process.env.PORT, 3000),
  corsOrigin: process.env.CORS_ORIGIN ?? '*',
  databaseUrl: process.env.DATABASE_URL ?? '',
  jwtAccessSecret:
    process.env.JWT_ACCESS_SECRET ?? 'dev-fleet-access-secret-change-in-production-32chars',
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET ?? 'dev-fleet-refresh-secret-change-in-production-32chars',
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '30m',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
  otpExpiresMinutes: parsePositiveInt(process.env.OTP_EXPIRES_MINUTES, 5),
  uploadDir: path.resolve(process.cwd(), process.env.UPLOAD_DIR ?? 'uploads'),
  maxUploadMb: parsePositiveInt(process.env.MAX_UPLOAD_MB, 5),
  alertDaysAhead: parsePositiveInt(process.env.ALERT_DAYS_AHEAD, 7),
} as const;
