import { describe, expect, it } from 'vitest';
import { creditedPurchaseMessage, googleFinalizationPendingMessage, purchaseVerificationFailedMessage } from '../shared/storePurchaseMessaging';

describe('credited store purchase messaging', () => {
  it('does not expose backend internals when verification must be retried', () => {
    const message = purchaseVerificationFailedMessage();
    expect(message).toContain('Tekrar satın alma');
    expect(message).not.toContain('CONVEX');
    expect(message).not.toContain('Server Error');
  });

  it('does not report a granted purchase as failed when client cleanup fails', () => {
    const message = creditedPurchaseMessage('75.000', 1, true);
    expect(message).toContain('hesabınıza eklendi');
    expect(message).toContain('daha sonra güvenle yeniden deneyecek');
    expect(message).not.toContain('doğrulanamadı');
  });

  it('reports Android finalization as pending without denying the credit', () => {
    expect(googleFinalizationPendingMessage('75.000')).toContain('hesabınıza eklendi');
  });
});
