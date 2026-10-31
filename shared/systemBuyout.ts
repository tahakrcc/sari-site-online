// A first-sale liquidity option, priced from the vehicle rather than the
// seller's asking price. The spread protects the game economy from relisting
// a cheap system car at an arbitrary price and immediately minting cash.
export const SYSTEM_BUYOUT_WAIT_MS = 15 * 60_000;

export function systemSourceAcquisitionPrice(
  history: Array<{ ownerType: 'player' | 'system'; acquiredPrice: number }>,
): number | undefined {
  const current = history[history.length - 1];
  const previous = history[history.length - 2];
  return current?.ownerType === 'player' && previous?.ownerType === 'system'
    && Number.isSafeInteger(current.acquiredPrice) && current.acquiredPrice > 0
    ? current.acquiredPrice : undefined;
}

export function systemBuyoutPrice(
  marketValue: number,
  condition?: { overallPercent: number; damageClass?: string; repairCost?: number; airbagStatus?: string } | null,
  systemAcquisitionPrice?: number,
  maximumMarketPercent = 85,
): number {
  if (!Number.isSafeInteger(marketValue) || marketValue <= 0) return 0;
  if (condition?.damageClass === 'heavy' || condition?.damageClass === 'total_loss') return 0;
  const overall = condition?.overallPercent;
  const quality = overall === undefined || !Number.isFinite(overall)
    ? 0.9
    : Math.max(0.7, Math.min(1, overall / 90));
  const airbagFactor = condition?.airbagStatus === 'deployed' ? 0.8 : 1;
  const repairCost = Number.isSafeInteger(condition?.repairCost) && (condition?.repairCost ?? 0) > 0
    ? condition!.repairCost! : 0;
  const marketOffer = Math.max(1, Math.floor(Math.max(0, marketValue * maximumMarketPercent / 100 * quality * airbagFactor - repairCost)));
  // Buying a discounted car from the system must not mint money by selling
  // it straight back to the system. Player-to-player flips remain unaffected.
  return systemAcquisitionPrice && Number.isSafeInteger(systemAcquisitionPrice) && systemAcquisitionPrice > 0
    ? Math.min(marketOffer, Math.floor(systemAcquisitionPrice * 0.95))
    : marketOffer;
}
