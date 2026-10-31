import { describe, expect, it } from 'vitest';
import { tradeCelebration } from './tradeCelebration';
import type { TradeOffer } from '@/types/trade';
const offer = { proposerId: 'buyer', recipientId: 'seller', offeredVehicleGameId: 'motor', targetVehicleGameId: 'car', offeredVehicleTitle: 'R25', targetVehicleTitle: 'A4', cashAmount: 75000, counterCashAmount: 90000, feeEstimate: 2000 } as TradeOffer;
describe('trade celebration perspective', () => {
  it('shows the proposer giving their vehicle and paying the accepted counter amount', () => {
    expect(tradeCelebration(offer, 'buyer', 'accept_counter')).toEqual({ givenId: 'motor', receivedId: 'car', givenName: 'R25', receivedName: 'A4', cashDelta: -90000, fee: 2000 });
  });
  it('shows the recipient receiving the original amount and reversed vehicles', () => {
    expect(tradeCelebration(offer, 'seller', 'accept')).toEqual({ givenId: 'car', receivedId: 'motor', givenName: 'A4', receivedName: 'R25', cashDelta: 75000, fee: 0 });
  });
  it('does not mix fees into cash difference; supports no-cash trades', () => {
    expect(tradeCelebration({ ...offer, cashAmount: 0 }, 'buyer', 'accept')?.cashDelta).toBe(0);
    expect(tradeCelebration(offer, 'outsider', 'accept')).toBeNull();
  });
});
