import { describe, expect, test, vi } from 'vitest';
import type { MutationCtx } from '../_generated/server';
import { adjustSystemMetrics } from './metrics';
import { updateSystemStats } from './systemStats';

describe('unchanged global counters', () => {
  test('zero deltas do not read or write shared database rows', async () => {
    const query = vi.fn(() => { throw new Error('Unexpected shared counter read'); });
    const ctx = { db: { query } } as unknown as MutationCtx;
    await adjustSystemMetrics(ctx, {});
    await adjustSystemMetrics(ctx, { activeListings: 0, moneySupply: 0 });
    await updateSystemStats(ctx, {});
    await updateSystemStats(ctx, { listingFee: 0, scrapExpense: 0 });
    expect(query).not.toHaveBeenCalled();
  });
});
