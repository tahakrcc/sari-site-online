import { expect, it, vi } from 'vitest';
import { isTransientPurchaseFailure, retryPurchaseOnce } from './purchaseRetry';

it('retries a platform or transport failure but not a purchase rule failure', () => {
  expect(isTransientPurchaseFailure(new Error('[CONVEX M(purchases:purchaseListing)] Server Error'))).toBe(true);
  expect(isTransientPurchaseFailure(new Error('Network request failed'))).toBe(true);
  expect(isTransientPurchaseFailure(new Error('Server Error\nUncaught Error: Bakiyeniz yetersiz.'))).toBe(false);
  expect(isTransientPurchaseFailure(new Error('Bağlantı yok'))).toBe(false);
});

it('retries a transient purchase once and stops after a second failure', async () => {
  const wait = vi.fn(async () => {});
  const purchase = vi.fn().mockRejectedValueOnce(new Error('Server Error')).mockResolvedValue({ price: 100 });
  await expect(retryPurchaseOnce(purchase, wait)).resolves.toEqual({ price: 100 });
  expect(purchase).toHaveBeenCalledTimes(2);
  expect(wait).toHaveBeenCalledOnce();
  const alwaysFail = vi.fn().mockRejectedValue(new Error('Server Error'));
  await expect(retryPurchaseOnce(alwaysFail, wait)).rejects.toThrow('Server Error');
  expect(alwaysFail).toHaveBeenCalledTimes(2);
});

it('does not retry a business rule rejection', async () => {
  const purchase = vi.fn().mockRejectedValue(new Error('Uncaught Error: Bakiyeniz yetersiz.'));
  const wait = vi.fn(async () => {});
  await expect(retryPurchaseOnce(purchase, wait)).rejects.toThrow('Bakiyeniz yetersiz');
  expect(purchase).toHaveBeenCalledOnce();
  expect(wait).not.toHaveBeenCalled();
});
