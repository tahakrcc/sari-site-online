import { v } from 'convex/values';
import { mutation } from './_generated/server';
import { requirePlayer } from './lib/players';

const SYSTEM = { type: 'system' as const, id: 'system-market', name: 'Sistem Pazarı' };

// Admin, istemcideki statik katalog verisini bir kez sunucuya yükler.
// Tüm seed araçları/ilanları sistem mülkiyetinde başlar; gerçek oyuncular satın alır.
export const importMarket = mutation({
  args: { vehicles: v.array(v.any()), listings: v.array(v.any()), conditions: v.optional(v.any()) },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (player.role !== 'admin') throw new Error('Yalnızca admin seed yükleyebilir.');
    const now = Date.now();
    let insertedVehicles = 0;
    let updatedVehicles = 0;
    let insertedListings = 0;
    let updatedListings = 0;
    let insertedConditions = 0;

    // Araçlar — mevcut ve SİSTEM sahipliyse yerinde güncelle (marka değişimi yansısın);
    // oyuncuya satılmış araçlara dokunma; yoksa ekle.
    for (const v0 of args.vehicles) {
      const gameId: string = v0.id;
      if (!gameId) continue;
      const vehicleFields = {
        brand: v0.brand,
        model: v0.model,
        trim: v0.trim,
        year: v0.year,
        mileage: v0.mileage,
        color: v0.color,
        colorName: v0.colorName ?? '',
        fuel: v0.fuel,
        transmission: v0.transmission,
        marketValue: v0.marketValue ?? v0.lastSalePrice ?? 0,
        lastSalePrice: v0.lastSalePrice ?? 0,
        rarity: v0.rarity ?? 'standard',
        serialNumber: v0.serialNumber,
        specialName: v0.specialName,
        collectionKey: v0.collectionKey,
        editionNumber: v0.editionNumber,
        editionSize: v0.editionSize,
        category: v0.category,
        categoryLabel: v0.categoryLabel,
        bodyType: v0.bodyType,
        usageLabel: v0.usageLabel,
        description: v0.description,
        mediaCount: v0.mediaCount,
        exchange: v0.exchange,
        specifications: v0.specifications,
      };
      const existing = await ctx.db
        .query('vehicles')
        .withIndex('by_gameId', (q) => q.eq('gameId', gameId))
        .unique();
      if (existing) {
        if (existing.ownerType === 'system') {
          await ctx.db.patch(existing._id, vehicleFields);
          updatedVehicles += 1;
        }
        continue;
      }
      await ctx.db.insert('vehicles', {
        gameId,
        ...vehicleFields,
        ownerType: SYSTEM.type,
        ownerId: SYSTEM.id,
        ownerName: SYSTEM.name,
        ownershipHistory: [
          { id: `own-${gameId}`, ownerType: SYSTEM.type, ownerId: SYSTEM.id, ownerName: SYSTEM.name, acquiredAt: now, acquiredPrice: v0.lastSalePrice ?? 0 },
        ],
        createdAt: now,
      });
      insertedVehicles += 1;
    }

    // İlanlar — sistem ilanını aracına göre bul (ilan slug'ı değişmiş olabilir) ve
    // yerinde güncelle; yoksa ve araç hâlâ sistemdeyse ekle.
    for (const l0 of args.listings) {
      const gameId: string = l0.id;
      if (!gameId) continue;
      const listingFields = {
        brand: l0.brand,
        model: l0.model,
        trim: l0.trim,
        year: l0.year,
        mileage: l0.mileage,
        price: l0.price,
        location: l0.location ?? 'Sistem Pazarı',
        sellerRating: l0.sellerRating ?? 5,
        featured: Boolean(l0.featured),
        fuel: l0.fuel,
        transmission: l0.transmission,
        color: l0.color,
        category: l0.category,
        categoryLabel: l0.categoryLabel,
        bodyType: l0.bodyType,
        usageLabel: l0.usageLabel,
        description: l0.description,
        rarity: l0.rarity,
        specialName: l0.specialName,
        serialNumber: l0.serialNumber,
        mediaCount: l0.mediaCount,
        exchange: l0.exchange,
        specifications: l0.specifications,
      };
      const forVehicle = await ctx.db
        .query('listings')
        .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', l0.vehicleId))
        .collect();
      const existingSystem = forVehicle.find((x) => x.sellerId === SYSTEM.id && x.status === 'active');
      if (existingSystem) {
        // Marka/model değiştiyse eski (yanlış markalı) fotoğrafları temizle ki
        // yeniden çekilsin.
        const brandChanged = existingSystem.brand !== l0.brand || existingSystem.model !== l0.model;
        await ctx.db.patch(existingSystem._id, brandChanged ? { ...listingFields, mediaStorageIds: undefined } : listingFields);
        updatedListings += 1;
        continue;
      }
      // Aynı slug'la zaten varsa (kopya olmasın) atla.
      const byId = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', gameId)).unique();
      if (byId) continue;
      // Araç oyuncuya satılmışsa sistem ilanı açma.
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', l0.vehicleId)).unique();
      if (vehicle && vehicle.ownerType !== SYSTEM.type) continue;
      await ctx.db.insert('listings', {
        gameId,
        vehicleGameId: l0.vehicleId,
        ...listingFields,
        sellerType: SYSTEM.type,
        sellerId: SYSTEM.id,
        sellerName: SYSTEM.name,
        status: 'active',
        postedAtLabel: l0.postedAt ?? 'Şimdi',
        publishedAt: now,
      });
      insertedListings += 1;
    }

    // Araç gizli durumları (ekspertiz için) — { [vehicleGameId]: condition }
    const conditions = (args.conditions ?? {}) as Record<string, any>;
    for (const [vehicleGameId, condition] of Object.entries(conditions)) {
      if (!condition) continue;
      const existing = await ctx.db
        .query('vehicleConditions')
        .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicleGameId))
        .unique();
      if (existing) continue;
      await ctx.db.insert('vehicleConditions', {
        vehicleGameId,
        enginePercent: condition.enginePercent ?? 80,
        transmissionPercent: condition.transmissionPercent ?? 80,
        bodyPercent: condition.bodyPercent ?? 80,
        paintedParts: condition.paintedParts ?? [],
        replacedParts: condition.replacedParts ?? [],
        damageRecord: condition.damageRecord ?? 0,
        airbagStatus: condition.airbagStatus ?? 'original',
        mileageVerified: condition.mileageVerified ?? true,
        overallPercent: condition.overallPercent ?? 80,
      });
      insertedConditions += 1;
    }

    return { insertedVehicles, updatedVehicles, insertedListings, updatedListings, insertedConditions };
  },
});
