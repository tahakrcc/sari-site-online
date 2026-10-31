import type { Doc } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { incrementMarketCount } from './aggregations';
import { synthesizeCondition } from './inspection';
import { vehiclePartIds } from '../../shared/vehicleParts';
import { listingPhotoOrder, listingPhotoSequenceFromKey } from '../../shared/listingPhotoOrder';
import { buildListingSearchTokens } from '../../shared/search';
import { insertVehicleWithMetrics, recordVehicleOwnerTypeChange, recordVehicleOwnershipChange } from './metrics';
import { recordOwnershipTransition } from './vehicleOwnershipEvents';
import { adjustedSystemVehicleValue } from './brandMarketValue';

const CITIES = ['İstanbul, Kadıköy', 'İstanbul, Beşiktaş', 'Ankara, Çankaya', 'İzmir, Bornova', 'Bursa, Nilüfer', 'Antalya, Muratpaşa'];
const COLORS = [{ v: 'graphite', n: 'Grafit Gri' }, { v: 'blue', n: 'Lacivert' }, { v: 'red', n: 'Kırmızı' }, { v: 'white', n: 'Beyaz' }, { v: 'green', n: 'Yeşil' }];
const CATEGORY_LABELS: Record<string, string> = {
  automobile: 'Otomobil', suv: 'Arazi, SUV & Pickup', electric: 'Elektrikli Araçlar',
  motorcycle: 'Motosiklet', commercial: 'Ticari Araçlar', marine: 'Deniz Araçları',
  caravan: 'Karavan', classic: 'Klasik Araçlar', atv: 'ATV', utv: 'UTV', scrap: 'Hurda Araçlar',
};
const categoryLabelFor = (category: string) => CATEGORY_LABELS[category] ?? 'Otomobil';
const pick = <T,>(values: T[]): T => values[Math.floor(Math.random() * values.length)];
const rnd = (min: number, max: number, step = 1) => Math.round((min + Math.random() * (max - min)) / step) * step;

async function uniqueVehicleGameId(ctx: MutationCtx): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const token = crypto.randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase();
    const gameId = `SSO-${token.slice(0, 4)}-${token.slice(4, 8)}`;
    if (!await ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', gameId)).unique()) return gameId;
  }
  throw new Error('Benzersiz sistem aracı kimliği üretilemedi.');
}

function declarationFromCondition(category: string | undefined, condition: {
  paintedParts: string[];
  replacedParts: string[];
  damagedParts?: string[];
  damageRecord: number;
  airbagStatus: string;
}) {
  const bodyParts: Record<string, string> = {};
  for (const part of vehiclePartIds(category)) bodyParts[part] = 'original';
  for (const part of condition.paintedParts) if (part in bodyParts) bodyParts[part] = 'painted';
  for (const part of condition.replacedParts) if (part in bodyParts) bodyParts[part] = 'replaced';
  for (const part of condition.damagedParts ?? []) if (part in bodyParts) bodyParts[part] = 'damaged';
  return {
    bodyParts,
    damageRecordClaim: condition.damageRecord,
    airbagClaim: condition.airbagStatus,
    description: '',
  };
}

export async function createSystemListingFromModel(
  ctx: MutationCtx,
  model: Doc<'vehicleCatalog'>,
  now: number,
  targetYear?: number,
  photoSequence?: number,
): Promise<{ vehicleGameId: string; listingGameId: string }> {
  const color = pick(COLORS);
  let year = targetYear ?? rnd(2016, 2025);
  let baseMarketValue = model.baseMarketValue;
  if (model.yearsData?.length) {
    const yearData = targetYear ? model.yearsData.find((entry) => entry.year === targetYear) : pick(model.yearsData);
    if (yearData) {
      year = yearData.year;
      baseMarketValue = yearData.marketValue;
    }
  }
  const mileage = rnd(5_000, 180_000, 1_000);
  const adjustedBaseValue = await adjustedSystemVehicleValue(ctx, model.brand, baseMarketValue);
  const price = rnd(Math.round(adjustedBaseValue * 0.85), Math.round(adjustedBaseValue * 1.1), 5_000);
  const trim = pick(['Prime', 'Elite', 'Sport', 'Comfort']);
  const vehicleGameId = await uniqueVehicleGameId(ctx);
  const categoryLabel = categoryLabelFor(model.category);
  const condition = synthesizeCondition({ gameId: vehicleGameId, rarity: 'standard', mileage });
  const orderedPhotos = listingPhotoOrder(
    model.photos ?? [],
    photoSequence ?? listingPhotoSequenceFromKey(vehicleGameId),
  );
  await insertVehicleWithMetrics(ctx, {
    gameId: vehicleGameId, brand: model.brand, model: model.model, trim, year, mileage, color: color.v, colorName: color.n,
    fuel: model.defaultFuel, transmission: model.defaultTransmission, marketValue: price, lastSalePrice: price, rarity: 'standard',
    category: model.category, categoryLabel, bodyType: model.bodyType, model3d: model.model3d, usageLabel: `${mileage.toLocaleString('tr-TR')} km`,
    specifications: [{ group: 'Motor ve Performans', label: 'Motor gücü', value: `${rnd(90, 320, 5)} hp` }],
    ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı',
    ownershipHistory: [{ id: `own-${vehicleGameId}`, ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı', acquiredAt: now, acquiredPrice: price }],
    createdAt: now,
  });
  await ctx.db.insert('vehicleConditions', { vehicleGameId, ...condition });
  const location = pick(CITIES);
  const listingGameId = `system-${vehicleGameId.toLowerCase()}`;
  await ctx.db.insert('listings', {
    gameId: listingGameId, vehicleGameId, brand: model.brand, model: model.model, trim, year, mileage, price, location,
    sellerType: 'system', sellerId: 'system-market', sellerName: 'Sistem Pazarı', sellerRating: 5, status: 'active', featured: false,
    fuel: model.defaultFuel, transmission: model.defaultTransmission, color: color.v, category: model.category, categoryLabel,
    bodyType: model.bodyType, model3d: model.model3d, mediaStorageIds: orderedPhotos.length ? orderedPhotos : undefined,
    mediaCount: orderedPhotos.length || undefined, sellerDeclaration: declarationFromCondition(model.category, condition), usageLabel: `${mileage.toLocaleString('tr-TR')} km`,
    postedAtLabel: 'Şimdi', publishedAt: now,
    searchTokens: buildListingSearchTokens([
      listingGameId, vehicleGameId, model.brand, model.model, trim, year, mileage,
      model.defaultFuel, model.defaultTransmission, color.v, categoryLabel, model.bodyType,
      location, 'Sistem Pazarı',
    ]),
  });
  await incrementMarketCount(ctx, model.brand, model.model, 1, model.category, 'system');
  return { vehicleGameId, listingGameId };
}

// Açık artırma aracı hiçbir zaman normal pazar ilanı olarak yayınlanmaz.
export async function createSystemAuctionVehicleFromModel(
  ctx: MutationCtx, model: Doc<'vehicleCatalog'>, now: number,
): Promise<string> {
  const gameId = await uniqueVehicleGameId(ctx);
  const yearData = model.yearsData?.length ? pick(model.yearsData) : undefined;
  const year = yearData?.year ?? rnd(2016, 2025);
  const marketValue = await adjustedSystemVehicleValue(ctx, model.brand, yearData?.marketValue ?? model.baseMarketValue);
  const mileage = rnd(5_000, 180_000, 1_000);
  const color = pick(COLORS);
  const condition = synthesizeCondition({ gameId, rarity: 'standard', mileage });
  await insertVehicleWithMetrics(ctx, {
    gameId, brand: model.brand, model: model.model, trim: 'Standart', year, mileage,
    color: color.v, colorName: color.n, fuel: model.defaultFuel,
    transmission: model.defaultTransmission, marketValue, lastSalePrice: marketValue,
    rarity: 'standard', category: model.category,
    categoryLabel: categoryLabelFor(model.category),
    bodyType: model.bodyType, model3d: model.model3d,
    usageLabel: `${mileage.toLocaleString('tr-TR')} km`,
    ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı',
    ownershipHistory: [{ id: `own-${gameId}`, ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı', acquiredAt: now, acquiredPrice: marketValue }],
    createdAt: now,
  });
  await ctx.db.insert('vehicleConditions', { vehicleGameId: gameId, ...condition });
  return gameId;
}

export async function relistDeletionPoolVehicle(
  ctx: MutationCtx,
  vehicle: Doc<'vehicles'>,
  model: Doc<'vehicleCatalog'>,
  now: number,
): Promise<{ vehicleGameId: string; listingGameId: string }> {
  const active = await ctx.db.query('listings').withIndex('by_vehicle_status', (q) => q.eq('vehicleGameId', vehicle.gameId).eq('status', 'active')).first();
  if (active) throw new Error('Arşiv havuzu aracının zaten aktif bir ilanı var.');
  const condition = await ctx.db.query('vehicleConditions').withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicle.gameId)).first();
  const effectiveCondition = condition ?? synthesizeCondition({ gameId: vehicle.gameId, rarity: vehicle.rarity, mileage: vehicle.mileage, category: vehicle.category });
  if (!condition) await ctx.db.insert('vehicleConditions', { vehicleGameId: vehicle.gameId, ...effectiveCondition });
  const price = Math.max(1, Math.round(vehicle.lastSalePrice || vehicle.marketValue || model.baseMarketValue));
  const listingGameId = `system-replenished-${crypto.randomUUID()}`;
  const ownershipHistory = await recordOwnershipTransition(ctx, {
    vehicle,
    eventKey: `${vehicle.gameId}:system_replenishment:${crypto.randomUUID()}`,
    ownerType: 'system',
    ownerId: 'system-market',
    ownerName: 'Sistem Pazarı',
    acquiredAt: now,
    acquiredPrice: price,
    source: 'system_replenishment',
  });
  await recordVehicleOwnershipChange(ctx, vehicle, {
    ownerType: 'system', ownerId: 'system-market', deletionArchiveState: undefined,
  });
  await ctx.db.patch(vehicle._id, {
    ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı',
    deletionArchiveState: undefined, deletionArchivedAt: undefined, deletionDeadlineAt: undefined,
    deletionTombstoneId: undefined, eligibleForReplenishment: undefined,
    ownershipSummaryVersion: 1,
    ownershipEventsVersion: 1,
    ownershipHistory,
  });
  await recordVehicleOwnerTypeChange(ctx, vehicle.ownerType, 'system');
  const location = pick(CITIES);
  const orderedPhotos = listingPhotoOrder(model.photos ?? [], listingPhotoSequenceFromKey(listingGameId));
  await ctx.db.insert('listings', {
    gameId: listingGameId, vehicleGameId: vehicle.gameId, brand: vehicle.brand, model: vehicle.model, trim: vehicle.trim,
    year: vehicle.year, mileage: vehicle.mileage, price, location, sellerType: 'system', sellerId: 'system-market', sellerName: 'Sistem Pazarı',
    sellerRating: 5, status: 'active', featured: false, fuel: vehicle.fuel, transmission: vehicle.transmission, color: vehicle.color,
    category: vehicle.category, categoryLabel: vehicle.categoryLabel, bodyType: vehicle.bodyType, model3d: vehicle.model3d,
    mediaStorageIds: orderedPhotos.length ? orderedPhotos : undefined, mediaCount: orderedPhotos.length || undefined,
    sellerDeclaration: declarationFromCondition(vehicle.category, effectiveCondition), usageLabel: vehicle.usageLabel, postedAtLabel: 'Şimdi', publishedAt: now,
    searchTokens: buildListingSearchTokens([
      listingGameId, vehicle.gameId, vehicle.brand, vehicle.model, vehicle.trim,
      vehicle.year, vehicle.mileage, vehicle.fuel, vehicle.transmission, vehicle.color,
      vehicle.categoryLabel, vehicle.bodyType, location, 'Sistem Pazarı',
    ]),
  });
  await incrementMarketCount(ctx, vehicle.brand, vehicle.model, 1, vehicle.category, 'system');
  return { vehicleGameId: vehicle.gameId, listingGameId };
}
