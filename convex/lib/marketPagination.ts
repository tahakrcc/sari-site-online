import type { PaginationOptions } from 'convex/server';

export const MARKET_PAGE_ROWS = 128;
export const MARKET_PAGE_BYTES = 1_048_576;

function boundedLimit(requested: number | undefined, maximum: number): number {
  return Number.isFinite(requested) && requested! > 0
    ? Math.max(1, Math.min(Math.floor(requested!), maximum))
    : maximum;
}

// Keep native cursor, endCursor and id intact, including reactive split requests.
export function boundedMarketPagination(options: PaginationOptions): PaginationOptions {
  return {
    ...options,
    maximumRowsRead: boundedLimit(options.maximumRowsRead, MARKET_PAGE_ROWS),
    maximumBytesRead: boundedLimit(options.maximumBytesRead, MARKET_PAGE_BYTES),
  };
}
