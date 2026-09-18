import { describe, expect, it } from 'vitest';

import {
  countAwaitingOffers,
  countAwaitingTrades,
  countUnreadThreads,
} from './message-center';

describe('message center badges', () => {
  it('counts only threads with unread messages', () => {
    expect(countUnreadThreads([{ unreadCount: 2 }, { unreadCount: 0 }, {}])).toBe(1);
  });

  it('counts offers only when the current player must respond', () => {
    const offers = [
      { sellerId: 'me', buyerId: 'other', status: 'pending' as const },
      { sellerId: 'other', buyerId: 'me', status: 'countered' as const },
      { sellerId: 'other', buyerId: 'me', status: 'pending' as const },
      { sellerId: 'me', buyerId: 'other', status: 'accepted' as const },
      { sellerId: 'other', buyerId: 'me', status: 'pending' as const, paymentState: 'awaiting_buyer_funds' as const },
      { sellerId: 'me', buyerId: 'other', status: 'pending' as const, paymentState: 'buyer_ready' as const },
    ];

    expect(countAwaitingOffers(offers, 'me')).toBe(4);
  });

  it('counts trades only when the current player must respond', () => {
    const trades = [
      { recipientId: 'me', proposerId: 'other', status: 'pending' as const },
      { recipientId: 'other', proposerId: 'me', status: 'countered' as const },
      { recipientId: 'other', proposerId: 'me', status: 'pending' as const },
      { recipientId: 'me', proposerId: 'other', status: 'accepted' as const },
    ];

    expect(countAwaitingTrades(trades, 'me')).toBe(2);
  });
});
