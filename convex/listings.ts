import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { mutation, query, QueryCtx } from './_generated/server';
import { Id } from './_generated/dataModel';
import { currentPlayer, requirePlayer } from './lib/players';
import { toClientListing } from './lib/mappers';
import { incrementMarketCount, setListingStatus } from "./lib/aggregations";
import { triggerPriceAlerts } from './watchlist';
import { assertAmount } from './lib/validate';
import { availableBalance } from './lib/balance';
import { checkRateLimit } from './lib/rateLimit';
import { ensureVehicleCondition } from './lib/inspection';
import { assertVehicleAvailable } from './lib/vehicleAvailability';
import { rejectActiveOffers } from './lib/listingLifecycle';
import { notifyGalleryFollowers } from './lib/galleryFollowers';
import { blockedPlayerIds } from './lib/blocks';
import { galleryListingFields } from './lib/galleryDenorm';
import { inventorySlots } from './lib/gallery';
import { updateSystemStats } from './lib/systemStats';
import { LISTING_FEE_CONFIG } from '../shared/economyConfig';
import { clientListingValidator } from './lib/clientValidators';
import { imageMetadataValidationError } from './lib/imagePolicy';
import { LISTING_UPLOAD_CONCURRENT_LIMIT, LISTING_UPLOAD_DAILY_LIMIT, UPLOAD_INTENT_TTL_MS } from './uploadSecurity';

// Galeri sahibinin aynı anda tutabileceği azami aktif ilan sayısı (envanter kapasitesi).
function galleryListingLimit(player: { level: number; gallery?: { extraInventorySlots?: number } | null }): number {
  return inventorySlots(player.level) + (player.gallery?.extraInventorySlots ?? 0);
}

// Reaktif liste sorgularında istemciye gönderilen azami ilan sayısı. Bunun ötesi
// için istemci tarafı sunucu-filtreli/paginate sorgulara geçilmeli (bkz. rapor).
const LIST_LIMIT = 100;
const MIN_MEDIA = 1;
const MAX_MEDIA = 4;
export const mediaUploadValidationError = imageMetadataValidationError;

// İlan yayın bedeli ("ilan vergisi"). Aynı anda tutulan ilk LISTING_FREE_QUOTA aktif
// ilan ücretsizdir; fazlası için fiyata oranlı bir bedel alınır ve ekonomiden çıkar.
// Amaç: piyasayı şişiren toplu ilan spam'ini maliyetli kılmak, yeni oyuncuyu (ilk
// ilanları ücretsiz olduğu için) cezalandırmamak. Satış komisyonundan bağımsızdır.
export const LISTING_FREE_QUOTA = LISTING_FEE_CONFIG.freeQuota;
// Ücretli ilan başına ARTAN oran: 1. ücretli ilan %1.5, her yeni ilanda +%1.5,
// azami %20. Böylece 5. ücretli ilanda %7.5'e (5×1.5), 6.'da %9'a ulaşır — çok sayıda
// kişisel ilan tutmak pahalılaşır ve galeriye konsinye vermek cazip kalır.
const LISTING_FEE_STEP = LISTING_FEE_CONFIG.rateStep;
const LISTING_FEE_RATE_MAX = LISTING_FEE_CONFIG.maxRate;
const LISTING_FEE_MIN = LISTING_FEE_CONFIG.minFee;
// Mutlak üst sınır: çok yüksek fiyatlı ilanlarda (ör. lüks tekne) oransal bedelin
// aşırı büyümesini engeller. Bu tavana ulaşınca fiyattan bağımsız sabit bedel alınır.
const LISTING_FEE_MAX = LISTING_FEE_CONFIG.maxFee;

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
    .withIndex('by_seller_status', (q) => q.eq('sellerId', sellerId).eq('status', 'active'))
    // Ücret ve galeri kapasitesi hesabı bu eşiğin çok altında tavana ulaşır.
    .take(100);
  return listings.length;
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
    // Zaman istemciden argüman olarak alınmaz: argüman sorgu anahtarının parçası
    // olduğu için her dakika tüm istemcilerde eşzamanlı cache-miss doğuruyordu.
    // Sunucu kendi saatini okur; sonuç veri değişene kadar önbellekte kalır ve
    // istemci `promotionExpiresAt` ile rozeti yerel olarak tazeler.
    const now = Date.now();
    const viewer = await currentPlayer(ctx);
    const blockedIds = viewer ? await blockedPlayerIds(ctx, viewer._id) : new Set<string>();
    const listings = (await ctx.db
      .query('listings')
      .withIndex('by_status', (q) => q.eq('status', 'active'))
      .take(LIST_LIMIT)).filter((listing) => !blockedIds.has(listing.sellerId));


    const clientListings = await Promise.all(
      listings.map(async (l) => {
        const promoted = Boolean(l.featuredUntil && l.featuredUntil > now);
        const client = await toClientListing(ctx, l);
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

// Tüm aktif ilanlar içinde arama yapar (istemcide 100 ile sınırlanmamak için).
export const searchGlobal = query({
  args: { query: v.string() },
  handler: async (ctx, args) => {
    const q = args.query.trim().toLowerCase();
    if (!q) return [];
    const viewer = await currentPlayer(ctx);
    const blockedIds = viewer ? await blockedPlayerIds(ctx, viewer._id) : new Set<string>();

    const matchingRows = await ctx.db
      .query('listings')
      .withSearchIndex('search_all', (q) => q.search('searchTokens', args.query).eq('status', 'active'))
      .take(200);

    const matching = matchingRows.filter(l => !blockedIds.has(l.sellerId)).slice(0, 100);

    const now = Date.now();
    return Promise.all(
      matching.map(async (l) => {
        const promoted = Boolean(l.featuredUntil && l.featuredUntil > now);
        const client = await toClientListing(ctx, l);
        return { ...client, featured: Boolean(client.featured) || promoted };
      })
    );
  }
});

// Sonsuz kaydırma için sayfalı aktif ilanlar (ölçek: her istemci 250 değil, sayfa sayfa
// yükler). En yeni ilan önce (creation desc). "Öne çıkan önce" sıralaması istemcide
// yüklenmiş küme üzerinde uygulanır (sortListings). Engellenen satıcılar sayfadan düşülür.
export const listActivePaged = query({
  args: {
    paginationOpts: paginationOptsValidator,
    minPrice: v.optional(v.number()),
    maxPrice: v.optional(v.number()),
    category: v.optional(v.string()),
    brands: v.optional(v.array(v.string())),
    models: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const viewer = await currentPlayer(ctx);
    const blockedIds = viewer ? await blockedPlayerIds(ctx, viewer._id) : new Set<string>();
    const category = args.category && args.category !== 'all' ? args.category : undefined;
    const brand = args.brands?.length === 1 ? args.brands[0] : undefined;
    const model = args.models?.length === 1 ? args.models[0] : undefined;
    const minPrice = args.minPrice;
    const maxPrice = args.maxPrice;
    const indexedQuery = category && brand && model
      ? ctx.db.query('listings').withIndex('by_status_and_category_and_brand_and_model_and_price', (q) => {
          const range = q.eq('status', 'active').eq('category', category).eq('brand', brand).eq('model', model);
          if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
          if (minPrice !== undefined) return range.gte('price', minPrice);
          if (maxPrice !== undefined) return range.lte('price', maxPrice);
          return range;
        })
      : category && brand
        ? ctx.db.query('listings').withIndex('by_status_and_category_and_brand_and_price', (q) => {
            const range = q.eq('status', 'active').eq('category', category).eq('brand', brand);
            if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
            if (minPrice !== undefined) return range.gte('price', minPrice);
            if (maxPrice !== undefined) return range.lte('price', maxPrice);
            return range;
          })
        : brand && model
          ? ctx.db.query('listings').withIndex('by_status_and_brand_and_model_and_price', (q) => {
              const range = q.eq('status', 'active').eq('brand', brand).eq('model', model);
              if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
              if (minPrice !== undefined) return range.gte('price', minPrice);
              if (maxPrice !== undefined) return range.lte('price', maxPrice);
              return range;
            })
          : category
            ? ctx.db.query('listings').withIndex('by_status_and_category_and_price', (q) => {
                const range = q.eq('status', 'active').eq('category', category);
                if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
                if (minPrice !== undefined) return range.gte('price', minPrice);
                if (maxPrice !== undefined) return range.lte('price', maxPrice);
                return range;
              })
            : brand
              ? ctx.db.query('listings').withIndex('by_status_and_brand_and_price', (q) => {
                  const range = q.eq('status', 'active').eq('brand', brand);
                  if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
                  if (minPrice !== undefined) return range.gte('price', minPrice);
                  if (maxPrice !== undefined) return range.lte('price', maxPrice);
                  return range;
                })
              : model
                ? ctx.db.query('listings').withIndex('by_status_and_model_and_price', (q) => {
                    const range = q.eq('status', 'active').eq('model', model);
                    if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
                    if (minPrice !== undefined) return range.gte('price', minPrice);
                    if (maxPrice !== undefined) return range.lte('price', maxPrice);
                    return range;
                  })
                : ctx.db.query('listings').withIndex('by_status_price', (q) => {
                    const range = q.eq('status', 'active');
                    if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
                    if (minPrice !== undefined) return range.gte('price', minPrice);
                    if (maxPrice !== undefined) return range.lte('price', maxPrice);
                    return range;
                  });

    const result = await indexedQuery
      .filter((q) => {
        const conditions = [];
        if (args.brands && args.brands.length > 1) {
          conditions.push(q.or(...args.brands.map((b) => q.eq(q.field('brand'), b))));
        }
        if (args.models && args.models.length > 1) {
          conditions.push(q.or(...args.models.map((m) => q.eq(q.field('model'), m))));
        }
        return conditions.length > 0 ? q.and(...conditions) : q.eq(q.field('status'), 'active');
      })
      .order('desc')
      .paginate(args.paginationOpts);

    const visible = result.page.filter((listing) => !blockedIds.has(listing.sellerId));
    const page = await Promise.all(
      visible.map(async (l) => {
        const promoted = Boolean(l.featuredUntil && l.featuredUntil > now);
        const client = await toClientListing(ctx, l);
        return { ...client, featured: Boolean(client.featured) || promoted };
      }),
    );
    return { ...result, page };
  },
});

export const listBySellerPaged = query({
  args: {
    sellerId: v.string(),
    paginationOpts: paginationOptsValidator,
    brand: v.optional(v.string()),
    collection: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const result = await (args.brand && args.brand !== 'Tümü'
      ? ctx.db.query('listings').withIndex('by_sellerId_and_status_and_brand', (q) => q.eq('sellerId', args.sellerId).eq('status', 'active').eq('brand', args.brand!))
      : ctx.db.query('listings').withIndex('by_seller_status', (q) => q.eq('sellerId', args.sellerId).eq('status', 'active')))
      .filter((q) => {
        let cond = q.eq(q.field('status'), 'active');
        if (args.collection === 'consignment') {
          cond = q.and(cond, q.neq(q.field('consignedById'), undefined));
        }
        if (args.collection === 'rare') {
          cond = q.and(cond, q.neq(q.field('rarity'), 'standard'));
        }
        return cond;
      })
      .order('desc')
      .paginate(args.paginationOpts);

    const page = await Promise.all(
      result.page.map(async (l) => {
        const promoted = Boolean(l.featuredUntil && l.featuredUntil > now);
        const client = await toClientListing(ctx, l);
        return { ...client, featured: Boolean(client.featured) || promoted };
      }),
    );
    return { ...result, page };
  },
});

export const sellerBrands = query({
  args: { sellerId: v.string() },
  handler: async (ctx, args) => {
    const listings = await ctx.db
      .query('listings')
      .withIndex('by_seller_status', (q) => q.eq('sellerId', args.sellerId).eq('status', 'active'))
      .take(500);
    const activeBrands = new Set(
      listings.map((l) => l.brand)
    );
    return Array.from(activeBrands).sort();
  }
});

// Aktif ilanların toplam sayısı (başlıkta "X ilan bulundu" için — sayfalamadan bağımsız).
export const activeCount = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query('listings')
      .withIndex('by_status', (q) => q.eq('status', 'active'))
      // Başlık sayacı için sınırsız belge okumak yerine maliyeti kesin olarak sınırla.
      // 5000 üzerindeki pazarlarda arayüz "5000+" gösterebilir.
      .take(5001);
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
    return await toClientListing(ctx, listing, undefined, true);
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
    const client = await toClientListing(ctx, listing, undefined, true);
    return { ...client, status: listing.status };
  },
});

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    const listings = await ctx.db
      .query('listings')
      .withIndex('by_seller_status', (q) => q.eq('sellerId', player._id).eq('status', 'active'))
      .take(100);
    return await Promise.all(listings.map((l) => toClientListing(ctx, l)));
  },
});

export const generateUploadUrl = mutation({
  args: {},
  returns: v.object({ uploadUrl: v.string(), token: v.string() }),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    const now = Date.now();
    const recent = await ctx.db
      .query('listingUploadIntents')
      .withIndex('by_player_and_expiresAt', (q) => q.eq('playerId', player._id).gte('expiresAt', now - 24 * 60 * 60 * 1000 + UPLOAD_INTENT_TTL_MS))
      .order('desc')
      .take(LISTING_UPLOAD_DAILY_LIMIT + 1);
    if (recent.length >= LISTING_UPLOAD_DAILY_LIMIT) throw new Error('Günlük fotoğraf yükleme sınırına ulaşıldı. Daha sonra tekrar deneyin.');
    if (recent.filter((intent) => intent.expiresAt > now && !intent.usedAt).length >= LISTING_UPLOAD_CONCURRENT_LIMIT) {
      throw new Error('Çok fazla eşzamanlı fotoğraf yüklemesi var. Mevcut yüklemeleri tamamlayın.');
    }
    const token = crypto.randomUUID();
    await ctx.db.insert('listingUploadIntents', {
      playerId: player._id,
      token,
      expiresAt: now + UPLOAD_INTENT_TTL_MS,
    });
    return { uploadUrl: await ctx.storage.generateUploadUrl(), token };
  },
});

// Oyuncu sahip olduğu aracı ilana çıkarır.
export const create = mutation({
  args: {
    vehicleGameId: v.string(),
    title: v.optional(v.string()),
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
  returns: v.string(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId))
      .unique();
    if (!vehicle) throw new Error('Araç kaydı bulunamadı.');
    if (vehicle.ownerId !== player._id) throw new Error('Yalnızca sahibi olduğunuz aracı ilana koyabilirsiniz.');
    const title = (args.title?.trim() || `${vehicle.brand} ${vehicle.model} ${vehicle.trim}`).slice(0, 80);
    if (title.length < 3) throw new Error('İlan başlığı en az 3 karakter olmalıdır.');
    assertAmount(args.price, 'Satış fiyatı');
    const mediaCount = args.mediaStorageIds?.length ?? 0;
    if (mediaCount < MIN_MEDIA || mediaCount > MAX_MEDIA) {
      throw new Error(`İlan için ${MIN_MEDIA}–${MAX_MEDIA} fotoğraf yüklenmelidir.`);
    }
    if (new Set(args.mediaStorageIds ?? []).size !== mediaCount) throw new Error('Aynı ilan fotoğrafı birden fazla kez kullanılamaz.');
    const mediaUploads = await Promise.all(
      (args.mediaStorageIds ?? []).map((storageId) =>
        ctx.db.query('listingMediaUploads').withIndex('by_storage', (q) => q.eq('storageId', storageId)).unique(),
      ),
    );
    if (mediaUploads.some((upload) => !upload || upload.playerId !== player._id || upload.claimedAt)) {
      throw new Error('İlan fotoğraflarından biri doğrulanamadı veya daha önce kullanılmış.');
    }
    await assertVehicleAvailable(ctx, args.vehicleGameId);

    const vehicleCondition = await ctx.db
      .query('vehicleConditions')
      .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicle.gameId))
      .unique();
    if ((vehicleCondition?.damagedParts?.length ?? 0) > 0) {
      throw new Error('Hasarlı araç ilana koyulamaz. Önce Tamir Merkezi’nde onarımı tamamlayın.');
    }
    if (Object.values(args.declaration?.bodyParts ?? {}).some((status) => status === 'damaged')) {
      throw new Error('İlan beyanında “Hasarlı” parça seçilemez. Hasarlı aracı önce tamir ettirin.');
    }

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
    await incrementMarketCount(ctx, vehicle.brand, vehicle.model, 1, vehicle.category);
    await ctx.db.insert('listings', {
      gameId,
      vehicleGameId: vehicle.gameId,
      title,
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
      specifications: vehicle.specifications,
      sellerDeclaration: args.declaration,
      mediaStorageIds: args.mediaStorageIds,
      inspectionShared: args.inspectionShared,
      hideGallery: hideGallery || undefined,
      // Galeri bilgisi ilana denormalize edilir; liste sorguları satıcı belgesini okumaz.
      ...galleryListingFields(player),
      postedAtLabel: new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' }),
      publishedAt: Date.now(),
      searchTokens: `${title} ${vehicle.brand} ${vehicle.model} ${vehicle.trim} ${vehicle.categoryLabel} ${args.location.trim() || player.city} ${gameId}`.toLowerCase(),
    });
    const claimedAt = Date.now();
    for (const upload of mediaUploads) {
      if (upload) await ctx.db.patch(upload._id, { claimedAt, cleanupAt: undefined });
    }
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
        message: `${title} ${new Intl.NumberFormat('tr-TR').format(args.price)} ₺ fiyatla yayında.`,
      });
    }
    if (listingFee > 0) {
      await updateSystemStats(ctx, { listingFee });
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
  returns: v.boolean(),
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
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const listing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.gameId))
      .unique();
    if (!listing || listing.status !== 'active') throw new Error('İlan aktif değil.');
    if (listing.sellerId !== player._id) throw new Error('Fiyatı yalnızca ilan sahibi değiştirebilir.');
    assertAmount(args.newPrice, 'Yeni fiyat');
    if (args.newPrice === listing.price) return null;
    await ctx.db.patch(listing._id, { price: args.newPrice });
    await triggerPriceAlerts(ctx, listing.gameId, listing.vehicleGameId, listing.title ?? `${listing.brand} ${listing.model} ${listing.trim}`, args.newPrice);
    if (player.gallery && args.newPrice < listing.price) {
      await notifyGalleryFollowers(ctx, player._id, {
        listingGameId: listing.gameId,
        vehicleGameId: listing.vehicleGameId,
        title: `${player.gallery.name} fiyat düşürdü`,
        message: `${listing.brand} ${listing.model} artık ${new Intl.NumberFormat('tr-TR').format(args.newPrice)} ₺.`,
      });
    }
    return null;
  },
});

export const remove = mutation({
  args: { gameId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const listing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.gameId))
      .unique();
    if (!listing || listing.status !== 'active') return null;
    // İlan sahibi (galeri) veya konsinyede asıl araç sahibi kaldırabilir/geri çekebilir.
    const canRemove = listing.sellerId === player._id || listing.consignedById === player._id;
    if (!canRemove) throw new Error('İlanı yalnızca sahibi kaldırabilir.');
    await incrementMarketCount(ctx, listing.brand, listing.model, -1, listing.category);
    await setListingStatus(ctx, listing._id, 'closed');
    await rejectActiveOffers(ctx, listing.gameId);
    return null;
  },
});

export const activeByVehicleIds = query({
  args: { gameIds: v.array(v.string()) },
  returns: v.array(clientListingValidator),
  handler: async (ctx, args) => {
    const gameIds = [...new Set(args.gameIds)];
    if (gameIds.length > 50) throw new Error('En fazla 50 araç için aktif ilan sorgulanabilir.');
    if (gameIds.length === 0) return [];
    const listings = await Promise.all(
      gameIds.map((gameId) =>
        ctx.db
          .query('listings')
          .withIndex('by_vehicle_status', (q) => q.eq('vehicleGameId', gameId).eq('status', 'active'))
          .first()
      )
    );
    const valid = listings.filter((l): l is NonNullable<typeof l> => Boolean(l));
    return Promise.all(
      valid.map(async (l) => await toClientListing(ctx, l))
    );
  }
});

const marketAggregationValidator = v.object({
  _id: v.id('marketAggregations'),
  _creationTime: v.number(),
  brand: v.string(),
  model: v.string(),
  count: v.number(),
  category: v.optional(v.string()),
});

export const marketAggregationsPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  // Dönüş doğrulayıcısı yok: tablo şemasına eklenen yeni alanlar (ör. category) veya
  // eski satırlar validation Server Error'ına yol açmasın. İstemci tipi handler'dan gelir.
  handler: async (ctx, args) => ctx.db.query('marketAggregations').withIndex('by_brand_model').paginate(args.paginationOpts),
});
