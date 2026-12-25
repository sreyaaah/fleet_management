import { PaginatedResult } from '../types/common';

export interface PaginationParams {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
}

/** Parses ?page= and ?page_size= query params with NFR-P2 default page size 20. */
export const parsePagination = (query: Record<string, unknown>): PaginationParams => {
  const rawPage = Number(query.page);
  const rawPageSize = Number(query.page_size);

  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const pageSize =
    Number.isInteger(rawPageSize) && rawPageSize > 0 ? Math.min(rawPageSize, 100) : 20;

  return {
    page,
    pageSize,
    skip: (page - 1) * pageSize,
    take: pageSize,
  };
};

export const toPaginatedResponse = <T>(
  data: T[],
  params: PaginationParams,
  total: number,
): PaginatedResult<T> => ({
  data,
  page: params.page,
  page_size: params.pageSize,
  total,
});
