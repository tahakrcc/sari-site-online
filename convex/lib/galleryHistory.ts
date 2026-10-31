import { DirectAggregate } from '@convex-dev/aggregate';
import { components } from '../_generated/api';
import type { Doc } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';

export const galleryHistory = new DirectAggregate<{ Namespace: string; Key: number | string; Id: string }>(components.galleryHistory);
type HistoryDoc = Doc<'transactions'> | Doc<'offers'> | Doc<'galleryDeals'>;
type Entry = { namespace: string; key: number | string; id: string; sumValue: number };
const ns = (owner: string, metric: string) => `${owner}:${metric}`;

function entries(table: 'transactions' | 'offers' | 'galleryDeals', doc: HistoryDoc | null): Entry[] {
  if (!doc) return [];
  const result: Entry[] = [];
  const add = (owner: string, metric: string, key: number | string, value = 0) => {
    result.push({ namespace: ns(owner, metric), key, id: doc._id, sumValue: value });
  };
  if (table === 'transactions') {
    const tx = doc as Doc<'transactions'>;
    const owners = new Set([...(tx.sellerType === 'player' ? [tx.sellerId] : []), ...(tx.galleryId ? [tx.galleryId] : [])]);
    for (const owner of owners) {
      add(owner, 'revenue', tx.completedAt, owner === tx.galleryId ? tx.commission ?? 0 : tx.price);
      if (tx.listingPublishedAt !== undefined) add(owner, 'duration', tx.completedAt, Math.max(0, tx.completedAt - tx.listingPublishedAt));
      if (tx.vehicleBrand) add(owner, `brand:${tx.vehicleBrand}`, tx.completedAt);
    }
    if (tx.galleryId) add(tx.galleryId, 'commission', tx.completedAt, tx.commission ?? 0);
  } else if (table === 'offers') {
    const offer = doc as Doc<'offers'>;
    if (offer.sellerType === 'player') add(offer.sellerId, 'offers', offer.status);
  } else {
    const deal = doc as Doc<'galleryDeals'>;
    add(deal.galleryOwnerId, 'deals', deal.status);
    const response = deal.events.find(event => event.type !== 'offer');
    if (response) add(deal.galleryOwnerId, 'response', deal.createdAt, Math.max(0, response.createdAt - deal.createdAt));
  }
  return result;
}

// Idempotent writes allow backfill and live updates/deletions to interleave.
// All calls run in the same transaction as their source document change.
export async function syncGalleryHistory(ctx: MutationCtx, table: 'transactions' | 'offers' | 'galleryDeals', before: HistoryDoc | null, after: HistoryDoc | null) {
  const oldEntries = entries(table, before);
  const newEntries = entries(table, after);
  if (JSON.stringify(oldEntries) === JSON.stringify(newEntries)) return;
  for (const entry of oldEntries) await galleryHistory.deleteIfExists(ctx, entry);
  for (const entry of newEntries) await galleryHistory.insertIfDoesNotExist(ctx, entry);
  if (table !== 'transactions') return;
  // Store only the ranking of brands, not an unbounded array in the gallery.
  const brands = new Map<string, { ownerId: string; brand: string }>();
  for (const item of [before, after]) {
    const tx = item as Doc<'transactions'> | null;
    if (!tx?.vehicleBrand) continue;
    for (const ownerId of new Set([...(tx.sellerType === 'player' ? [tx.sellerId] : []), ...(tx.galleryId ? [tx.galleryId] : [])])) {
      brands.set(ns(ownerId, tx.vehicleBrand), { ownerId, brand: tx.vehicleBrand });
    }
  }
  for (const { ownerId, brand } of brands.values()) {
    const sales = await galleryHistory.count(ctx, { namespace: ns(ownerId, `brand:${brand}`) });
    const row = await ctx.db.query('galleryBrandRanks').withIndex('by_ownerId_and_brand', q => q.eq('ownerId', ownerId).eq('brand', brand)).unique();
    if (row) {
      if (sales) await ctx.db.patch(row._id, { sales });
      else await ctx.db.delete(row._id);
    } else if (sales) await ctx.db.insert('galleryBrandRanks', { ownerId, brand, sales });
  }
}

export async function readGalleryHistory(ctx: QueryCtx, ownerId: string, dayStart: number) {
  const day = 86400000;
  const countStatus = (metric: string, status: string) => ({ namespace: ns(ownerId, metric), bounds: { lower: { key: status, inclusive: true }, upper: { key: status, inclusive: true } } });
  const [counts, sums, brands] = await Promise.all([
    galleryHistory.countBatch(ctx, [
      ...['pending', 'countered', 'accepted', 'rejected', 'cancelled'].map(status => countStatus('deals', status)),
      countStatus('offers', 'accepted'), countStatus('offers', 'rejected'),
      { namespace: ns(ownerId, 'duration') }, { namespace: ns(ownerId, 'response') },
    ]),
    galleryHistory.sumBatch(ctx, [
      { namespace: ns(ownerId, 'revenue'), bounds: { lower: { key: dayStart - 6 * day, inclusive: true }, upper: { key: dayStart + day, inclusive: false } } },
      { namespace: ns(ownerId, 'revenue'), bounds: { lower: { key: dayStart - 29 * day, inclusive: true }, upper: { key: dayStart + day, inclusive: false } } },
      { namespace: ns(ownerId, 'commission'), bounds: { lower: { key: dayStart - 29 * day, inclusive: true }, upper: { key: dayStart + day, inclusive: false } } },
      { namespace: ns(ownerId, 'duration') }, { namespace: ns(ownerId, 'response') },
    ]),
    ctx.db.query('galleryBrandRanks').withIndex('by_ownerId_and_sales', q => q.eq('ownerId', ownerId)).order('desc').take(3),
  ]);
  return {
    pendingDeals: counts[0] + counts[1], acceptedDeals: counts[2], cancelledDeals: counts[3] + counts[4],
    conversionRate: counts[5] + counts[6] ? counts[5] / (counts[5] + counts[6]) : 0,
    averageSaleDays: counts[7] ? sums[3] / counts[7] / day : 0,
    averageResponseHours: counts[8] ? sums[4] / counts[8] / 3600000 : 0,
    sevenDayRevenue: sums[0], thirtyDayRevenue: sums[1], recentCommission: sums[2],
    specialties: brands.map(row => ({ brand: row.brand, sales: row.sales, unlocked: row.sales >= 3 })),
  };
}
