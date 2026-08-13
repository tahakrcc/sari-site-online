import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { Id } from './_generated/dataModel';
import { requirePlayer } from './lib/players';
import { toClientListing, galleryInfoFromSeller, SellerGalleryInfo } from './lib/mappers';
import { triggerPriceAlerts } from './watchlist';
import { gameDayKey } from './lib/gameTime';
import { assertAmount } from './lib/validate';
import { ensureVehicleCondition } from './lib/inspection';

// Reaktif liste sorgularında istemciye gönderilen azami ilan sayısı. Bunun ötesi
// için istemci tarafı sunucu-filtreli/paginate sorgulara geçilmeli (bkz. rapor).
const LIST_LIMIT = 250;
const MAX_MEDIA = 10;

// Piyasadaki aktif ilanlar (öne çıkanlar üstte). Reaktif canlı akış.
export const listActive = query({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const listings = await ctx.db
      .query('listings')
      .withIndex('by_status', (q) => q.eq('status', 'active'))
      .take(LIST_LIMIT);

    // Benzersiz oyuncu satıcılarını tek seferde oku (ilan başına satıcı okuması = N+1'i önle).
    const sellerGallery = new Map<string, SellerGalleryInfo | null>();
    const sellerIds = [...new Set(listings.filter((l) => l.sellerType === 'player' && l.sellerId).map((l) => l.sellerId))];
    await Promise.all(
      sellerIds.map(async (id) => {
        sellerGallery.set(id, galleryInfoFromSeller(await ctx.db.get(id as Id<'players'>)) ?? null);
      }),
    );

    const clientListings = await Promise.all(
      listings.map(async (l) => {
        const promoted = Boolean(l.featuredUntil && l.featuredUntil > now);
        const client = await toClientListing(ctx, l, l.sellerType === 'player' ? sellerGallery.get(l.sellerId) ?? null : undefined);
        return { ...client, featured: Boolean(client.featured) || promoted };
      })
    );
    return clientListings
      .sort((a, b) =>
        Number(Boolean(b.promotionExpiresAt)) - Number(Boolean(a.promotionExpiresAt)) ||
        Number(Boolean(b.featured)) - Number(Boolean(a.featured)) ||
        // Faz 3: eşit durumda yüksek tier galeri ilanları biraz önde.
        (b.galleryTier ?? 0) - (a.galleryTier ?? 0));
  },
});

export const get = query({
  args: { gameId: v.string() },
  handler: async (ctx, args) => {
    const listing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.gameId))
      .unique();
    if (!listing || listing.status !== 'active') return null;
    return await toClientListing(ctx, listing);
  },
});

// Kapalı/satılmış olsa da ilanı döndürür (SATILDI ekranı için).
export const getAny = query({
  args: { gameId: v.string() },
  handler: async (ctx, args) => {
    const listing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.gameId))
      .unique();
    if (!listing) return null;
    const client = await toClientListing(ctx, listing);
    return { ...client, status: listing.status };
  },
});

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    const listings = await ctx.db
      .query('listings')
      .withIndex('by_seller', (q) => q.eq('sellerId', player._id))
      .collect();
    return await Promise.all(listings.filter((l) => l.status === 'active').map((l) => toClientListing(ctx, l)));
  },
});

// Oyuncu sahip olduğu aracı ilana çıkarır.
export const create = mutation({
  args: {
    vehicleGameId: v.string(),
    price: v.number(),
    location: v.string(),
    declaration: v.optional(
      v.object({
        bodyParts: v.record(v.string(), v.string()),
        damageRecordClaim: v.number(),
        airbagClaim: v.string(),
        description: v.string(),
      }),
    ),
    mediaStorageIds: v.optional(v.array(v.id('_storage'))),
    // Satıcı (özellikle galeri) aracın gerçek ekspertiz raporunu alıcılara açmak isterse.
    inspectionShared: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId))
      .unique();
    if (!vehicle) throw new Error('Araç kaydı bulunamadı.');
    if (vehicle.ownerId !== player._id) throw new Error('Yalnızca sahibi olduğunuz aracı ilana koyabilirsiniz.');
    assertAmount(args.price, 'Satış fiyatı');
    if ((args.mediaStorageIds?.length ?? 0) > MAX_MEDIA) throw new Error(`En fazla ${MAX_MEDIA} fotoğraf yüklenebilir.`);
    // Rapor paylaşılacaksa gizli durum kaydını hazırla (yoksa deterministik üret).
    if (args.inspectionShared) await ensureVehicleCondition(ctx, vehicle);

    const existing = await ctx.db
      .query('listings')
      .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', args.vehicleGameId))
      .collect();
    if (existing.some((l) => l.status === 'active')) throw new Error('Bu araç için zaten aktif bir satış ilanı var.');

    const existingRental = await ctx.db
      .query('classifiedListings')
      .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', args.vehicleGameId))
      .collect();
    if (existingRental.some((l) => l.status === 'active')) throw new Error('Bu araç şu anda kiralık olarak ilanda. Önce kiralık ilanını kaldırmalısınız.');

    const gameId = `player-${crypto.randomUUID()}`;
    await ctx.db.insert('listings', {
      gameId,
      vehicleGameId: vehicle.gameId,
      brand: vehicle.brand,
      model: vehicle.model,
      trim: vehicle.trim,
      year: vehicle.year,
      mileage: vehicle.mileage,
      price: args.price,
      location: args.location.trim() || player.city,
      sellerType: 'player',
      sellerId: player._id,
      sellerName: player.displayName,
      sellerRating: player.reputationRating,
      status: 'active',
      featured: false,
      fuel: vehicle.fuel,
      transmission: vehicle.transmission,
      color: vehicle.color,
      category: vehicle.category,
      categoryLabel: vehicle.categoryLabel,
      bodyType: vehicle.bodyType,
      usageLabel: vehicle.usageLabel,
      description: vehicle.description,
      rarity: vehicle.rarity,
      specialName: vehicle.specialName,
      serialNumber: vehicle.serialNumber,
      mediaCount: vehicle.mediaCount,
      exchange: vehicle.exchange,
      specifications: vehicle.specifications,
      sellerDeclaration: args.declaration,
      mediaStorageIds: args.mediaStorageIds,
      inspectionShared: args.inspectionShared,
      postedAtLabel: new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' }),
      publishedAt: Date.now(),
    });
    return gameId;
  },
});

// Galeri/satıcı, ilanın ekspertiz raporunu alıcılara açar/kapatır.
export const setInspectionShared = mutation({
  args: { gameId: v.string(), shared: v.boolean() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', args.gameId)).unique();
    if (!listing || listing.status !== 'active') throw new Error('İlan aktif değil.');
    // İlanı yöneten satıcı (galeri konsinyede sellerId = galeri) rapor paylaşımını değiştirebilir.
    if (listing.sellerId !== player._id) throw new Error('Bu ilanın raporunu yalnızca ilan sahibi yönetebilir.');
    if (args.shared) {
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', listing.vehicleGameId)).unique();
      if (vehicle) await ensureVehicleCondition(ctx, vehicle);
    }
    await ctx.db.patch(listing._id, { inspectionShared: args.shared });
    return args.shared;
  },
});

export const rentVehicle = mutation({
  args: {
    vehicleGameId: v.string(),
    price: v.number(),
    location: v.string(),
    description: v.string(),
    mediaStorageIds: v.optional(v.array(v.id('_storage'))),
  },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId))
      .unique();
    if (!vehicle) throw new Error('Araç kaydı bulunamadı.');
    if (vehicle.ownerId !== player._id) throw new Error('Yalnızca sahibi olduğunuz aracı ilana koyabilirsiniz.');
    assertAmount(args.price, 'Kira bedeli');
    if ((args.mediaStorageIds?.length ?? 0) > MAX_MEDIA) throw new Error(`En fazla ${MAX_MEDIA} fotoğraf yüklenebilir.`);

    const existingSale = await ctx.db
      .query('listings')
      .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', args.vehicleGameId))
      .collect();
    if (existingSale.some((l) => l.status === 'active')) throw new Error('Bu araç şu anda satılık olarak ilanda. Önce satış ilanını kaldırmalısınız.');

    const existingRental = await ctx.db
      .query('classifiedListings')
      .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', args.vehicleGameId))
      .collect();
    if (existingRental.some((l) => l.status === 'active')) throw new Error('Bu araç zaten kiralık olarak ilanda.');

    const gameId = `rental-${crypto.randomUUID()}`;
    const categoryMapping: Record<string, string> = {
      'automobile': 'sedan',
      'suv': 'suv',
      'commercial': 'commercial',
      'motorcycle': 'motorcycle',
    };
    
    await ctx.db.insert('classifiedListings', {
      gameId,
      vehicleGameId: vehicle.gameId,
      section: 'rental',
      category: categoryMapping[vehicle.category ?? 'automobile'] || 'sedan',
      title: `${vehicle.brand} ${vehicle.model}`,
      price: args.price,
      priceSuffix: '/ gün',
      location: args.location.trim() || player.city,
      monogram: vehicle.brand.substring(0, 2).toUpperCase(),
      sellerId: player._id,
      sellerName: player.displayName,
      sellerRating: player.reputationRating,
      description: args.description.trim(),
      attributes: [
        { label: 'Marka', value: vehicle.brand },
        { label: 'Model', value: vehicle.model },
        { label: 'Yıl', value: vehicle.year.toString() },
        { label: 'Yakıt', value: vehicle.fuel },
        { label: 'Vites', value: vehicle.transmission },
      ],
      mediaStorageIds: args.mediaStorageIds,
      status: 'active',
      featured: false,
      publishedAt: Date.now(),
    });
    return gameId;
  },
});

export const updatePrice = mutation({
  args: { gameId: v.string(), newPrice: v.number() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const listing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.gameId))
      .unique();
    if (!listing || listing.status !== 'active') throw new Error('İlan aktif değil.');
    if (listing.sellerId !== player._id) throw new Error('Fiyatı yalnızca ilan sahibi değiştirebilir.');
    assertAmount(args.newPrice, 'Yeni fiyat');
    if (args.newPrice === listing.price) return;
    await ctx.db.patch(listing._id, { price: args.newPrice });
    await triggerPriceAlerts(ctx, listing.gameId, listing.vehicleGameId, `${listing.brand} ${listing.model} ${listing.trim}`, args.newPrice);
  },
});

// İlanı 6 saatliğine öne çıkarır (oyun günü başına 1 ücretsiz hak).
export const promoteListing = mutation({
  args: { gameId: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const listing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.gameId))
      .unique();
    if (!listing || listing.status !== 'active') throw new Error('Yalnızca aktif bir ilan öne çıkarılabilir.');
    if (listing.sellerId !== player._id) throw new Error('Yalnızca kendi ilanınızı öne çıkarabilirsiniz.');
    const now = Date.now();
    const dayKey = gameDayKey(now);
    const allPromos = await ctx.db.query('promotions').withIndex('by_player', (q) => q.eq('playerId', player._id)).collect();
    // Süresi dolmuş eski kayıtları temizle (veritabanı şişmesin)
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

export const remove = mutation({
  args: { gameId: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const listing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.gameId))
      .unique();
    if (!listing || listing.status !== 'active') return;
    // İlan sahibi (galeri) veya konsinyede asıl araç sahibi kaldırabilir/geri çekebilir.
    const canRemove = listing.sellerId === player._id || listing.consignedById === player._id;
    if (!canRemove) throw new Error('İlanı yalnızca sahibi kaldırabilir.');
    await ctx.db.patch(listing._id, { status: 'closed' });
    // bu ilana ait bekleyen teklifleri reddet
    const offers = await ctx.db
      .query('offers')
      .withIndex('by_listing', (q) => q.eq('listingGameId', listing.gameId))
      .collect();
    for (const offer of offers) {
      if (offer.status === 'pending' || offer.status === 'countered') {
        await ctx.db.patch(offer._id, { status: 'rejected', updatedAt: Date.now() });
      }
    }
  },
});
