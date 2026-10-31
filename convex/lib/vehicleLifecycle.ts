import { internalMutation } from '../functions';

import { v } from 'convex/values';
import { Id } from '../_generated/dataModel';
import { internal } from '../_generated/api';
import { ensureVehicleCondition } from './inspection';
import {
  accumulatePartDamage,
  AccidentSeverity,
  bodyPartLabels,
  maxDamageClass,
  randomPartDamageSeverity,
} from './vehicleDamage';
import { vehiclePartIds } from '../../shared/vehicleParts';
import { defaultMileageValueSettings, valueAfterMileage } from '../../shared/vehicleValuation';
import { insertNotification } from './commonCounters';
import { setVehicleConditionAvailability } from './vehicleAvailability';

const LOCATIONS: Record<string, string[]> = {
  'İstanbul': ['Kadıköy, Moda', 'Beşiktaş, Bebek', 'Şişli, Mecidiyeköy', 'Üsküdar, Çamlıca', 'Sarıyer, Maslak', 'Bakırköy, Florya', 'Pendik, Kurtköy', 'Maltepe, Yalı', 'Kartal, Yakacık'],
  'Ankara': ['Çankaya, Kızılay', 'Keçiören, Etlik', 'Yenimahalle, Batıkent', 'Mamak, Abidinpaşa', 'Etimesgut, Eryaman', 'Gölbaşı, İncek'],
  'İzmir': ['Karşıyaka, Bostanlı', 'Konak, Alsancak', 'Bornova, Özkanlar', 'Buca, Şirinyer', 'Çeşme, Alaçatı', 'Urla, İskele'],
  'Antalya': ['Muratpaşa, Lara', 'Konyaaltı, Liman', 'Alanya, Mahmutlar', 'Kepez, Dokuma'],
  'Bursa': ['Nilüfer, Görükle', 'Osmangazi, Çekirge', 'Yıldırım, Setbaşı', 'Mudanya, Güzelyalı']
};
const FALLBACK_LOCATIONS = ['Merkez, Çarşı', 'Sanayi Sitesi Yolu', 'Çevre Yolu', 'Otoyol Gişeleri', 'Mahalle Arası'];

const PART_COST_RATIO: Record<string, number> = {
  'roof': 0.15, // Tavan değişimi/boyası pahalı (%15)
  'hood': 0.08, // Kaput (%8)
  'trunk': 0.06, // Bagaj (%6)
  'front_bumper': 0.03, // Tamponlar nispeten ucuz (%3)
  'rear_bumper': 0.03,
  'left_front_door': 0.05, // Kapılar (%5)
  'right_front_door': 0.05,
  'left_rear_door': 0.05,
  'right_rear_door': 0.05,
  'left_front_fender': 0.04, // Çamurluklar (%4)
  'right_front_fender': 0.04,
  'left_rear_fender': 0.04,
  'right_rear_fender': 0.04,
};

function randomInt(min: number, max: number) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export const simulateDailyUsage = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ processed: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    const mileageSettings = defaultMileageValueSettings;
    const page = await ctx.db
      .query('vehicles')
      .withIndex('by_ownerType', (q) => q.eq('ownerType', 'player'))
      .paginate({ cursor: args.cursor ?? null, numItems: 100 });

    for (const vehicle of page.page) {
      const activeListing = await ctx.db
        .query('listings')
        .withIndex('by_vehicle_status', (q) =>
          q.eq('vehicleGameId', vehicle.gameId).eq('status', 'active'),
        )
        .first();
      if (activeListing) continue;
      const player = await ctx.db.get(vehicle.ownerId as Id<'players'>);
      if (!player) continue;
      // Vitrindeki araç sergilenir; kullanılmadığı için kilometresi artmaz ve kaza yapmaz.
      if (player.showcaseVehicleIds.includes(vehicle.gameId) || player.gallery?.garageVehicleId === vehicle.gameId) continue;
      // Rastgele KM artışı (Ortalama günlük kullanım: 30 - 60 km)
      const addedKm = randomInt(30, 60);
      const newMileage = vehicle.mileage + addedKm;
      const referenceMileage = vehicle.valuationReferenceMileage ?? vehicle.mileage;
      const referenceValue = vehicle.valuationReferenceValue ?? vehicle.marketValue;

      await ctx.db.patch(vehicle._id, {
        mileage: newMileage,
        marketValue: valueAfterMileage(referenceValue, referenceMileage, newMileage, mileageSettings),
        usageLabel: `${newMileage.toLocaleString('tr-TR')} km`,
        valuationReferenceMileage: referenceMileage,
        valuationReferenceValue: referenceValue,
      });

      // Günlük %3,1 kaza olasılığını koru; gerçekleşme anını gün içine dağıt.
      const crashRoll = Math.random();
      if (crashRoll < 0.031) {
        await ctx.scheduler.runAfter(randomInt(60, 24 * 60 * 60 - 1) * 1_000,
          internal.lib.vehicleLifecycle.processAccident,
          { vehicleId: vehicle._id, ownerId: player._id, crashRoll });
      }
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.lib.vehicleLifecycle.simulateDailyUsage, {
        cursor: page.continueCursor,
      });
    }
    return { processed: page.page.length, isDone: page.isDone };
  },
});

// Gecikme sırasında araç satılmış, ilana konmuş veya vitrinde sergilenmiş olabilir.
// Kaza yalnızca planlandığı oyuncunun hâlâ kullandığı araçta gerçekleşir.
export const processAccident = internalMutation({
  args: { vehicleId: v.id('vehicles'), ownerId: v.id('players'), crashRoll: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const vehicle = await ctx.db.get(args.vehicleId);
    if (!vehicle || vehicle.ownerType !== 'player' || vehicle.ownerId !== args.ownerId) return null;
    const player = await ctx.db.get(args.ownerId);
    if (!player) return null;
    const activeListing = await ctx.db.query('listings')
      .withIndex('by_vehicle_status', (q) => q.eq('vehicleGameId', vehicle.gameId).eq('status', 'active'))
      .first();
    if (activeListing || player.showcaseVehicleIds.includes(vehicle.gameId) || player.gallery?.garageVehicleId === vehicle.gameId) return null;
    const now = Date.now();
    const crashRoll = args.crashRoll;
    const cityLocs = LOCATIONS[player.city] || FALLBACK_LOCATIONS;
    const location = cityLocs[randomInt(0, cityLocs.length - 1)];

    let partsCount = 0;
    let severityLabel = '';
    const baseValue = vehicle.lastSalePrice || 100000;
    let accidentSeverity: AccidentSeverity = 'light';

    if (crashRoll < 0.001) {
      // Pert / tam hasar (%0.1)
      partsCount = randomInt(8, 12); // Çok fazla parça hasarı
      severityLabel = 'pert kayıtlı';
      accidentSeverity = 'total_loss';
    } else if (crashRoll < 0.004) {
      // Ağır hasar (%0.3)
      partsCount = randomInt(5, 7);
      severityLabel = 'ağır hasarlı';
      accidentSeverity = 'heavy';
    } else if (crashRoll < 0.011) {
      // Orta Hasar (%0.7)
      partsCount = randomInt(2, 4);
      severityLabel = 'orta dereceli';
      accidentSeverity = 'medium';
    } else {
      // Hafif Hasar (%2.0)
      partsCount = 1;
      severityLabel = 'ufak çaplı';
    }

    const vehicleParts = vehiclePartIds(vehicle.category);
    partsCount = Math.min(partsCount, vehicleParts.length);
    const uniqueDamagedParts: string[] = [];
    while (uniqueDamagedParts.length < partsCount) {
      const part = vehicleParts[randomInt(0, vehicleParts.length - 1)];
      if (!uniqueDamagedParts.includes(part)) uniqueDamagedParts.push(part);
    }

    let damageAmount = 0;
    for (const part of uniqueDamagedParts) {
      const ratio = PART_COST_RATIO[part] || 0.03;
      const partCost = Math.floor(baseValue * ratio * (1 + (randomInt(-10, 10) / 100)));
      damageAmount += partCost;
    }

    // Pert durumunda arabanın %70-90'ı arası fiks ağır hasar bedeli iste (parça toplamından da yüksek olabilir)
    if (accidentSeverity === 'total_loss') {
       const pertAmount = Math.floor(baseValue * (randomInt(70, 90) / 100));
       damageAmount = Math.max(damageAmount, pertAmount);
    }

    damageAmount = Math.max(1500, damageAmount); // En düşük kaza masrafı 1500 TL

    const damagedLabels = uniqueDamagedParts.map((p) => bodyPartLabels[p]).join(', ');

    await ctx.db.insert('vehicleEvents', {
      vehicleGameId: vehicle.gameId,
      playerId: player._id,
      type: 'accident',
      title: 'Kaza Yaptınız!',
      description: `Aracınızla ${location} mevkiinde ${severityLabel} bir kaza geçirdiniz. ${damagedLabels} kısımlarında hasar oluştu ve tramerinize ${damageAmount.toLocaleString('tr-TR')} TL işlenecek.`,
      damagedParts: uniqueDamagedParts,
      accidentSeverity,
      location: `${player.city} / ${location}`,
      createdAt: now,
    });

    const condition = await ensureVehicleCondition(ctx, vehicle);

    // Parçalar boyalı değil, hasarlı olarak ekleniyor. Tamir edilene kadar böyle kalacak.
    const newDamaged = [...new Set([...(condition.damagedParts || []), ...uniqueDamagedParts])];
    const damageSeverityByPart = { ...(condition.damageSeverityByPart ?? {}) };
    for (const part of uniqueDamagedParts) {
      const incomingSeverity = randomPartDamageSeverity(accidentSeverity, randomInt);
      damageSeverityByPart[part] = accumulatePartDamage(
        damageSeverityByPart[part],
        incomingSeverity,
      );
    }
    // Ayrıca kazanın tamir ücretini kaydediyoruz
    const currentCost = condition.repairCost || 0;
    const nextDamageVersion = (condition.damageVersion ?? 0) + 1;
    await ctx.db.patch(condition._id, {
      damagedParts: newDamaged,
      damageClass: maxDamageClass(condition.damageClass, accidentSeverity),
      ...(condition.permanentHistory ? { permanentHistory: {
        worstDamageClass: maxDamageClass(condition.permanentHistory.worstDamageClass, accidentSeverity),
        hasTotalLossHistory: condition.permanentHistory.hasTotalLossHistory || accidentSeverity === 'total_loss',
      } } : {}),
      damageVersion: nextDamageVersion,
      repairAttemptVersion: undefined,
      repairAttemptOutcome: undefined,
      scrapOffer: undefined,
      damageSeverityByPart,
      repairCost: currentCost + damageAmount,
      damageRecord: condition.damageRecord + damageAmount,
      overallPercent: Math.max(0, condition.overallPercent - randomInt(2, 5))
    });
    // Uygunluk özetindeki hasar bayrağını aynı transaction'da tazele.
    await setVehicleConditionAvailability(ctx, vehicle.gameId, {
      damagedParts: newDamaged,
      damageVersion: nextDamageVersion,
      repairAttemptVersion: undefined,
      repairAttemptOutcome: undefined,
    });

    // Oyuncuya Bildirim Gönder
    await insertNotification(ctx, {
      playerId: player._id,
      vehicleGameId: vehicle.gameId,
      type: 'accident',
      title: 'Aracınız Kaza Yaptı!',
      message: `${vehicle.brand} ${vehicle.model} aracınız ${location} mevkiinde kaza yaptı. Tramerinize ${damageAmount.toLocaleString('tr-TR')} TL hasar kaydı işlendi.`,
      read: false,
      createdAt: now,
    });

    const pushRegistrations = await ctx.db.query('pushTokenRegistrations').withIndex('by_player', (q) => q.eq('playerId', player._id)).take(100);
    if (pushRegistrations.length > 0) {
      await ctx.scheduler.runAfter(0, internal.push.deliver, {
        recipients: pushRegistrations.map(({ token }) => ({ playerId: player._id, token })),
        title: 'Aracınız Kaza Yaptı! 💥',
        body: `${vehicle.brand} aracınız kaza yaptı. Hasar detayları için tıklayın.`,
        data: { type: 'accident', vehicleId: vehicle.gameId },
      });
    }
    return null;
  },
});
