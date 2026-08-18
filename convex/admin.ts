import { v } from 'convex/values';
import { mutation, query, internalMutation } from './_generated/server';
import { Doc } from './_generated/dataModel';
import { requirePlayer } from './lib/players';
import { assertAmount } from './lib/validate';
import { rejectActiveOffers } from './lib/listingLifecycle';
import { synthesizeCondition, BODY_PARTS } from './lib/inspection';

const SYSTEM = { type: 'system' as const, id: 'system-market', name: 'Sistem Pazarı' };

// MEVCUT hesapları ADMIN_EMAILS'e göre admin yapar (kayıt anında kaçırılanları senkronlar).
// internalMutation: istemciden çağrılamaz; yalnızca `npx convex run admin:syncAdminsFromEnv`.
// ADMIN_EMAILS'ten çıkarılan e-postaların admin'i de geri alınır (tek/sabit admin listesi).
export const syncAdminsFromEnv = internalMutation({
  args: {},
  handler: async (ctx) => {
    const emails = new Set(
      (process.env.ADMIN_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean),
    );
    const players = await ctx.db.query('players').collect();
    let promoted = 0;
    let demoted = 0;
    for (const p of players) {
      const user = await ctx.db.get(p.userId);
      const email = user?.email?.toLowerCase();
      const shouldBeAdmin = Boolean(email && emails.has(email));
      if (shouldBeAdmin && p.role !== 'admin') { await ctx.db.patch(p._id, { role: 'admin' }); promoted += 1; }
      else if (!shouldBeAdmin && p.role === 'admin') { await ctx.db.patch(p._id, { role: 'player' }); demoted += 1; }
    }
    return { promoted, demoted, adminEmails: [...emails] };
  },
});

// Sistem ilanlarının 3D fotoğrafları istemcide render edilir. Admin ekranı bu
// sorguyla yalnızca eksik galerileri alır; fotoğraf üretimi sunucuda taklit edilmez.
export const systemListingsMissingPhotos = query({
  args: { includeComplete: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (player.role !== 'admin') throw new Error('Yalnızca admin sistem fotoğraflarını yönetebilir.');
    const listings = await ctx.db
      .query('listings')
      .withIndex('by_status', (q) => q.eq('status', 'active'))
      .take(100);
    const saleTargets = listings
      .filter((listing) => listing.sellerType === SYSTEM.type && (args.includeComplete || (listing.mediaStorageIds?.length ?? 0) !== 4))
      .map((listing) => ({
        kind: 'vehicle' as const,
        gameId: listing.gameId,
        vehicleGameId: listing.vehicleGameId,
        brand: listing.brand,
        model: listing.model,
        color: listing.color,
        category: listing.category ?? 'automobile',
      }));
    return saleTargets;
  },
});

export const generateSystemPhotoUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    if (player.role !== 'admin') throw new Error('Yalnızca admin sistem fotoğrafı yükleyebilir.');
    return ctx.storage.generateUploadUrl();
  },
});

export const setSystemListingPhotos = mutation({
  args: { gameId: v.string(), mediaStorageIds: v.array(v.id('_storage')) },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (player.role !== 'admin') throw new Error('Yalnızca admin sistem fotoğraflarını yönetebilir.');
    if (args.mediaStorageIds.length !== 4) throw new Error('Sistem ilanında tam 4 fotoğraf olmalıdır.');
    const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', args.gameId)).unique();
    if (!listing || listing.status !== 'active' || listing.sellerType !== SYSTEM.type) throw new Error('Aktif sistem ilanı bulunamadı.');
    const previousIds = listing.mediaStorageIds ?? [];
    await ctx.db.patch(listing._id, { mediaStorageIds: args.mediaStorageIds, mediaCount: args.mediaStorageIds.length });
    for (const storageId of previousIds) {
      if (!args.mediaStorageIds.includes(storageId)) await ctx.storage.delete(storageId);
    }
    return args.mediaStorageIds.length;
  },
});
const vehicleDraft = v.object({
  brand: v.string(),
  model: v.string(),
  trim: v.string(),
  year: v.number(),
  mileage: v.number(),
  color: v.string(),
  colorName: v.string(),
  fuel: v.string(),
  transmission: v.string(),
  bodyType: v.string(),
  model3d: v.optional(v.string()),
  mediaStorageIds: v.optional(v.array(v.id('_storage'))),
  motorPower: v.number(),
  engineVolume: v.number(),
  traction: v.string(),
  marketValue: v.number(),
  salePrice: v.number(),
  rarity: v.union(v.literal('standard'), v.literal('special'), v.literal('rare'), v.literal('unique')),
  specialName: v.optional(v.string()),
  editionSize: v.optional(v.number()),
  publishAsListing: v.boolean(),
  auction: v.optional(v.object({
    startingPrice: v.number(),
    minimumIncrement: v.number(),
    startsAt: v.string(),
    endsAt: v.string(),
  })),
  condition: v.optional(v.object({
    enginePercent: v.number(),
    transmissionPercent: v.number(),
    bodyPercent: v.number(),
    paintedParts: v.array(v.string()),
    replacedParts: v.array(v.string()),
    damageRecord: v.number(),
    airbagStatus: v.string(),
    mileageVerified: v.boolean(),
    overallPercent: v.number(),
  })),
});

const cleanText = (value: string, label: string, maxLength = 50) => {
  const cleaned = value.trim().slice(0, maxLength);
  if (!cleaned) throw new Error(`${label} boş olamaz.`);
  return cleaned;
};

const assertPercent = (value: number, label: string) => {
  if (!Number.isFinite(value) || value < 0 || value > 100) throw new Error(`${label} 0–100 arasında olmalıdır.`);
};

function makeCollectionKey(brand: string, model: string, specialName: string) {
  return `${brand}-${model}-${specialName}`
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

async function makeVehicleId(ctx: any) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const token = crypto.randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase();
    const id = `SSO-${token.slice(0, 4)}-${token.slice(4, 8)}`;
    const existing = await ctx.db.query('vehicles').withIndex('by_gameId', (q: any) => q.eq('gameId', id)).unique();
    if (!existing) return id;
  }
  throw new Error('Benzersiz araç kimliği üretilemedi.');
}

// Admin: sistem pazarına yeni araç üretir (opsiyonel ilan veya açık artırma ile).
export const createSystemVehicle = mutation({
  args: { draft: vehicleDraft },
  handler: async (ctx, { draft }) => {
    const player = await requirePlayer(ctx);
    if (player.role !== 'admin') throw new Error('Yalnızca admin araç üretebilir.');
    const brand = cleanText(draft.brand, 'Marka');
    const model = cleanText(draft.model, 'Model');
    const trim = cleanText(draft.trim, 'Paket');
    if (!Number.isInteger(draft.year) || draft.year < 1950 || draft.year > new Date().getFullYear() + 2) throw new Error('Model yılı geçersiz.');
    if (!Number.isFinite(draft.mileage) || draft.mileage < 0 || draft.mileage > 5_000_000) throw new Error('Kilometre geçersiz.');
    if (!Number.isFinite(draft.motorPower) || draft.motorPower <= 0 || draft.motorPower > 5_000) throw new Error('Motor gücü geçersiz.');
    if (draft.fuel !== 'Elektrik' && (!Number.isFinite(draft.engineVolume) || draft.engineVolume <= 0 || draft.engineVolume > 20_000)) throw new Error('Motor hacmi geçersiz.');
    if (!['Benzin', 'Dizel', 'Hibrit', 'Elektrik'].includes(draft.fuel)) throw new Error('Yakıt türü geçersiz.');
    if (!['Otomatik', 'Manuel'].includes(draft.transmission)) throw new Error('Vites türü geçersiz.');
    assertAmount(draft.marketValue, 'Piyasa değeri');
    assertAmount(draft.salePrice, 'Satış fiyatı');
    if (draft.condition) {
      assertPercent(draft.condition.enginePercent, 'Motor kondisyonu');
      assertPercent(draft.condition.transmissionPercent, 'Şanzıman kondisyonu');
      assertPercent(draft.condition.bodyPercent, 'Gövde kondisyonu');
      assertPercent(draft.condition.overallPercent, 'Genel kondisyon');
      if (!Number.isFinite(draft.condition.damageRecord) || draft.condition.damageRecord < 0) throw new Error('Hasar kaydı geçersiz.');
      if (draft.condition.paintedParts.length > 20 || draft.condition.replacedParts.length > 20) throw new Error('Parça listesi çok uzun.');
    }

    const rarity = draft.rarity;
    const specialName: string | undefined = draft.specialName?.trim() || undefined;
    if ((rarity === 'rare' || rarity === 'unique') && !specialName) throw new Error('Nadir ve tekil araçlarda özel isim zorunludur.');
    if (specialName && specialName.length > 40) throw new Error('Özel araç adı en fazla 40 karakter olabilir.');
    if (rarity === 'rare' && (!Number.isInteger(draft.editionSize) || (draft.editionSize ?? 0) < 2 || (draft.editionSize ?? 0) > 999)) throw new Error('Limitli üretim adedi 2–999 arasında olmalıdır.');

    const allVehicles = await ctx.db.query('vehicles').collect();
    const collectionKey = rarity === 'rare' || rarity === 'unique' ? makeCollectionKey(brand, model, specialName ?? '') : undefined;
    if (rarity === 'unique' && allVehicles.some((vh) => vh.collectionKey === collectionKey)) throw new Error('Bu tekil koleksiyon aracı daha önce üretildi.');

    const editionSize = rarity === 'unique' ? 1 : rarity === 'rare' ? Math.min(999, Math.max(2, Number(draft.editionSize) || 25)) : undefined;
    const collectionVehicles = collectionKey ? allVehicles.filter((vh) => vh.collectionKey === collectionKey) : [];
    if (rarity === 'rare' && collectionVehicles.some((vh) => vh.editionSize !== editionSize)) throw new Error('Bu koleksiyonun limitli üretim adedi değiştirilemez.');
    const used = new Set(collectionVehicles.map((vh) => vh.editionNumber).filter((n): n is number => Boolean(n)));
    const editionNumber = editionSize ? Array.from({ length: editionSize }, (_, i) => i + 1).find((n) => !used.has(n)) : undefined;
    if (editionSize && !editionNumber) throw new Error('Bu limitli koleksiyondaki tüm araçlar üretilmiş.');

    const vehicleId = await makeVehicleId(ctx);
    const now = Date.now();
    const category = draft.fuel === 'Elektrik' ? 'electric' : draft.bodyType === 'SUV' || draft.bodyType === 'Pickup' ? 'suv' : 'automobile';
    const categoryLabel = draft.fuel === 'Elektrik' ? 'Elektrikli Araçlar' : draft.bodyType === 'SUV' || draft.bodyType === 'Pickup' ? 'Arazi, SUV & Pickup' : 'Otomobil';

    await ctx.db.insert('vehicles', {
      gameId: vehicleId,
      brand,
      model,
      trim,
      year: Number(draft.year),
      mileage: Number(draft.mileage),
      color: draft.color,
      colorName: draft.colorName ?? '',
      fuel: draft.fuel,
      transmission: draft.transmission,
      marketValue: Number(draft.marketValue),
      lastSalePrice: Number(draft.salePrice),
      rarity,
      specialName,
      collectionKey,
      editionNumber,
      editionSize,
      serialNumber: editionNumber ? (rarity === 'unique' ? '#001' : `#${String(editionNumber).padStart(3, '0')}/${String(editionSize).padStart(3, '0')}`) : undefined,
      category,
      categoryLabel,
      bodyType: draft.bodyType,
      model3d: draft.model3d?.trim() || undefined,
      usageLabel: `${Number(draft.mileage).toLocaleString('tr-TR')} km`,
      specifications: [
        { group: 'Motor ve Performans', label: 'Motor gücü', value: `${draft.motorPower} hp` },
        { group: 'Motor ve Performans', label: 'Motor hacmi', value: draft.fuel === 'Elektrik' ? 'Elektrikli motor' : `${draft.engineVolume} cc` },
        { group: 'Motor ve Performans', label: 'Çekiş', value: draft.traction },
      ],
      ownerType: SYSTEM.type,
      ownerId: SYSTEM.id,
      ownerName: SYSTEM.name,
      ownershipHistory: [{ id: `own-${vehicleId}`, ownerType: SYSTEM.type, ownerId: SYSTEM.id, ownerName: SYSTEM.name, acquiredAt: now, acquiredPrice: Number(draft.salePrice) }],
      createdAt: now,
    });

    // Gerçek durum kaydı ekspertiz ve ilan beyanı için her araçta bulunur.
    // Admin özel bir durum vermediyse araç kimliği ve kilometreden tutarlı üretilir.
    const condition = draft.condition ?? synthesizeCondition({ gameId: vehicleId, rarity, mileage: Number(draft.mileage) });
    await ctx.db.insert('vehicleConditions', {
      vehicleGameId: vehicleId,
      enginePercent: condition.enginePercent,
      transmissionPercent: condition.transmissionPercent,
      bodyPercent: condition.bodyPercent,
      paintedParts: condition.paintedParts,
      replacedParts: condition.replacedParts,
      damageRecord: condition.damageRecord,
      airbagStatus: condition.airbagStatus,
      mileageVerified: condition.mileageVerified,
      overallPercent: condition.overallPercent,
    });

    let listingId: string | undefined;
    if (draft.publishAsListing) {
      listingId = `system-${vehicleId.toLocaleLowerCase('tr-TR')}`;
      await ctx.db.insert('listings', {
        gameId: listingId,
        vehicleGameId: vehicleId,
        brand,
        model,
        trim,
        year: Number(draft.year),
        mileage: Number(draft.mileage),
        price: Number(draft.salePrice),
        location: 'Sistem Pazarı',
        sellerType: SYSTEM.type,
        sellerId: SYSTEM.id,
        sellerName: SYSTEM.name,
        sellerRating: 5,
        status: 'active',
        featured: rarity !== 'standard',
        fuel: draft.fuel,
        transmission: draft.transmission,
        color: draft.color,
        category,
        categoryLabel,
        bodyType: draft.bodyType,
        model3d: draft.model3d?.trim() || undefined,
        mediaStorageIds: draft.mediaStorageIds && draft.mediaStorageIds.length > 0 ? draft.mediaStorageIds : undefined,
        mediaCount: draft.mediaStorageIds?.length || undefined,
        usageLabel: `${Number(draft.mileage).toLocaleString('tr-TR')} km`,
        rarity,
        specialName,
        postedAtLabel: 'Şimdi',
        publishedAt: now,
      });
    }

    let auctionId: string | undefined;
    if (draft.auction) {
      if (rarity === 'standard') throw new Error('Yalnızca özel veya nadir araçlar açık artırmaya çıkarılabilir.');
      if (draft.publishAsListing) throw new Error('Araç aynı anda ilan ve açık artırma olamaz.');
      const startsAt = Date.parse(draft.auction.startsAt);
      const endsAt = Date.parse(draft.auction.endsAt);
      if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt) throw new Error('Açık artırma zamanları geçersiz.');
      assertAmount(draft.auction.startingPrice, 'Başlangıç fiyatı');
      assertAmount(draft.auction.minimumIncrement, 'Minimum artış');
      auctionId = `auction-${vehicleId}`;
      await ctx.db.insert('auctions', {
        gameId: auctionId,
        vehicleGameId: vehicleId,
        sellerType: SYSTEM.type,
        sellerId: SYSTEM.id,
        sellerName: SYSTEM.name,
        startingPrice: Number(draft.auction.startingPrice),
        minimumIncrement: Number(draft.auction.minimumIncrement),
        startsAt,
        endsAt,
        status: now >= startsAt ? 'active' : 'scheduled',
        bids: [],
      });
    }

    return { vehicleId, listingId, auctionId };
  },
});

// Admin moderasyon: herhangi bir satış ilanını kaldırır.
export const forceRemoveListing = mutation({
  args: { gameId: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (player.role !== 'admin') throw new Error('Yalnızca admin ilan kaldırabilir.');
    const l = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', args.gameId)).unique();
    if (l && l.status === 'active') {
      await ctx.db.patch(l._id, { status: 'closed' });
      await rejectActiveOffers(ctx, l.gameId);
    }
    // ilgili açık şikâyetleri kapat
    const reports = await ctx.db.query('reports').withIndex('by_listing', (q) => q.eq('listingGameId', args.gameId)).collect();
    for (const r of reports) if (r.status === 'open') await ctx.db.patch(r._id, { status: 'reviewed' });
  },
});

// Tüm SİSTEM ilanlarını (sellerType='system') kalıcı siler ve bu ilanlara bağlı
// piyasa kayıtlarını (teklif, favori, fiyat alarmı, istatistik, şikâyet, mesaj)
// temizler. Araçlar ve oyuncu ilanları korunur. Admin panelinden "sistem ilanlarını
// sıfırla" düğmesiyle çağrılır (yalnızca admin). Katalogu yeniden üretmeden önce kullanılır.
export const purgeSystemListings = mutation({
  args: {},
  handler: async (ctx) => {
    const admin = await requirePlayer(ctx);
    if (admin.role !== 'admin') throw new Error('Yalnızca admin sistem ilanlarını silebilir.');
    const listings = await ctx.db
      .query('listings')
      .withIndex('by_status', (q) => q.eq('status', 'active'))
      .collect();
    // status filtresi olmayan kapalı sistem ilanlarını da al.
    const closed = await ctx.db
      .query('listings')
      .withIndex('by_status', (q) => q.eq('status', 'closed'))
      .collect();
    const systemListings = [...listings, ...closed].filter((l) => l.sellerType === 'system');

    const counts = { listings: 0, offers: 0, favorites: 0, priceAlerts: 0, listingStats: 0, reports: 0, messageThreads: 0 };

    for (const listing of systemListings) {
      const gameId = listing.gameId;

      const offers = await ctx.db.query('offers').withIndex('by_listing', (q) => q.eq('listingGameId', gameId)).collect();
      for (const o of offers) { await ctx.db.delete(o._id); counts.offers += 1; }

      const favorites = await ctx.db.query('favorites').withIndex('by_listing', (q) => q.eq('listingGameId', gameId)).collect();
      for (const f of favorites) { await ctx.db.delete(f._id); counts.favorites += 1; }

      const alerts = await ctx.db.query('priceAlerts').withIndex('by_listing', (q) => q.eq('listingGameId', gameId)).collect();
      for (const a of alerts) { await ctx.db.delete(a._id); counts.priceAlerts += 1; }

      const stats = await ctx.db.query('listingStats').withIndex('by_listing', (q) => q.eq('listingGameId', gameId)).collect();
      for (const s of stats) { await ctx.db.delete(s._id); counts.listingStats += 1; }

      const reports = await ctx.db.query('reports').withIndex('by_listing', (q) => q.eq('listingGameId', gameId)).collect();
      for (const r of reports) { await ctx.db.delete(r._id); counts.reports += 1; }

      const threads = await ctx.db.query('messageThreads').withIndex('by_listing', (q) => q.eq('listingGameId', gameId)).collect();
      for (const t of threads) { await ctx.db.delete(t._id); counts.messageThreads += 1; }

      await ctx.db.delete(listing._id);
      counts.listings += 1;
    }

    return counts;
  },
});

// --- Rastgele ilan üreteci (admin) -------------------------------------------

const CITIES = ['İstanbul, Kadıköy', 'İstanbul, Beşiktaş', 'Ankara, Çankaya', 'İzmir, Bornova', 'İzmir, Karşıyaka', 'Bursa, Nilüfer', 'Antalya, Muratpaşa', 'Kocaeli, Gebze', 'Muğla, Bodrum', 'Adana, Seyhan'];
const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
const rnd = (min: number, max: number, step = 1) => Math.round((min + Math.random() * (max - min)) / step) * step;

// Gerçek-temelli katalogla uyumlu markalar; modeller data/catalog.ts ile eşleşir
const COLORS = [{ v: 'graphite', n: 'Grafit Gri' }, { v: 'blue', n: 'Lacivert' }, { v: 'red', n: 'Kırmızı' }, { v: 'white', n: 'Beyaz' }, { v: 'green', n: 'Yeşil' }];


// Bir katalog modelinden tek bir sistem aracı + gizli durum + aktif ilan üretir.
// Km, fiyat, renk ve (deterministik) gizli durum rastgeleleşir; durumdan türetilen
// GÖRÜNÜR hasar beyanı (boyalı/değişen parça, hasar kaydı, airbag) ilana iliştirilir.
async function createSystemListingFromModel(ctx: any, m: Doc<'vehicleCatalog'>, now: number) {
  const color = pick(COLORS);
  const year = rnd(2016, 2025);
  const mileage = rnd(5000, 180000, 1000);
  const price = rnd(Math.round(m.baseMarketValue * 0.85), Math.round(m.baseMarketValue * 1.1), 5000);
  const trim = pick(['Prime', 'Elite', 'Sport', 'Comfort']);
  const vehicleId = await makeVehicleId(ctx);
  const categoryLabel = m.category === 'electric' ? 'Elektrikli Araçlar' : m.category === 'suv' ? 'Arazi, SUV & Pickup' : 'Otomobil';
  const photos = m.photos ?? [];
  const condition = synthesizeCondition({ gameId: vehicleId, rarity: 'standard', mileage });

  // Görünür hasar/boya beyanını gizli durumdan türet (ekspertiz beklemeden ilanda görünsün).
  const bodyParts: Record<string, string> = {};
  for (const part of BODY_PARTS) bodyParts[part] = 'original';
  for (const part of condition.paintedParts) if (part in bodyParts) bodyParts[part] = 'painted';
  for (const part of condition.replacedParts) if (part in bodyParts) bodyParts[part] = 'replaced';
  const sellerDeclaration = {
    bodyParts,
    damageRecordClaim: condition.damageRecord,
    airbagClaim: condition.airbagStatus,
    description: '',
  };

  await ctx.db.insert('vehicles', { gameId: vehicleId, brand: m.brand, model: m.model, trim, year, mileage, color: color.v, colorName: color.n, fuel: m.defaultFuel, transmission: m.defaultTransmission, marketValue: price, lastSalePrice: price, rarity: 'standard', category: m.category, categoryLabel, bodyType: m.bodyType, model3d: m.model3d, usageLabel: `${mileage.toLocaleString('tr-TR')} km`, specifications: [{ group: 'Motor ve Performans', label: 'Motor gücü', value: `${rnd(90, 320, 5)} hp` }], ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı', ownershipHistory: [{ id: `own-${vehicleId}`, ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı', acquiredAt: now, acquiredPrice: price }], createdAt: now });
  await ctx.db.insert('vehicleConditions', { vehicleGameId: vehicleId, ...condition });
  await ctx.db.insert('listings', { gameId: `system-${vehicleId.toLowerCase()}`, vehicleGameId: vehicleId, brand: m.brand, model: m.model, trim, year, mileage, price, location: pick(CITIES), sellerType: 'system', sellerId: 'system-market', sellerName: 'Sistem Pazarı', sellerRating: 5, status: 'active', featured: false, fuel: m.defaultFuel, transmission: m.defaultTransmission, color: color.v, category: m.category, categoryLabel, bodyType: m.bodyType, model3d: m.model3d, mediaStorageIds: photos.length ? photos : undefined, mediaCount: photos.length || undefined, sellerDeclaration, usageLabel: `${mileage.toLocaleString('tr-TR')} km`, postedAtLabel: 'Şimdi', publishedAt: now });
}

// Azami tek seferde üretilecek toplam ilan (sunucu koruması).
const MAX_GENERATE = 200;

export const generateRandom = mutation({
  args: {
    kind: v.literal('vehicle-sale'),
    // Toplam rastgele üretim: markalar katalogdan rastgele seçilir.
    count: v.optional(v.number()),
    // Marka başına üretim: her marka için ayrı adet; o markanın modellerinden rastgele seçilir.
    perBrand: v.optional(v.array(v.object({ brand: v.string(), count: v.number() }))),
  },
  handler: async (ctx, { kind, count, perBrand }) => {
    const admin = await requirePlayer(ctx);
    if (admin.role !== 'admin') throw new Error('Yalnızca admin ilan üretebilir.');
    // Rastgele üretim ADMIN KATALOĞUNU (vehicleCatalog) kullanır: panelden eklediğin
    // her marka/model burada da çıkar; 3D (model3d) ve kayıtlı fotoğraflar ilana eklenir.
    const catalog = await ctx.db.query('vehicleCatalog').collect();
    if (catalog.length === 0) throw new Error('Önce admin panelinden katalog modeli ekleyin (Marka / Model & 3D).');

    // Üretilecek model listesini kur.
    const queue: Doc<'vehicleCatalog'>[] = [];
    if (perBrand && perBrand.length > 0) {
      for (const entry of perBrand) {
        const brandModels = catalog.filter((c) => c.brand === entry.brand);
        if (brandModels.length === 0) continue;
        const n = Math.max(0, Math.min(MAX_GENERATE, Math.floor(entry.count)));
        for (let i = 0; i < n; i += 1) queue.push(pick(brandModels));
      }
    } else {
      const n = Math.max(1, Math.min(MAX_GENERATE, Math.floor(count ?? 0)));
      for (let i = 0; i < n; i += 1) queue.push(pick(catalog));
    }
    if (queue.length === 0) throw new Error('Üretilecek ilan yok. Adet girin veya markalardan en az birini seçin.');

    const now = Date.now();
    const batch = queue.slice(0, MAX_GENERATE);
    for (const m of batch) await createSystemListingFromModel(ctx, m, now);
    return { created: batch.length, kind };
  },
});
