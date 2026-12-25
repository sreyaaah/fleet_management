import { z } from 'zod';

const mobileField = z
  .string()
  .trim()
  .min(8, 'Mobile number must be at least 8 characters')
  .max(20, 'Mobile number is too long');

export const loginSchema = z
  .object({
    mobile_number: mobileField.optional(),
    mobileNumber: mobileField.optional(),
    password: z.string().min(1).optional(),
  })
  .refine((data) => Boolean(data.mobile_number ?? data.mobileNumber), {
    message: 'mobile_number is required',
  })
  .transform((data) => ({
    mobileNumber: (data.mobile_number ?? data.mobileNumber)!.trim(),
    password: data.password,
  }));

export const verifyOtpSchema = z
  .object({
    mobile_number: mobileField.optional(),
    mobileNumber: mobileField.optional(),
    otp: z.string().trim().length(6, 'OTP must be 6 digits'),
  })
  .refine((data) => Boolean(data.mobile_number ?? data.mobileNumber), {
    message: 'mobile_number is required',
  })
  .transform((data) => ({
    mobileNumber: (data.mobile_number ?? data.mobileNumber)!.trim(),
    otp: data.otp,
  }));

export const refreshTokenSchema = z
  .object({
    refresh_token: z.string().min(1).optional(),
    refreshToken: z.string().min(1).optional(),
  })
  .refine((data) => Boolean(data.refresh_token ?? data.refreshToken), {
    message: 'refresh_token is required',
  })
  .transform((data) => ({
    refreshToken: (data.refresh_token ?? data.refreshToken)!,
  }));

export const logoutSchema = z
  .object({
    refresh_token: z.string().min(1).optional(),
    refreshToken: z.string().min(1).optional(),
  })
  .transform((data) => ({
    refreshToken: data.refresh_token ?? data.refreshToken,
  }));
