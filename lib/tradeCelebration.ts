import type { TradeOffer } from '@/types/trade';

export function tradeCelebration(offer: TradeOffer, playerId: string, action: 'accept' | 'accept_counter') {
  const proposer = offer.proposerId === playerId;
  const recipient = offer.recipientId === playerId;
  if (!proposer && !recipient) return null;
  const amount = action === 'accept_counter' ? offer.counterCashAmount ?? 0 : offer.cashAmount;
  return {
    givenId: proposer ? offer.offeredVehicleGameId : offer.targetVehicleGameId,
    receivedId: proposer ? offer.targetVehicleGameId : offer.offeredVehicleGameId,
    givenName: proposer ? offer.offeredVehicleTitle : offer.targetVehicleTitle,
    receivedName: proposer ? offer.targetVehicleTitle : offer.offeredVehicleTitle,
    cashDelta: amount === 0 ? 0 : proposer ? -amount : amount,
    fee: proposer ? offer.feeEstimate : 0,
  };
}
