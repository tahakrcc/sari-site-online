import { v } from 'convex/values';

import { mutation, query, internalMutation } from './_generated/server';
import { requirePlayer } from './lib/players';
import { triggerPriceAlerts } from './watchlist';
import { applyXp } from './lib/xp';
import { xpRewards } from './lib/leveling';
import { Id } from './_generated/dataModel';
import { availableBalance } from './lib/balance';
import { gameDayKey } from './lib/gameTime';
import { assertAmount } from './lib/validate';

const section = v.union(v.literal('rental'));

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
  },
});

// Tek seferlik temizlik: arşivlenen bölümlerden (real-estate/second-hand) kalan eski
// kayıtları siler. `npx convex run classifieds:purgeLegacy` ile çalıştırılır.
// Sonrasında schema.ts'teki section union'ı tekrar sadece 'rental'a daraltılabilir.
export const purgeLegacy = internalMutation({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query('classifiedListings').collect();
    let deleted = 0;
    for (const item of all) {
      if (item.section !== 'rental') { await ctx.db.delete(item._id); deleted += 1; }
    }
    return { deleted };
  },
});

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requirePlayer(ctx);
    return ctx.storage.generateUploadUrl();
  },
});

export const create = mutation({
  args: {
    section,
    category: v.string(),
    title: v.string(),
    price: v.number(),
    priceSuffix: v.optional(v.string()),
    location: v.string(),
    description: v.string(),
    attributes: v.array(v.object({ label: v.string(), value: v.string() })),
    mediaStorageIds: v.array(v.id('_storage')),
  },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const title = args.title.trim();
    const location = args.location.trim();
    const description = args.description.trim();
    if (title.length < 8) throw new Error('İlan başlığı en az 8 karakter olmalıdır.');
    assertAmount(args.price, 'Fiyat');
    if (!location) throw new Error('Konum zorunludur.');
    if (description.length < 20) throw new Error('Açıklama en az 20 karakter olmalıdır.');
    if (!args.category) throw new Error('Alt kategori seçin.');
    if (args.mediaStorageIds.length < 1) throw new Error('En az bir ilan fotoğrafı yükleyin.');
    if (args.mediaStorageIds.length > 10) throw new Error('En fazla 10 ilan fotoğrafı yüklenebilir.');
    const gameId = `classified-${crypto.randomUUID()}`;
    await ctx.db.insert('classifiedListings', {
      gameId,
      section: args.section,
      category: args.category,
      title,
      price: args.price,
      priceSuffix: args.priceSuffix?.trim() || undefined,
      location,
      description,
      monogram: title.replace(/[^a-zA-ZğüşöçıİĞÜŞÖÇ0-9 ]/g, '').split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toLocaleUpperCase('tr-TR') || 'SS',
      sellerId: player._id,
      sellerName: player.displayName,
      sellerRating: player.reputationRating,
      attributes: args.attributes.filter((item) => item.label.trim() && item.value.trim()),
      mediaStorageIds: args.mediaStorageIds,
      status: 'active',
      featured: false,
      publishedAt: Date.now(),
    });
    // İlan yayınlama XP'si
    await ctx.db.patch(player._id, applyXp(player, [{ reason: 'listing', label: 'İlan yayınlama', amount: 40 }]));
    return gameId;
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

// Girişli oyuncunun envanteri (Depo/Emlak) — sahip olunan, piyasada olmayan varlıklar.
export const myAssets = query({
  args: {},
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    const items = await ctx.db.query('classifiedListings').withIndex('by_seller', (q) => q.eq('sellerId', player._id)).collect();
    return Promise.all(items.filter((item) => item.status === 'owned').sort((a, b) => b.publishedAt - a.publishedAt).map((item) => toClient(ctx, item)));
  },
});

// Sistem pazarından satın al (satılık emlak/eşya). Sahiplik alıcıya geçer, envantere düşer.
export const buy = mutation({
  args: { gameId: v.string() },
  handler: async (ctx, args) => {
    const buyer = await requirePlayer(ctx);
    const listing = await ctx.db.query('classifiedListings').withIndex('by_gameId', (q) => q.eq('gameId', args.gameId)).unique();
    if (!listing || listing.status !== 'active') throw new Error('Bu ilan artık aktif değil.');
    if (listing.priceSuffix) throw new Error('Kiralık ilanlar satın alınamaz; kiralama talebi gönderin.');
    if (listing.sellerId === buyer._id) throw new Error('Kendi ilanınızı satın alamazsınız.');
    if (availableBalance(buyer) < listing.price) throw new Error('Satın alma için kullanılabilir bakiyeniz yetersiz.');

    const seller = await ctx.db.get(listing.sellerId as Id<'players'>);
    const price = listing.price;
    // alıcı: bakiye düş + XP
    await ctx.db.patch(buyer._id, { balance: buyer.balance - price, purchaseCount: buyer.purchaseCount + 1, totalTradeVolume: buyer.totalTradeVolume + price, ...applyXp(buyer, [{ reason: 'purchase', label: 'Emlak/eşya alımı', amount: xpRewards.purchase }]) });
    // satıcı: bakiye + satış istatistiği + XP
    if (seller) {
      await ctx.db.patch(seller._id, { balance: seller.balance + price, saleCount: seller.saleCount + 1, successfulSaleCount: seller.successfulSaleCount + 1, totalTradeVolume: seller.totalTradeVolume + price, ...applyXp(seller, [{ reason: 'sale', label: 'Emlak/eşya satışı', amount: xpRewards.sale }]) });
      await ctx.db.insert('notifications', { playerId: seller._id, listingGameId: listing.gameId, type: 'classified_sold', title: 'İlanın satıldı', message: `${listing.title} ${new Intl.NumberFormat('tr-TR').format(price)} ₺ karşılığında satıldı.`, read: false, createdAt: Date.now() });
    }
    // sahiplik alıcıya geçer, envantere düşer (piyasadan çıkar)
    await ctx.db.patch(listing._id, { status: 'owned', sellerId: buyer._id, sellerName: buyer.displayName });
    return { title: listing.title, price };
  },
});

// Envanterdeki varlığı yeniden piyasaya çıkarır (satılık veya kiralık).
export const listAsset = mutation({
  args: { gameId: v.string(), price: v.number(), priceSuffix: v.optional(v.string()), mediaStorageIds: v.optional(v.array(v.id('_storage'))) },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const listing = await ctx.db.query('classifiedListings').withIndex('by_gameId', (q) => q.eq('gameId', args.gameId)).unique();
    if (!listing) throw new Error('Varlık bulunamadı.');
    if (listing.sellerId !== player._id) throw new Error('Yalnızca sahip olduğunuz varlığı listeleyebilirsiniz.');
    if (listing.status !== 'owned') throw new Error('Bu varlık zaten piyasada.');
    assertAmount(args.price, 'Fiyat');
    
    let photoUrls: string[] | undefined = undefined;
    if (args.mediaStorageIds && args.mediaStorageIds.length > 0) {
      const urls = await Promise.all(args.mediaStorageIds.map((id) => ctx.storage.getUrl(id)));
      photoUrls = urls.filter((url) => url !== null) as string[];
    }
    
    await ctx.db.patch(listing._id, { 
      status: 'active', 
      price: args.price, 
      priceSuffix: args.priceSuffix?.trim() || undefined, 
      publishedAt: Date.now(),
      ...(photoUrls && photoUrls.length > 0 ? { photoUrls } : {})
    });
    return listing.gameId;
  },
});

// İlanı piyasadan çeker ama envanterde tutar (silmez).
export const delist = mutation({
  args: { gameId: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const listing = await ctx.db.query('classifiedListings').withIndex('by_gameId', (q) => q.eq('gameId', args.gameId)).unique();
    if (!listing || listing.status !== 'active') return;
    if (listing.sellerId !== player._id) throw new Error('Yalnızca ilan sahibi çekebilir.');
    await ctx.db.patch(listing._id, { status: 'owned', featuredUntil: undefined });
  },
});
