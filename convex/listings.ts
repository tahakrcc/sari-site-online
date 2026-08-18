import { v } from 'convex/values';
import { paginationOptsValidator } from 'convex/server';
import { mutation, query, QueryCtx } from './_generated/server';
import { Id } from './_generated/dataModel';
import { currentPlayer, requirePlayer } from './lib/players';
import { toClientListing, galleryInfoFromSeller, SellerGalleryInfo } from './lib/mappers';
import { triggerPriceAlerts } from './watchlist';
import { calendarDayKey } from './lib/calendar';
import { assertAmount } from './lib/validate';
import { availableBalance } from './lib/balance';
import { checkRateLimit } from './lib/rateLimit';
import { ensureVehicleCondition } from './lib/inspection';
import { assertVehicleAvailable } from './lib/vehicleAvailability';
import { rejectActiveOffers } from './lib/listingLifecycle';
import { notifyGalleryFollowers } from './lib/galleryFollowers';
import { blockedPlayerIds } from './lib/blocks';
import { inventorySlots } from './lib/gallery';

// Galeri sahibinin aynı anda tutabileceği azami aktif ilan sayısı (envanter kapasitesi).
function galleryListingLimit(player: { level: number; gallery?: { extraInventorySlots?: number } | null }): number {
  return inventorySlots(player.level) + (player.gallery?.extraInventorySlots ?? 0);
}

// Reaktif liste sorgularında istemciye gönderilen azami ilan sayısı. Bunun ötesi
// için istemci tarafı sunucu-filtreli/paginate sorgulara geçilmeli (bkz. rapor).
const LIST_LIMIT = 250;
const MIN_MEDIA = 1;
const MAX_MEDIA = 4;

// İlan yayın bedeli ("ilan vergisi"). Aynı anda tutulan ilk LISTING_FREE_QUOTA aktif
// ilan ücretsizdir; fazlası için fiyata oranlı bir bedel alınır ve ekonomiden çıkar.
// Amaç: piyasayı şişiren toplu ilan spam'ini maliyetli kılmak, yeni oyuncuyu (ilk
// ilanları ücretsiz olduğu için) cezalandırmamak. Satış komisyonundan bağımsızdır.
export const LISTING_FREE_QUOTA = 3;
// Ücretli ilan başına ARTAN oran: 1. ücretli ilan %1.5, her yeni ilanda +%1.5,
// azami %20. Böylece 5. ücretli ilanda %7.5'e (5×1.5), 6.'da %9'a ulaşır — çok sayıda
// kişisel ilan tutmak pahalılaşır ve galeriye konsinye vermek cazip kalır.
const LISTING_FEE_STEP = 0.015;
const LISTING_FEE_RATE_MAX = 0.20;
const LISTING_FEE_MIN = 5_000;
// Mutlak üst sınır: çok yüksek fiyatlı ilanlarda (ör. lüks tekne) oransal bedelin
// aşırı büyümesini engeller. Bu tavana ulaşınca fiyattan bağımsız sabit bedel alınır.
const LISTING_FEE_MAX = 250_000;

// Bir sonraki ilan için geçerli oran (0 = ücretsiz kotada).
export function listingFeeRate(activeListingCount: number): number {
  if (activeListingCount < LISTING_FREE_QUOTA) return 0;
  const paidIndex = activeListingCount - LISTING_FREE_QUOTA + 1; // 1, 2, 3, ...
  return Math.min(LISTING_FEE_RATE_MAX, LISTING_FEE_STEP * paidIndex);
}

export function listingFeeFor(activeListingCount: number, price: number): number {
  const rate = listingFeeRate(activeListingCount);
  if (rate === 0) return 0;
  return Math.min(LISTING_FEE_MAX, Math.max(LISTING_FEE_MIN, Math.round(Math.max(0, price) * rate)));
}

async function activeListingCountFor(ctx: QueryCtx, sellerId: string): Promise<number> {
  const listings = await ctx.db
    .query('listings')
    .withIndex('by_seller', (q) => q.eq('sellerId', sellerId))
    .collect();
  return listings.filter((listing) => listing.status === 'active').length;
}

// İlan Ver ekranı için: bu oyuncunun bir sonraki ilanı ücretli mi, ne kadar?
export const feePreview = query({
  args: { price: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const activeCount = await activeListingCountFor(ctx, player._id);
    // Galeri sahibi: kişisel ücretsiz kota yerine galeri envanter kapasitesine bağlı.
    if (player.gallery) {
      const limit = galleryListingLimit(player);
      return {
        isGallery: true,
        activeCount,
        freeQuota: limit,
        freeRemaining: Math.max(0, limit - activeCount),
        galleryLimit: limit,
        atLimit: activeCount >= limit,
        feeRate: 0,
        fee: 0,
      };
    }
    return {
      isGallery: false,
      activeCount,
      freeQuota: LISTING_FREE_QUOTA,
      freeRemaining: Math.max(0, LISTING_FREE_QUOTA - activeCount),
      galleryLimit: 0,
      atLimit: false,
      feeRate: listingFeeRate(activeCount),
      fee: listingFeeFor(activeCount, args.price ?? 0),
    };
  },
});

// Piyasadaki aktif ilanlar (öne çıkanlar üstte). Reaktif canlı akış.
export const listActive = query({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const viewer = await currentPlayer(ctx);
    const blockedIds = viewer ? await blockedPlayerIds(ctx, viewer._id) : new Set<string>();
    const listings = (await ctx.db
      .query('listings')
      .withIndex('by_status', (q) => q.eq('status', 'active'))
      .take(LIST_LIMIT)).filter((listing) => !blockedIds.has(listing.sellerId));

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

// Sonsuz kaydırma için sayfalı aktif ilanlar (ölçek: her istemci 250 değil, sayfa sayfa
// yükler). En yeni ilan önce (creation desc). "Öne çıkan önce" sıralaması istemcide
// yüklenmiş küme üzerinde uygulanır (sortListings). Engellenen satıcılar sayfadan düşülür.
export const listActivePaged = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const now = Date.now();
    const viewer = await currentPlayer(ctx);
    const blockedIds = viewer ? await blockedPlayerIds(ctx, viewer._id) : new Set<string>();
    const result = await ctx.db
      .query('listings')
      .withIndex('by_status', (q) => q.eq('status', 'active'))
      .order('desc')
      .paginate(args.paginationOpts);

    const visible = result.page.filter((listing) => !blockedIds.has(listing.sellerId));
    const sellerGallery = new Map<string, SellerGalleryInfo | null>();
    const sellerIds = [...new Set(visible.filter((l) => l.sellerType === 'player' && l.sellerId).map((l) => l.sellerId))];
    await Promise.all(
      sellerIds.map(async (id) => {
        sellerGallery.set(id, galleryInfoFromSeller(await ctx.db.get(id as Id<'players'>)) ?? null);
      }),
    );
    const page = await Promise.all(
      visible.map(async (l) => {
        const promoted = Boolean(l.featuredUntil && l.featuredUntil > now);
        const client = await toClientListing(ctx, l, l.sellerType === 'player' ? sellerGallery.get(l.sellerId) ?? null : undefined);
        return { ...client, featured: Boolean(client.featured) || promoted };
      }),
    );
    return { ...result, page };
  },
});

// Aktif ilanların toplam sayısı (başlıkta "X ilan bulundu" için — sayfalamadan bağımsız).
export const activeCount = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query('listings')
      .withIndex('by_status', (q) => q.eq('status', 'active'))
      .collect();
    return rows.length;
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
    const viewer = await currentPlayer(ctx);
    if (viewer && listing.sellerType === 'player') {
      const blockedIds = await blockedPlayerIds(ctx, viewer._id);
      if (blockedIds.has(listing.sellerId)) return null;
    }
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
    const viewer = await currentPlayer(ctx);
    if (viewer && listing.sellerType === 'player' && (await blockedPlayerIds(ctx, viewer._id)).has(listing.sellerId)) return null;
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

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requirePlayer(ctx);
    return ctx.storage.generateUploadUrl();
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
    // Galeri sahibi: ilanı galeri markasıyla mı (varsayılan) yoksa galerisiz mi yayınlasın.
    withGallery: v.optional(v.boolean()),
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
    const mediaCount = args.mediaStorageIds?.length ?? 0;
    if (mediaCount < MIN_MEDIA || mediaCount > MAX_MEDIA) {
      throw new Error(`İlan için ${MIN_MEDIA}–${MAX_MEDIA} fotoğraf yüklenmelidir.`);
    }
    await assertVehicleAvailable(ctx, args.vehicleGameId);

    const activeCount = await activeListingCountFor(ctx, player._id);
    let listingFee = 0;
    if (player.gallery) {
      // Galeri sahibi yalnızca galeri kapasitesi kadar ilan tutabilir (kişisel kota yok).
      const limit = galleryListingLimit(player);
      if (activeCount >= limit) {
        throw new Error(
          `Galeri ilan kapasiten dolu (${activeCount}/${limit}). Kontrol merkezinden kapasiteyi yükselt ya da mevcut ilanlarından birini kaldır.`,
        );
      }
    } else {
      // Galeri olmayan oyuncu: ilk LISTING_FREE_QUOTA ücretsiz, fazlası ücretli.
      listingFee = listingFeeFor(activeCount, args.price);
      if (listingFee > 0) {
        if (availableBalance(player) < listingFee) {
          throw new Error(
            `İlan yayın bedeli ${new Intl.NumberFormat('tr-TR').format(listingFee)} ₺. ` +
            `İlk ${LISTING_FREE_QUOTA} aktif ilan ücretsizdir; kullanılabilir bakiyeniz yetersiz.`,
          );
        }
        await ctx.db.patch(player._id, { balance: player.balance - listingFee });
      }
    }
    // Galeri sahibi "galerisiz" seçtiyse ilan galeri markası taşımaz.
    const hideGallery = Boolean(player.gallery) && args.withGallery === false;

    // Rapor paylaşılacaksa gizli durum kaydını hazırla (yoksa deterministik üret).
    if (args.inspectionShared) await ensureVehicleCondition(ctx, vehicle);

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
      mediaCount,
      exchange: vehicle.exchange,
      specifications: vehicle.specifications,
      sellerDeclaration: args.declaration,
      mediaStorageIds: args.mediaStorageIds,
      inspectionShared: args.inspectionShared,
      hideGallery: hideGallery || undefined,
      postedAtLabel: new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' }),
      publishedAt: Date.now(),
    });
    // İlana verilen araç oyuncunun vitrinindeyse vitrinden çıkar (aynı araç hem
    // satılık hem vitrinde sergilenmesin).
    if (player.showcaseVehicleIds.includes(vehicle.gameId)) {
      await ctx.db.patch(player._id, {
        showcaseVehicleIds: player.showcaseVehicleIds.filter((id) => id !== vehicle.gameId),
      });
    }
    if (player.gallery) {
      await notifyGalleryFollowers(ctx, player._id, {
        listingGameId: gameId,
        vehicleGameId: vehicle.gameId,
        title: `${player.gallery.name} yeni araç ekledi`,
        message: `${vehicle.brand} ${vehicle.model} ${vehicle.trim} ${new Intl.NumberFormat('tr-TR').format(args.price)} ₺ fiyatla yayında.`,
      });
    }
    if (listingFee > 0) {
      await ctx.db.insert('notifications', {
        playerId: player._id,
        listingGameId: gameId,
        type: 'listing_fee',
        title: 'İlan yayın bedeli tahsil edildi',
        message: `${LISTING_FREE_QUOTA} ücretsiz ilan hakkın dolu olduğu için bu ilandan ${new Intl.NumberFormat('tr-TR').format(listingFee)} ₺ yayın bedeli alındı.`,
        read: false,
        createdAt: Date.now(),
      });
    }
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
    if (player.gallery && args.newPrice < listing.price) {
      await notifyGalleryFollowers(ctx, player._id, {
        listingGameId: listing.gameId,
        vehicleGameId: listing.vehicleGameId,
        title: `${player.gallery.name} fiyat düşürdü`,
        message: `${listing.brand} ${listing.model} artık ${new Intl.NumberFormat('tr-TR').format(args.newPrice)} ₺.`,
      });
    }
  },
});

// İlanı 6 saatliğine öne çıkarır: ilan başına takvim günü başına 1 ücretsiz hak;
// aynı gün tekrar öne çıkarmak paid=true ile ücrete tabidir (para-harcama kalemi).
export const PROMOTION_FEE = 150_000;
export const promoteListing = mutation({
  args: { gameId: v.string(), paid: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    await checkRateLimit(ctx, player._id, 'promoteListing', 20, 60_000);
    const listing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.gameId))
      .unique();
    if (!listing || listing.status !== 'active') throw new Error('Yalnızca aktif bir ilan öne çıkarılabilir.');
    if (listing.sellerId !== player._id) throw new Error('Yalnızca kendi ilanınızı öne çıkarabilirsiniz.');
    const now = Date.now();
    const dayKey = calendarDayKey(now);
    const allPromos = await ctx.db.query('promotions').withIndex('by_player', (q) => q.eq('playerId', player._id)).collect();
    // Süresi dolmuş eski kayıtları temizle (veritabanı şişmesin)
    for (const old of allPromos) {
      if (old.expiresAt < now) await ctx.db.delete(old._id);
    }
    // Her ilan gerçek takvim günü başına bir kez ücretsiz; sonrası ücretli (paid).
    const usedToday = allPromos.some((p) => p.dayKey === dayKey && p.listingGameId === listing.gameId);
    if (usedToday) {
      if (!args.paid) throw new Error('Bu ilanı bugün ücretsiz öne çıkardın. Ücretli tekrar öne çıkarmak için onayla.');
      if (availableBalance(player) < PROMOTION_FEE) throw new Error('Ücretli öne çıkarma için kullanılabilir bakiyeniz yetersiz.');
      await ctx.db.patch(player._id, { balance: player.balance - PROMOTION_FEE });
    }
    const expiresAt = now + 6 * 60 * 60 * 1000;
    await ctx.db.patch(listing._id, { featuredUntil: expiresAt });
    await ctx.db.insert('promotions', { playerId: player._id, listingGameId: listing.gameId, dayKey, expiresAt, createdAt: now });
    return { expiresAt, paid: Boolean(usedToday) };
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
    await rejectActiveOffers(ctx, listing.gameId);
  },
});
