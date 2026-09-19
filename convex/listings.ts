import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { mutation, query, MutationCtx, QueryCtx } from './_generated/server';
import { Doc, Id } from './_generated/dataModel';
import { currentPlayer, requirePlayer } from './lib/players';
import { resolveListingCatalogPhotos, toClientListing } from './lib/mappers';
import { incrementMarketCount, setListingStatus } from "./lib/aggregations";
import { assertAmount } from './lib/validate';
import { availableBalance } from './lib/balance';
import { checkRateLimit } from './lib/rateLimit';
import { ensureVehicleCondition } from './lib/inspection';
import { assertVehicleAvailable, setVehicleListingAvailability } from './lib/vehicleAvailability';
import { rejectActiveOffers } from './lib/listingLifecycle';
import { notifyGalleryFollowers } from './lib/galleryFollowers';
import { blockedPlayerIds } from './lib/blocks';
import { galleryListingFields } from './lib/galleryDenorm';
import { inventorySlots } from './lib/gallery';
import { updateSystemStats } from './lib/systemStats';
import { insertNotification } from './lib/commonCounters';
import { LISTING_FEE_CONFIG } from '../shared/economyConfig';
import { patchPlayerWithMetrics } from './lib/metrics';
import { clientListingValidator } from './lib/clientValidators';
import { imageMetadataValidationError } from './lib/imagePolicy';
import { LISTING_UPLOAD_CONCURRENT_LIMIT, UPLOAD_INTENT_TTL_MS } from './uploadSecurity';
import { enqueuePriceDropFanout } from './lib/notificationFanout';
import { buildListingSearchTokens, matchesSmartSearch, normalizeSearchText } from '../shared/search';
import { districtsFor, provinces } from '../data/locations';
import { adjustActiveListingCount, listingSellerCounts, listingUsesGalleryQuota } from './lib/listingSellerStats';
import { adjustGalleryInspectionSharedStats } from './lib/metrics';

// Galeri sahibinin aynı anda tutabileceği azami aktif ilan sayısı (envanter kapasitesi).
function galleryListingLimit(player: { level: number; gallery?: { extraInventorySlots?: number } | null }): number {
  return inventorySlots(player.level) + (player.gallery?.extraInventorySlots ?? 0);
}

// Reaktif liste sorgularında istemciye gönderilen azami ilan sayısı. Bunun ötesi
// için istemci tarafı sunucu-filtreli/paginate sorgulara geçilmeli (bkz. rapor).
const LIST_LIMIT = 100;
// İlk ekran yardımcı akışları ana sayfayı bloke etmez. Bu küçük havuzlar arka
// planda gelir; sonraki normal ilanlar cursor ile sayfalanır.
const PROMOTED_LIST_LIMIT = 8;
const RECOMMENDED_PER_CATEGORY = 1;
const RECOMMENDED_CATEGORIES = [
  'automobile', 'suv', 'electric', 'motorcycle', 'commercial', 'marine',
  'caravan', 'classic', 'scrap', 'atv', 'utv',
] as const;
const LIST_CARD_PHOTO_LIMIT = 1;
const MIN_MEDIA = 1;
const MAX_MEDIA = 4;
export const mediaUploadValidationError = imageMetadataValidationError;

async function favoriteListingIdsFor(
  ctx: QueryCtx,
  viewer: Doc<'players'> | null,
  listingGameIds: string[],
): Promise<Set<string>> {
  if (!viewer) return new Set<string>();
  const uniqueIds = [...new Set(listingGameIds)];
  const rows = await Promise.all(uniqueIds.map((listingGameId) => ctx.db
    .query('favorites')
    .withIndex('by_player_listing', (q) => q.eq('playerId', viewer._id).eq('listingGameId', listingGameId))
    .unique()));
  return new Set(rows.filter((row): row is NonNullable<typeof row> => Boolean(row)).map((row) => row.listingGameId));
}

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

const LEGACY_COUNT_SAFETY_LIMIT = 1_000;

async function legacyActiveListingsFor(ctx: QueryCtx, sellerId: string) {
  const listings = await ctx.db
    .query('listings')
    .withIndex('by_seller_status', (q) => q.eq('sellerId', sellerId).eq('status', 'active'))
    .take(LEGACY_COUNT_SAFETY_LIMIT + 1);
  if (listings.length > LEGACY_COUNT_SAFETY_LIMIT) {
    throw new Error('İlan sayacınız hazırlanıyor. Lütfen kısa süre sonra tekrar deneyin.');
  }
  return listings;
}

async function activeListingCountsFor(ctx: QueryCtx | MutationCtx, player: Doc<'players'>) {
  const stored = await listingSellerCounts(ctx, player._id);
  if (stored) return stored;
  // Yalnızca migration tamamlanana kadarki eski kayıt uyumluluğu. Kalıcı yol
  // listingSellerStats tablosudur ve herhangi bir ilan sayısı sınırı taşımaz.
  const listings = await legacyActiveListingsFor(ctx, player._id);
  return {
    activePersonalCount: listings.filter((listing) => !listingUsesGalleryQuota(listing, player._id)).length,
    activeGalleryCount: listings.filter((listing) => listingUsesGalleryQuota(listing, player._id)).length,
    activeConsignmentCount: listings.filter((listing) => Boolean(listing.consignedById)).length,
  };
}

// İlan Ver ekranı için: bu oyuncunun bir sonraki ilanı ücretli mi, ne kadar?
export const feePreview = query({
  args: { price: v.optional(v.number()), withGallery: v.optional(v.boolean()) },
  returns: v.union(
    v.null(),
    v.object({
      isGallery: v.boolean(),
      usesGalleryQuota: v.boolean(),
      activeCount: v.number(),
      freeQuota: v.number(),
      freeRemaining: v.number(),
      galleryLimit: v.number(),
      atLimit: v.boolean(),
      feeRate: v.number(),
      fee: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const counts = await activeListingCountsFor(ctx, player);
    const usesGalleryQuota = Boolean(player.gallery) && args.withGallery !== false;
    if (player.gallery && usesGalleryQuota) {
      const activeCount = counts.activeGalleryCount;
      const limit = galleryListingLimit(player);
      return {
        isGallery: true,
        usesGalleryQuota: true,
        activeCount,
        freeQuota: limit,
        freeRemaining: Math.max(0, limit - activeCount),
        galleryLimit: limit,
        atLimit: activeCount >= limit,
        feeRate: 0,
        fee: 0,
      };
    }
    const activeCount = counts.activePersonalCount;
    return {
      isGallery: Boolean(player.gallery),
      usesGalleryQuota: false,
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
  returns: v.array(clientListingValidator),
  handler: async (ctx) => {
    // Zaman istemciden argüman olarak alınmaz: argüman sorgu anahtarının parçası
    // olduğu için her dakika tüm istemcilerde eşzamanlı cache-miss doğuruyordu.
    // Sunucu kendi saatini okur; sonuç veri değişene kadar önbellekte kalır ve
    // istemci `promotionExpiresAt` ile rozeti yerel olarak tazeler.
    const now = Date.now();
    const viewer = await currentPlayer(ctx);
    const rows = await ctx.db
      .query('listings')
      .withIndex('by_status', (q) => q.eq('status', 'active'))
      .take(LIST_LIMIT);
    const blockedIds = viewer ? await blockedPlayerIds(ctx, viewer._id, rows.map((listing) => listing.sellerId)) : new Set<string>();
    const listings = rows.filter((listing) => !blockedIds.has(listing.sellerId));


    const favoriteIds = await favoriteListingIdsFor(ctx, viewer, listings.map((listing) => listing.gameId));
    const clientListings = await Promise.all(
      listings.map(async (l) => {
        const promoted = Boolean(l.featuredUntil && l.featuredUntil > now);
        const client = await toClientListing(ctx, l, undefined, false, undefined, LIST_CARD_PHOTO_LIMIT, favoriteIds.has(l.gameId), true);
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

// Ücretli/ödüllü öne çıkarmalar normal fiyat sayfalamasından bağımsız okunur.
// Böylece düşük fiyatlı bir ilan sonraki fiyat sayfasında kalsa bile promosyonu
// boyunca ilk ekranda gösterilebilir. Süre bitişi istemcide de canlı doğrulanır.
export const listActivePromoted = query({
  args: {},
  returns: v.array(clientListingValidator),
  handler: async (ctx) => {
    const now = Date.now();
    const viewer = await currentPlayer(ctx);
    const rows = await ctx.db
      .query('listings')
      .withIndex('by_status_featuredUntil', (q) => q.eq('status', 'active').gt('featuredUntil', now))
      .order('desc')
      .take(PROMOTED_LIST_LIMIT);
    const blockedIds = viewer ? await blockedPlayerIds(ctx, viewer._id, rows.map((listing) => listing.sellerId)) : new Set<string>();
    const visible = rows.filter((listing) => !blockedIds.has(listing.sellerId));
    const catalogPhotos = await resolveListingCatalogPhotos(ctx, visible, LIST_CARD_PHOTO_LIMIT);
    const favoriteIds = await favoriteListingIdsFor(ctx, viewer, visible.map((listing) => listing.gameId));
    return await Promise.all(
      visible
        .map(async (listing) => ({
          ...(await toClientListing(ctx, listing, undefined, false, listing.model3d ? catalogPhotos.get(listing.model3d) : undefined, LIST_CARD_PHOTO_LIMIT, favoriteIds.has(listing.gameId), true)),
          featured: true,
        })),
    );
  },
});

// Ana ilan akışının ilk ekranı fiyat sırasındaki tek bir kategoriye (ör. pahalı
// teknelere) sıkışmasın diye her kategoriden sınırlı bir örneklem döndürür.
// Seed yalnızca hangi uçtan örnek alınacağını değiştirir; son karıştırma istemcide
// yapılır ve ekrana her yeniden girişte yenilenir.
export const listActiveRecommended = query({
  args: { seed: v.number() },
  returns: v.array(clientListingValidator),
  handler: async (ctx, args) => {
    const viewer = await currentPlayer(ctx);
    const batches = await Promise.all(RECOMMENDED_CATEGORIES.map((category, index) => {
      const direction = ((Math.abs(Math.trunc(args.seed)) >>> (index % 24)) & 1) === 0 ? 'asc' : 'desc';
      return ctx.db
        .query('listings')
        .withIndex('by_status_category', (q) => q.eq('status', 'active').eq('category', category))
        .order(direction)
        .take(RECOMMENDED_PER_CATEGORY);
    }));
    const candidates = batches.flat();
    const blockedIds = viewer ? await blockedPlayerIds(ctx, viewer._id, candidates.map((listing) => listing.sellerId)) : new Set<string>();
    const visible = candidates.filter((listing) => !blockedIds.has(listing.sellerId));
    const catalogPhotos = await resolveListingCatalogPhotos(ctx, visible, LIST_CARD_PHOTO_LIMIT);
    const favoriteIds = await favoriteListingIdsFor(ctx, viewer, visible.map((listing) => listing.gameId));
    return Promise.all(visible.map((listing) =>
      toClientListing(ctx, listing, undefined, false, listing.model3d ? catalogPhotos.get(listing.model3d) : undefined, LIST_CARD_PHOTO_LIMIT, favoriteIds.has(listing.gameId), true)));
  },
});

// Ana sayfadaki Hurdalık bölümü genel öneri örneklemine bağlı değildir. Aktif
// hurda ilanlarını doğrudan kendi indeksinden okur; böylece "Tümünü Gör"de var
// olan bir araç ana sayfada yanlışlıkla boş görünmez.
export const listActiveScrapShowcase = query({
  args: {},
  returns: v.array(clientListingValidator),
  handler: async (ctx) => {
    const viewer = await currentPlayer(ctx);
    const rows = await ctx.db
      .query('listings')
      .withIndex('by_status_category', (q) => q.eq('status', 'active').eq('category', 'scrap'))
      .order('desc')
      .take(8);
    const blockedIds = viewer ? await blockedPlayerIds(ctx, viewer._id, rows.map((listing) => listing.sellerId)) : new Set<string>();
    const visible = rows.filter((listing) => !blockedIds.has(listing.sellerId));
    const catalogPhotos = await resolveListingCatalogPhotos(ctx, visible, LIST_CARD_PHOTO_LIMIT);
    const favoriteIds = await favoriteListingIdsFor(ctx, viewer, visible.map((listing) => listing.gameId));
    return Promise.all(visible.map((listing) =>
      toClientListing(ctx, listing, undefined, false, listing.model3d ? catalogPhotos.get(listing.model3d) : undefined, LIST_CARD_PHOTO_LIMIT, favoriteIds.has(listing.gameId), true)));
  },
});

function listingSearchParts(listing: Doc<'listings'>) {
  return [
    listing.gameId, listing.vehicleGameId, listing.title, listing.brand, listing.model,
    listing.trim, listing.year, listing.mileage, listing.fuel, listing.transmission,
    listing.color, listing.categoryLabel, listing.bodyType, listing.location,
    listing.sellerName, listing.galleryName, listing.specialName, listing.serialNumber,
  ];
}

function listingSearchScore(listing: Doc<'listings'>, query: string) {
  const normalized = normalizeSearchText(query);
  const id = normalizeSearchText(listing.gameId);
  const title = normalizeSearchText(listing.title ?? `${listing.brand} ${listing.model} ${listing.trim}`);
  if (id === normalized) return 1_000;
  if (title === normalized) return 500;
  if (title.startsWith(normalized)) return 250;
  if (normalizeSearchText(`${listing.brand} ${listing.model}`).startsWith(normalized)) return 150;
  return 0;
}

// Tüm aktif ilanlar içinde; Türkçe karakterlerden ve kelime sırasından bağımsız
// arama yapar. Tam ilan numarası ve başlık eşleşmeleri en üste alınır.
export const searchGlobal = query({
  args: { query: v.string() },
  returns: v.array(clientListingValidator),
  handler: async (ctx, args) => {
    const rawQuery = args.query.trim();
    const normalizedQuery = normalizeSearchText(rawQuery);
    if (!normalizedQuery) return [];
    const viewer = await currentPlayer(ctx);
    const now = Date.now();

    const exactRows = await Promise.all([...new Set([rawQuery, rawQuery.toLocaleUpperCase('tr-TR')])].map((gameId) =>
      ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', gameId)).unique(),
    ));
    const exactBlockedIds = viewer ? await blockedPlayerIds(ctx, viewer._id, exactRows.filter((listing): listing is NonNullable<typeof listing> => Boolean(listing)).map((listing) => listing.sellerId)) : new Set<string>();
    const exactMatch = exactRows.find((listing) => listing?.status === 'active' && !exactBlockedIds.has(listing.sellerId));
    if (exactMatch) {
      const favoriteIds = await favoriteListingIdsFor(ctx, viewer, [exactMatch.gameId]);
      const client = await toClientListing(ctx, exactMatch, undefined, false, undefined, LIST_CARD_PHOTO_LIMIT, favoriteIds.has(exactMatch.gameId), true);
      return [{ ...client, featured: Boolean(client.featured) || Boolean(exactMatch.featuredUntil && exactMatch.featuredUntil > now) }];
    }

    const searchQueries = [...new Set([rawQuery.toLocaleLowerCase('tr-TR'), normalizedQuery])];
    const searchBatches = await Promise.all(searchQueries.map((searchQuery) => ctx.db
        .query('listings')
        .withSearchIndex('search_all', (q) => q.search('searchTokens', searchQuery).eq('status', 'active'))
        .take(150)));
    const blockedIds = viewer ? await blockedPlayerIds(ctx, viewer._id, searchBatches.flat().map((listing) => listing.sellerId)) : new Set<string>();
    const uniqueRows = new Map<string, Doc<'listings'>>();
    for (const listing of searchBatches.flat()) {
      if (listing.status === 'active' && !blockedIds.has(listing.sellerId) && matchesSmartSearch(listingSearchParts(listing), rawQuery)) {
        uniqueRows.set(listing._id, listing);
      }
    }
    const matching = [...uniqueRows.values()]
      .sort((a, b) => listingSearchScore(b, rawQuery) - listingSearchScore(a, rawQuery) || b.publishedAt - a.publishedAt)
      .slice(0, 100);

    const favoriteIds = await favoriteListingIdsFor(ctx, viewer, matching.map((listing) => listing.gameId));
    return Promise.all(
      matching.map(async (l) => {
        const promoted = Boolean(l.featuredUntil && l.featuredUntil > now);
        const client = await toClientListing(ctx, l, undefined, false, undefined, LIST_CARD_PHOTO_LIMIT, favoriteIds.has(l.gameId), true);
        return { ...client, featured: Boolean(client.featured) || promoted };
      })
    );
  }
});

const listingSortValidator = v.union(
  v.literal('recommended'),
  v.literal('newest'),
  v.literal('priceLow'),
  v.literal('priceHigh'),
);

function selectedLocationValues(locationQuery?: string): string[] | undefined {
  const selected = locationQuery?.trim();
  if (!selected) return undefined;
  if (!provinces.includes(selected)) return [selected];
  return [selected, ...districtsFor(selected).map((district) => `${selected}, ${district}`)];
}

// Sonsuz kaydırma için sayfalı aktif ilanlar. Açık fiyat ve tarih
// sıralamaları indeks üzerinde, sayfalama yapılmadan önce uygulanır. Böylece
// sonraki sayfadaki daha ucuz/yeni bir ilan ilk sayfanın arkasında kalmaz.
export const listActivePaged = query({
  args: {
    paginationOpts: paginationOptsValidator,
    sort: v.optional(listingSortValidator),
    minPrice: v.optional(v.number()),
    maxPrice: v.optional(v.number()),
    category: v.optional(v.string()),
    brands: v.optional(v.array(v.string())),
    models: v.optional(v.array(v.string())),
    locationQuery: v.optional(v.string()),
  },
  returns: paginationResultValidator(clientListingValidator),
  handler: async (ctx, args) => {
    const now = Date.now();
    const viewer = await currentPlayer(ctx);
    const category = args.category && args.category !== 'all' ? args.category : undefined;
    const brand = args.brands?.length === 1 ? args.brands[0] : undefined;
    const model = args.models?.length === 1 ? args.models[0] : undefined;
    const minPrice = args.minPrice;
    const maxPrice = args.maxPrice;
    const locationValues = selectedLocationValues(args.locationQuery);
    const exactLocation = locationValues?.length === 1 ? locationValues[0] : undefined;
    const sort = args.sort ?? 'recommended';
    const priceOrder = sort === 'priceLow' ? 'asc' : 'desc';
    const isPriceSort = sort === 'priceLow' || sort === 'priceHigh';
    const priceQuery = category && brand && model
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
        : category && model
          ? ctx.db.query('listings').withIndex('by_status_and_category_and_model_and_price', (q) => {
              const range = q.eq('status', 'active').eq('category', category).eq('model', model);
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
                : exactLocation
                  ? ctx.db.query('listings').withIndex('by_status_and_location_and_price', (q) => {
                      const range = q.eq('status', 'active').eq('location', exactLocation);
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

    const newestUsesLocationIndex = Boolean(exactLocation && !category && !brand && !model);
    const newestBase = category && brand && model
      ? ctx.db.query('listings').withIndex('by_status_and_category_and_brand_and_model_and_publishedAt', (q) =>
          q.eq('status', 'active').eq('category', category).eq('brand', brand).eq('model', model))
      : category && brand
        ? ctx.db.query('listings').withIndex('by_status_and_category_and_brand_and_publishedAt', (q) =>
            q.eq('status', 'active').eq('category', category).eq('brand', brand))
        : category && model
          ? ctx.db.query('listings').withIndex('by_status_and_category_and_model_and_publishedAt', (q) =>
              q.eq('status', 'active').eq('category', category).eq('model', model))
          : brand && model
            ? ctx.db.query('listings').withIndex('by_status_and_brand_and_model_and_publishedAt', (q) =>
                q.eq('status', 'active').eq('brand', brand).eq('model', model))
            : category
              ? ctx.db.query('listings').withIndex('by_status_and_category_and_publishedAt', (q) =>
                  q.eq('status', 'active').eq('category', category))
              : brand
                ? ctx.db.query('listings').withIndex('by_status_and_brand_and_publishedAt', (q) =>
                    q.eq('status', 'active').eq('brand', brand))
                : model
                  ? ctx.db.query('listings').withIndex('by_status_and_model_and_publishedAt', (q) =>
                      q.eq('status', 'active').eq('model', model))
                  : newestUsesLocationIndex
                    ? ctx.db.query('listings').withIndex('by_status_and_location_and_publishedAt', (q) =>
                        q.eq('status', 'active').eq('location', exactLocation!))
                    : ctx.db.query('listings').withIndex('by_status_and_publishedAt', (q) => q.eq('status', 'active'));

    const newestHasResidualFilters = Boolean(
      (args.brands?.length ?? 0) > 1
      || (args.models?.length ?? 0) > 1
      || (locationValues?.length && !newestUsesLocationIndex)
      || minPrice !== undefined
      || maxPrice !== undefined,
    );
    const newestQuery = (newestHasResidualFilters
      ? newestBase.filter((q) => {
          const conditions = [];
          if ((args.brands?.length ?? 0) > 1) conditions.push(q.or(...args.brands!.map((b) => q.eq(q.field('brand'), b))));
          if ((args.models?.length ?? 0) > 1) conditions.push(q.or(...args.models!.map((m) => q.eq(q.field('model'), m))));
          if (locationValues?.length && !newestUsesLocationIndex) conditions.push(q.or(...locationValues.map((location) => q.eq(q.field('location'), location))));
          if (minPrice !== undefined) conditions.push(q.gte(q.field('price'), minPrice));
          if (maxPrice !== undefined) conditions.push(q.lte(q.field('price'), maxPrice));
          return q.and(...conditions);
        })
      : newestBase).order('desc');

    const result = isPriceSort
        ? await priceQuery
          .filter((q) => {
            const conditions = [];
            if (args.brands && args.brands.length > 1) {
              conditions.push(q.or(...args.brands.map((b) => q.eq(q.field('brand'), b))));
            }
            if (args.models && args.models.length > 1) {
              conditions.push(q.or(...args.models.map((m) => q.eq(q.field('model'), m))));
            }
            if (locationValues?.length && !(exactLocation && !category && !brand && !model)) {
              conditions.push(q.or(...locationValues.map((location) => q.eq(q.field('location'), location))));
            }
            return conditions.length > 0 ? q.and(...conditions) : q.eq(q.field('status'), 'active');
          })
          .order(priceOrder)
          .paginate(args.paginationOpts)
        : await newestQuery.paginate(args.paginationOpts);

    const blockedIds = viewer ? await blockedPlayerIds(ctx, viewer._id, result.page.map((listing) => listing.sellerId)) : new Set<string>();
    const visible = result.page.filter((listing) => !blockedIds.has(listing.sellerId));
    const catalogPhotos = await resolveListingCatalogPhotos(ctx, visible, LIST_CARD_PHOTO_LIMIT);
    const favoriteIds = await favoriteListingIdsFor(ctx, viewer, visible.map((listing) => listing.gameId));
    const page = await Promise.all(
      visible.map(async (l) => {
        const promoted = Boolean(l.featuredUntil && l.featuredUntil > now);
        const client = await toClientListing(ctx, l, undefined, false, l.model3d ? catalogPhotos.get(l.model3d) : undefined, LIST_CARD_PHOTO_LIMIT, favoriteIds.has(l.gameId), true);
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
  returns: paginationResultValidator(clientListingValidator),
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

    const catalogPhotos = await resolveListingCatalogPhotos(ctx, result.page);
    const page = await Promise.all(
      result.page.map(async (l) => {
        const promoted = Boolean(l.featuredUntil && l.featuredUntil > now);
        const client = await toClientListing(ctx, l, undefined, false, l.model3d ? catalogPhotos.get(l.model3d) : undefined);
        return { ...client, featured: Boolean(client.featured) || promoted };
      }),
    );
    return { ...result, page };
  },
});

export const sellerBrands = query({
  args: { sellerId: v.string() },
  returns: v.array(v.string()),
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

// Galeri profilindeki toplam, istemcinin o ana kadar yüklediği sayfa uzunluğuna
// bağlı olmamalı. Galeri kapasitesi 105'in altında olsa da gelecekteki ek slotlara
// pay bırakmak için sorgu sabit ve güvenli bir üst sınırla çalışır.
export const sellerActiveCount = query({
  args: {
    sellerId: v.string(),
    brand: v.optional(v.string()),
    collection: v.optional(v.string()),
  },
  returns: v.number(),
  handler: async (ctx, args) => {
    const rows = await (args.brand && args.brand !== 'Tümü'
      ? ctx.db.query('listings').withIndex('by_sellerId_and_status_and_brand', (q) => q.eq('sellerId', args.sellerId).eq('status', 'active').eq('brand', args.brand!))
      : ctx.db.query('listings').withIndex('by_seller_status', (q) => q.eq('sellerId', args.sellerId).eq('status', 'active')))
      .take(500);
    return rows.filter((listing) => {
      if (args.collection === 'consignment') return listing.consignedById !== undefined;
      if (args.collection === 'rare') return listing.rarity !== undefined && listing.rarity !== 'standard';
      return true;
    }).length;
  },
});

// Aktif ilanların toplam sayısı (başlıkta "X ilan bulundu" için — sayfalamadan bağımsız).
export const activeCount = query({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    // Her ilan açılıp kapandığında aynı transaction içinde güncellenen küçük
    // marka/model özetini kullan. Böylece yalnızca başlıktaki sayı için binlerce
    // büyük ilan belgesini tekrar tekrar okumayız.
    const rows = await ctx.db
      .query('marketAggregations')
      .withIndex('by_brand_model')
      .take(5000);
    return rows.reduce((sum, row) => sum + row.count, 0);
  },
});

// Filtre ekranındaki sonuç sayısı, istemcinin o ana kadar yüklediği sayfaya değil
// aktif pazar verisine dayanır. 5000 üzeri için arayüz mevcut `5000+` davranışını
// korur; okuma maliyeti bu nedenle kesin biçimde sınırlıdır.
export const activeFilteredCount = query({
  args: {
    minPrice: v.optional(v.number()),
    maxPrice: v.optional(v.number()),
    category: v.optional(v.string()),
    brands: v.optional(v.array(v.string())),
    models: v.optional(v.array(v.string())),
    locationQuery: v.optional(v.string()),
  },
  returns: v.number(),
  handler: async (ctx, args) => {
    const category = args.category && args.category !== 'all' ? args.category : undefined;
    const brand = args.brands?.length === 1 ? args.brands[0] : undefined;
    const model = args.models?.length === 1 ? args.models[0] : undefined;
    const locationQuery = args.locationQuery?.trim();
    const minPrice = args.minPrice;
    const maxPrice = args.maxPrice;

    // Kategori/marka/model sayaçları zaten ilan yaşam döngüsüyle birlikte
    // tutuluyor. Fiyat veya konum yoksa büyük listings belgelerine hiç dokunma.
    if (!locationQuery && minPrice === undefined && maxPrice === undefined) {
      const summaries = await ctx.db
        .query('marketAggregations')
        .withIndex('by_brand_model')
        .take(5000);
      return summaries
        .filter((row) => (
          (!category || (row.category ?? 'automobile') === category)
          && (!args.brands?.length || args.brands.includes(row.brand))
          && (!args.models?.length || args.models.includes(row.model))
        ))
        .reduce((sum, row) => sum + row.count, 0);
    }

    const rows = locationQuery
      ? await ctx.db
          .query('listings')
          .withSearchIndex('search_location', (q) => q.search('location', locationQuery).eq('status', 'active'))
          .take(5001)
      : category && brand && model
        ? await ctx.db.query('listings').withIndex('by_status_and_category_and_brand_and_model_and_price', (q) => {
            const range = q.eq('status', 'active').eq('category', category).eq('brand', brand).eq('model', model);
            if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
            if (minPrice !== undefined) return range.gte('price', minPrice);
            if (maxPrice !== undefined) return range.lte('price', maxPrice);
            return range;
          }).take(5001)
        : category && brand
          ? await ctx.db.query('listings').withIndex('by_status_and_category_and_brand_and_price', (q) => {
              const range = q.eq('status', 'active').eq('category', category).eq('brand', brand);
              if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
              if (minPrice !== undefined) return range.gte('price', minPrice);
              if (maxPrice !== undefined) return range.lte('price', maxPrice);
              return range;
            }).take(5001)
          : brand && model
            ? await ctx.db.query('listings').withIndex('by_status_and_brand_and_model_and_price', (q) => {
                const range = q.eq('status', 'active').eq('brand', brand).eq('model', model);
                if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
                if (minPrice !== undefined) return range.gte('price', minPrice);
                if (maxPrice !== undefined) return range.lte('price', maxPrice);
                return range;
              }).take(5001)
            : category
              ? await ctx.db.query('listings').withIndex('by_status_and_category_and_price', (q) => {
                  const range = q.eq('status', 'active').eq('category', category);
                  if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
                  if (minPrice !== undefined) return range.gte('price', minPrice);
                  if (maxPrice !== undefined) return range.lte('price', maxPrice);
                  return range;
                }).take(5001)
              : brand
                ? await ctx.db.query('listings').withIndex('by_status_and_brand_and_price', (q) => {
                    const range = q.eq('status', 'active').eq('brand', brand);
                    if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
                    if (minPrice !== undefined) return range.gte('price', minPrice);
                    if (maxPrice !== undefined) return range.lte('price', maxPrice);
                    return range;
                  }).take(5001)
                : await ctx.db.query('listings').withIndex('by_status_price', (q) => {
                    const range = q.eq('status', 'active');
                    if (minPrice !== undefined && maxPrice !== undefined) return range.gte('price', minPrice).lte('price', maxPrice);
                    if (minPrice !== undefined) return range.gte('price', minPrice);
                    if (maxPrice !== undefined) return range.lte('price', maxPrice);
                    return range;
                  }).take(5001);
    return rows.filter((listing) => (
      (!category || (listing.category ?? 'automobile') === category)
      && (!args.brands?.length || args.brands.includes(listing.brand))
      && (!args.models?.length || args.models.includes(listing.model))
      && (minPrice === undefined || listing.price >= minPrice)
      && (maxPrice === undefined || listing.price <= maxPrice)
    )).length;
  },
});

export const get = query({
  args: { gameId: v.string() },
  returns: v.union(v.null(), clientListingValidator),
  handler: async (ctx, args) => {
    const listing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.gameId))
      .unique();
    if (!listing || listing.status !== 'active') return null;
    const viewer = await currentPlayer(ctx);
    if (viewer && listing.sellerType === 'player') {
      const blockedIds = await blockedPlayerIds(ctx, viewer._id, [listing.sellerId]);
      if (blockedIds.has(listing.sellerId)) return null;
    }
    return await toClientListing(ctx, listing, undefined, true);
  },
});

// Kapalı/satılmış olsa da ilanı döndürür (SATILDI ekranı için).
export const getAny = query({
  args: { gameId: v.string() },
  returns: v.union(v.null(), clientListingValidator),
  handler: async (ctx, args) => {
    const listing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.gameId))
      .unique();
    if (!listing) return null;
    const viewer = await currentPlayer(ctx);
    if (viewer && listing.sellerType === 'player' && (await blockedPlayerIds(ctx, viewer._id, [listing.sellerId])).has(listing.sellerId)) return null;
    const client = await toClientListing(ctx, listing, undefined, true);
    if (listing.status === 'active') {
      return { ...client, status: listing.status, availabilityStatus: 'active' as const };
    }
    const sale = await ctx.db
      .query('transactions')
      .withIndex('by_listing_completedAt', (q) => q.eq('listingGameId', listing.gameId))
      .order('desc')
      .first();
    return {
      ...client,
      status: listing.status,
      availabilityStatus: sale ? ('sold' as const) : ('removed' as const),
    };
  },
});

export const minePaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(clientListingValidator),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const result = await ctx.db
      .query('listings')
      .withIndex('by_seller_status', (q) => q.eq('sellerId', player._id).eq('status', 'active'))
      .order('desc')
      .paginate(args.paginationOpts);
    return { ...result, page: await Promise.all(result.page.map((l) => toClientListing(ctx, l))) };
  },
});

// App Store'daki 1.0.2 istemcisi sayfalı uçtan önce bu sorguyu kullanıyordu.
// Yeni istemci `minePaged` ile devam eder; uyumluluk yüzeyi eski 100 kayıtlık
// davranışı korur ve sınırsız veri çekmez.
export const mine = query({
  args: {},
  returns: v.array(clientListingValidator),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    const listings = await ctx.db
      .query('listings')
      .withIndex('by_seller_status', (q) => q.eq('sellerId', player._id).eq('status', 'active'))
      .order('desc')
      .take(100);
    return Promise.all(listings.map((listing) => toClientListing(ctx, listing)));
  },
});

export const myActiveCounts = query({
  args: {},
  returns: v.object({ personal: v.number(), gallery: v.number(), consignment: v.number(), total: v.number() }),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    const counts = await activeListingCountsFor(ctx, player);
    return {
      personal: counts.activePersonalCount,
      gallery: counts.activeGalleryCount,
      consignment: counts.activeConsignmentCount,
      total: counts.activePersonalCount + counts.activeGalleryCount,
    };
  },
});

export const generateUploadUrl = mutation({
  args: {},
  returns: v.object({ uploadUrl: v.string(), token: v.string() }),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    const now = Date.now();
    const active = await ctx.db
      .query('listingUploadIntents')
      .withIndex('by_player_and_usedAt_and_expiresAt', (q) =>
        q.eq('playerId', player._id).eq('usedAt', undefined).gt('expiresAt', now),
      )
      .take(LISTING_UPLOAD_CONCURRENT_LIMIT);
    if (active.length >= LISTING_UPLOAD_CONCURRENT_LIMIT) {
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
    requestId: v.optional(v.string()),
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
    if (args.requestId !== undefined && !/^[a-zA-Z0-9-]{16,80}$/.test(args.requestId)) {
      throw new Error('Geçersiz yayınlama isteği.');
    }
    const mediaCount = args.mediaStorageIds?.length ?? 0;
    if (mediaCount < MIN_MEDIA || mediaCount > MAX_MEDIA) {
      throw new Error(`İlan için ${MIN_MEDIA}–${MAX_MEDIA} fotoğraf yüklenmelidir.`);
    }
    if (new Set(args.mediaStorageIds ?? []).size !== mediaCount) throw new Error('Aynı ilan fotoğrafı birden fazla kez kullanılamaz.');
    const mediaUploads = await Promise.all((args.mediaStorageIds ?? []).map((storageId) => ctx.db
      .query('listingMediaUploads').withIndex('by_storage', (q) => q.eq('storageId', storageId)).unique()));
    // A lost response may be retried. The verified media claim is the atomic
    // receipt: recover the original result without a second fee/counter update.
    if (args.requestId) {
      const first = mediaUploads[0];
      if (first?.claimedListingGameId && mediaUploads.every((claim) => claim?.playerId === player._id
        && claim.claimedRequestId === args.requestId && claim.claimedListingGameId === first.claimedListingGameId)) {
        return first.claimedListingGameId;
      }
    }
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId))
      .unique();
    if (!vehicle) throw new Error('Araç kaydı bulunamadı.');
    if (vehicle.ownerId !== player._id) throw new Error('Yalnızca sahibi olduğunuz aracı ilana koyabilirsiniz.');
    const title = (args.title?.trim() || `${vehicle.brand} ${vehicle.model} ${vehicle.trim}`).slice(0, 80);
    if (title.length < 3) throw new Error('İlan başlığı en az 3 karakter olmalıdır.');
    assertAmount(args.price, 'Satış fiyatı');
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

    const counts = await activeListingCountsFor(ctx, player);
    const withGallery = Boolean(player.gallery) && args.withGallery !== false;
    const activeCount = withGallery ? counts.activeGalleryCount : counts.activePersonalCount;
    let listingFee = 0;
    if (withGallery) {
      // Galeri markalı ilanlar yalnızca galeri kapasitesinden düşer.
      const limit = galleryListingLimit(player);
      if (activeCount >= limit) {
        throw new Error(
          `Galeri ilan kapasiten dolu (${activeCount}/${limit}). Kontrol merkezinden kapasiteyi yükselt ya da mevcut ilanlarından birini kaldır.`,
        );
      }
    } else {
      // Galerisiz ilanlar, oyuncunun galerisi olsa da kişisel kotadan düşer.
      listingFee = listingFeeFor(activeCount, args.price);
      if (listingFee > 0) {
        if (availableBalance(player) < listingFee) {
          throw new Error(
            `İlan yayın bedeli ${new Intl.NumberFormat('tr-TR').format(listingFee)} ₺. ` +
            `İlk ${LISTING_FREE_QUOTA} aktif ilan ücretsizdir; kullanılabilir bakiyeniz yetersiz.`,
          );
        }
        await patchPlayerWithMetrics(ctx, player, { balance: player.balance - listingFee });
      }
    }
    // Galeri sahibi "galerisiz" seçtiyse ilan galeri markası taşımaz.
    const hideGallery = Boolean(player.gallery) && !withGallery;

    // Rapor paylaşılacaksa gizli durum kaydını hazırla (yoksa deterministik üret).
    if (args.inspectionShared) await ensureVehicleCondition(ctx, vehicle);

    const gameId = `player-${crypto.randomUUID()}`;
    await incrementMarketCount(ctx, vehicle.brand, vehicle.model, 1, vehicle.category);
    const listingId = await ctx.db.insert('listings', {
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
      sellerName: withGallery ? player.gallery!.name : player.displayName,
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
      listedByGalleryId: withGallery ? player._id : undefined,
      sellerStatsCounted: true,
      // Galeri bilgisi ilana denormalize edilir; liste sorguları satıcı belgesini okumaz.
      ...(withGallery ? galleryListingFields(player) : {}),
      postedAtLabel: new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' }),
      publishedAt: Date.now(),
      searchTokens: buildListingSearchTokens([
        gameId, vehicle.gameId, title, vehicle.brand, vehicle.model, vehicle.trim,
        vehicle.year, vehicle.mileage, vehicle.fuel, vehicle.transmission, vehicle.color,
        vehicle.categoryLabel, vehicle.bodyType, args.location.trim() || player.city,
        withGallery ? player.gallery!.name : player.displayName, vehicle.specialName, vehicle.serialNumber,
      ]),
    });
    const insertedListing = await ctx.db.get(listingId);
    if (insertedListing) await adjustActiveListingCount(ctx, insertedListing, 1);
    await setVehicleListingAvailability(ctx, vehicle.gameId, gameId);
    const claimedAt = Date.now();
    for (const upload of mediaUploads) {
      if (upload) await ctx.db.patch(upload._id, { claimedAt, cleanupAt: undefined,
        claimedRequestId: args.requestId, claimedListingGameId: gameId });
    }
    // İlana verilen araç oyuncunun vitrinindeyse vitrinden çıkar (aynı araç hem
    // satılık hem vitrinde sergilenmesin).
    if (player.showcaseVehicleIds.includes(vehicle.gameId)) {
      await ctx.db.patch(player._id, {
        showcaseVehicleIds: player.showcaseVehicleIds.filter((id) => id !== vehicle.gameId),
      });
    }
    if (withGallery) {
      await notifyGalleryFollowers(ctx, player._id, {
        listingGameId: gameId,
        vehicleGameId: vehicle.gameId,
        title: `${player.gallery!.name} yeni araç ekledi`,
        message: `${title} ${new Intl.NumberFormat('tr-TR').format(args.price)} ₺ fiyatla yayında.`,
      });
    }
    if (listingFee > 0) {
      await updateSystemStats(ctx, { listingFee });
      await insertNotification(ctx, {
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
    await adjustGalleryInspectionSharedStats(ctx, listing, args.shared);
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
    const oldPrice = listing.price;
    await ctx.db.patch(listing._id, { price: args.newPrice });

    const dropped = args.newPrice < oldPrice;
    if (dropped) {
      await enqueuePriceDropFanout(ctx, {
        listingGameId: listing.gameId,
        vehicleGameId: listing.vehicleGameId,
        sellerId: player._id,
        listingTitle: listing.title ?? `${listing.brand} ${listing.model} ${listing.trim}`,
        oldPrice,
        newPrice: args.newPrice,
        galleryOwnerId: player.gallery ? player._id : undefined,
        galleryTitle: player.gallery ? `${player.gallery.name} fiyat düşürdü` : undefined,
        galleryMessage: player.gallery
          ? `${listing.brand} ${listing.model} artık ${new Intl.NumberFormat('tr-TR').format(args.newPrice)} ₺.`
          : undefined,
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
  returns: paginationResultValidator(marketAggregationValidator),
  handler: async (ctx, args) => ctx.db.query('marketAggregations').withIndex('by_brand_model').paginate(args.paginationOpts),
});

// Ana sayfa kategori özeti: yalnız kategori başına küçük sayaçları okur (marka/model
// başına binlerce marketAggregations satırını taramaz). Filtre ekranındaki tam
// marka/model kırılımı için marketAggregationsPaged kullanılır.
export const marketCategorySummary = query({
  args: {},
  returns: v.object({
    total: v.number(),
    categories: v.array(v.object({ category: v.string(), count: v.number() })),
  }),
  handler: async (ctx) => {
    const rows = await ctx.db.query('marketCategoryCounts').withIndex('by_category').take(64);
    return {
      total: rows.reduce((sum, row) => sum + row.count, 0),
      categories: rows.map((row) => ({ category: row.category, count: row.count })),
    };
  },
});
