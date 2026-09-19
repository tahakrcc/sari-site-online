import { query } from './_generated/server';
import { v } from 'convex/values';
import { currentPlayer } from './lib/players';
import { blockedPlayerIds } from './lib/blocks';

const iso = (ms: number) => new Date(ms).toISOString();

// Global canlı piyasa akışı: son satışlar + yeni oyuncu ilanları.
export const recent = query({
  args: {},
  returns: v.array(v.object({
    id: v.string(),
    type: v.union(v.literal('sale'), v.literal('listing')),
    accent: v.string(),
    text: v.string(),
    price: v.number(),
    occurredAt: v.string(),
    vehicleId: v.string(),
  })),
  handler: async (ctx) => {
    const viewer = await currentPlayer(ctx);
    const txs = await ctx.db.query('transactions').order('desc').take(15);
    const listings = await ctx.db.query('listings').order('desc').take(20);
    const blockedIds = viewer ? await blockedPlayerIds(ctx, viewer._id, [
      ...txs.flatMap((tx) => [tx.buyerId, tx.sellerId, ...(tx.galleryId ? [tx.galleryId] : [])]),
      ...listings.filter((listing) => listing.sellerType === 'player').map((listing) => listing.sellerId),
    ]) : new Set<string>();
    const sales = (await Promise.all(txs.map(async (tx) => {
      if (blockedIds.has(tx.buyerId) || blockedIds.has(tx.sellerId) || (tx.galleryId && blockedIds.has(tx.galleryId))) return null;
      const vehicle = await ctx.db
        .query('vehicles')
        .withIndex('by_gameId', (q) => q.eq('gameId', tx.vehicleGameId))
        .first();
      if (!vehicle) return null;
      const special = vehicle.specialName ? ` ${vehicle.specialName}` : '';
      return {
        id: `activity-${tx._id}`,
        type: 'sale' as const,
        accent: 'SATILDI',
        text: `${tx.buyerName}, ${vehicle.brand} ${vehicle.model}${special} satın aldı`,
        price: tx.price,
        occurredAt: iso(tx.completedAt),
        vehicleId: vehicle.gameId,
      };
    }))).filter((sale) => sale !== null);

    const pubs = listings
      .filter((l) => l.sellerType === 'player' && l.status === 'active' && !blockedIds.has(l.sellerId))
      .slice(0, 10)
      .map((l) => ({
        id: `activity-${l._id}`,
        type: 'listing' as const,
        accent: 'YENİ İLAN',
        text: `${l.sellerName}, ${l.title ?? `${l.brand} ${l.model}`} ilanını yayınladı`,
        price: l.price,
        occurredAt: iso(l.publishedAt),
        vehicleId: l.vehicleGameId,
      }));

    return [...sales, ...pubs].sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt)).slice(0, 20);
  },
});
