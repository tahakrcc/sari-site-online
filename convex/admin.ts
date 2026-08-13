import { v } from 'convex/values';
import { mutation } from './_generated/server';
import { requirePlayer } from './lib/players';
import { assertAmount } from './lib/validate';
import { rejectActiveOffers, rejectPendingRentalBookings } from './lib/listingLifecycle';

const SYSTEM = { type: 'system' as const, id: 'system-market', name: 'Sistem Pazarı' };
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

    // gerçek durum kaydı (ekspertiz için)
    if (draft.condition) {
      await ctx.db.insert('vehicleConditions', {
        vehicleGameId: vehicleId,
        enginePercent: draft.condition.enginePercent ?? 80,
        transmissionPercent: draft.condition.transmissionPercent ?? 80,
        bodyPercent: draft.condition.bodyPercent ?? 80,
        paintedParts: draft.condition.paintedParts ?? [],
        replacedParts: draft.condition.replacedParts ?? [],
        damageRecord: draft.condition.damageRecord ?? 0,
        airbagStatus: draft.condition.airbagStatus ?? 'original',
        mileageVerified: draft.condition.mileageVerified ?? true,
        overallPercent: draft.condition.overallPercent ?? 80,
      });
    }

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

// Admin moderasyon: herhangi bir satış veya kiralama ilanını kaldırır.
export const forceRemoveListing = mutation({
  args: { gameId: v.string(), kind: v.union(v.literal('vehicle'), v.literal('classified')) },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (player.role !== 'admin') throw new Error('Yalnızca admin ilan kaldırabilir.');
    if (args.kind === 'vehicle') {
      const l = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', args.gameId)).unique();
      if (l && l.status === 'active') {
        await ctx.db.patch(l._id, { status: 'closed' });
        await rejectActiveOffers(ctx, l.gameId);
      }
    } else {
      const l = await ctx.db.query('classifiedListings').withIndex('by_gameId', (q) => q.eq('gameId', args.gameId)).unique();
      if (l && l.status === 'active') {
        await ctx.db.patch(l._id, { status: 'closed' });
        await rejectPendingRentalBookings(ctx, l.gameId);
      }
    }
    // ilgili açık şikâyetleri kapat
    const reports = await ctx.db.query('reports').withIndex('by_listing', (q) => q.eq('listingGameId', args.gameId)).collect();
    for (const r of reports) if (r.status === 'open') await ctx.db.patch(r._id, { status: 'reviewed' });
  },
});

// --- Rastgele ilan üreteci (admin) -------------------------------------------
import { levelFromXp, levelTitleFor, unlockedFramesForLevel } from './lib/leveling';

const CITIES = ['İstanbul, Kadıköy', 'İstanbul, Beşiktaş', 'Ankara, Çankaya', 'İzmir, Bornova', 'İzmir, Karşıyaka', 'Bursa, Nilüfer', 'Antalya, Muratpaşa', 'Kocaeli, Gebze', 'Muğla, Bodrum', 'Adana, Seyhan'];
const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
const rnd = (min: number, max: number, step = 1) => Math.round((min + Math.random() * (max - min)) / step) * step;

const CARS = [
  { brand: 'Auron', models: ['A5', 'A3', 'S7'], body: 'Sedan', fuel: 'Benzin' },
  { brand: 'Nord', models: ['XR', 'SR', 'GT'], body: 'SUV', fuel: 'Hibrit' },
  { brand: 'Velora', models: ['S7', 'V3'], body: 'Sedan', fuel: 'Dizel' },
  { brand: 'Rivon', models: ['R3', 'R5'], body: 'Hatchback', fuel: 'Benzin' },
  { brand: 'Eon', models: ['E6', 'E8'], body: 'SUV', fuel: 'Elektrik' },
];
const COLORS = [{ v: 'graphite', n: 'Grafit Gri' }, { v: 'blue', n: 'Lacivert' }, { v: 'red', n: 'Kırmızı' }, { v: 'white', n: 'Beyaz' }, { v: 'green', n: 'Yeşil' }];


const RENT_CARS = [{ brand: 'Auron', model: 'A5', cat: 'sedan' }, { brand: 'Nord', model: 'XR', cat: 'suv' }, { brand: 'Rivon', model: 'R3', cat: 'sedan' }];

const attrsToArray = (obj: Record<string, string>) => Object.entries(obj).map(([label, value]) => ({ label, value }));

export const generateRandom = mutation({
  args: { kind: v.union(v.literal('vehicle-sale'), v.literal('vehicle-rent')), count: v.number() },
  handler: async (ctx, { kind, count }) => {
    const admin = await requirePlayer(ctx);
    if (admin.role !== 'admin') throw new Error('Yalnızca admin ilan üretebilir.');
    const n = Math.max(1, Math.min(20, Math.floor(count)));
    const now = Date.now();
    let created = 0;

    for (let i = 0; i < n; i += 1) {
      if (kind === 'vehicle-sale') {
        const car = pick(CARS); const color = pick(COLORS); const model = pick(car.models);
        const year = rnd(2016, 2025); const mileage = rnd(5000, 180000, 1000); const price = rnd(700000, 4500000, 5000);
        const vehicleId = await makeVehicleId(ctx);
        const category = car.fuel === 'Elektrik' ? 'electric' : car.body === 'SUV' ? 'suv' : 'automobile';
        await ctx.db.insert('vehicles', { gameId: vehicleId, brand: car.brand, model, trim: pick(['Prime', 'Elite', 'Sport', 'Comfort']), year, mileage, color: color.v, colorName: color.n, fuel: car.fuel, transmission: pick(['Otomatik', 'Manuel']), marketValue: price, lastSalePrice: price, rarity: 'standard', category, categoryLabel: category === 'electric' ? 'Elektrikli Araçlar' : category === 'suv' ? 'Arazi, SUV & Pickup' : 'Otomobil', bodyType: car.body, usageLabel: `${mileage.toLocaleString('tr-TR')} km`, specifications: [{ group: 'Motor ve Performans', label: 'Motor gücü', value: `${rnd(90, 320, 5)} hp` }], ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı', ownershipHistory: [{ id: `own-${vehicleId}`, ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı', acquiredAt: now, acquiredPrice: price }], createdAt: now });
        await ctx.db.insert('listings', { gameId: `system-${vehicleId.toLowerCase()}`, vehicleGameId: vehicleId, brand: car.brand, model, trim: 'Prime', year, mileage, price, location: pick(CITIES), sellerType: 'system', sellerId: 'system-market', sellerName: 'Sistem Pazarı', sellerRating: 5, status: 'active', featured: false, fuel: car.fuel, transmission: 'Otomatik', color: color.v, category, categoryLabel: 'Otomobil', bodyType: car.body, usageLabel: `${mileage.toLocaleString('tr-TR')} km`, postedAtLabel: 'Şimdi', publishedAt: now });
        created += 1;
        continue;
      }

      // Araç kiralama (classified)
      const gameId = `gen-${crypto.randomUUID()}`;
      if (kind === 'vehicle-rent') {
        const c = pick(RENT_CARS);
        await ctx.db.insert('classifiedListings', { gameId, section: 'rental', category: c.cat, title: `${c.brand} ${c.model} Kiralık`, price: rnd(1500, 6000, 100), priceSuffix: '/ gün', location: pick(CITIES), monogram: c.model.slice(0, 2).toUpperCase(), sellerId: admin._id, sellerName: admin.displayName, sellerRating: admin.reputationRating, description: 'Günlük kiralık araç. Tam sigortalı, temiz ve havalimanı teslim seçenekli.', attributes: attrsToArray({ Marka: c.brand, Model: c.model, Yıl: String(rnd(2022, 2025)), Yakıt: pick(['Benzin', 'Dizel', 'Hibrit']), Vites: 'Otomatik', Depozito: `${rnd(5000, 15000, 500).toLocaleString('tr-TR')} ₺` }), status: 'active', featured: false, publishedAt: now });
      }
      created += 1;
    }
    return { created, kind };
  },
});
