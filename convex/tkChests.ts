import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { internalQuery, query } from './_generated/server';
import { internalMutation, mutation } from './functions';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { currentPlayer, requirePlayer, assertPlayerCanTrade } from './lib/players';
import { requireAdmin, recordAdminAction } from './lib/admin';
import { consumeAdminImages } from './uploadSecurity';
import { assertGalleryInventorySpace, transferVehicle } from './lib/trade';
import { changeTkBalance, tkFeatureEnabled } from './lib/weeklyBrandCore';
import { insertVehicleWithMetrics } from './lib/metrics';
import { assertChestInventorySpace } from './lib/chestInventory';
import { synthesizeCondition } from './lib/inspection';
import { CHEST_DEFAULTS, CHEST_TIERS, pickWeightedIndex } from '../shared/tkChests';
import { chestExclusionReason, chestTierForCandidate, recommendedChestPools, MAX_RECOMMENDED_CHEST_ENTRIES } from '../shared/tkChestRecommendations';
import { calendarDayKey } from './lib/calendar';
import { checkRateLimit } from './lib/rateLimit';

const tierValidator = v.union(v.literal('city'), v.literal('garage'), v.literal('prestige'));
const templateValidator = v.object({ minYear: v.number(), maxYear: v.number(),
  minMileage: v.number(), maxMileage: v.number(), minCondition: v.number(), maxCondition: v.number() });
const yearValueValidator = v.object({ year: v.number(), marketValue: v.number() });
type ChestTemplate = NonNullable<Doc<'tkChestEntries'>['template']>;
const MAX_ENTRIES = MAX_RECOMMENDED_CHEST_ENTRIES;
const WEIGHT_TOTAL = 10_000;

async function eligibleCatalog(ctx: MutationCtx, catalogId: Id<'vehicleCatalog'>) {
  const catalog = await ctx.db.get(catalogId);
  if (!catalog || !catalog.model3d || !catalog.photos?.length || !validCatalogValues(catalog)) {
    throw new Error('Sandığa yalnızca fotoğrafı ve 3D modeli bulunan katalog araçları eklenebilir.');
  }
  const model = await ctx.db.query('vehicleModels').withIndex('by_slug', q => q.eq('slug', catalog.model3d)).unique();
  if (!model || !await ctx.db.system.get('_storage', model.storageId) || !await ctx.db.system.get('_storage', catalog.photos[0])) {
    throw new Error(`${catalog.brand} ${catalog.model} için fotoğraf veya 3D dosyası bulunamadı.`);
  }
  return catalog;
}

function validCatalogValues(catalog: Doc<'vehicleCatalog'>) {
  return Number.isFinite(catalog.baseMarketValue) && catalog.baseMarketValue > 0
    && (!catalog.yearsData?.length || catalog.yearsData.every(row => Number.isSafeInteger(row.year)
      && row.year >= 1900 && row.year <= 2100
      && Number.isFinite(row.marketValue) && row.marketValue > 0));
}

function snapshotFromCatalog(catalog: Doc<'vehicleCatalog'>) {
  return {
    brand: catalog.brand, model: catalog.model, category: catalog.category, bodyType: catalog.bodyType,
    defaultFuel: catalog.defaultFuel, defaultTransmission: catalog.defaultTransmission,
    model3d: catalog.model3d, photoStorageId: catalog.photos![0],
    baseMarketValue: catalog.baseMarketValue,
    yearsData: catalog.yearsData?.map(({ year, marketValue }) => ({ year, marketValue })),
  };
}

function defaultTemplate(item: Pick<Doc<'vehicleCatalog'>, 'yearsData'>): ChestTemplate {
  const years = item.yearsData?.length ? item.yearsData.map(row => row.year) : [2024];
  return { minYear: Math.min(...years), maxYear: Math.max(...years),
    minMileage: 15_000, maxMileage: 135_000, minCondition: 45, maxCondition: 98 };
}

function validateTemplate(item: Pick<Doc<'vehicleCatalog'>, 'yearsData'>, template: ChestTemplate) {
  const ranges: Array<[number, number, number, number]> = [
    [template.minYear, template.maxYear, 1900, new Date().getFullYear() + 1],
    [template.minMileage, template.maxMileage, 0, 1_000_000],
    [template.minCondition, template.maxCondition, 45, 98],
  ];
  if (ranges.some(([min, max, floor, ceiling]) => !Number.isSafeInteger(min) || !Number.isSafeInteger(max)
    || min < floor || max > ceiling || min > max)) throw new Error('Sandık araç şablonundaki yıl, kilometre veya kondisyon aralığı geçersiz.');
  if (item.yearsData?.length && !item.yearsData.some(row => row.year >= template.minYear && row.year <= template.maxYear)) {
    throw new Error('Seçilen yıl aralığında bu model için katalog fiyatı yok.');
  }
}

function valueRange(item: Pick<Doc<'vehicleCatalog'>, 'baseMarketValue' | 'yearsData'>, template?: ChestTemplate) {
  const values = (item.yearsData?.length ? item.yearsData
    .filter(year => !template || (year.year >= template.minYear && year.year <= template.maxYear))
    .map(year => year.marketValue) : [item.baseMarketValue])
    .filter(value => Number.isFinite(value) && value > 0);
  if (!values.length) return { minMarketValue: 0, maxMarketValue: 0, expectedMarketValue: 0 };
  return { minMarketValue: Math.min(...values), maxMarketValue: Math.max(...values),
    expectedMarketValue: Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) };
}

function chestPolicyValue(item: Pick<Doc<'vehicleCatalog'>, 'baseMarketValue' | 'yearsData'>) {
  return Math.max(item.baseMarketValue, ...(item.yearsData?.map(row => row.marketValue) ?? []));
}

async function currentChestPhoto(ctx: MutationCtx | QueryCtx, catalogId: Id<'vehicleCatalog'>,
  model3d: string, photoStorageId: Id<'_storage'>): Promise<Id<'_storage'> | null> {
  if (await ctx.db.system.get('_storage', photoStorageId)) return photoStorageId;
  const catalog = await ctx.db.get(catalogId);
  if (catalog?.model3d !== model3d) return null;
  for (const photo of catalog.photos ?? []) {
    if (await ctx.db.system.get('_storage', photo)) return photo;
  }
  return null;
}

async function availableSnapshot(ctx: MutationCtx, catalogId: Id<'vehicleCatalog'>,
  snapshot: NonNullable<Doc<'tkChestEntries'>['snapshot']>) {
  const model = await ctx.db.query('vehicleModels').withIndex('by_slug', q => q.eq('slug', snapshot.model3d)).unique();
  const photoStorageId = await currentChestPhoto(ctx, catalogId, snapshot.model3d, snapshot.photoStorageId);
  if (!model || !await ctx.db.system.get('_storage', model.storageId) || !photoStorageId) {
    throw new Error('Sandıktaki aracın fotoğrafı veya 3D dosyası artık erişilebilir değil.');
  }
  return photoStorageId === snapshot.photoStorageId ? snapshot : { ...snapshot, photoStorageId };
}

async function recommendedCatalog(ctx: QueryCtx | MutationCtx) {
  const rows = await ctx.db.query('vehicleCatalog').withIndex('by_createdAt').order('desc').take(150);
  const eligible = await Promise.all(rows.map(async row => {
    if (!row.model3d || !row.photos?.length || !validCatalogValues(row)) return null;
    const model = await ctx.db.query('vehicleModels').withIndex('by_slug', q => q.eq('slug', row.model3d)).unique();
    if (!model || !await ctx.db.system.get('_storage', model.storageId)
      || !await ctx.db.system.get('_storage', row.photos[0])) return null;
    return row;
  }));
  return eligible.filter((row): row is NonNullable<typeof row> => row !== null);
}

const recommendationResult = v.array(v.object({ tier: tierValidator, status: v.union(v.literal('ready'), v.literal('missing_band'), v.literal('existing'), v.literal('staged')),
  entries: v.array(v.object({ catalogId: v.id('vehicleCatalog'), brand: v.string(), model: v.string(), marketValue: v.number(), weight: v.number(),
    minMarketValue: v.number(), maxMarketValue: v.number(), expectedMarketValue: v.number(),
    availableYears: v.array(v.number()), yearValues: v.array(yearValueValidator), template: templateValidator })) }));

async function recommendationRows(ctx: QueryCtx | MutationCtx) {
  const catalog = await recommendedCatalog(ctx);
  const byId = new Map(catalog.map(row => [String(row._id), row]));
  const pools = recommendedChestPools(catalog.map(row => ({ id: String(row._id), brand: row.brand, model: row.model,
    category: row.category, marketValue: chestPolicyValue(row) })));
  return CHEST_TIERS.map(tier => ({ tier, status: pools[tier] ? 'ready' as const : 'missing_band' as const,
    entries: pools[tier]?.flatMap(entry => {
      const row = byId.get(entry.id);
      return row ? [{ catalogId: row._id, brand: row.brand, model: row.model,
        marketValue: row.baseMarketValue, weight: entry.weight, ...valueRange(row),
        availableYears: row.yearsData?.map(year => year.year) ?? [2024],
        yearValues: row.yearsData ?? [], template: defaultTemplate(row) }] : [];
    }) ?? [] }));
}

export const adminRecommendedPools = query({
  args: {}, returns: recommendationResult,
  handler: async ctx => {
    await requireAdmin(ctx);
    return recommendationRows(ctx);
  },
});

// Operations-only preview and local draft staging. Drafts stay unpublished until an admin reviews and enables them.
export const previewRecommendedPools = internalQuery({
  args: {}, returns: recommendationResult,
  handler: recommendationRows,
});

export const stageRecommendedPools = internalMutation({
  args: {}, returns: recommendationResult,
  handler: async ctx => {
    const recommendations = await recommendationRows(ctx);
    const now = Date.now();
    const results = [];
    for (const recommendation of recommendations) {
      const existing = await ctx.db.query('tkChestConfigs').withIndex('by_tier', q => q.eq('tier', recommendation.tier)).unique();
      const prior = await ctx.db.query('tkChestEntries').withIndex('by_tier', q => q.eq('tier', recommendation.tier)).first();
      if (existing || prior) { results.push({ ...recommendation, status: 'existing' as const }); continue; }
      if (recommendation.status === 'missing_band') { results.push(recommendation); continue; }
      await ctx.db.insert('tkChestConfigs', { tier: recommendation.tier, name: CHEST_DEFAULTS[recommendation.tier].name,
        price: CHEST_DEFAULTS[recommendation.tier].price, published: false, version: 1, updatedAt: now });
      for (const entry of recommendation.entries) {
        const catalog = await ctx.db.get(entry.catalogId);
        if (!catalog) throw new Error('Önerilen sandık aracı katalogdan silindi.');
        await ctx.db.insert('tkChestEntries', { tier: recommendation.tier, catalogId: entry.catalogId,
          weight: entry.weight, template: defaultTemplate(catalog), snapshot: snapshotFromCatalog(catalog) });
      }
      results.push({ ...recommendation, status: 'staged' as const });
    }
    return results;
  },
});

export const adminCatalog = query({
  args: { paginationOpts: paginationOptsValidator, search: v.optional(v.string()) },
  returns: paginationResultValidator(v.object({
    id: v.id('vehicleCatalog'), brand: v.string(), model: v.string(),
    marketValue: v.number(), minMarketValue: v.number(), maxMarketValue: v.number(),
    expectedMarketValue: v.number(), availableYears: v.array(v.number()), yearValues: v.array(yearValueValidator),
    eligible: v.boolean(), model3d: v.string(), recommendedTier: v.union(tierValidator, v.null()),
    exclusionReason: v.union(v.string(), v.null()),
  })),
  handler: async (ctx, { paginationOpts, search }) => {
    await requireAdmin(ctx);
    const term = search?.trim().toLocaleLowerCase('tr-TR') ?? '';
    if (term.length > 60) throw new Error('Katalog araması çok uzun.');
    const result = term
      ? await ctx.db.query('vehicleCatalog').withSearchIndex('search_text', q => q.search('searchText', term)).paginate(paginationOpts)
      : await ctx.db.query('vehicleCatalog').withIndex('by_createdAt').order('desc').paginate(paginationOpts);
    return { ...result, page: await Promise.all(result.page.map(async row => {
      const model = row.model3d ? await ctx.db.query('vehicleModels').withIndex('by_slug', q => q.eq('slug', row.model3d)).unique() : null;
      const assetsReady = !!row.photos?.length && !!model && validCatalogValues(row)
        && !!await ctx.db.system.get('_storage', row.photos[0]) && !!await ctx.db.system.get('_storage', model.storageId);
      const policyValue = chestPolicyValue(row);
      const exclusionReason = chestExclusionReason({ category: row.category, marketValue: policyValue });
      return { id: row._id, brand: row.brand, model: row.model, marketValue: row.baseMarketValue,
        ...valueRange(row), availableYears: row.yearsData?.map(year => year.year) ?? [2024],
        yearValues: row.yearsData ?? [],
        model3d: row.model3d, eligible: assetsReady && !exclusionReason,
        recommendedTier: chestTierForCandidate({ category: row.category, marketValue: policyValue }), exclusionReason };
    })) };
  },
});

export const adminSettings = query({
  args: {},
  returns: v.array(v.object({ tier: tierValidator, name: v.string(), artworkStorageId: v.optional(v.id('_storage')),
    artworkUrl: v.optional(v.string()), price: v.number(), published: v.boolean(), version: v.number(), opened: v.number(), spentTokens: v.number(),
    entries: v.array(v.object({ catalogId: v.id('vehicleCatalog'), brand: v.string(), model: v.string(), weight: v.number(),
      marketValue: v.number(), minMarketValue: v.number(), maxMarketValue: v.number(), expectedMarketValue: v.number(),
      availableYears: v.array(v.number()), yearValues: v.array(yearValueValidator), template: templateValidator })) })),
  handler: async ctx => {
    await requireAdmin(ctx);
    return await Promise.all(CHEST_TIERS.map(async tier => {
      const config = await ctx.db.query('tkChestConfigs').withIndex('by_tier', q => q.eq('tier', tier)).unique();
      const stats = await ctx.db.query('tkChestStats').withIndex('by_tier', q => q.eq('tier', tier)).unique();
      const entries = await ctx.db.query('tkChestEntries').withIndex('by_tier', q => q.eq('tier', tier)).take(MAX_ENTRIES + 1);
      return { tier, name: config?.name ?? CHEST_DEFAULTS[tier].name, artworkStorageId: config?.artworkStorageId,
        artworkUrl: config?.artworkStorageId ? (await ctx.storage.getUrl(config.artworkStorageId)) ?? undefined : undefined,
        price: config?.price ?? CHEST_DEFAULTS[tier].price, published: config?.published ?? false,
        version: config?.version ?? 0, opened: stats?.opened ?? 0, spentTokens: stats?.spentTokens ?? 0,
        entries: (await Promise.all(entries.map(async entry => {
          const catalog = entry.snapshot ? null : await ctx.db.get(entry.catalogId);
          const item = entry.snapshot ?? catalog;
          const template = item ? entry.template ?? defaultTemplate(item) : null;
          return item ? { catalogId: entry.catalogId, brand: item.brand, model: item.model,
            weight: entry.weight, marketValue: item.baseMarketValue, ...valueRange(item, template ?? undefined),
            availableYears: item.yearsData?.map(year => year.year) ?? [2024],
            yearValues: item.yearsData ?? [], template: template! } : null;
        }))).filter((entry): entry is NonNullable<typeof entry> => entry !== null) };
    }));
  },
});

export const adminOpens = query({
  args: { tier: tierValidator, paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(v.object({
    requestId: v.string(), player: v.string(), vehicleGameId: v.string(),
    brand: v.string(), model: v.string(), price: v.number(),
    configVersion: v.number(), openedAt: v.number(),
  })),
  handler: async (ctx, { tier, paginationOpts }) => {
    await requireAdmin(ctx);
    const rows = await ctx.db.query('tkChestOpens').withIndex('by_tier_openedAt', q => q.eq('tier', tier))
      .order('desc').paginate(paginationOpts);
    return { ...rows, page: await Promise.all(rows.page.map(async row => {
      const [player, catalog] = await Promise.all([ctx.db.get(row.playerId), row.reward ? null : ctx.db.get(row.catalogId)]);
      return { requestId: row.requestId, player: player?.username ?? 'Silinmiş oyuncu',
        vehicleGameId: row.vehicleGameId, brand: row.reward?.brand ?? catalog?.brand ?? 'Silinmiş',
        model: row.reward?.model ?? catalog?.model ?? 'model',
        price: row.price, configVersion: row.configVersion, openedAt: row.openedAt };
    })) };
  },
});

export const saveSettings = mutation({
  args: { tier: tierValidator, name: v.optional(v.string()), artworkStorageId: v.optional(v.union(v.id('_storage'), v.null())),
    price: v.number(), published: v.boolean(),
    entries: v.array(v.object({ catalogId: v.id('vehicleCatalog'), weight: v.number(),
      template: v.optional(templateValidator) })) },
  returns: v.number(),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    if (!Number.isSafeInteger(args.price) || args.price < 1 || args.price > 100_000) throw new Error('Sandık fiyatı 1–100.000 TK arasında olmalı.');
    if (args.entries.length > MAX_ENTRIES) throw new Error(`Bir sandıkta en fazla ${MAX_ENTRIES} araç olabilir.`);
    const seen = new Set<string>();
    const prepared: Array<{ catalogId: Id<'vehicleCatalog'>; weight: number; template: ChestTemplate;
      snapshot: ReturnType<typeof snapshotFromCatalog> }> = [];
    let total = 0;
    for (const entry of args.entries) {
      if (seen.has(entry.catalogId)) throw new Error('Aynı model bir sandıkta iki kez bulunamaz.');
      seen.add(entry.catalogId);
      if (!Number.isSafeInteger(entry.weight) || entry.weight < 1 || entry.weight > WEIGHT_TOTAL) throw new Error('Araç olasılığı geçersiz.');
      total += entry.weight;
      const catalog = await eligibleCatalog(ctx, entry.catalogId);
      const policyValue = chestPolicyValue(catalog);
      const recommendedTier = chestTierForCandidate({ category: catalog.category, marketValue: policyValue });
      if (recommendedTier !== args.tier) {
        throw new Error(chestExclusionReason({ category: catalog.category, marketValue: policyValue })
          ?? `${catalog.brand} ${catalog.model} yalnızca ${CHEST_DEFAULTS[recommendedTier!].name} için uygundur.`);
      }
      const template = entry.template ?? defaultTemplate(catalog);
      validateTemplate(catalog, template);
      prepared.push({ catalogId: entry.catalogId, weight: entry.weight, template,
        snapshot: snapshotFromCatalog(catalog) });
    }
    if (args.published && (args.entries.length === 0 || total !== WEIGHT_TOTAL)) throw new Error('Yayımlamak için araç olasılıkları toplamı %100 olmalı.');
    const existing = await ctx.db.query('tkChestConfigs').withIndex('by_tier', q => q.eq('tier', args.tier)).unique();
    const name = (args.name ?? existing?.name ?? CHEST_DEFAULTS[args.tier].name).trim();
    if (name.length < 3 || name.length > 32) throw new Error('Sandık adı 3–32 karakter olmalı.');
    const artworkStorageId = args.artworkStorageId === undefined ? existing?.artworkStorageId : args.artworkStorageId ?? undefined;
    if (artworkStorageId && artworkStorageId !== existing?.artworkStorageId) {
      await consumeAdminImages(ctx, admin._id, 'tk_chest_artwork', args.tier, [artworkStorageId]);
    }
    const version = (existing?.version ?? 0) + 1;
    const now = Date.now();
    if (existing) await ctx.db.patch(existing._id, { name, artworkStorageId, price: args.price, published: args.published, version, updatedAt: now });
    else await ctx.db.insert('tkChestConfigs', { tier: args.tier, name, artworkStorageId, price: args.price, published: args.published, version, updatedAt: now });
    const prior = await ctx.db.query('tkChestEntries').withIndex('by_tier', q => q.eq('tier', args.tier)).take(MAX_ENTRIES + 1);
    for (const entry of prior) await ctx.db.delete(entry._id);
    for (const entry of prepared) await ctx.db.insert('tkChestEntries', { tier: args.tier, ...entry });
    await recordAdminAction(ctx, admin, { action: 'save_tk_chest', detail: `${args.tier}; version=${version}; price=${args.price}; published=${args.published}; items=${args.entries.length}` });
    return version;
  },
});

export const catalog = query({
  args: {},
  returns: v.array(v.object({ tier: tierValidator, name: v.string(), artworkUrl: v.optional(v.string()), price: v.number(), version: v.number(),
    entries: v.array(v.object({ catalogId: v.id('vehicleCatalog'), brand: v.string(), model: v.string(), weight: v.number(), marketValue: v.number(),
      model3d: v.string(), category: v.string() })) })),
  handler: async ctx => {
    if (!await tkFeatureEnabled(ctx)) return [];
    return (await Promise.all(CHEST_TIERS.map(async tier => {
      const config = await ctx.db.query('tkChestConfigs').withIndex('by_tier', q => q.eq('tier', tier)).unique();
      if (!config?.published) return null;
      const rows = await ctx.db.query('tkChestEntries').withIndex('by_tier', q => q.eq('tier', tier)).take(MAX_ENTRIES + 1);
      const entries = (await Promise.all(rows.map(async row => {
        const catalog = row.snapshot ? null : await ctx.db.get(row.catalogId);
        const item = row.snapshot ?? catalog;
        if (!item) return null;
        return { catalogId: row.catalogId, brand: item.brand, model: item.model,
          weight: row.weight, marketValue: item.baseMarketValue, model3d: item.model3d,
          category: item.category };
      }))).filter((entry): entry is NonNullable<typeof entry> => entry !== null);
      if (entries.length !== rows.length || entries.length === 0 || entries.reduce((sum, entry) => sum + entry.weight, 0) !== WEIGHT_TOTAL) return null;
      return { tier, name: config.name ?? CHEST_DEFAULTS[tier].name,
        artworkUrl: config.artworkStorageId ? (await ctx.storage.getUrl(config.artworkStorageId)) ?? undefined : undefined,
        price: config.price, version: config.version, entries };
    }))).filter((chest): chest is NonNullable<typeof chest> => chest !== null);
  },
});

const receiptValidator = v.object({ requestId: v.string(), tier: tierValidator, vehicleGameId: v.string(),
  brand: v.string(), model: v.string(), model3d: v.string(), category: v.string(),
  year: v.number(), mileage: v.number(), marketValue: v.number(),
  photoUrl: v.optional(v.string()), balance: v.number(), price: v.number(), configVersion: v.number(),
  delivered: v.boolean() });

async function receipt(ctx: MutationCtx | QueryCtx, row: Doc<'tkChestOpens'>) {
  if (row.reward) {
    const photoStorageId = await currentChestPhoto(ctx, row.catalogId, row.reward.model3d, row.reward.photoStorageId);
    return {
    requestId: row.requestId, tier: row.tier, vehicleGameId: row.vehicleGameId,
    brand: row.reward.brand, model: row.reward.model, model3d: row.reward.model3d,
    category: row.reward.category, year: row.reward.year, mileage: row.reward.mileage,
    marketValue: row.reward.marketValue,
    photoUrl: photoStorageId ? (await ctx.storage.getUrl(photoStorageId)) ?? undefined : undefined,
    balance: row.balanceAfter, price: row.price, configVersion: row.configVersion,
    delivered: row.deliveryState !== 'pending',
    };
  }
  const catalog = await ctx.db.get(row.catalogId);
  const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', row.vehicleGameId)).unique();
  if (!catalog || !vehicle) throw new Error('Sandık makbuzu bulunamadı.');
  return { requestId: row.requestId, tier: row.tier, vehicleGameId: row.vehicleGameId,
    brand: catalog.brand, model: catalog.model, model3d: catalog.model3d, category: catalog.category,
    year: vehicle.year, mileage: vehicle.mileage, marketValue: vehicle.marketValue,
    photoUrl: catalog.photos?.[0] ? (await ctx.storage.getUrl(catalog.photos[0])) ?? undefined : undefined,
    balance: row.balanceAfter, price: row.price, configVersion: row.configVersion, delivered: true };
}

// The free City chest is separate from TK purchases. The signed AdMob callback
// is the only production path that can complete this daily entitlement.
export const dailyAdStatus = query({
  args: { refreshDay: v.optional(v.string()) },
  returns: v.object({ usedToday: v.boolean(), pendingNonce: v.optional(v.string()) }),
  handler: async ctx => {
    const player = await requirePlayer(ctx);
    const day = await ctx.db.query('tkChestAdDays').withIndex('by_player_day', q =>
      q.eq('playerId', player._id).eq('dayKey', calendarDayKey(Date.now()))).unique();
    return { usedToday: !!day?.completedAt, pendingNonce: day && !day.completedAt && day.expiresAt > Date.now()
      ? day.nonce : undefined };
  },
});

export const createAdIntent = mutation({
  args: {},
  returns: v.object({ nonce: v.string(), accountToken: v.string(), expiresAt: v.number(), resumed: v.boolean() }),
  handler: async ctx => {
    const player = await requirePlayer(ctx);
    assertPlayerCanTrade(player);
    await checkRateLimit(ctx, player._id, 'tkChestAdIntent', 6, 60_000);
    if (player.role !== 'player' && player.role !== 'owner') throw new Error('Sandıklar oyuncular içindir.');
    if (!await tkFeatureEnabled(ctx)) throw new Error('TK Jetonu mağazası kapalı.');
    await assertChestInventorySpace(ctx, player._id);
    const config = await ctx.db.query('tkChestConfigs').withIndex('by_tier', q => q.eq('tier', 'city')).unique();
    if (!config?.published) throw new Error('Şehir Sandığı şu anda kapalı.');
    const entries = await ctx.db.query('tkChestEntries').withIndex('by_tier', q => q.eq('tier', 'city')).take(MAX_ENTRIES + 1);
    if (!entries.length || entries.length > MAX_ENTRIES || entries.reduce((sum, row) => sum + row.weight, 0) !== WEIGHT_TOTAL) {
      throw new Error('Sandık ödülleri henüz hazır değil.');
    }
    await Promise.all(entries.map(async entry => {
      const snapshot = entry.snapshot ?? snapshotFromCatalog(await eligibleCatalog(ctx, entry.catalogId));
      if (chestTierForCandidate({ category: snapshot.category, marketValue: chestPolicyValue(snapshot) }) !== 'city') {
        throw new Error('Sandık havuzu güncelleniyor.');
      }
      await availableSnapshot(ctx, entry.catalogId, snapshot);
    }));
    const now = Date.now();
    const dayKey = calendarDayKey(now);
    const existing = await ctx.db.query('tkChestAdDays').withIndex('by_player_day', q =>
      q.eq('playerId', player._id).eq('dayKey', dayKey)).unique();
    if (existing?.completedAt) throw new Error('Bugünkü ücretsiz sandık hakkını kullandın. TK Jetonu ile almaya devam edebilirsin.');
    const accountToken = player.iapAccountToken ?? crypto.randomUUID();
    if (!player.iapAccountToken) await ctx.db.patch(player._id, { iapAccountToken: accountToken });
    if (existing && existing.expiresAt > now && existing.nonce.startsWith('chest-')) return { nonce: existing.nonce, accountToken, expiresAt: existing.expiresAt + 15 * 60_000, resumed: true };
    // AdMob signs the raw callback query. Keep SSV custom_data URL-safe so
    // callback URL normalization cannot alter the bytes covered by its signature.
    const nonce = `chest-${crypto.randomUUID()}`;
    const expiresAt = now + 10 * 60_000;
    if (existing) await ctx.db.patch(existing._id, { nonce, accountToken, expiresAt });
    else await ctx.db.insert('tkChestAdDays', { playerId: player._id, dayKey, nonce, accountToken, expiresAt });
    return { nonce, accountToken, expiresAt: expiresAt + 15 * 60_000, resumed: false };
  },
});

export const adIntentStatus = query({
  args: { nonce: v.string() },
  returns: v.object({ state: v.union(v.literal('pending'), v.literal('completed'), v.literal('expired')), expiresAt: v.number() }),
  handler: async (ctx, { nonce }) => {
    const player = await requirePlayer(ctx);
    const day = await ctx.db.query('tkChestAdDays').withIndex('by_nonce', q => q.eq('nonce', nonce)).unique();
    if (!day || day.playerId !== player._id) throw new Error('Reklam isteği bulunamadı.');
    return { state: day.completedAt ? 'completed' as const : day.expiresAt <= 0 ? 'expired' as const : 'pending' as const,
      expiresAt: day.expiresAt > 0 ? day.expiresAt + 15 * 60_000 : 0 };
  },
});

export const cancelAdIntent = mutation({
  args: { nonce: v.string() }, returns: v.null(),
  handler: async (ctx, { nonce }) => {
    const player = await requirePlayer(ctx);
    const day = await ctx.db.query('tkChestAdDays').withIndex('by_nonce', q => q.eq('nonce', nonce)).unique();
    if (day?.playerId === player._id && !day.completedAt) await ctx.db.patch(day._id, { expiresAt: 0 });
    return null;
  },
});

export const grantAdChest = internalMutation({
  args: { nonce: v.string(), accountToken: v.string(), providerTransactionId: v.string(), callbackTimestamp: v.number() },
  returns: v.object({ duplicate: v.boolean(), expiresAt: v.number() }),
  handler: async (ctx, args) => {
    const prior = await ctx.db.query('tkChestAdDays').withIndex('by_provider_transaction', q => q.eq('providerTransactionId', args.providerTransactionId)).unique();
    if (prior) {
      if (prior.nonce !== args.nonce || prior.accountToken !== args.accountToken) throw new Error('Reklam işlemi eşleşmiyor.');
      return { duplicate: true, expiresAt: prior.completedAt ?? 0 };
    }
    if (await ctx.db.query('adRewardTransactions').withIndex('by_provider_transaction', q => q.eq('providerTransactionId', args.providerTransactionId)).unique()
      || await ctx.db.query('carQuizAdRewards').withIndex('by_providerTransactionId', q => q.eq('providerTransactionId', args.providerTransactionId)).unique()
      || await ctx.db.query('dailyWheelAdIntents').withIndex('by_provider_transaction', q => q.eq('providerTransactionId', args.providerTransactionId)).unique()) {
      throw new Error('Reklam işlemi zaten kullanıldı.');
    }
    const day = await ctx.db.query('tkChestAdDays').withIndex('by_nonce', q => q.eq('nonce', args.nonce)).unique();
    const now = Date.now();
    if (!day || day.completedAt || day.expiresAt <= 0 || !Number.isSafeInteger(args.callbackTimestamp)
      || args.callbackTimestamp > day.expiresAt || args.callbackTimestamp < day.expiresAt - 10 * 60_000
      || Math.abs(now - args.callbackTimestamp) > 15 * 60_000) throw new Error('Reklam doğrulama süresi geçersiz.');
    const player = await ctx.db.get(day.playerId);
    if (!player || player.iapAccountToken !== args.accountToken || day.accountToken !== args.accountToken) throw new Error('Reklam hesabı eşleşmiyor.');
    assertPlayerCanTrade(player);
    const config = await ctx.db.query('tkChestConfigs').withIndex('by_tier', q => q.eq('tier', 'city')).unique();
    if (!config?.published) throw new Error('Şehir Sandığı şu anda kapalı.');
    const entries = await ctx.db.query('tkChestEntries').withIndex('by_tier', q => q.eq('tier', 'city')).take(MAX_ENTRIES + 1);
    if (!entries.length || entries.length > MAX_ENTRIES || entries.reduce((sum, row) => sum + row.weight, 0) !== WEIGHT_TOTAL) throw new Error('Sandık ödülleri hazır değil.');
    const poolEntries = await Promise.all(entries.map(async row => {
      const snapshot = row.snapshot ?? snapshotFromCatalog(await eligibleCatalog(ctx, row.catalogId));
      return { catalogId: row.catalogId, weight: row.weight, template: row.template ?? defaultTemplate(snapshot), snapshot };
    }));
    if (poolEntries.some(row => chestTierForCandidate({ category: row.snapshot.category,
      marketValue: chestPolicyValue(row.snapshot) }) !== 'city')) throw new Error('Sandık havuzu güncelleniyor.');
    const selected = poolEntries[pickWeightedIndex(poolEntries.map(row => row.weight), Math.random())];
    selected.snapshot = await availableSnapshot(ctx, selected.catalogId, selected.snapshot);
    // The verified reward must not be lost if the player filled their three regular
    // inventory slots while the full-screen ad was running.
    const inventoryId = await ctx.db.insert('battlePassChestInventory', { playerId: player._id,
      tier: 'city', source: 'rewarded_ad', purchasePrice: 0, configVersion: config.version,
      catalogId: selected.catalogId, weight: selected.weight, template: selected.template,
      snapshot: selected.snapshot, poolEntries, grantedAt: now });
    await ctx.db.patch(day._id, { completedAt: now, providerTransactionId: args.providerTransactionId, inventoryId });
    return { duplicate: false, expiresAt: now };
  },
});

export const buyToInventory = mutation({
  args: { tier: tierValidator, requestId: v.string(), expectedVersion: v.number(), expectedPrice: v.number() },
  returns: v.object({ inventoryId: v.id('battlePassChestInventory'), balance: v.number() }),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (!/^[a-zA-Z0-9-]{16,80}$/.test(args.requestId)) throw new Error('Sandık isteği geçersiz.');
    const previous = await ctx.db.query('battlePassChestInventory')
      .withIndex('by_player_purchaseRequestId', q => q.eq('playerId', player._id).eq('purchaseRequestId', args.requestId)).unique();
    if (previous) {
      if (previous.tier !== args.tier) {
        throw new Error('Sandık isteği farklı bir satın almaya ait.');
      }
      const wallet = await ctx.db.query('tkWallets').withIndex('by_playerId', q => q.eq('playerId', player._id)).unique();
      return { inventoryId: previous._id, balance: wallet?.balance ?? 0 };
    }
    assertPlayerCanTrade(player);
    if (player.role !== 'player' && player.role !== 'owner') throw new Error('Sandıklar oyuncular içindir.');
    if (!await tkFeatureEnabled(ctx)) throw new Error('TK Jetonu mağazası kapalı.');
    await assertChestInventorySpace(ctx, player._id);
    const config = await ctx.db.query('tkChestConfigs').withIndex('by_tier', q => q.eq('tier', args.tier)).unique();
    if (!config?.published) throw new Error('Bu sandık şu anda kapalı.');
    if (config.version !== args.expectedVersion || config.price !== args.expectedPrice) throw new Error('Sandık ayarı değişti. Yeniden incele.');
    const entries = await ctx.db.query('tkChestEntries').withIndex('by_tier', q => q.eq('tier', args.tier)).take(MAX_ENTRIES + 1);
    if (!entries.length || entries.length > MAX_ENTRIES || entries.reduce((sum, row) => sum + row.weight, 0) !== WEIGHT_TOTAL) {
      throw new Error('Sandık ödülleri hazır değil.');
    }
    const poolEntries = await Promise.all(entries.map(async row => {
      const snapshot = row.snapshot ?? snapshotFromCatalog(await eligibleCatalog(ctx, row.catalogId));
      const template = row.template ?? defaultTemplate(snapshot);
      return { catalogId: row.catalogId, weight: row.weight, template, snapshot };
    }));
    if (poolEntries.some(row => chestTierForCandidate({ category: row.snapshot.category,
      marketValue: chestPolicyValue(row.snapshot) }) !== args.tier)) {
      throw new Error('Sandık havuzu güncelleniyor. Daha sonra tekrar dene; TK kesilmedi.');
    }
    const wallet = await ctx.db.query('tkWallets').withIndex('by_playerId', q => q.eq('playerId', player._id)).unique();
    if ((wallet?.balance ?? 0) < config.price) throw new Error('TK Jetonu bakiyen yetersiz.');
    const selected = poolEntries[pickWeightedIndex(poolEntries.map(row => row.weight), Math.random())];
    const snapshot = await availableSnapshot(ctx, selected.catalogId, selected.snapshot);
    selected.snapshot = snapshot;
    const template = selected.template;
    const now = Date.now();
    const balance = await changeTkBalance(ctx, { playerId: player._id,
      eventKey: `tk:chest-buy:${player._id}:${args.requestId}`, kind: 'chest_purchase', amount: -config.price, now });
    if (balance === null) throw new Error('Bu satın alma zaten işlendi.');
    const inventoryId = await ctx.db.insert('battlePassChestInventory', { playerId: player._id,
      tier: args.tier, source: 'shop', purchasePrice: config.price, purchaseRequestId: args.requestId,
      configVersion: config.version, catalogId: selected.catalogId, weight: selected.weight,
      template, snapshot, poolEntries, grantedAt: now });
    const stats = await ctx.db.query('tkChestStats').withIndex('by_tier', q => q.eq('tier', args.tier)).unique();
    if (stats) await ctx.db.patch(stats._id, { spentTokens: stats.spentTokens + config.price, updatedAt: now });
    else await ctx.db.insert('tkChestStats', { tier: args.tier, opened: 0, spentTokens: config.price, updatedAt: now });
    return { inventoryId, balance };
  },
});

export const open = mutation({
  args: { tier: tierValidator, requestId: v.string(), expectedVersion: v.number(), expectedPrice: v.number(),
    inventoryId: v.optional(v.id('battlePassChestInventory')) },
  returns: receiptValidator,
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (!/^[a-zA-Z0-9-]{16,80}$/.test(args.requestId)) throw new Error('Sandık isteği geçersiz.');
    const previous = await ctx.db.query('tkChestOpens').withIndex('by_player_requestId', q => q.eq('playerId', player._id).eq('requestId', args.requestId)).unique();
    if (previous) {
      if (previous.tier !== args.tier) throw new Error('Sandık isteği farklı bir sandık türüne ait.');
      if (args.inventoryId) {
        const priorGift = await ctx.db.get(args.inventoryId);
        if (!priorGift || priorGift.playerId !== player._id || priorGift.requestId !== args.requestId) {
          throw new Error('Sandık isteği farklı bir ödüle ait.');
        }
      } else if (previous.price === 0) {
        throw new Error('Sandık isteği envanter ödülüne ait.');
      }
      return receipt(ctx, previous);
    }
    const pendingOpening = await ctx.db.query('tkChestOpens')
      .withIndex('by_player_deliveryState_openedAt', q => q.eq('playerId', player._id).eq('deliveryState', 'pending'))
      .order('desc').first();
    if (pendingOpening) throw new Error('Önce yarım kalan sandık açılışını tamamla.');
    assertPlayerCanTrade(player);
    if (player.role !== 'player' && player.role !== 'owner') throw new Error('Sandıklar oyuncular içindir.');
    if (!args.inventoryId) throw new Error('Sandığı önce satın alıp envanterinden aç.');
    const gift = await ctx.db.get(args.inventoryId);
    if (!gift || gift.playerId !== player._id || gift.tier !== args.tier) throw new Error('Sandık envanterinde bulunamadı.');
    if (gift.openedAt) {
      const opened = gift.requestId ? await ctx.db.query('tkChestOpens')
        .withIndex('by_player_requestId', q => q.eq('playerId', player._id).eq('requestId', gift.requestId!)).unique() : null;
      if (!opened) throw new Error('Sandık açılış makbuzu bulunamadı.');
      return receipt(ctx, opened);
    }
    if (gift.configVersion !== args.expectedVersion || args.expectedPrice !== 0) throw new Error('Sandık ayarı değişti. Yeniden incele.');
    const wallet = await ctx.db.query('tkWallets').withIndex('by_playerId', q => q.eq('playerId', player._id)).unique();
    await assertGalleryInventorySpace(ctx, player);
    const selected = gift;
    const snapshot = await availableSnapshot(ctx, selected.catalogId,
      selected.snapshot ?? snapshotFromCatalog(await eligibleCatalog(ctx, selected.catalogId)));
    const template = selected.template ?? defaultTemplate(snapshot);
    const now = Date.now();
    let gameId = '';
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const token = crypto.randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase();
      const candidate = `SSO-${token.slice(0, 4)}-${token.slice(4, 8)}`;
      if (!await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', candidate)).unique()
        && !await ctx.db.query('tkChestOpens').withIndex('by_vehicleGameId', q => q.eq('vehicleGameId', candidate)).unique()) {
        gameId = candidate; break;
      }
    }
    if (!gameId) throw new Error('Araç kimliği üretilemedi.');
    const years = snapshot.yearsData?.filter(row => row.year >= template.minYear && row.year <= template.maxYear);
    if (snapshot.yearsData?.length && !years?.length) throw new Error('Sandık yıl şablonunda uygun araç bulunamadı.');
    const yearChoice = years?.length ? years[Math.floor(Math.random() * years.length)] : undefined;
    const year = yearChoice?.year ?? template.minYear + Math.floor(Math.random() * (template.maxYear - template.minYear + 1));
    const mileage = template.minMileage + Math.floor(Math.random() * (template.maxMileage - template.minMileage + 1));
    const marketValue = Math.max(1, Math.round(yearChoice?.marketValue ?? snapshot.baseMarketValue));
    const balance = wallet?.balance ?? 0;
    await ctx.db.insert('tkChestOpens', { playerId: player._id, requestId: args.requestId, tier: args.tier,
      configVersion: gift.configVersion, price: gift.purchasePrice ?? 0, catalogId: selected.catalogId, weight: selected.weight,
      vehicleGameId: gameId, openedAt: now, balanceAfter: balance, deliveryState: 'pending',
      inventoryId: gift._id, conditionRange: { min: template.minCondition, max: template.maxCondition },
      reward: { brand: snapshot.brand, model: snapshot.model, model3d: snapshot.model3d,
        category: snapshot.category, bodyType: snapshot.bodyType, fuel: snapshot.defaultFuel,
        transmission: snapshot.defaultTransmission, year, mileage, marketValue,
        photoStorageId: snapshot.photoStorageId } });
    await ctx.db.patch(gift._id, { openedAt: now, requestId: args.requestId });
    return { requestId: args.requestId, tier: args.tier, vehicleGameId: gameId, brand: snapshot.brand,
      model: snapshot.model, model3d: snapshot.model3d, category: snapshot.category,
      year, mileage, marketValue,
      photoUrl: (await ctx.storage.getUrl(snapshot.photoStorageId)) ?? undefined,
      balance, price: gift.purchasePrice ?? 0, configVersion: gift.configVersion,
      delivered: false };
  },
});

export const complete = mutation({
  args: { requestId: v.string() }, returns: receiptValidator,
  handler: async (ctx, { requestId }) => {
    const player = await requirePlayer(ctx);
    const row = await ctx.db.query('tkChestOpens')
      .withIndex('by_player_requestId', q => q.eq('playerId', player._id).eq('requestId', requestId)).unique();
    if (!row) throw new Error('Sandık açılışı bulunamadı.');
    if (row.deliveryState !== 'pending') return receipt(ctx, row);
    if (!row.reward) throw new Error('Sandık ödülü bulunamadı.');
    await assertGalleryInventorySpace(ctx, player);
    const existing = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', row.vehicleGameId)).unique();
    if (existing) throw new Error('Sandık aracı zaten mevcut; destek ekibine başvur.');
    const now = Date.now();
    const photoStorageId = await currentChestPhoto(ctx, row.catalogId, row.reward.model3d, row.reward.photoStorageId);
    if (!photoStorageId) throw new Error('Sandıktaki aracın fotoğrafı artık erişilebilir değil.');
    const reward = photoStorageId === row.reward.photoStorageId ? row.reward : { ...row.reward, photoStorageId };
    const catalog = await ctx.db.get(row.catalogId);
    const categoryLabel = ({ automobile: 'Otomobil', suv: 'Arazi, SUV & Pickup', electric: 'Elektrikli Araçlar',
      motorcycle: 'Motosiklet', marine: 'Deniz Araçları', atv: 'ATV', utv: 'UTV', caravan: 'Karavan',
      classic: 'Klasik Araçlar', commercial: 'Ticari Araçlar' } as Record<string, string>)[reward.category] ?? 'Vasıta';
    const vehicleId = await insertVehicleWithMetrics(ctx, {
      gameId: row.vehicleGameId, brand: reward.brand, model: reward.model, trim: 'Sandık Ödülü',
      year: reward.year, mileage: reward.mileage,
      color: 'graphite', colorName: 'Grafit Gri', fuel: reward.fuel ?? catalog?.defaultFuel ?? 'Benzin',
      transmission: reward.transmission ?? catalog?.defaultTransmission ?? 'Otomatik',
      marketValue: reward.marketValue, lastSalePrice: reward.marketValue, rarity: 'standard',
      category: reward.category, categoryLabel, bodyType: reward.bodyType ?? catalog?.bodyType ?? 'Diğer',
      model3d: reward.model3d, acquisitionPhotoStorageId: reward.photoStorageId,
      usageLabel: `${reward.mileage.toLocaleString('tr-TR')} km`,
      ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı',
      ownershipHistory: [{ id: `own-${row.vehicleGameId}`, ownerType: 'system', ownerId: 'system-market',
        ownerName: 'Sistem Pazarı', acquiredAt: now, acquiredPrice: reward.marketValue }], createdAt: now,
    });
    await ctx.db.insert('vehicleConditions', { vehicleGameId: row.vehicleGameId,
      ...synthesizeCondition({ gameId: row.vehicleGameId, rarity: 'standard', mileage: reward.mileage,
        category: reward.category }, row.conditionRange) });
    const vehicle = await ctx.db.get(vehicleId);
    if (!vehicle) throw new Error('Araç oluşturulamadı.');
    await transferVehicle(ctx, vehicle, player, 0, now, reward.photoStorageId);
    await ctx.db.patch(row._id, { reward, deliveryState: 'delivered', deliveredAt: now });
    const stats = await ctx.db.query('tkChestStats').withIndex('by_tier', q => q.eq('tier', row.tier)).unique();
    if (stats) await ctx.db.patch(stats._id, { opened: stats.opened + 1, updatedAt: now });
    else await ctx.db.insert('tkChestStats', { tier: row.tier, opened: 1, spentTokens: row.price, updatedAt: now });
    return { ...(await receipt(ctx, row)), delivered: true };
  },
});

export const pending = query({
  args: {}, returns: v.union(v.object({ requestId: v.string(), tier: tierValidator,
    vehicleGameId: v.string(), inventoryId: v.optional(v.id('battlePassChestInventory')) }), v.null()),
  handler: async ctx => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const row = await ctx.db.query('tkChestOpens')
      .withIndex('by_player_deliveryState_openedAt', q => q.eq('playerId', player._id).eq('deliveryState', 'pending'))
      .order('desc').first();
    return row ? { requestId: row.requestId, tier: row.tier, vehicleGameId: row.vehicleGameId,
      inventoryId: row.inventoryId } : null;
  },
});

export const recent = query({
  args: {}, returns: v.union(receiptValidator, v.null()),
  handler: async ctx => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const row = await ctx.db.query('tkChestOpens').withIndex('by_player_openedAt', q => q.eq('playerId', player._id)).order('desc').first();
    if (!row) return null;
    return receipt(ctx, row);
  },
});

export const receiptByRequest = query({
  args: { requestId: v.string() }, returns: v.union(receiptValidator, v.null()),
  handler: async (ctx, { requestId }) => {
    const player = await currentPlayer(ctx);
    if (!player) return null;
    const row = await ctx.db.query('tkChestOpens')
      .withIndex('by_player_requestId', q => q.eq('playerId', player._id).eq('requestId', requestId)).unique();
    return row ? receipt(ctx, row) : null;
  },
});
