import { v } from 'convex/values';
import { internalMutation } from '../_generated/server';
import { incrementMarketCount } from '../lib/aggregations';
import { insertVehicleWithMetrics } from '../lib/metrics';
import { buildListingSearchTokens } from '../../shared/search';

const TEST_SCRAP_VEHICLES = [
  {
    gameId: 'SSO-TEST-HURDA-01',
    listingGameId: 'LST-TEST-HURDA-01',
    brand: 'Renoo',
    model: 'Klio',
    trim: '1.0 TCe Touch',
    year: 2020,
    mileage: 128_450,
    marketValue: 1_150_000,
    price: 335_000,
    color: '#9CA3AF',
    colorName: 'Gri',
    fuel: 'Benzin',
    transmission: 'Manuel',
    bodyType: 'Hatchback',
    enginePercent: 43,
    transmissionPercent: 58,
    bodyPercent: 31,
    overallPercent: 42,
    damageRecord: 510_000,
    repairCost: 390_000,
    airbagStatus: 'deployed',
    damagedParts: ['front_bumper', 'hood', 'front_left_fender', 'front_left_door'],
    paintedParts: ['rear_left_door'],
    replacedParts: ['hood', 'front_left_fender'],
  },
  {
    gameId: 'SSO-TEST-HURDA-02',
    listingGameId: 'LST-TEST-HURDA-02',
    brand: 'Forde',
    model: 'Fokus',
    trim: '1.5 TDCi Trend',
    year: 2019,
    mileage: 164_780,
    marketValue: 1_450_000,
    price: 425_000,
    color: '#111827',
    colorName: 'Siyah',
    fuel: 'Dizel',
    transmission: 'Otomatik',
    bodyType: 'Hatchback',
    enginePercent: 49,
    transmissionPercent: 46,
    bodyPercent: 27,
    overallPercent: 39,
    damageRecord: 675_000,
    repairCost: 510_000,
    airbagStatus: 'deployed',
    damagedParts: ['front_bumper', 'hood', 'front_right_fender', 'front_right_door', 'roof'],
    paintedParts: ['rear_right_door'],
    replacedParts: ['front_bumper', 'hood', 'front_right_fender'],
  },
] as const;

export const run = internalMutation({
  args: {},
  returns: v.object({
    vehiclesCreated: v.number(),
    listingsCreated: v.number(),
    skipped: v.number(),
  }),
  handler: async (ctx) => {
    const now = Date.now();
    let vehiclesCreated = 0;
    let listingsCreated = 0;
    let skipped = 0;

    for (const item of TEST_SCRAP_VEHICLES) {
      const existingVehicle = await ctx.db
        .query('vehicles')
        .withIndex('by_gameId', (q) => q.eq('gameId', item.gameId))
        .unique();
      const existingListing = await ctx.db
        .query('listings')
        .withIndex('by_gameId', (q) => q.eq('gameId', item.listingGameId))
        .unique();

      if (existingVehicle || existingListing) {
        skipped += 1;
        continue;
      }

      const description = 'Ağır hasar kayıtlı test aracıdır. Tamir edip kullanabilir veya daha sonra parçalayabilirsiniz.';
      const usageLabel = `${item.mileage.toLocaleString('tr-TR')} km`;
      const bodyParts: Record<string, string> = {
        front_bumper: 'damaged',
        hood: 'replaced',
        front_left_fender: item.gameId.endsWith('01') ? 'replaced' : 'original',
        front_right_fender: item.gameId.endsWith('02') ? 'replaced' : 'original',
        front_left_door: item.gameId.endsWith('01') ? 'damaged' : 'original',
        front_right_door: item.gameId.endsWith('02') ? 'damaged' : 'original',
        rear_left_door: item.gameId.endsWith('01') ? 'painted' : 'original',
        rear_right_door: item.gameId.endsWith('02') ? 'painted' : 'original',
        roof: item.gameId.endsWith('02') ? 'damaged' : 'original',
      };

      await insertVehicleWithMetrics(ctx, {
        gameId: item.gameId,
        brand: item.brand,
        model: item.model,
        trim: item.trim,
        year: item.year,
        mileage: item.mileage,
        valuationReferenceMileage: item.mileage,
        valuationReferenceValue: item.marketValue,
        color: item.color,
        colorName: item.colorName,
        fuel: item.fuel,
        transmission: item.transmission,
        marketValue: item.marketValue,
        lastSalePrice: item.price,
        rarity: 'standard',
        category: 'automobile',
        categoryLabel: 'Otomobil',
        bodyType: item.bodyType,
        usageLabel,
        description,
        specifications: [
          { group: 'Durum', label: 'Hasar sınıfı', value: 'Ağır hasarlı' },
          { group: 'Durum', label: 'Genel durum', value: `%${item.overallPercent}` },
        ],
        ownerType: 'system',
        ownerId: 'system-scrap',
        ownerName: 'Hurdalık',
        ownershipHistory: [{
          id: `own-${item.gameId}`,
          ownerType: 'system',
          ownerId: 'system-scrap',
          ownerName: 'Hurdalık',
          acquiredAt: now,
          acquiredPrice: item.price,
        }],
        createdAt: now,
      });
      vehiclesCreated += 1;

      await ctx.db.insert('vehicleConditions', {
        vehicleGameId: item.gameId,
        enginePercent: item.enginePercent,
        transmissionPercent: item.transmissionPercent,
        bodyPercent: item.bodyPercent,
        paintedParts: [...item.paintedParts],
        replacedParts: [...item.replacedParts],
        damagedParts: [...item.damagedParts],
        damageClass: 'heavy',
        damageVersion: 1,
        damageSeverityByPart: Object.fromEntries(item.damagedParts.map((part) => [part, 4])),
        repairCost: item.repairCost,
        scrapOffer: Math.floor(item.price / 1.3),
        damageRecord: item.damageRecord,
        airbagStatus: item.airbagStatus,
        mileageVerified: true,
        overallPercent: item.overallPercent,
      });

      await ctx.db.insert('listings', {
        gameId: item.listingGameId,
        vehicleGameId: item.gameId,
        brand: item.brand,
        model: item.model,
        trim: item.trim,
        year: item.year,
        mileage: item.mileage,
        price: item.price,
        location: 'Sistem Hurdalığı',
        sellerType: 'system',
        sellerId: 'system-scrap',
        sellerName: 'Hurdalık',
        sellerRating: 5,
        status: 'active',
        featured: false,
        fuel: item.fuel,
        transmission: item.transmission,
        color: item.color,
        category: 'scrap',
        conditionCategory: 'automobile',
        categoryLabel: 'Hurda Araçlar',
        bodyType: item.bodyType,
        usageLabel,
        description,
        rarity: 'standard',
        specifications: [
          { group: 'Durum', label: 'Hasar sınıfı', value: 'Ağır hasarlı' },
          { group: 'Durum', label: 'Genel durum', value: `%${item.overallPercent}` },
        ],
        sellerDeclaration: {
          bodyParts,
          damageRecordClaim: item.damageRecord,
          airbagClaim: item.airbagStatus,
          description,
        },
        postedAtLabel: 'Az önce',
        publishedAt: now,
        searchTokens: buildListingSearchTokens([
          item.listingGameId,
          item.gameId,
          item.brand,
          item.model,
          item.trim,
          item.year,
          item.mileage,
          item.fuel,
          item.transmission,
          item.colorName,
          'Hurda Araçlar',
          item.bodyType,
          'Sistem Hurdalığı',
          'Hurdalık',
        ]),
      });
      await incrementMarketCount(ctx, item.brand, item.model, 1, 'scrap', 'system');
      listingsCreated += 1;

      await ctx.db.insert('vehicleEvents', {
        vehicleGameId: item.gameId,
        type: 'accident',
        title: 'Ağır Hasarlı Araç',
        description: 'Araç ağır bir kazanın ardından Sistem Hurdalığı tarafından satışa çıkarıldı.',
        damagedParts: [...item.damagedParts],
        accidentSeverity: 'heavy',
        location: 'Sistem Hurdalığı',
        createdAt: now,
      });
    }

    return { vehiclesCreated, listingsCreated, skipped };
  },
});
