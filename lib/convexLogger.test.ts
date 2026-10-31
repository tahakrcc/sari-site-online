import { afterEach, expect, test, vi } from 'vitest';
import { createAppConvexLogger } from './convexLogger';

afterEach(() => vi.restoreAllMocks());

test('report delivery failure does not produce an application error alert', () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const notify = vi.fn();
  const logger = createAppConvexLogger(notify);
  logger.error('[CONVEX M(operationalEvents:report)] [Request ID: abc] Server Error');
  expect(notify).not.toHaveBeenCalled();
  logger.error('[CONVEX M(listings:purchase)] Server Error');
  expect(notify).toHaveBeenCalledOnce();
});

test('sale cooldown stays in the sale screen instead of opening a global alert', () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const notify = vi.fn();
  const logger = createAppConvexLogger(notify);
  logger.error('[CONVEX M(brokerageSales:start)] Server Error\nUncaught Error: BROKERAGE_COOLDOWN');
  expect(notify).not.toHaveBeenCalled();
  logger.error('[CONVEX M(brokerageSales:start)] Server Error\nUncaught Error: BROKERAGE_NO_ELIGIBLE_VEHICLE');
  expect(notify).toHaveBeenCalledOnce();
});
