import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { mutation } from './functions';
import { query } from './_generated/server';
import { requireAdmin, recordAdminAction } from './lib/admin';
import { tkOfferVehicle } from './lib/tkOfferSchema';

const collectionKeyFor = (brand: string, model: string, specialName: string) =>
  `${brand}-${model}-${specialName}`.toLocaleLowerCase('tr-TR').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const create = mutation({
  args: {
    vehicle: tkOfferVehicle, price: v.number(), requiredSeals: v.number(), stock: v.number(),
    published: v.boolean(), startsAt: v.optional(v.number()), endsAt: v.optional(v.number()),
  },
  returns: v.id('tkShopOffers'),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const { vehicle } = args;
    if (!Number.isSafeInteger(args.price) || args.price < 1 || args.price > 100_000) throw new Error('Jeton fiyatı 1–100.000 arasında olmalıdır.');
    if (!Number.isSafeInteger(args.requiredSeals) || args.requiredSeals < 0 || args.requiredSeals > 100) throw new Error('Mühür koşulu geçersiz.');
    if (!Number.isSafeInteger(args.stock) || args.stock < 1 || args.stock > 999 || (vehicle.rarity === 'unique' && args.stock !== 1)) throw new Error('Seri adedi geçersiz.');
    if (args.startsAt !== undefined && (!Number.isSafeInteger(args.startsAt) || args.startsAt < 0)) throw new Error('Başlangıç tarihi geçersiz.');
    if (args.endsAt !== undefined && (!Number.isSafeInteger(args.endsAt) || args.endsAt < 0 || args.endsAt <= (args.startsAt ?? Date.now()))) throw new Error('Bitiş tarihi başlangıçtan sonra olmalıdır.');
    for (const [label, value] of Object.entries({ Marka: vehicle.brand, Model: vehicle.model, Paket: vehicle.trim, 'Özel isim': vehicle.specialName, Renk: vehicle.color, Yakıt: vehicle.fuel, Vites: vehicle.transmission, Kasa: vehicle.bodyType, Çekiş: vehicle.traction })) {
      if (!value.trim() || value.length > 80) throw new Error(`${label} boş veya çok uzun.`);
    }
    if (!Number.isInteger(vehicle.year) || vehicle.year < 1950 || vehicle.year > new Date().getFullYear() + 2 ||
      !Number.isFinite(vehicle.mileage) || vehicle.mileage < 0 || vehicle.mileage > 5_000_000 ||
      !Number.isFinite(vehicle.marketValue) || vehicle.marketValue <= 0 ||
      !Number.isFinite(vehicle.motorPower) || vehicle.motorPower <= 0 || vehicle.motorPower > 5_000 ||
      !Number.isFinite(vehicle.engineVolume) || vehicle.engineVolume < 0 || vehicle.engineVolume > 20_000) throw new Error('Araç özelliklerinden biri geçersiz.');
    if (!['Benzin', 'Dizel', 'Hibrit', 'Elektrik'].includes(vehicle.fuel) || !['Otomatik', 'Manuel'].includes(vehicle.transmission)) throw new Error('Yakıt veya vites geçersiz.');
    const condition = vehicle.condition;
    if ([condition.enginePercent, condition.transmissionPercent, condition.bodyPercent, condition.overallPercent]
      .some(n => !Number.isFinite(n) || n < 0 || n > 100) || !Number.isFinite(condition.damageRecord) || condition.damageRecord < 0 ||
      condition.paintedParts.length > 20 || condition.replacedParts.length > 20) throw new Error('Kondisyon geçersiz.');
    const catalogs = await ctx.db.query('vehicleCatalog').withIndex('by_model3d', q => q.eq('model3d', vehicle.model3d)).take(20);
    const catalog = catalogs.find(c => c.brand === vehicle.brand && c.model === vehicle.model && c.photos?.includes(vehicle.photoStorageId));
    if (!catalog) {
      throw new Error('Fotoğraf seçilen katalog modeline ait değil.');
    }
    if (vehicle.category !== catalog.category) throw new Error('Araç kategorisi katalog modeliyle eşleşmiyor.');
    const collectionKey = collectionKeyFor(vehicle.brand, vehicle.model, vehicle.specialName);
    if (!collectionKey) throw new Error('Koleksiyon adı geçersiz.');
    if (await ctx.db.query('tkShopOffers').withIndex('by_collectionKey', q => q.eq('collectionKey', collectionKey)).first()) throw new Error('Bu koleksiyon serisi zaten tanımlı.');
    if (await ctx.db.query('vehicles').withIndex('by_collectionKey', q => q.eq('collectionKey', collectionKey)).first()) throw new Error('Bu koleksiyondan daha önce fiziksel araç üretilmiş. Yeni bir özel isim seç.');
    const now = Date.now();
    const id = await ctx.db.insert('tkShopOffers', {
      ...args,
      vehicle: { ...vehicle, category: catalog.category },
      collectionKey,
      sold: 0,
      createdAt: now,
      updatedAt: now,
    });
    await recordAdminAction(ctx, admin, { action: 'create_tk_offer', detail: `${collectionKey}; stock=${args.stock}; price=${args.price}` });
    return id;
  },
});

export const createCollectible = mutation({
  args: {
    catalogId: v.id('vehicleCatalog'), price: v.number(), requiredSeals: v.number(),
    stock: v.number(), published: v.boolean(),
  },
  returns: v.id('tkShopOffers'),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    if (!Number.isSafeInteger(args.price) || args.price < 1 || args.price > 100_000) throw new Error('Jeton fiyatı 1–100.000 arasında olmalıdır.');
    if (!Number.isSafeInteger(args.requiredSeals) || args.requiredSeals < 0 || args.requiredSeals > 100) throw new Error('Mühür koşulu geçersiz.');
    if (!Number.isSafeInteger(args.stock) || args.stock < 1 || args.stock > 99_999) throw new Error('Seri adedi 1–99.999 arasında olmalıdır.');
    const catalog = await ctx.db.get(args.catalogId);
    if (!catalog) throw new Error('Katalog modeli bulunamadı.');
    const photoStorageId = catalog.photos?.[0];
    if (!photoStorageId) throw new Error('Koleksiyonluk modelin katalog fotoğrafı olmalıdır.');
    const collectionKey = collectionKeyFor(catalog.brand, catalog.model, 'tk-collection');
    if (await ctx.db.query('tkShopOffers').withIndex('by_collectionKey', q => q.eq('collectionKey', collectionKey)).first()) {
      throw new Error('Bu modelin koleksiyon serisi zaten oluşturulmuş.');
    }
    if (await ctx.db.query('vehicles').withIndex('by_collectionKey', q => q.eq('collectionKey', collectionKey)).first()) {
      throw new Error('Bu modelin koleksiyon serisinden daha önce araç verilmiş.');
    }
    const now = Date.now();
    const offerId = await ctx.db.insert('tkShopOffers', {
      vehicle: {
        brand: catalog.brand, model: catalog.model, trim: 'Koleksiyonluk',
        year: new Date(now).getFullYear(), mileage: 0, category: catalog.category,
        color: 'graphite', colorName: 'Koleksiyon', fuel: catalog.defaultFuel,
        transmission: catalog.defaultTransmission, bodyType: catalog.bodyType,
        model3d: catalog.model3d, photoStorageId, motorPower: 1, engineVolume: 0,
        traction: 'Koleksiyon', marketValue: 0,
        rarity: args.stock === 1 ? 'unique' : 'rare', specialName: '',
        condition: { enginePercent: 100, transmissionPercent: 100, bodyPercent: 100,
          overallPercent: 100, paintedParts: [], replacedParts: [], damageRecord: 0,
          airbagStatus: 'original', mileageVerified: false },
      },
      collectionKey, collectibleOnly: true, price: args.price,
      requiredSeals: args.requiredSeals, stock: args.stock, sold: 0,
      published: args.published, createdAt: now, updatedAt: now,
    });
    await recordAdminAction(ctx, admin, { action: 'create_tk_collectible', detail: `${catalog.brand} ${catalog.model}; stock=${args.stock}; price=${args.price}` });
    return offerId;
  },
});

const adminOfferValidator = v.object({ id: v.id('tkShopOffers'), name: v.string(), price: v.number(),
    requiredSeals: v.number(), stock: v.number(), sold: v.number(), published: v.boolean(),
    startsAt: v.optional(v.number()), endsAt: v.optional(v.number()) });

export const adminListPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(adminOfferValidator),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const result = await ctx.db.query('tkShopOffers').order('desc').paginate(args.paginationOpts);
    return { ...result, page: result.page.map(row => ({ id: row._id, name: `${row.vehicle.brand} ${row.vehicle.model} ${row.vehicle.specialName}`,
      price: row.price, requiredSeals: row.requiredSeals, stock: row.stock, sold: row.sold,
      published: row.published, startsAt: row.startsAt, endsAt: row.endsAt })) };
  },
});

export const setPublished = mutation({
  args: { offerId: v.id('tkShopOffers'), published: v.boolean() }, returns: v.null(),
  handler: async (ctx, { offerId, published }) => {
    const admin = await requireAdmin(ctx);
    const row = await ctx.db.get(offerId);
    if (!row) throw new Error('Seri bulunamadı.');
    if (published && row.sold >= row.stock) throw new Error('Seri tükendi.');
    await ctx.db.patch(offerId, { published, updatedAt: Date.now() });
    await recordAdminAction(ctx, admin, { action: 'set_tk_offer_published', detail: `${offerId}; published=${published}` });
    return null;
  },
});
