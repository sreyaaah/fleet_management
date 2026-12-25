import { UserRole } from '@prisma/client';

export interface AuthUser {
  userId: number;
  role: UserRole;
  mobileNumber: string;
  ownerId: number;
  driverId?: number;
}

export interface PaginatedResult<T> {
  data: T[];
  page: number;
  page_size: number;
  total: number;
}
