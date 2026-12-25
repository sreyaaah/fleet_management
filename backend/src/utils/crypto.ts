import bcrypt from 'bcryptjs';
import crypto from 'crypto';

const BCRYPT_ROUNDS = 10;

export const hashPassword = async (plain: string): Promise<string> =>
  bcrypt.hash(plain, BCRYPT_ROUNDS);

export const verifyPassword = async (plain: string, hash: string): Promise<boolean> =>
  bcrypt.compare(plain, hash);

/** Hashes opaque tokens or OTP codes with SHA-256 for fast, safe DB lookup. */
export const hashToken = (value: string): string =>
  crypto.createHash('sha256').update(value).digest('hex');

export const generateNumericOtp = (digits = 6): string => {
  const min = 10 ** (digits - 1);
  const max = 10 ** digits;
  return String(crypto.randomInt(min, max));
};

export const generateOpaqueToken = (): string => crypto.randomBytes(40).toString('hex');
