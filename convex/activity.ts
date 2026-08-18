import { query } from './_generated/server';
import { currentPlayer } from './lib/players';
import { blockedPlayerIds } from './lib/blocks';

const iso = (ms: number) => new Date(ms).toISOString();

// Global canlı piyasa akışı: son satışlar + yeni oyuncu ilanları.
export const recent = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await currentPlayer(ctx);
    const blockedIds = viewer ? await blockedPlayerIds(ctx, viewer._id) : new Set<string>();
    const txs = await ctx.db.query('transactions').order('desc').take(15);
    const sales = [];
    for (const tx of txs) {
      if (blockedIds.has(tx.buyerId) || blockedIds.has(tx.sellerId) || (tx.galleryId && blockedIds.has(tx.galleryId))) continue;
      const vehicle = await ctx.db
        .query('vehicles')
        .withIndex('by_gameId', (q) => q.eq('gameId', tx.vehicleGameId))
        .unique();
      if (!vehicle) continue;
      const special = vehicle.specialName ? ` ${vehicle.specialName}` : '';
      sales.push({
        id: `activity-${tx._id}`,
        type: tx.source === 'auction' ? ('auction' as const) : ('sale' as const),
        accent: tx.source === 'auction' ? 'AÇIK ARTIRMA' : 'SATILDI',
        text:
          tx.source === 'auction'
            ? `${vehicle.brand} ${vehicle.model}${special} açık artırmada ${tx.buyerName} oyuncusuna satıldı`
            : `${tx.buyerName}, ${vehicle.brand} ${vehicle.model} satın aldı`,
        price: tx.price,
        occurredAt: iso(tx.completedAt),
        vehicleId: vehicle.gameId,
      });
    }

    const listings = await ctx.db.query('listings').order('desc').take(20);
    const pubs = listings
      .filter((l) => l.sellerType === 'player' && l.status === 'active' && !blockedIds.has(l.sellerId))
      .slice(0, 10)
      .map((l) => ({
        id: `activity-${l._id}`,
        type: 'listing' as const,
        accent: 'YENİ İLAN',
        text: `${l.sellerName}, ${l.brand} ${l.model} ilanını yayınladı`,
        price: l.price,
        occurredAt: iso(l.publishedAt),
        vehicleId: l.vehicleGameId,
      }));

    return [...sales, ...pubs].sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt)).slice(0, 20);
  },
});
