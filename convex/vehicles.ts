import { v } from 'convex/values';
import { query } from './_generated/server';
import { currentPlayer, requirePlayer } from './lib/players';
import { toClientVehicle, resolveVehiclePhotos } from './lib/mappers';
import { blockedPlayerIds } from './lib/blocks';
import { BODY_PARTS, synthesizeCondition } from './lib/inspection';

// Reaktif liste sorgularında istemciye gönderilen azami araç sayısı (bkz. listings.LIST_LIMIT).
const LIST_LIMIT = 250;

// Araç havuzu (piyasa + oyuncu garajları). Reaktif — sahiplik değişince canlı güncellenir.
// Tam tablo taraması yapmaz: sınırlı genel havuz + oyuncunun KENDİ araçları her zaman
// eksiksiz döner (envanter/vitrin/paylaşım ekranları bunlara güvenir).
export const list = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    const blockedIds = player ? await blockedPlayerIds(ctx, player._id) : new Set<string>();
    const pool = await ctx.db.query('vehicles').take(LIST_LIMIT);
    const mine = player
      ? await ctx.db.query('vehicles').withIndex('by_owner', (q) => q.eq('ownerId', player._id)).collect()
      : [];
    const merged = new Map(pool.map((vehicle) => [vehicle._id, vehicle]));
    for (const vehicle of mine) merged.set(vehicle._id, vehicle);
    const visible = [...merged.values()].filter(
      (vehicle) => vehicle.ownerType === 'system' || !blockedIds.has(vehicle.ownerId),
    );
    const photos = await resolveVehiclePhotos(ctx, visible);
    return visible.map((vehicle) => toClientVehicle(vehicle, photos.get(vehicle.model3d ?? '')));
  },
});

// Koleksiyon ekranı: yalnızca nadir/özel/tekil araçlar (by_rarity indeksiyle).
export const collectibles = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    const blockedIds = player ? await blockedPlayerIds(ctx, player._id) : new Set<string>();
    const groups = await Promise.all(
      (['special', 'rare', 'unique'] as const).map((rarity) =>
        ctx.db.query('vehicles').withIndex('by_rarity', (q) => q.eq('rarity', rarity)).take(LIST_LIMIT),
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
      .unique();
    if (!vehicle) return null;
    const player = await currentPlayer(ctx);
    if (player && vehicle.ownerType === 'player' && (await blockedPlayerIds(ctx, player._id)).has(vehicle.ownerId)) return null;
    const photos = await resolveVehiclePhotos(ctx, [vehicle]);
    return toClientVehicle(vehicle, photos.get(vehicle.model3d ?? ''));
  },
});

// Girişli oyuncunun sahip olduğu araçlar.
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const vehicles = await ctx.db
      .query('vehicles')
      .withIndex('by_owner', (q) => q.eq('ownerId', player._id))
      .collect();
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
      .unique();
    if (!vehicle || vehicle.ownerType !== 'player' || vehicle.ownerId !== player._id) {
      throw new Error('Bu aracın kondisyon beyanına erişemezsiniz.');
    }

    const storedCondition = await ctx.db
      .query('vehicleConditions')
      .withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicle.gameId))
      .unique();
    const condition = storedCondition ?? synthesizeCondition(vehicle);
    const bodyParts = Object.fromEntries(BODY_PARTS.map((part) => [part, 'original']));
    for (const part of condition.paintedParts) {
      if (part in bodyParts) bodyParts[part] = 'painted';
    }
    for (const part of condition.replacedParts) {
      if (part in bodyParts) bodyParts[part] = 'replaced';
    }

    const airbagClaim = ['original', 'deployed', 'repaired'].includes(condition.airbagStatus)
      ? condition.airbagStatus
      : 'unknown';
    return {
      vehicleGameId: vehicle.gameId,
      bodyParts,
      damageRecordClaim: condition.damageRecord,
      airbagClaim,
    };
  },
});
