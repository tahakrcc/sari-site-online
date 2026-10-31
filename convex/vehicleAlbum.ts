import { v } from 'convex/values';
import { query } from './_generated/server';
import { mutation } from './functions';
import { requirePlayer } from './lib/players';
import {
  albumMilestones, albumPriceVolume, type AlbumPriceVolume, VEHICLE_ALBUM_BRANDS,
  VEHICLE_ALBUM_FRAME, VEHICLE_ALBUM_MODELS, VEHICLE_ALBUM_VOLUME,
  VEHICLE_ALBUM_EXPANSION_VOLUME, VEHICLE_ALBUM_SECOND_VOLUME, ROAD_VOLUME_MODEL_KEY_SET,
} from '../shared/vehicleAlbum';

const MAX_ALBUM_ROWS = VEHICLE_ALBUM_MODELS.length + 1;
const MAX_EXPANSION_MODELS = 2048;
const priceVolumeValidator = v.object({ volume: v.number(), total: v.number(), completed: v.number(), pending: v.number(), milestones: v.array(v.object({ percent: v.number(), count: v.number(), earned: v.boolean() })) });
const priceRewardId = (volume: AlbumPriceVolume, percent: number) => percent === 100 ? `album-road-v${volume}` : `album-road-v${volume}-${percent}`;
const albumModelValidator = v.object({
  key: v.string(), brand: v.string(), model: v.string(), category: v.string(), baseMarketValue: v.number(),
  volumeId: v.union(v.literal('road-v1'), v.literal('road-expansion'), v.literal('road-v2')),
  state: v.union(v.literal('locked'), v.literal('pending'), v.literal('completed')),
  acquiredAt: v.optional(v.number()), completedAt: v.optional(v.number()),
  photoUrl: v.union(v.string(), v.null()),
});

export const overview = query({
  args: {},
  returns: v.object({
    models: v.array(albumModelValidator),
    brands: v.array(v.string()), total: v.number(), pending: v.number(), completed: v.number(),
    milestones: v.array(v.object({ percent: v.number(), count: v.number(), earned: v.boolean() })),
    milestoneCompleted: v.number(), milestoneTotal: v.number(),
    priceVolumes: v.array(priceVolumeValidator),
    expansion: v.object({ models: v.array(albumModelValidator), total: v.number(), pending: v.number(), completed: v.number() }),
  }),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    const rows = await ctx.db.query('vehicleAlbumEntries')
      .withIndex('by_playerId_and_volumeId', q => q.eq('playerId', player._id).eq('volumeId', VEHICLE_ALBUM_VOLUME))
      .take(MAX_ALBUM_ROWS);
    if (rows.length >= MAX_ALBUM_ROWS) throw new Error('Albüm verisi sınırı aşıldı. Destek ekibine bildirin.');
    const byKey = new Map(rows.map(row => [row.modelKey, row]));
    const models = await Promise.all(VEHICLE_ALBUM_MODELS.map(async model => {
      const row = byKey.get(model.key);
      return {
        ...model, volumeId: VEHICLE_ALBUM_VOLUME,
        state: (row?.state ?? 'locked') as 'locked' | 'pending' | 'completed',
        acquiredAt: row?.acquiredAt,
        completedAt: row?.completedAt,
        photoUrl: row?.photoStorageId ? await ctx.storage.getUrl(row.photoStorageId) : null,
      };
    }));
    const catalogRows = await ctx.db.query('vehicleCatalog').withIndex('by_createdAt').take(MAX_EXPANSION_MODELS + 1);
    if (catalogRows.length > MAX_EXPANSION_MODELS) throw new Error('Albüm kataloğu sınırı aşıldı. Destek ekibine bildirin.');
    const expansionRows = await ctx.db.query('vehicleAlbumEntries')
      .withIndex('by_playerId_and_volumeId', q => q.eq('playerId', player._id).eq('volumeId', VEHICLE_ALBUM_EXPANSION_VOLUME))
      .take(MAX_EXPANSION_MODELS + 1);
    if (expansionRows.length > MAX_EXPANSION_MODELS) throw new Error('Albüm verisi sınırı aşıldı. Destek ekibine bildirin.');
    const secondRows = await ctx.db.query('vehicleAlbumEntries')
      .withIndex('by_playerId_and_volumeId', q => q.eq('playerId', player._id).eq('volumeId', VEHICLE_ALBUM_SECOND_VOLUME))
      .take(MAX_EXPANSION_MODELS + 1);
    if (secondRows.length > MAX_EXPANSION_MODELS) throw new Error('Albüm verisi sınırı aşıldı. Destek ekibine bildirin.');
    const expansionByKey = new Map(expansionRows.map(row => [row.modelKey, row]));
    const secondByKey = new Map(secondRows.map(row => [row.modelKey, row]));
    const expansionKeys = new Set<string>();
    const addedCatalogModels = catalogRows
      .filter(model => {
        if (ROAD_VOLUME_MODEL_KEY_SET.has(model.model3d) || expansionKeys.has(model.model3d)) return false;
        expansionKeys.add(model.model3d);
        return true;
      });
    const renderCatalogModels = (catalog: typeof addedCatalogModels, byKey: typeof expansionByKey, volumeId: typeof VEHICLE_ALBUM_EXPANSION_VOLUME | typeof VEHICLE_ALBUM_SECOND_VOLUME) => Promise.all(
      catalog.map(async model => {
        const row = byKey.get(model.model3d);
        return {
          key: model.model3d, brand: model.brand, model: model.model, category: model.category, baseMarketValue: model.baseMarketValue, volumeId,
          state: (row?.state ?? 'locked') as 'locked' | 'pending' | 'completed',
          acquiredAt: row?.acquiredAt, completedAt: row?.completedAt,
          photoUrl: row?.photoStorageId ? await ctx.storage.getUrl(row.photoStorageId) : null,
        };
      }));
    const [firstAddedModels, secondModels] = await Promise.all([
      renderCatalogModels(addedCatalogModels.filter(model => model.albumVolume !== VEHICLE_ALBUM_SECOND_VOLUME), expansionByKey, VEHICLE_ALBUM_EXPANSION_VOLUME),
      renderCatalogModels(addedCatalogModels.filter(model => model.albumVolume === VEHICLE_ALBUM_SECOND_VOLUME), secondByKey, VEHICLE_ALBUM_SECOND_VOLUME),
    ]);
    const milestoneCompleted = rows.filter(row => row.state === 'completed').length;
    const completed = milestoneCompleted + expansionRows.filter(row => row.state === 'completed').length;
    const allModels = [...models, ...firstAddedModels, ...secondModels];
    const priceVolumes = ([1, 2, 3] as const).map(volume => {
      const entries = allModels.filter(model => albumPriceVolume(model.baseMarketValue) === volume);
      const photoCount = entries.filter(model => model.state === 'completed').length;
      return {
        volume, total: entries.length, completed: photoCount,
        pending: entries.filter(model => model.state === 'pending').length,
        milestones: albumMilestones(entries.length).map(m => ({ ...m, earned: entries.length > 0 && photoCount >= m.count })),
      };
    });
    return {
      models: [...models, ...firstAddedModels], brands: VEHICLE_ALBUM_BRANDS, total: models.length + firstAddedModels.length,
      pending: rows.filter(row => row.state === 'pending').length + expansionRows.filter(row => row.state === 'pending').length, completed,
      milestones: albumMilestones().map(m => ({ ...m, earned: milestoneCompleted >= m.count })),
      milestoneCompleted, milestoneTotal: VEHICLE_ALBUM_MODELS.length,
      priceVolumes,
      expansion: {
        models: secondModels, total: secondModels.length,
        pending: secondRows.filter(row => row.state === 'pending').length,
        completed: secondRows.filter(row => row.state === 'completed').length,
      },
    };
  },
});

export const pendingCount = query({
  args: {},
  returns: v.number(),
  handler: async ctx => {
    const player = await requirePlayer(ctx);
    const [firstVolume, expansion, second] = await Promise.all([
      ctx.db.query('vehicleAlbumEntries').withIndex('by_playerId_and_volumeId_and_state', q =>
        q.eq('playerId', player._id).eq('volumeId', VEHICLE_ALBUM_VOLUME).eq('state', 'pending')).take(MAX_ALBUM_ROWS),
      ctx.db.query('vehicleAlbumEntries').withIndex('by_playerId_and_volumeId_and_state', q =>
        q.eq('playerId', player._id).eq('volumeId', VEHICLE_ALBUM_EXPANSION_VOLUME).eq('state', 'pending')).take(MAX_EXPANSION_MODELS + 1),
      ctx.db.query('vehicleAlbumEntries').withIndex('by_playerId_and_volumeId_and_state', q =>
        q.eq('playerId', player._id).eq('volumeId', VEHICLE_ALBUM_SECOND_VOLUME).eq('state', 'pending')).take(MAX_EXPANSION_MODELS + 1),
    ]);
    return firstVolume.length + expansion.length + second.length;
  },
});

export const completePhoto = mutation({
  args: { modelKey: v.string(), storageId: v.id('_storage'), volumeId: v.optional(v.union(v.literal('road-v1'), v.literal('road-expansion'), v.literal('road-v2'))) },
  returns: v.object({ completed: v.number(), newlyCompleted: v.boolean(), unlocked: v.array(v.string()) }),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const firstVolumeModel = ROAD_VOLUME_MODEL_KEY_SET.has(args.modelKey);
    const catalog = firstVolumeModel ? null
      : await ctx.db.query('vehicleCatalog').withIndex('by_model3d', q => q.eq('model3d', args.modelKey)).first();
    if (!firstVolumeModel && !catalog) throw new Error('Albüm modeli bulunamadı.');
    // Derive the saved volume from the catalog. Older clients may still send
    // road-v1 for a legacy addition now shown in Cilt I, or road-expansion for Cilt II.
    const volumeId = firstVolumeModel ? VEHICLE_ALBUM_VOLUME
      : catalog?.albumVolume === VEHICLE_ALBUM_SECOND_VOLUME ? VEHICLE_ALBUM_SECOND_VOLUME : VEHICLE_ALBUM_EXPANSION_VOLUME;
    const row = await ctx.db.query('vehicleAlbumEntries')
      .withIndex('by_playerId_and_volumeId_and_modelKey', q =>
        q.eq('playerId', player._id).eq('volumeId', volumeId).eq('modelKey', args.modelKey))
      .unique();
    if (!row) throw new Error('Bu model için çekim hakkınız bulunmuyor.');
    const rows = await ctx.db.query('vehicleAlbumEntries')
      .withIndex('by_playerId_and_volumeId', q => q.eq('playerId', player._id).eq('volumeId', volumeId))
      .take(volumeId === VEHICLE_ALBUM_VOLUME ? MAX_ALBUM_ROWS : MAX_EXPANSION_MODELS + 1);
    if (rows.length >= (volumeId === VEHICLE_ALBUM_VOLUME ? MAX_ALBUM_ROWS : MAX_EXPANSION_MODELS + 1)) throw new Error('Albüm verisi sınırı aşıldı.');
    if (row.state === 'completed') {
      return { completed: rows.filter(item => item.state === 'completed').length, newlyCompleted: false, unlocked: [] };
    }
    const upload = await ctx.db.query('listingMediaUploads')
      .withIndex('by_storage', q => q.eq('storageId', args.storageId)).unique();
    if (!upload || upload.playerId !== player._id || upload.claimedAt || upload.contentType !== 'image/jpeg') {
      throw new Error('Albüm fotoğrafı doğrulanamadı veya başka yerde kullanılmış.');
    }
    const now = Date.now();
    await ctx.db.patch(upload._id, { claimedAt: now, cleanupAt: undefined });
    await ctx.db.patch(row._id, { state: 'completed', completedAt: now, photoStorageId: args.storageId });
    const completed = rows.filter(item => item.state === 'completed').length + 1;
    const achievementIds = new Set(player.achievements.map(item => item.id));
    const unlocked: string[] = [];
    const achievements = [...player.achievements];
    const award = (id: string, title: string, description: string) => {
      if (achievementIds.has(id)) return;
      achievementIds.add(id);
      unlocked.push(id);
      achievements.push({ id, title, description, unlockedAt: new Date(now).toISOString() });
    };
    if (volumeId === VEHICLE_ALBUM_VOLUME) {
      for (const brand of VEHICLE_ALBUM_BRANDS) {
        const keys = VEHICLE_ALBUM_MODELS.filter(model => model.brand === brand).map(model => model.key);
        if (keys.every(key => key === args.modelKey || rows.some(item => item.modelKey === key && item.state === 'completed'))) {
          award(`album-brand-${brand.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, `${brand} Damgası`, `${brand} modellerinin fotoğraflarını tamamladın.`);
        }
      }
    }
    const unlockedProfileFrames = [...player.unlockedProfileFrames];
    const catalogRows = await ctx.db.query('vehicleCatalog').withIndex('by_createdAt').take(MAX_EXPANSION_MODELS + 1);
    if (catalogRows.length > MAX_EXPANSION_MODELS) throw new Error('Albüm kataloğu sınırı aşıldı.');
    const [firstRows, expansionRows, secondRows] = await Promise.all([
      volumeId === VEHICLE_ALBUM_VOLUME ? Promise.resolve(rows) : ctx.db.query('vehicleAlbumEntries').withIndex('by_playerId_and_volumeId', q => q.eq('playerId', player._id).eq('volumeId', VEHICLE_ALBUM_VOLUME)).take(MAX_ALBUM_ROWS),
      volumeId === VEHICLE_ALBUM_EXPANSION_VOLUME ? Promise.resolve(rows) : ctx.db.query('vehicleAlbumEntries').withIndex('by_playerId_and_volumeId', q => q.eq('playerId', player._id).eq('volumeId', VEHICLE_ALBUM_EXPANSION_VOLUME)).take(MAX_EXPANSION_MODELS + 1),
      volumeId === VEHICLE_ALBUM_SECOND_VOLUME ? Promise.resolve(rows) : ctx.db.query('vehicleAlbumEntries').withIndex('by_playerId_and_volumeId', q => q.eq('playerId', player._id).eq('volumeId', VEHICLE_ALBUM_SECOND_VOLUME)).take(MAX_EXPANSION_MODELS + 1),
    ]);
    const priceByKey = new Map<string, number>([
      ...catalogRows.map(model => [model.model3d, model.baseMarketValue] as const),
      ...VEHICLE_ALBUM_MODELS.map(model => [model.key, model.baseMarketValue] as const),
    ]);
    const currentPrice = priceByKey.get(args.modelKey);
    if (currentPrice !== undefined) {
      const priceVolume = albumPriceVolume(currentPrice);
      const keys = [...priceByKey].filter(([, price]) => albumPriceVolume(price) === priceVolume).map(([key]) => key);
      const completedKeys = new Set([...firstRows, ...expansionRows, ...secondRows].filter(item => item.state === 'completed').map(item => item.modelKey));
      completedKeys.add(args.modelKey);
      const priceCompleted = keys.filter(key => completedKeys.has(key)).length;
      for (const milestone of albumMilestones(keys.length)) {
        if (priceCompleted < milestone.count) continue;
        const rewardId = priceRewardId(priceVolume, milestone.percent);
        award(rewardId, `Cilt ${priceVolume} %${milestone.percent}`, `Cilt ${priceVolume} fotoğraf hedefi.`);
      }
      if (keys.length > 0 && priceCompleted === keys.length) {
        const frame = priceVolume === 1 ? VEHICLE_ALBUM_FRAME : priceVolume === 2 ? 'album-collector-v2' : 'album-collector-v3';
        if (!unlockedProfileFrames.includes(frame)) unlockedProfileFrames.push(frame);
      }
    }
    if (unlocked.length || unlockedProfileFrames.length !== player.unlockedProfileFrames.length) {
      await ctx.db.patch(player._id, { achievements, unlockedProfileFrames });
    }
    return { completed, newlyCompleted: true, unlocked };
  },
});
