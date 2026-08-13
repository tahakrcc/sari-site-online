import { v } from 'convex/values';

import { mutation, query } from './_generated/server';
import { requirePlayer } from './lib/players';
import { triggerPriceAlerts } from './watchlist';
import { gameDayKey } from './lib/gameTime';
import { assertAmount } from './lib/validate';
import { rejectPendingRentalBookings } from './lib/listingLifecycle';

async function toClient(ctx: any, item: any) {
  const photoUrls = (await Promise.all((item.mediaStorageIds ?? []).map((storageId: any) => ctx.storage.getUrl(storageId)))).filter(Boolean);
  return {
    id: item.gameId,
    section: item.section,
    category: item.category,
    title: item.title,
    price: item.price,
    priceSuffix: item.priceSuffix,
    location: item.location,
    publishedAtMs: item.publishedAt,
    postedAt: item.publishedAt > Date.now() - 120_000 ? 'Şimdi' : new Date(item.publishedAt).toLocaleDateString('tr-TR'),
    monogram: item.monogram,
    seller: item.sellerName,
    sellerId: item.sellerId,
    sellerRating: item.sellerRating,
    description: item.description,
    featured: Boolean(item.featured) || Boolean(item.featuredUntil && item.featuredUntil > Date.now()),
    promotionExpiresAt: item.featuredUntil && item.featuredUntil > Date.now() ? new Date(item.featuredUntil).toISOString() : undefined,
    photoUrls,
    // Dizi olarak döner (Convex nesne anahtarlarında Türkçe karaktere izin vermez).
    attributes: (item.attributes ?? []).map((entry: { label: string; value: string }) => ({ label: entry.label, value: entry.value })),
  };
}

const LIST_LIMIT = 250;

export const listActive = query({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    // Tam-tablo taraması yerine (section, status) index'i + üst sınır.
    const items = await ctx.db
      .query('classifiedListings')
      .withIndex('by_section_status', (q) => q.eq('section', 'rental').eq('status', 'active'))
      .take(LIST_LIMIT);
    return Promise.all(
      items
        .sort((a, b) => {
          const pa = a.featuredUntil && a.featuredUntil > now ? 1 : 0;
          const pb = b.featuredUntil && b.featuredUntil > now ? 1 : 0;
          return pb - pa || b.publishedAt - a.publishedAt;
        })
        .map((item) => toClient(ctx, item)),
    );
  },
});

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    const items = await ctx.db.query('classifiedListings').withIndex('by_seller', (q) => q.eq('sellerId', player._id)).collect();
    return Promise.all(items.filter((item) => item.status === 'active').sort((a, b) => b.publishedAt - a.publishedAt).map((item) => toClient(ctx, item)));
  },
});

export const remove = mutation({
  args: { gameId: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const listing = await ctx.db.query('classifiedListings').withIndex('by_gameId', (q) => q.eq('gameId', args.gameId)).unique();
    if (!listing || listing.status !== 'active') return;
    if (listing.sellerId !== player._id) throw new Error('İlanı yalnızca sahibi kaldırabilir.');
    await ctx.db.patch(listing._id, { status: 'closed' });
    await rejectPendingRentalBookings(ctx, listing.gameId);
  },
});

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requirePlayer(ctx);
    return ctx.storage.generateUploadUrl();
  },
});

// Satıcı ilan fiyatını günceller; hedefi karşılanan fiyat alarmlarını tetikler.
export const updatePrice = mutation({
  args: { gameId: v.string(), newPrice: v.number() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const listing = await ctx.db.query('classifiedListings').withIndex('by_gameId', (q) => q.eq('gameId', args.gameId)).unique();
    if (!listing || listing.status !== 'active') throw new Error('İlan aktif değil.');
    if (listing.sellerId !== player._id) throw new Error('Fiyatı yalnızca ilan sahibi değiştirebilir.');
    assertAmount(args.newPrice, 'Yeni fiyat');
    if (args.newPrice === listing.price) return;
    await ctx.db.patch(listing._id, { price: args.newPrice });
    await triggerPriceAlerts(ctx, listing.gameId, undefined, listing.title, args.newPrice);
  },
});

// İlanı 6 saatliğine öne çıkarır (günde 1 ücretsiz hak — vasıta ile ortak havuz).
export const promote = mutation({
  args: { gameId: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const listing = await ctx.db.query('classifiedListings').withIndex('by_gameId', (q) => q.eq('gameId', args.gameId)).unique();
    if (!listing || listing.status !== 'active') throw new Error('Yalnızca aktif bir ilan öne çıkarılabilir.');
    if (listing.sellerId !== player._id) throw new Error('Yalnızca kendi ilanınızı öne çıkarabilirsiniz.');
    const now = Date.now();
    const dayKey = gameDayKey(now);
    const allPromos = await ctx.db.query('promotions').withIndex('by_player', (q) => q.eq('playerId', player._id)).collect();
    // Süresi dolmuş eski kayıtları temizle
    for (const old of allPromos) {
      if (old.expiresAt < now) await ctx.db.delete(old._id);
    }
    const usedToday = allPromos.some((p) => p.dayKey === dayKey);
    if (usedToday) throw new Error('Bugünkü ücretsiz öne çıkarma hakkınızı kullandınız.');
    const expiresAt = now + 6 * 60 * 60 * 1000;
    await ctx.db.patch(listing._id, { featuredUntil: expiresAt });
    await ctx.db.insert('promotions', { playerId: player._id, listingGameId: listing.gameId, dayKey, expiresAt, createdAt: now });
    return { expiresAt };
  },
});
