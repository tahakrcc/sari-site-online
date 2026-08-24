import { v } from 'convex/values';
import { paginationOptsValidator } from 'convex/server';
import { query, mutation, QueryCtx, MutationCtx } from './_generated/server';
import { currentPlayer, requirePlayer } from './lib/players';
import { toClientVehicle, resolveVehiclePhotos } from './lib/mappers';
import { blockedPlayerIds } from './lib/blocks';
import { incrementMarketCount, setListingStatus } from "./lib/aggregations";
import { BODY_PARTS, synthesizeCondition } from './lib/inspection';
import { updateSystemStats } from './lib/systemStats';
import {
  inferLegacyPartDamage,
  inferDamageClass,
  damagedPartsForEvent,
  deterministicRepairRoll,
  repairOutcomeForSeverity,
  totalLossRepairChance,
} from './lib/vehicleDamage';
import { vehiclePartIds } from '../shared/vehicleParts';
import { MAX_SHOWCASE_VEHICLES } from '../shared/showcase';

async function currentDamageClass(
  ctx: QueryCtx | MutationCtx,
  vehicle: { gameId: string; marketValue: number },
  condition: {
    damageClass?: 'none' | 'light' | 'medium' | 'heavy' | 'total_loss';
    damagedParts?: string[];
    repairCost?: number;
  },
) {
  const latestAccident = await ctx.db
    .query('vehicleEvents')
    .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicle.gameId))
    .order('desc')
    .filter((q) => q.eq(q.field('type'), 'accident'))
    .first();
  return inferDamageClass({
    storedClass: condition.damageClass,
    latestAccidentSeverity: latestAccident?.accidentSeverity,
    damagedPartCount: condition.damagedParts?.length ?? 0,
    repairCost: condition.repairCost ?? 0,
    marketValue: vehicle.marketValue,
  });
}

// Reaktif liste sorgularında istemciye gönderilen azami araç sayısı (bkz. listings.LIST_LIMIT).
const LIST_LIMIT = 250;

// Koleksiyon ekranı: yalnızca nadir/özel/tekil araçlar (by_rarity indeksiyle).
export const collectibles = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    const blockedIds = player ? await blockedPlayerIds(ctx, player._id) : new Set<string>();
    const groups = await Promise.all(
      (['special', 'rare', 'unique'] as const).map((rarity) =>
        ctx.db.query('vehicles').withIndex('by_rarity_deletionArchiveState', (q) => q.eq('rarity', rarity).eq('deletionArchiveState', undefined)).take(LIST_LIMIT),
      ),
    );
    const visible = groups
      .flat()
      .filter((vehicle) => vehicle.ownerType === 'system' || !blockedIds.has(vehicle.ownerId));
    const photos = await resolveVehiclePhotos(ctx, visible);
    return visible.map((vehicle) => toClientVehicle(vehicle, photos.get(vehicle.model3d ?? '')));
  },
});

export const get = query({
  args: { gameId: v.string() },
  handler: async (ctx, args) => {
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.gameId))
      .first();
    if (!vehicle || vehicle.deletionArchiveState) return null;
    const player = await currentPlayer(ctx);
    if (player && vehicle.ownerType === 'player' && (await blockedPlayerIds(ctx, player._id)).has(vehicle.ownerId)) return null;
    const photos = await resolveVehiclePhotos(ctx, [vehicle]);
    return toClientVehicle(vehicle, photos.get(vehicle.model3d ?? ''));
  },
});

// Profil/galeri vitrini genel araç havuzuna bağlı değildir. En fazla üç kimliği
// doğrudan indeksle çözer ve istenen sırayı korur.
export const byGameIds = query({
  args: { gameIds: v.array(v.string()) },
  handler: async (ctx, args) => {
    const gameIds = [...new Set(args.gameIds)].slice(0, MAX_SHOWCASE_VEHICLES);
    const player = await currentPlayer(ctx);
    const blockedIds = player ? await blockedPlayerIds(ctx, player._id) : new Set<string>();
    const rows = await Promise.all(gameIds.map((gameId) => ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', gameId))
      .unique()));
    const visible = rows.filter((vehicle): vehicle is NonNullable<typeof vehicle> => Boolean(
      vehicle && !vehicle.deletionArchiveState && (vehicle.ownerType === 'system' || !blockedIds.has(vehicle.ownerId)),
    ));
    const photos = await resolveVehiclePhotos(ctx, visible);
    return visible.map((vehicle) => toClientVehicle(vehicle, photos.get(vehicle.model3d ?? '')));
  },
});

export const byGameIdsBatch = query({
  args: { gameIds: v.array(v.string()) },
  handler: async (ctx, args) => {
    const gameIds = [...new Set(args.gameIds)].slice(0, 100);
    const player = await currentPlayer(ctx);
    const blockedIds = player ? await blockedPlayerIds(ctx, player._id) : new Set<string>();
    const rows = await Promise.all(gameIds.map((gameId) => ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', gameId))
      .unique()));
    const visible = rows.filter((vehicle): vehicle is NonNullable<typeof vehicle> => Boolean(
      vehicle && !vehicle.deletionArchiveState && (vehicle.ownerType === 'system' || !blockedIds.has(vehicle.ownerId)),
    ));
    const photos = await resolveVehiclePhotos(ctx, visible);
    return visible.map((vehicle) => toClientVehicle(vehicle, photos.get(vehicle.model3d ?? '')));
  },
});

export const eventsPaged = query({
  args: { vehicleGameId: v.string(), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    return await ctx.db
      .query('vehicleEvents')
      .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', args.vehicleGameId))
      .order('desc')
      .paginate(args.paginationOpts);
  },
});

export const hideVehicleEvent = mutation({
  args: { eventId: v.id('vehicleEvents') },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const event = await ctx.db.get(args.eventId);
    if (!event) throw new Error('Olay kaydı bulunamadı.');

    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', event.vehicleGameId))
      .unique();
    if (!vehicle || vehicle.ownerType !== 'player' || vehicle.ownerId !== player._id) {
      throw new Error('Bu olayı kendi listenizden kaldıramazsınız.');
    }

    const existing = await ctx.db
      .query('hiddenVehicleEvents')
      .withIndex('by_player_and_event', (q) => q.eq('playerId', player._id).eq('eventId', args.eventId))
      .unique();
    if (!existing) {
      await ctx.db.insert('hiddenVehicleEvents', {
        playerId: player._id,
        eventId: args.eventId,
        hiddenAt: Date.now(),
      });
    }
    return { hidden: true };
  },
});

export const myVehicleIds = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const vehicles = await ctx.db
      .query('vehicles')
      .withIndex('by_owner_deletionArchiveState', (q) => q.eq('ownerId', player._id).eq('deletionArchiveState', undefined))
      .take(1000);
    return vehicles.map((vehicle) => vehicle.gameId);
  },
});

export const minePaged = query({
  args: {
    paginationOpts: paginationOptsValidator,
    query: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return { page: [], isDone: true, continueCursor: '' };

    let dbQuery = ctx.db
      .query('vehicles')
      .withIndex('by_owner_deletionArchiveState', (q) => q.eq('ownerId', player._id).eq('deletionArchiveState', undefined))
      .order('desc');

    const result = await dbQuery.paginate(args.paginationOpts);

    if (args.query) {
      const lowerQuery = args.query.toLowerCase();
      result.page = result.page.filter(v =>
        v.brand.toLowerCase().includes(lowerQuery) ||
        v.model.toLowerCase().includes(lowerQuery) ||
        v.trim.toLowerCase().includes(lowerQuery)
      );
    }

    const photos = await resolveVehiclePhotos(ctx, result.page);

    // İlan ekranı yalnızca gerçekten satışa uygun araçları göstermeli. Bu bilgi
    // sayfadaki araçlarla sınırlı hesaplanır; tüm ticari tablolar taranmaz.
    const vehicleIds = result.page.map(v => v.gameId);
    const [activeListings, activeGalleryDeals, conditions] = await Promise.all([
      Promise.all(vehicleIds.map(gameId =>
        ctx.db.query('listings')
          .withIndex('by_vehicle', q => q.eq('vehicleGameId', gameId))
          .filter(q => q.eq(q.field('status'), 'active'))
          .first()
      )),
      Promise.all(vehicleIds.map(gameId =>
        ctx.db.query('galleryDeals')
          .withIndex('by_vehicle', q => q.eq('vehicleGameId', gameId))
          .filter(q => q.or(q.eq(q.field('status'), 'pending'), q.eq(q.field('status'), 'countered')))
          .first()
      )),
      Promise.all(vehicleIds.map(gameId =>
        ctx.db.query('vehicleConditions')
          .withIndex('by_vehicle', q => q.eq('vehicleGameId', gameId))
          // Mükerrer kondisyon kaydına toleranslı: .unique() yerine .first().
          .first()
      )),
    ]);
    const listedVehicleIds = new Set(activeListings.filter(Boolean).map(l => l!.vehicleGameId));
    const galleryDealVehicleIds = new Set(activeGalleryDeals.filter(Boolean).map(d => d!.vehicleGameId));
    const damagedVehicleIds = new Set(
      conditions.filter((condition) => (condition?.damagedParts?.length ?? 0) > 0).map((condition) => condition!.vehicleGameId),
    );

    const page = result.page.map((vehicle) => {
      const clientVehicle = toClientVehicle(vehicle, photos.get(vehicle.model3d ?? ''));
      const listingEligibility = listedVehicleIds.has(vehicle.gameId)
        ? 'listed' as const
        : damagedVehicleIds.has(vehicle.gameId)
          ? 'damaged' as const
          : galleryDealVehicleIds.has(vehicle.gameId)
              ? 'gallery_deal' as const
              : 'eligible' as const;
      return {
        ...clientVehicle,
        isListed: listingEligibility === 'listed',
        listingEligibility,
      };
    });

    return { ...result, page };
  },
});

export const mySpecialVehicles = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const groups = await Promise.all((['special', 'rare', 'unique'] as const).map((rarity) =>
      ctx.db.query('vehicles').withIndex('by_owner_rarity', (q) => q.eq('ownerId', player._id).eq('rarity', rarity)).take(100)
    ));
    const vehicles = groups.flat().filter((vehicle) => !vehicle.deletionArchiveState);
    const photos = await resolveVehiclePhotos(ctx, vehicles);
    return vehicles.map((vehicle) => toClientVehicle(vehicle, photos.get(vehicle.model3d ?? '')));
  },
});

// Aracın sahibine, ilan formunda kullanılabilecek başlangıç beyanını verir.
// Motor/şanzıman yüzdeleri gibi gizli ekspertiz ayrıntıları istemciye açılmaz.
export const myDeclarationDefaults = query({
  args: { gameId: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.gameId))
      .first();
    if (!vehicle || vehicle.ownerType !== 'player' || vehicle.ownerId !== player._id) {
      throw new Error('Bu aracın kondisyon beyanına erişemezsiniz.');
    }

    const storedCondition = await ctx.db
      .query('vehicleConditions')
      .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicle.gameId))
      .first();
    const condition = storedCondition ?? synthesizeCondition(vehicle);
    const bodyParts = Object.fromEntries(vehiclePartIds(vehicle.category).map((part) => [part, 'original']));
    for (const part of condition.localPaintedParts ?? []) {
      if (part in bodyParts) bodyParts[part] = 'local_paint';
    }
    for (const part of condition.paintedParts) {
      if (part in bodyParts) bodyParts[part] = 'painted';
    }
    for (const part of condition.replacedParts) {
      if (part in bodyParts) bodyParts[part] = 'replaced';
    }

    for (const part of (condition.damagedParts || [])) {
      if (part in bodyParts) bodyParts[part] = 'damaged';
    }

    const airbagClaim = ['original', 'deployed', 'repaired'].includes(condition.airbagStatus)
      ? condition.airbagStatus
      : 'unknown';
    return {
      vehicleGameId: vehicle.gameId,
      bodyParts,
      damageRecordClaim: condition.damageRecord,
      repairCost: condition.repairCost || 0,
      damageClass: await currentDamageClass(ctx, vehicle, condition),
      repairSuccessChance: condition.damagedParts?.length
        ? totalLossRepairChance(condition.damagedParts.length)
        : 100,
      repairAttemptFailed:
        condition.repairAttemptVersion === (condition.damageVersion ?? 0) &&
        condition.repairAttemptOutcome === 'failed',
      airbagClaim,
    };
  },
});

export const repairVehicle = mutation({
  args: { vehicleGameId: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId))
      .unique();

    if (!vehicle || vehicle.ownerType !== 'player' || vehicle.ownerId !== player._id) {
      throw new Error('Araca sahip değilsiniz.');
    }

    const condition = await ctx.db
      .query('vehicleConditions')
      .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicle.gameId))
      .unique();

    if (!condition || !condition.damagedParts || condition.damagedParts.length === 0) {
      throw new Error('Araçta tamir edilecek hasar yok.');
    }

    let cost = condition.repairCost || 50000;

    // Eğer araç geçmişinde hurdalığa düştüyse (çıkma parça/sanayi indirimi), tamir masrafı %70 indirimli olur
    const hasScrapHistory = vehicle.ownershipHistory.some(h => h.ownerId === 'system-scrap');
    if (hasScrapHistory) {
      cost = Math.floor(cost * 0.3);
    }

    if (player.balance < cost) {
      throw new Error(`Tamir ücreti olan ${cost.toLocaleString('tr-TR')} TL için bakiyeniz yetersiz.`);
    }

    const damageClass = await currentDamageClass(ctx, vehicle, condition);
    const damageVersion = condition.damageVersion ?? 0;
    const successChance = damageClass === 'total_loss'
      ? totalLossRepairChance(condition.damagedParts.length)
      : 100;

    if (
      damageClass === 'total_loss' &&
      condition.repairAttemptVersion === damageVersion &&
      condition.repairAttemptOutcome === 'failed'
    ) {
      throw new Error('Bu pert araç için tamir denemesi daha önce başarısız oldu. Yeniden denenemez.');
    }

    if (damageClass === 'total_loss' && deterministicRepairRoll(vehicle.gameId, damageVersion) >= successChance) {
      const diagnosticFee = Math.max(1, Math.round(cost * 0.1));
      await ctx.db.patch(player._id, { balance: player.balance - diagnosticFee });
      await ctx.db.patch(condition._id, {
        repairAttemptVersion: damageVersion,
        repairAttemptOutcome: 'failed',
      });
      await ctx.db.insert('vehicleEvents', {
        vehicleGameId: vehicle.gameId,
        type: 'maintenance',
        title: 'Pert Araç Tamiri Başarısız',
        description: `Servis incelemesinde aracın güvenli şekilde onarılamayacağı belirlendi. ${diagnosticFee.toLocaleString('tr-TR')} TL teşhis ve işçilik bedeli tahsil edildi.`,
        location: player.city,
        createdAt: Date.now(),
      });
      return { status: 'failed' as const, cost: diagnosticFee, successChance };
    }

    // Bakiyeden düş
    await ctx.db.patch(player._id, { balance: player.balance - cost });

    const localPainted = new Set(condition.localPaintedParts ?? []);
    const painted = new Set(condition.paintedParts);
    const replaced = new Set(condition.replacedParts);
    const resultCounts = { local_paint: 0, painted: 0, replaced: 0 };
    const outcomes: Array<{ part: string; status: 'local_paint' | 'painted' | 'replaced' }> = [];

    for (const part of condition.damagedParts) {
      const severity = condition.damageSeverityByPart?.[part] ?? inferLegacyPartDamage({
        vehicleGameId: vehicle.gameId,
        part,
        damagedPartCount: condition.damagedParts.length,
        repairCost: condition.repairCost ?? 0,
        marketValue: vehicle.marketValue,
      });
      const outcome = repairOutcomeForSeverity(severity);

      // Önceki onarım geçmişi geriye düşmez ve listeler birbirini dışlar.
      if (replaced.has(part)) {
        resultCounts.replaced += 1;
        outcomes.push({ part, status: 'replaced' });
        continue;
      }
      if (outcome === 'replaced') {
        localPainted.delete(part);
        painted.delete(part);
        replaced.add(part);
      } else if (outcome === 'painted' && !painted.has(part)) {
        localPainted.delete(part);
        painted.add(part);
      } else if (outcome === 'local_paint' && !painted.has(part)) {
        localPainted.add(part);
      }
      const finalOutcome = replaced.has(part) ? 'replaced' : painted.has(part) ? 'painted' : 'local_paint';
      resultCounts[finalOutcome] += 1;
      outcomes.push({ part, status: finalOutcome });
    }

    await ctx.db.patch(condition._id, {
      damagedParts: [],
      damageSeverityByPart: {},
      repairCost: 0,
      damageClass: 'none',
      repairAttemptVersion: damageVersion,
      repairAttemptOutcome: 'success',
      localPaintedParts: [...localPainted],
      paintedParts: [...painted],
      replacedParts: [...replaced],
    });

    // Log olayı
    await ctx.db.insert('vehicleEvents', {
      vehicleGameId: vehicle.gameId,
      type: 'maintenance',
      title: 'Araç Tamir Edildi',
      description: `${cost.toLocaleString('tr-TR')} TL karşılığında araçtaki hasarlar onarıldı: ${resultCounts.local_paint} lokal boyalı, ${resultCounts.painted} boyalı, ${resultCounts.replaced} değişen parça.`,
      location: player.city,
      createdAt: Date.now()
    });

    return {
      status: 'success' as const,
      cost,
      outcomes,
      totals: {
        localPainted: resultCounts.local_paint,
        painted: resultCounts.painted,
        replaced: resultCounts.replaced,
      },
      successChance,
    };
  }
});

export const requestScrapOffer = mutation({
  args: { vehicleGameId: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId))
      .unique();

    if (!vehicle || vehicle.ownerType !== 'player' || vehicle.ownerId !== player._id) {
      throw new Error('Araca sahip değilsiniz.');
    }

    const condition = await ctx.db
      .query('vehicleConditions')
      .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicle.gameId))
      .unique();

    if (!condition || !condition.damagedParts || condition.damagedParts.length === 0) {
      throw new Error('Yalnızca hasarlı araçlar hurdacıya satılabilir.');
    }

    const damageClass = await currentDamageClass(ctx, vehicle, condition);
    const isHeavilyDamaged = damageClass === 'heavy' || damageClass === 'total_loss';
    if (!isHeavilyDamaged) {
      throw new Error('Aracın hasarı yeterince ağır değil. Sadece pert veya ağır hasarlı araçları hurdacıya satabilirsiniz.');
    }

    if (condition.scrapOffer) {
      return condition.scrapOffer;
    }

    // Hurda teklifi: Piyasa değerinin %20 ile %40'ı arası, küsuratlı
    const minRatio = 0.20;
    const maxRatio = 0.40;
    const ratio = minRatio + Math.random() * (maxRatio - minRatio);
    // Küsuratlı fiyat (örneğin son iki hanesi rastgele)
    const baseVal = Math.floor(vehicle.marketValue * ratio);
    const scrapOffer = Math.floor(baseVal / 100) * 100 + Math.floor(Math.random() * 99);

    await ctx.db.patch(condition._id, { scrapOffer });
    return scrapOffer;
  }
});

export const scrapVehicle = mutation({
  args: { vehicleGameId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId))
      .unique();

    if (!vehicle || vehicle.ownerType !== 'player' || vehicle.ownerId !== player._id) {
      throw new Error('Araca sahip değilsiniz.');
    }

    const condition = await ctx.db
      .query('vehicleConditions')
      .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicle.gameId))
      .unique();

    if (!condition || !condition.damagedParts || condition.damagedParts.length === 0) {
      throw new Error('Yalnızca hasarlı araçlar hurdacıya satılabilir.');
    }

    const damageClass = await currentDamageClass(ctx, vehicle, condition);
    const isHeavilyDamaged = damageClass === 'heavy' || damageClass === 'total_loss';
    if (!isHeavilyDamaged) {
      throw new Error('Aracın hasarı yeterince ağır değil. Sadece pert veya ağır hasarlı araçları hurdacıya satabilirsiniz.');
    }

    let scrapPrice = 0;
    if (condition.scrapOffer) {
      scrapPrice = condition.scrapOffer;
    } else {
      // Hızlı sat (teklif alınmamışsa) piyasa değerinin %30'u
      scrapPrice = Math.floor(vehicle.marketValue * 0.3);
    }

    // Bakiyeyi artır
    await ctx.db.patch(player._id, { balance: player.balance + scrapPrice });

    // Sistemin hurda alım giderini güncelle
    await updateSystemStats(ctx, { scrapExpense: scrapPrice });

    // Aracı hurdalığa aktar
    await ctx.db.patch(vehicle._id, {
      ownerType: 'system',
      ownerId: 'system-scrap',
      ownerName: 'Hurdalık',
    });

    // İlan varsa pasif yap
    const activeListings = await ctx.db
      .query('listings')
      .withIndex('by_vehicle_status', (q) => q.eq('vehicleGameId', vehicle.gameId).eq('status', 'active'))
      .take(2);

    for (const listing of activeListings) {
      await setListingStatus(ctx, listing._id, 'closed');
    }

    // Hurdalık ilanı oluştur
    const scrapListingPrice = Math.floor(scrapPrice * 1.3); // %30 zamlı sat
    const bodyParts = Object.fromEntries(vehiclePartIds(vehicle.category).map((part) => [part, 'original']));
    for (const part of condition.localPaintedParts ?? []) if (part in bodyParts) bodyParts[part] = 'local_paint';
    for (const part of condition.paintedParts) if (part in bodyParts) bodyParts[part] = 'painted';
    for (const part of condition.replacedParts) if (part in bodyParts) bodyParts[part] = 'replaced';
    for (const part of condition.damagedParts ?? []) if (part in bodyParts) bodyParts[part] = 'damaged';
    const scrapDescription = 'Bu araç ağır hasar kayıtlıdır ve hurdalık tarafından satılmaktadır. Tamir edip kullanabilir veya parçalayabilirsiniz.';
    await ctx.db.insert('listings', {
      gameId: `LST-SCRAP-${vehicle.gameId.substring(4)}`,
      vehicleGameId: vehicle.gameId,
      brand: vehicle.brand,
      model: vehicle.model,
      trim: vehicle.trim,
      year: vehicle.year,
      mileage: vehicle.mileage,
      price: scrapListingPrice,
      location: 'Sistem Hurdalığı',
      sellerType: 'system',
      sellerId: 'system-scrap',
      sellerName: 'Hurdalık',
      sellerRating: 5.0,
      status: 'active',
      fuel: vehicle.fuel,
      transmission: vehicle.transmission,
      color: vehicle.color,
      category: 'scrap',
      conditionCategory: vehicle.category,
      categoryLabel: 'Hurda Araçlar',
      bodyType: vehicle.bodyType,
      model3d: vehicle.model3d,
      usageLabel: vehicle.usageLabel,
      description: scrapDescription,
      rarity: vehicle.rarity,
      specialName: vehicle.specialName,
      serialNumber: vehicle.serialNumber,
      mediaCount: vehicle.mediaCount,
      specifications: vehicle.specifications,
      sellerDeclaration: {
        bodyParts,
        damageRecordClaim: condition.damageRecord,
        airbagClaim: condition.airbagStatus,
        description: scrapDescription,
      },
      postedAtLabel: 'Az önce',
      publishedAt: Date.now(),
    });

    // Log olayı
    await ctx.db.insert('vehicleEvents', {
      vehicleGameId: vehicle.gameId,
      type: 'milestone',
      title: 'Hurdaya Satıldı',
      description: `Araç ağır hasar sebebiyle ${scrapPrice.toLocaleString('tr-TR')} TL bedel ile hurdacıya satıldı.`,
      location: player.city,
      createdAt: Date.now()
    });
    return null;
  }
});

export const myVehicleEventsPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const vehicleResult = await ctx.db
      .query('vehicles')
      .withIndex('by_owner', (q) => q.eq('ownerId', player._id))
      .paginate(args.paginationOpts);
    const vehicles = vehicleResult.page;

    const conditions = await Promise.all(
      vehicles.map((v) =>
        ctx.db
          .query('vehicleConditions')
          .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', v.gameId))
          .unique()
      )
    );
    const conditionMap = new Map(vehicles.map((v, i) => [v.gameId, conditions[i]]));

    const events = await Promise.all(
      vehicles.map((v) =>
        ctx.db
          .query('vehicleEvents')
          .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', v.gameId))
          .take(100)
      )
    );
    const eventIds = events.flat().map((event) => event._id);
    const hiddenRows = await Promise.all(eventIds.map((eventId) => ctx.db
      .query('hiddenVehicleEvents')
      .withIndex('by_player_and_event', (q) => q.eq('playerId', player._id).eq('eventId', eventId))
      .unique()));
    const hiddenEventIds = new Set(hiddenRows.flatMap((entry) => entry ? [entry.eventId] : []));

    const photos = await resolveVehiclePhotos(ctx, vehicles);

    const eventsWithContext = [];
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      const clientV = toClientVehicle(v, photos.get(v.model3d ?? ''));
      const cond = conditionMap.get(v.gameId);
      const isDamaged = cond && cond.damagedParts && cond.damagedParts.length > 0;
      const repairCost = cond?.repairCost || 0;
      const latestAccident = events[i]
        .filter((event) => event.type === 'accident')
        .sort((a, b) => b.createdAt - a.createdAt)[0];
      const damageClass = cond
        ? inferDamageClass({
            storedClass: cond.damageClass,
            latestAccidentSeverity: latestAccident?.accidentSeverity,
            damagedPartCount: cond.damagedParts?.length ?? 0,
            repairCost,
            marketValue: v.marketValue,
          })
        : 'none';
      for (const ev of events[i]) {
        if (hiddenEventIds.has(ev._id)) continue;
        eventsWithContext.push({
          ...ev,
          vehicle: { brand: clientV.brand, model: clientV.model, gameId: clientV.id, photoUrls: clientV.photoUrls, category: clientV.category, categoryLabel: clientV.categoryLabel },
          isDamaged: Boolean(isDamaged && latestAccident?._id === ev._id),
          repairCost,
          damageClass,
          canScrap: damageClass === 'heavy' || damageClass === 'total_loss',
          damagedParts: ev.type === 'accident'
            ? damagedPartsForEvent(ev.description, ev.damagedParts)
            : [],
        });
      }
    }

    return { ...vehicleResult, page: eventsWithContext.sort((a, b) => b._creationTime - a._creationTime) };
  },
});

export const myGarageConditionsForVehicles = query({
  args: { vehicleGameIds: v.array(v.string()) },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (args.vehicleGameIds.length > 50) throw new Error('Tek istekte en fazla 50 araç sorgulanabilir.');
    const vehicles = (await Promise.all(args.vehicleGameIds.map((gameId) =>
      ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', gameId)).unique()
    ))).filter((vehicle): vehicle is NonNullable<typeof vehicle> => Boolean(vehicle) && vehicle!.ownerId === player._id);

    const conditions = await Promise.all(
      vehicles.map((v) =>
        ctx.db
          .query('vehicleConditions')
          .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', v.gameId))
          .unique()
      )
    );

    return vehicles.map((v, i) => {
      const cond = conditions[i];
      const hasDamage = cond && cond.damagedParts && cond.damagedParts.length > 0;
      const damageClass = cond
        ? inferDamageClass({
            storedClass: cond.damageClass,
            damagedPartCount: cond.damagedParts?.length ?? 0,
            repairCost: cond.repairCost ?? 0,
            marketValue: v.marketValue,
          })
        : 'none';
      return {
        gameId: v.gameId,
        hasDamage,
        repairCost: cond?.repairCost || 0,
        damageClass,
        canScrap: damageClass === 'heavy' || damageClass === 'total_loss',
      };
    });
  },
});

export const getVehicleScrapInfo = query({
  args: { vehicleGameId: v.string() },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId))
      .unique();

    if (!vehicle || vehicle.ownerType !== 'player' || vehicle.ownerId !== player._id) {
      return null;
    }

    const condition = await ctx.db
      .query('vehicleConditions')
      .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicle.gameId))
      .unique();

    if (!condition || !condition.damagedParts || condition.damagedParts.length === 0) {
      return null;
    }

    const damageClass = await currentDamageClass(ctx, vehicle, condition);
    if (damageClass !== 'heavy' && damageClass !== 'total_loss') return null;

    const photos = await resolveVehiclePhotos(ctx, [vehicle]);
    const clientV = toClientVehicle(vehicle, photos.get(vehicle.model3d ?? ''));

    return {
      vehicle: clientV,
      marketValue: vehicle.marketValue,
      damagedParts: condition.damagedParts,
      bodyParts: (() => {
        const parts = Object.fromEntries(vehiclePartIds(vehicle.category).map((part) => [part, 'original']));
        for (const part of condition.localPaintedParts ?? []) if (part in parts) parts[part] = 'local_paint';
        for (const part of condition.paintedParts) if (part in parts) parts[part] = 'painted';
        for (const part of condition.replacedParts) if (part in parts) parts[part] = 'replaced';
        for (const part of condition.damagedParts ?? []) if (part in parts) parts[part] = 'damaged';
        return parts;
      })(),
      damageRecord: condition.damageRecord,
      repairCost: condition.repairCost || 0,
      scrapOffer: condition.scrapOffer || null,
      baseScrapPrice: Math.floor(vehicle.marketValue * 0.3),
      damageClass,
      repairSuccessChance: damageClass === 'total_loss'
        ? totalLossRepairChance(condition.damagedParts.length)
        : 100,
    };
  }
});

export const resolveSearchId = query({
  args: { searchId: v.string() },
  returns: v.union(
    v.object({ status: v.literal('not_found') }),
    v.object({ status: v.literal('listed'), listingGameId: v.string() }),
    v.object({ status: v.literal('owned'), vehicleGameId: v.string() }),
    v.object({ status: v.literal('other_player'), ownerName: v.string() }),
    v.object({ status: v.literal('system') }),
  ),
  handler: async (ctx, args) => {
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.searchId.trim().toUpperCase()))
      .unique();

    if (!vehicle) {
      return { status: 'not_found' as const };
    }

    const activeListing = await ctx.db
      .query('listings')
      .withIndex('by_vehicle_status', (q) => q.eq('vehicleGameId', vehicle.gameId).eq('status', 'active'))
      .first();

    if (activeListing) {
      return { status: 'listed' as const, listingGameId: activeListing.gameId };
    }

    const player = await currentPlayer(ctx);

    if (player && vehicle.ownerId === player._id) {
      return { status: 'owned' as const, vehicleGameId: vehicle.gameId };
    }

    if (vehicle.ownerType === 'player') {
      return { status: 'other_player' as const, ownerName: vehicle.ownerName };
    }

    return { status: 'system' as const };
  },
});
