import { internalMutation, mutation } from './functions';
import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query, QueryCtx } from './_generated/server';
import { internal } from './_generated/api';
import { currentPlayer, requirePlayer } from './lib/players';
import { checkRateLimit } from './lib/rateLimit';
import { assertAmount } from './lib/validate';
import { notify } from './lib/notify';
import { adjustListingFavoriteCount } from './lib/metrics';
import { blockedPlayerIds } from './lib/blocks';
import type { Id } from './_generated/dataModel';

const iso = (ms: number) => new Date(ms).toISOString();
const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);
const FIRST_FAVORITE_REMINDER_MS = 24 * 60 * 60 * 1000;
const REPEAT_FAVORITE_REMINDER_MS = 3 * 24 * 60 * 60 * 1000;
const favoriteClientValidator = v.object({
  id: v.id('favorites'),
  listingId: v.string(),
  vehicleId: v.string(),
  playerId: v.id('players'),
  title: v.string(),
  priceAtSave: v.number(),
  savedAt: v.string(),
  status: v.union(v.literal('active'), v.literal('sold'), v.literal('removed'), v.literal('blocked')),
  priceAlert: v.optional(v.object({ active: v.boolean(), targetPrice: v.number() })),
  currentPrice: v.optional(v.number()),
  photoUrls: v.array(v.string()),
  canOpen: v.boolean(),
});

// Görünen her ilan kartı favori durumunu birleşik indeks üzerinden tam olarak
// okur; böylece 500'ün üzerindeki favoriler yanlışlıkla boş kalp görünmez.
export const isFavorite = query({
  args: { listingGameId: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return false;
    return Boolean(await ctx.db
      .query('favorites')
      .withIndex('by_player_listing', (q) => q.eq('playerId', player._id).eq('listingGameId', args.listingGameId))
      .unique());
  },
});

// 1.0.2 istemcisi kartlardaki kalpleri tek toplu sorgudan dolduruyor. Yeni
// istemci indeksli `isFavorite` sorgusunu kullanır; uyumluluk listesi bounded.
export const myFavoriteListingIds = query({
  args: {},
  returns: v.array(v.string()),
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const favorites = await ctx.db
      .query('favorites')
      .withIndex('by_player_savedAt', (q) => q.eq('playerId', player._id))
      .order('desc')
      .take(1_000);
    return favorites.map((favorite) => favorite.listingGameId);
  },
});

async function favoriteListingDetails(ctx: QueryCtx, listingGameId: string, playerId: Id<'players'>) {
  const listing = await ctx.db
    .query('listings')
    .withIndex('by_gameId', (q) => q.eq('gameId', listingGameId))
    .unique();
  if (!listing) {
    return { status: 'removed' as const, photoUrls: [] as string[], canOpen: false };
  }
  const blocked = await blockedPlayerIds(ctx, playerId, [listing.sellerId]);
  if (blocked.has(listing.sellerId)) {
    return { status: 'blocked' as const, photoUrls: [] as string[], canOpen: false };
  }

  let photoStorageIds = listing.mediaStorageIds ?? [];
  if (photoStorageIds.length === 0 && listing.model3d) {
    const catalog = await ctx.db
      .query('vehicleCatalog')
      .withIndex('by_model3d', (q) => q.eq('model3d', listing.model3d!))
      .first();
    photoStorageIds = catalog?.photos ?? [];
  }
  const photoUrls = (await Promise.all(photoStorageIds.map((id) => ctx.storage.getUrl(id))))
    .filter((url): url is string => Boolean(url));
  if (listing.status === 'active') {
    return { status: 'active' as const, currentPrice: listing.price, photoUrls, canOpen: true };
  }
  const sale = await ctx.db
    .query('transactions')
    .withIndex('by_listing_completedAt', (q) => q.eq('listingGameId', listingGameId))
    .order('desc')
    .first();
  return {
    status: sale ? ('sold' as const) : ('removed' as const),
    currentPrice: listing.price,
    photoUrls,
    canOpen: true,
  };
}
const alertClientValidator = v.object({
  id: v.id('priceAlerts'),
  listingId: v.string(),
  vehicleId: v.string(),
  playerId: v.id('players'),
  title: v.string(),
  targetPrice: v.number(),
  createdAt: v.string(),
  active: v.boolean(),
  triggeredAt: v.optional(v.string()),
});

export const myFavoritesPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(favoriteClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db
      .query('favorites')
      .withIndex('by_player_savedAt', (q) => q.eq('playerId', player._id))
      .order('desc')
      .paginate(args.paginationOpts);
    const page = await Promise.all(result.page.map(async (f) => {
      const alert = await ctx.db.query('priceAlerts')
        .withIndex('by_player_listing', q => q.eq('playerId', player._id).eq('listingGameId', f.listingGameId))
        .order('desc').first();
      return {
        id: f._id,
        listingId: f.listingGameId,
        vehicleId: f.vehicleGameId,
        playerId: f.playerId,
        title: f.title,
        priceAtSave: f.priceAtSave,
        savedAt: iso(f.savedAt),
        priceAlert: alert ? { active: alert.active, targetPrice: alert.targetPrice } : undefined,
        ...(await favoriteListingDetails(ctx, f.listingGameId, player._id)),
      };
    }));
    return { ...result, page };
  },
});

export const myAlertsPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(alertClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };
    const result = await ctx.db
      .query('priceAlerts')
      .withIndex('by_player_createdAt', (q) => q.eq('playerId', player._id))
      .order('desc')
      .paginate(args.paginationOpts);
    return { ...result, page: result.page.map((a) => ({ id: a._id, listingId: a.listingGameId, vehicleId: a.vehicleGameId, playerId: a.playerId, title: a.title, targetPrice: a.targetPrice, createdAt: iso(a.createdAt), active: a.active, triggeredAt: a.triggeredAt ? iso(a.triggeredAt) : undefined })) };
  },
});

// Tek ilana ait fiyat alarmı: ilan detayında tüm alarm listesini indirip
// istemcide aramak yerine hedefli indeks okumasıyla döner (null = alarm yok).
export const myPriceAlertForListing = query({
  args: { listingGameId: v.string() },
  returns: v.union(v.null(), alertClientValidator),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const alert = await ctx.db
      .query('priceAlerts')
      .withIndex('by_player_listing', (q) => q.eq('playerId', player._id).eq('listingGameId', args.listingGameId))
      .order('desc')
      .first();
    if (!alert) return null;
    return {
      id: alert._id,
      listingId: alert.listingGameId,
      vehicleId: alert.vehicleGameId,
      playerId: alert.playerId,
      title: alert.title,
      targetPrice: alert.targetPrice,
      createdAt: iso(alert.createdAt),
      active: alert.active,
      triggeredAt: alert.triggeredAt ? iso(alert.triggeredAt) : undefined,
    };
  },
});

export const toggleFavorite = mutation({
  args: { listingGameId: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'toggleFavorite', 60, 60_000);
    const existing = await ctx.db
      .query('favorites')
      .withIndex('by_player_listing', (q) => q.eq('playerId', player._id).eq('listingGameId', args.listingGameId))
      .unique();
    if (existing) {
      await adjustListingFavoriteCount(ctx, existing.listingGameId, -1);
      await ctx.db.delete(existing._id);
      return false;
    }
    const vehicleListing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId))
      .unique();
    if (!vehicleListing || vehicleListing.status !== 'active') throw new Error('Yalnızca aktif ilan favoriye eklenebilir.');
    const favoriteId = await ctx.db.insert('favorites', {
      playerId: player._id,
      listingGameId: vehicleListing.gameId,
      vehicleGameId: vehicleListing.vehicleGameId,
      title: vehicleListing.title ?? `${vehicleListing.brand} ${vehicleListing.model} ${vehicleListing.trim}`,
      priceAtSave: vehicleListing.price,
      savedAt: Date.now(),
    });
    await adjustListingFavoriteCount(ctx, vehicleListing.gameId, 1);
    // 1 gün sonra hatırlatma bildirimi planla (favori hâlâ duruyorsa gönderilir).
    await ctx.scheduler.runAfter(FIRST_FAVORITE_REMINDER_MS, internal.watchlist.sendFavoriteReminder, { favoriteId });
    return true;
  },
});

// İlk gün, ardından üç günde bir tetiklenir. Favori kaldırılır veya ilan kapanırsa
// zincir kendiliğinden durur.
export const sendFavoriteReminder = internalMutation({
  args: { favoriteId: v.id('favorites') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const favorite = await ctx.db.get(args.favoriteId);
    if (!favorite) return null; // kullanıcı favoriden çıkardı
    const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', favorite.listingGameId)).unique();
    if (!listing || listing.status !== 'active') return null; // satıldı/kaldırıldı
    await notify(ctx, {
      playerId: favorite.playerId,
      listingGameId: favorite.listingGameId,
      vehicleGameId: favorite.vehicleGameId,
      type: 'favorite_reminder',
      title: 'Favori aracını unutma',
      message: `${favorite.title} hâlâ satışta — ${fmt(listing.price)} ₺.`,
      data: { url: `/listing/${favorite.listingGameId}` },
    });
    await ctx.scheduler.runAfter(REPEAT_FAVORITE_REMINDER_MS, internal.watchlist.sendFavoriteReminder, { favoriteId: favorite._id });
    return null;
  },
});

export const setPriceAlert = mutation({
  args: { listingGameId: v.string(), targetPrice: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const vehicleListing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId))
      .unique();
    if (!vehicleListing || vehicleListing.status !== 'active') throw new Error('Kapanmış ilan için alarm kurulamaz.');
    assertAmount(args.targetPrice, 'Hedef fiyat');
    if (args.targetPrice >= vehicleListing.price) throw new Error('Hedef fiyat mevcut ilan fiyatından düşük olmalıdır.');
    const vehicleGameId = vehicleListing.vehicleGameId;
    const title = vehicleListing.title ?? `${vehicleListing.brand} ${vehicleListing.model} ${vehicleListing.trim}`;
    const now = Date.now();
    const previous = await ctx.db
      .query('priceAlerts')
      .withIndex('by_player_listing', (q) => q.eq('playerId', player._id).eq('listingGameId', args.listingGameId))
      .unique();
    if (previous) {
      await ctx.db.patch(previous._id, {
        targetPrice: args.targetPrice,
        active: true,
        triggeredAt: undefined,
        triggeredByFanoutJobId: undefined,
      });
    } else {
      await ctx.db.insert('priceAlerts', {
        playerId: player._id,
        listingGameId: vehicleListing.gameId,
        vehicleGameId,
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
      const favoriteId = await ctx.db.insert('favorites', { playerId: player._id, listingGameId: vehicleListing.gameId, vehicleGameId, title, priceAtSave: vehicleListing.price, savedAt: now });
      await adjustListingFavoriteCount(ctx, vehicleListing.gameId, 1);
      await ctx.scheduler.runAfter(FIRST_FAVORITE_REMINDER_MS, internal.watchlist.sendFavoriteReminder, { favoriteId });
    }
    return null;
  },
});
