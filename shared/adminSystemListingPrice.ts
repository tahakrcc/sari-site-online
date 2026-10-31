export function adminSystemListingPrice(
  marketValue: number,
  condition: {
    damageClass?: string;
    damagedParts?: string[];
    repairCost?: number;
    airbagStatus?: string;
  },
): number {
  if (!Number.isFinite(marketValue) || marketValue <= 0) return 0;
  const factors: Record<string, number> = {
    light: 0.85, medium: 0.65, heavy: 0.4, total_loss: 0.2,
  };
  const damageFactor = factors[condition.damageClass ?? '']
    ?? ((condition.damagedParts?.length ?? 0) > 0 ? 0.85 : 1);
  const airbagFactor = condition.airbagStatus === 'deployed' ? 0.8 : 1;
  const repairCost = Number.isFinite(condition.repairCost) && (condition.repairCost ?? 0) > 0
    ? condition.repairCost! : 0;
  const residualValue = Math.round(marketValue * 0.05);
  return Math.max(1, residualValue, Math.round(marketValue * damageFactor * airbagFactor - repairCost));
}
