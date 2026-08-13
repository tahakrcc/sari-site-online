import { v } from 'convex/values';
import { mutation, query, MutationCtx } from './_generated/server';
import { currentPlayer, requirePlayer } from './lib/players';
import { checkRateLimit } from './lib/rateLimit';
import { assertAmount } from './lib/validate';

const iso = (ms: number) => new Date(ms).toISOString();
const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);

export const myFavorites = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const items = await ctx.db
      .query('favorites')
      .withIndex('by_player', (q) => q.eq('playerId', player._id))
      .collect();
    return items
      .sort((a, b) => b.savedAt - a.savedAt)
      .map((f) => ({ id: f._id, listingId: f.listingGameId, listingKind: f.listingKind ?? 'vehicle', classifiedSection: f.classifiedSection, vehicleId: f.vehicleGameId, playerId: f.playerId, title: f.title, priceAtSave: f.priceAtSave, savedAt: iso(f.savedAt) }));
  },
});

export const myAlerts = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const items = await ctx.db
      .query('priceAlerts')
      .withIndex('by_player', (q) => q.eq('playerId', player._id))
      .collect();
    return items
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((a) => ({ id: a._id, listingId: a.listingGameId, listingKind: a.listingKind ?? 'vehicle', vehicleId: a.vehicleGameId, playerId: a.playerId, title: a.title, targetPrice: a.targetPrice, createdAt: iso(a.createdAt), active: a.active, triggeredAt: a.triggeredAt ? iso(a.triggeredAt) : undefined }));
  },
});

export const toggleFavorite = mutation({
  args: { listingGameId: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'toggleFavorite', 60, 60_000);
    const existing = await ctx.db
      .query('favorites')
      .withIndex('by_player_listing', (q) => q.eq('playerId', player._id).eq('listingGameId', args.listingGameId))
      .unique();
    if (existing) {
      await ctx.db.delete(existing._id);
      return false;
    }
    const vehicleListing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId))
      .unique();
    const classifiedListing = vehicleListing ? null : await ctx.db.query('classifiedListings').withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId)).unique();
    const listing = vehicleListing ?? classifiedListing;
    if (!listing || listing.status !== 'active') throw new Error('Yalnızca aktif ilan favoriye eklenebilir.');
    await ctx.db.insert('favorites', {
      playerId: player._id,
      listingGameId: listing.gameId,
      listingKind: vehicleListing ? 'vehicle' : 'classified',
      vehicleGameId: vehicleListing?.vehicleGameId,
      classifiedSection: classifiedListing?.section,
      title: vehicleListing ? `${vehicleListing.brand} ${vehicleListing.model} ${vehicleListing.trim}` : classifiedListing!.title,
      priceAtSave: listing.price,
      savedAt: Date.now(),
    });
    return true;
  },
});

export const setPriceAlert = mutation({
  args: { listingGameId: v.string(), targetPrice: v.number() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const vehicleListing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId))
      .unique();
    const classifiedListing = vehicleListing
      ? null
      : await ctx.db.query('classifiedListings').withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId)).unique();
    const listing = vehicleListing ?? classifiedListing;
    if (!listing || listing.status !== 'active') throw new Error('Kapanmış ilan için alarm kurulamaz.');
    assertAmount(args.targetPrice, 'Hedef fiyat');
    if (args.targetPrice >= listing.price) throw new Error('Hedef fiyat mevcut ilan fiyatından düşük olmalıdır.');
    const listingKind = vehicleListing ? ('vehicle' as const) : ('classified' as const);
    const vehicleGameId = vehicleListing?.vehicleGameId;
    const title = vehicleListing
      ? `${vehicleListing.brand} ${vehicleListing.model} ${vehicleListing.trim}`
      : classifiedListing!.title;
    const now = Date.now();
    const previous = await ctx.db
      .query('priceAlerts')
      .withIndex('by_player_listing', (q) => q.eq('playerId', player._id).eq('listingGameId', args.listingGameId))
      .unique();
    if (previous) {
      await ctx.db.patch(previous._id, { targetPrice: args.targetPrice, active: true, triggeredAt: undefined });
    } else {
      await ctx.db.insert('priceAlerts', {
        playerId: player._id,
        listingGameId: listing.gameId,
        vehicleGameId,
        listingKind,
        title,
        targetPrice: args.targetPrice,
        active: true,
        createdAt: now,
      });
    }
    // favori de değilse ekle
    const fav = await ctx.db
      .query('favorites')
      .withIndex('by_player_listing', (q) => q.eq('playerId', player._id).eq('listingGameId', args.listingGameId))
      .unique();
    if (!fav) {
      await ctx.db.insert('favorites', { playerId: player._id, listingGameId: listing.gameId, vehicleGameId, listingKind, classifiedSection: classifiedListing?.section, title, priceAtSave: listing.price, savedAt: now });
    }
  },
});

// listings.updatePrice tarafından çağrılır: fiyat hedefe düşen alarmları tetikler.
export async function triggerPriceAlerts(
  ctx: MutationCtx,
  listingGameId: string,
  vehicleGameId: string | undefined,
  title: string,
  newPrice: number,
) {
  const alerts = await ctx.db
    .query('priceAlerts')
    .withIndex('by_listing', (q) => q.eq('listingGameId', listingGameId))
    .collect();
  const now = Date.now();
  for (const alert of alerts) {
    if (alert.active && newPrice <= alert.targetPrice) {
      await ctx.db.patch(alert._id, { active: false, triggeredAt: now });
      await ctx.db.insert('notifications', {
        playerId: alert.playerId,
        listingGameId,
        vehicleGameId,
        type: 'price_drop',
        title: 'Fiyat alarmı tetiklendi',
        message: `${title} ${fmt(newPrice)} ₺ fiyatına düştü.`,
        read: false,
        createdAt: now,
      });
    }
  }
}
