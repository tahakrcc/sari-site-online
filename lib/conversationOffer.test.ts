import { describe, expect, test } from 'vitest';
import { isActionableConversationOffer } from './conversationOffer';

const now = Date.parse('2026-10-20T12:00:00.000Z');
const future = '2026-10-20T13:00:00.000Z';
const past = '2026-10-20T11:00:00.000Z';

describe('sohbet teklif çağrısı', () => {
  test('yanıt bekleyen ve karşı teklif süresi içindeyken görünür', () => {
    expect(isActionableConversationOffer({ status: 'pending', expiresAt: future }, now)).toBe(true);
    expect(isActionableConversationOffer({ status: 'countered', expiresAt: future }, now)).toBe(true);
  });

  test('süresi dolan ve kapanan tekliflerde görünmez', () => {
    for (const status of ['pending', 'countered'] as const) {
      expect(isActionableConversationOffer({ status, expiresAt: past }, now)).toBe(false);
    }
    for (const status of ['rejected', 'cancelled', 'expired', 'accepted'] as const) {
      expect(isActionableConversationOffer({ status, expiresAt: future }, now)).toBe(false);
    }
  });

  test('kabul edilmiş ancak bakiye bekleyen işlem görünür', () => {
    expect(isActionableConversationOffer({ status: 'accepted', paymentState: 'awaiting_buyer_funds' }, now)).toBe(true);
    expect(isActionableConversationOffer({ status: 'accepted', paymentState: 'buyer_ready' }, now)).toBe(true);
  });
});
