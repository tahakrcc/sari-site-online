import { expect, it } from 'vitest';
import { boundedMarketPagination, MARKET_PAGE_ROWS, MARKET_PAGE_BYTES } from './marketPagination';

it.each([undefined, 0, -1, NaN, Infinity, 100_000_000])('enforces budgets for invalid or excessive caller limit %s', limit => {
  const args = { cursor: 'start', endCursor: 'end', id: 7, numItems: 20, maximumRowsRead: limit, maximumBytesRead: limit };
  const result = boundedMarketPagination(args);
  expect(result).toMatchObject({ cursor: 'start', endCursor: 'end', id: 7, numItems: 20, maximumRowsRead: MARKET_PAGE_ROWS, maximumBytesRead: MARKET_PAGE_BYTES });
  expect(args.maximumRowsRead).toBe(limit);
});
it('retains stricter limits', () => {
 expect(boundedMarketPagination({ cursor: null, numItems: 20, maximumRowsRead: 2, maximumBytesRead: 1024 })).toMatchObject({ maximumRowsRead: 2, maximumBytesRead: 1024 });
});
