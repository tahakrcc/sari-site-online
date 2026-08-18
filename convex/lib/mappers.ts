import { Doc } from '../_generated/dataModel';
import { galleryTier } from './gallery';

const iso = (ms: number) => new Date(ms).toISOString();

export type SellerGalleryInfo = { name: string; plateText?: string; tier: number };

// Bir satıcı dokümanından ilan kartında gösterilecek galeri bilgisini türetir.
export function galleryInfoFromSeller(seller: Doc<'players'> | null | undefined): SellerGalleryInfo | undefined {
  if (!seller?.gallery) return undefined;
  return { name: seller.gallery.name, plateText: seller.gallery.plateText, tier: galleryTier(seller.level) };
}

// Araçların model3d'sine göre katalog stok fotoğraflarını (storage URL) toplu çözer.
// Aynı model3d için katalog yalnızca bir kez okunur (liste sorgularında N+1 önlenir).
// Dönen Map model3d -> fotoğraf URL dizisi. Katalogda fotoğraf yoksa boş dizi.
export async function resolveVehiclePhotos(
  ctx: any,
  vehicles: Doc<'vehicles'>[],
): Promise<Map<string, string[]>> {
  const slugs = [...new Set(vehicles.map((v) => v.model3d).filter(Boolean) as string[])];
  const entries = await Promise.all(
    slugs.map(async (slug) => {
      const catalog = await ctx.db
        .query('vehicleCatalog')
        .withIndex('by_model3d', (q: any) => q.eq('model3d', slug))
        .collect();
      const withPhotos = catalog.find((c: Doc<'vehicleCatalog'>) => c.photos && c.photos.length > 0);
      if (!withPhotos?.photos) return [slug, [] as string[]] as const;
      const urls = (
        await Promise.all(withPhotos.photos.map((id: any) => ctx.storage.getUrl(id)))
      ).filter(Boolean) as string[];
      return [slug, urls] as const;
    }),
  );
  return new Map(entries);
}

// vehicles doc -> istemcinin beklediği Vehicle şekli.
// photoUrls: aracın model3d'sine karşılık gelen katalog stok fotoğrafları
// (resolveVehiclePhotos ile çözülür). Yoksa boş dizi — istemci nötr yer tutucu gösterir.
export function toClientVehicle(v: Doc<'vehicles'>, photoUrls: string[] = []) {
  return {
    photoUrls,
    id: v.gameId,
    brand: v.brand,
    model: v.model,
    trim: v.trim,
    year: v.year,
    mileage: v.mileage,
    color: v.color,
    colorName: v.colorName,
    fuel: v.fuel,
    transmission: v.transmission,
    marketValue: v.marketValue,
    lastSalePrice: v.lastSalePrice,
    rarity: v.rarity,
    serialNumber: v.serialNumber,
    specialName: v.specialName,
    collectionKey: v.collectionKey,
    editionNumber: v.editionNumber,
    editionSize: v.editionSize,
    category: v.category,
    categoryLabel: v.categoryLabel,
    bodyType: v.bodyType,
    model3d: v.model3d,
    usageLabel: v.usageLabel,
    description: v.description,
    mediaCount: v.mediaCount,
    exchange: v.exchange,
    specifications: v.specifications,
    createdAt: iso(v.createdAt),
    currentOwner: { id: v.ownerId, displayName: v.ownerName, type: v.ownerType },
    ownershipHistory: v.ownershipHistory.map((record) => ({
      id: record.id,
      owner: { id: record.ownerId, displayName: record.ownerName, type: record.ownerType },
      acquiredAt: iso(record.acquiredAt),
      acquiredPrice: record.acquiredPrice,
      releasedAt: record.releasedAt ? iso(record.releasedAt) : undefined,
    })),
  };
}

// listings doc -> istemcinin beklediği Listing şekli.
// `sellerGallery` verilirse satıcı okuması yapılmaz (listActive'de N+1'i önlemek için
// çağıran taraf benzersiz satıcıları tek seferde okuyup buraya iletir).
// sellerGallery: SellerGalleryInfo = galeri var; null = galeri yok (okuma yapma);
// undefined = bilgi verilmedi (tek ilan çağrılarında satıcıyı buradan oku).
export async function toClientListing(
  ctx: any,
  l: Doc<'listings'>,
  sellerGallery?: SellerGalleryInfo | null,
) {
  const photoUrls = l.mediaStorageIds
    ? (await Promise.all(l.mediaStorageIds.map((id) => ctx.storage.getUrl(id)))).filter(Boolean)
    : [];

  let info = sellerGallery;
  if (info === undefined && l.sellerType === 'player' && l.sellerId) {
    info = galleryInfoFromSeller(await ctx.db.get(l.sellerId as any));
  }
  if (l.hideGallery) info = undefined; // galeri sahibi "galerisiz" yayınladıysa marka gizli
  const galleryName = info?.name;
  const galleryPlateText = info?.plateText;
  const galleryTier = info?.tier;

  return {
    id: l.gameId,
    vehicleId: l.vehicleGameId,
    brand: l.brand,
    model: l.model,
    trim: l.trim,
    year: l.year,
    mileage: l.mileage,
    price: l.price,
    location: l.location,
    seller: l.sellerName,
    sellerId: l.sellerId,
    sellerRating: l.sellerRating,
    postedAt: l.postedAtLabel,
    publishedAt: iso(l.publishedAt),
    fuel: l.fuel,
    transmission: l.transmission,
    color: l.color,
    featured: l.featured,
    promotionExpiresAt: l.featuredUntil ? iso(l.featuredUntil) : undefined,
    category: l.category,
    categoryLabel: l.categoryLabel,
    bodyType: l.bodyType,
    model3d: l.model3d,
    usageLabel: l.usageLabel,
    description: l.description,
    rarity: l.rarity,
    specialName: l.specialName,
    serialNumber: l.serialNumber,
    mediaCount: l.mediaCount,
    exchange: l.exchange,
    specifications: l.specifications,
    sellerDeclaration: l.sellerDeclaration,
    photoUrls,
    galleryName,
    galleryPlateText,
    galleryTier,
    // Konsinye + rapor paylaşımı bilgileri (galeri özellikleri).
    consignedById: l.consignedById,
    listedByGalleryId: l.listedByGalleryId,
    commissionRate: l.commissionRate,
    inspectionShared: Boolean(l.inspectionShared),
    isConsignment: Boolean(l.consignedById),
  };
}
