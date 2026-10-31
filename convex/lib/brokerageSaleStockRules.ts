export type StockCondition = {
  drivability?: 'drivable' | 'requires_repair' | 'scrap' | null;
  damageClass?: 'none' | 'light' | 'medium' | 'heavy' | 'total_loss' | null;
  damagedParts?: readonly string[] | null;
};

export type StockRules = {
  saleStockMaxDamageClass?: 'none' | 'light' | 'medium';
  saleStockListingPercent?: number;
};

/** Unknown or unsafe condition never becomes a normal market listing. */
export function saleStockConditionEligible(condition: StockCondition | null, rules?: StockRules): boolean {
  if (!condition || condition.drivability !== 'drivable' || !condition.damageClass
    || !Array.isArray(condition.damagedParts)) return false;
  const severity = { none: 0, light: 1, medium: 2, heavy: 3, total_loss: 4 };
  const max = severity[rules?.saleStockMaxDamageClass ?? 'medium'];
  return severity[condition.damageClass] <= max && severity[condition.damageClass] <= severity.medium
    && (condition.damagedParts?.length ?? 0) === 0;
}

export function saleStockListingPrice(marketValue: number, rules?: StockRules): number {
  if (!Number.isSafeInteger(marketValue) || marketValue < 1) throw new Error('BROKERAGE_INVALID_STOCK_PRICE');
  const percent = rules?.saleStockListingPercent ?? 102;
  if (!Number.isSafeInteger(percent) || percent < 80 || percent > 150)
    throw new Error('BROKERAGE_INVALID_STOCK_PRICE');
  return Math.max(1, Math.round(marketValue * percent / 100));
}

/** Keep stock off the market when the configured price would invite a buy-back loop. */
export function saleStockResalePrice(marketValue: number, paidToSeller: number,
  rules?: StockRules): number | null {
  if (!Number.isSafeInteger(paidToSeller) || paidToSeller < 1)
    throw new Error('BROKERAGE_INVALID_STOCK_PRICE');
  const price = saleStockListingPrice(marketValue, rules);
  return price >= Math.ceil(paidToSeller * 1.1) ? price : null;
}
