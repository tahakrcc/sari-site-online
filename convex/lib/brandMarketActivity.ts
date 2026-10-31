import type { Doc } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { GLOBAL_MARKET_ACTIVITY_KEY } from '../../shared/brandMarketSignal';

const HOUR = 60 * 60_000;

export function brandMarketSaleWeight(transaction: Pick<Doc<'transactions'>, 'source' | 'buyerType' | 'sellerType' | 'price'>) {
  if (!Number.isFinite(transaction.price) || transaction.price <= 0) return 0;
  if (transaction.source === 'admin_grant' || transaction.source === 'scrap' || transaction.source === 'quick_sale') return 0;
  if (transaction.source === 'trade') return transaction.buyerType === 'player' && transaction.sellerType === 'player' ? 0.35 : 0;
  if (transaction.source === 'auction') return 0.15;
  return transaction.buyerType === 'player' && transaction.sellerType === 'player' ? 1 : 0.15;
}

async function addToBucket(ctx: MutationCtx, brand: string, values: {
  bucketAt: number;
  weight: number;
  grossSales: number;
  priceRatio: number;
  listingDurationHours: number | null;
}) {
  const shard = brand === GLOBAL_MARKET_ACTIVITY_KEY ? Math.floor(Math.random() * 32) : undefined;
  const existing = await ctx.db.query('brandMarketActivityBuckets')
    .withIndex('by_brand_and_bucketAt_and_shard', q => q.eq('brand', brand).eq('bucketAt', values.bucketAt).eq('shard', shard)).unique();
  const patch = {
    weightedSales: (existing?.weightedSales ?? 0) + values.weight,
    grossSales: (existing?.grossSales ?? 0) + values.grossSales * values.weight,
    priceRatioWeight: (existing?.priceRatioWeight ?? 0) + values.weight,
    weightedPriceRatioTotal: (existing?.weightedPriceRatioTotal ?? 0) + values.priceRatio * values.weight,
    listingDurationWeight: (existing?.listingDurationWeight ?? 0) + (values.listingDurationHours === null ? 0 : values.weight),
    weightedListingDurationHours: (existing?.weightedListingDurationHours ?? 0) + (values.listingDurationHours ?? 0) * values.weight,
  };
  if (existing) await ctx.db.patch(existing._id, patch);
  else await ctx.db.insert('brandMarketActivityBuckets', { brand, bucketAt: values.bucketAt, shard, ...patch });
}

export async function recordBrandMarketSale(
  ctx: MutationCtx,
  transaction: Pick<Doc<'transactions'>, 'source' | 'buyerType' | 'sellerType' | 'price' | 'completedAt' | 'listingPublishedAt' | 'marketSignalWeight'> & { vehicleBrand?: string; referenceMarketValue?: number },
) {
  const brand = transaction.vehicleBrand;
  const reference = transaction.referenceMarketValue;
  const weight = transaction.marketSignalWeight ?? brandMarketSaleWeight(transaction);
  if (!brand || !reference || !Number.isFinite(reference) || reference <= 0 || weight <= 0) return;
  const bucketAt = Math.floor(transaction.completedAt / HOUR) * HOUR;
  const priceRatio = Math.max(0.5, Math.min(1.5, transaction.price / reference));
  const listingDurationHours = transaction.listingPublishedAt === undefined
    ? null
    : Math.max(0, Math.min(24 * 90, (transaction.completedAt - transaction.listingPublishedAt) / HOUR));
  const values = { bucketAt, weight, grossSales: transaction.price, priceRatio, listingDurationHours };
  await addToBucket(ctx, brand, values);
  await addToBucket(ctx, GLOBAL_MARKET_ACTIVITY_KEY, values);
}

// At most 169 hour buckets, each with 32 shards plus one legacy baseline.
// The range has a proven finite bound, independent of the number of trades.
export async function readGlobalMarketActivity(ctx: QueryCtx | MutationCtx, now: number) {
  const rows = await ctx.db.query('brandMarketActivityBuckets')
    .withIndex('by_brand_bucketAt', q => q.eq('brand', GLOBAL_MARKET_ACTIVITY_KEY).gte('bucketAt', now - 7 * 24 * HOUR).lte('bucketAt', now))
    .take(169 * 33);
  const buckets = new Map<number, Omit<Doc<'brandMarketActivityBuckets'>, '_id' | '_creationTime'>>();
  const fields = ['weightedSales', 'grossSales', 'priceRatioWeight', 'weightedPriceRatioTotal', 'listingDurationWeight', 'weightedListingDurationHours'] as const;
  for (const row of rows) {
    const previous = buckets.get(row.bucketAt);
    if (!previous) buckets.set(row.bucketAt, { ...row });
    else for (const field of fields) previous[field] += row[field];
  }
  return [...buckets.values()];
}
