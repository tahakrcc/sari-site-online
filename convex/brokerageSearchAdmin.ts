import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query } from './_generated/server';
import { mutation } from './functions';
import { requireAdmin, recordAdminAction } from './lib/admin';
import { brokerageClaim, brokerageConditionPreference, brokerageTruth, brokerageVehicleType } from './lib/brokerageValidators';
import { searchControl, validatedCandidate, validatedSearchConfiguration } from './lib/brokerageSearch';
import { brokeragePricingProfile, candidatePricing } from './lib/brokeragePricing';

export const addCandidate = mutation({
  args: { contentVersionId: v.id('brokerageContentVersions'), catalogId: v.id('vehicleCatalog'), vehicleType: brokerageVehicleType,
    condition: brokerageConditionPreference, claim: brokerageClaim, truth: brokerageTruth, weight: v.number(), pricing: v.optional(brokeragePricingProfile) },
  returns: v.id('brokerageCandidates'),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    if (admin.accountStatus === 'deletion_pending') throw new Error('ACCOUNT_CLOSED');
    const catalog = await ctx.db.get(args.catalogId);
    if (!catalog) throw new Error('BROKERAGE_INVALID_CATALOG');
    const prices = args.pricing ? candidatePricing(args.truth.referenceValue, args.pricing) : null;
    const id = await ctx.db.insert('brokerageCandidates', { ...args,
      claim: prices ? { ...args.claim, askingPrice: prices.askingPrice } : args.claim,
      truth: prices ? { ...args.truth, floorPrice: prices.floorPrice } : args.truth,
      model3d: catalog.model3d, createdAt: Date.now(), createdBy: admin._id });
    await validatedCandidate(ctx, (await ctx.db.get(id))!);
    await recordAdminAction(ctx, admin, { action: 'brokerage_candidate_create', detail: `${id}; catalog:${args.catalogId}; content:${args.contentVersionId}` });
    return id;
  },
});

export const pricingQuote = query({
  args: { referenceValue: v.number(), pricing: brokeragePricingProfile },
  returns: v.object({ askingPrice: v.number(), floorPrice: v.number(), disclaimer: v.string() }),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    if (admin.accountStatus === 'deletion_pending') throw new Error('ACCOUNT_CLOSED');
    return { ...candidatePricing(args.referenceValue, args.pricing), disclaimer: 'Referans değer yönetim tarafından kondisyon sonrası doğrulanmalıdır. Fiyatlar yeni adaya uygulanır; mevcut aday veya görüşme değişmez. Ekspertiz, onarım ve satış ücreti sonrası kâr garantisi yoktur.' };
  },
});

const catalogCandidate = v.object({ id: v.id('vehicleCatalog'), brand: v.string(), model: v.string(),
    model3d: v.string(), year: v.number(), marketValue: v.number(), vehicleType: brokerageVehicleType,
    fuel: v.string(), transmission: v.string() });

export const candidateCatalogPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(catalogCandidate),
  handler: async (ctx, { paginationOpts }) => {
    const admin = await requireAdmin(ctx);
    if (admin.accountStatus === 'deletion_pending') throw new Error('ACCOUNT_CLOSED');
    const page = await ctx.db.query('vehicleCatalog').withIndex('by_createdAt')
      .paginate({ numItems: Math.min(paginationOpts.numItems, 80), cursor: paginationOpts.cursor });
    return { ...page, page: page.page.flatMap(row => {
      const category = row.category.toLocaleLowerCase('tr-TR');
      const body = row.bodyType.toLocaleLowerCase('tr-TR');
      if (!row.model3d || !['otomobil', 'automobile', 'car', 'suv', 'elektrikli otomobil'].includes(category)) return [];
      const latest = [...(row.yearsData ?? [])].filter(item => Number.isSafeInteger(item.marketValue) && item.marketValue > 0)
        .sort((a, b) => b.year - a.year)[0];
      return [{ id: row._id, brand: row.brand, model: row.model, model3d: row.model3d,
        year: latest?.year ?? 2024, marketValue: latest?.marketValue ?? row.baseMarketValue,
        fuel: row.defaultFuel, transmission: row.defaultTransmission,
        vehicleType: category === 'suv' || body.includes('suv') || body.includes('crossover') ? 'suv' as const : 'car' as const }];
    }) };
  },
});

export const getControl = query({
  args: {}, returns: v.object({ revision: v.number(), enabled: v.boolean(), pauseNewSearches: v.boolean(),
    settingsVersionId: v.union(v.null(), v.id('brokerageSettingsVersions')), candidateIds: v.array(v.id('brokerageCandidates')) }),
  handler: async ctx => {
    const admin = await requireAdmin(ctx);
    if (admin.accountStatus === 'deletion_pending') throw new Error('ACCOUNT_CLOSED');
    const control = await searchControl(ctx);
    return { revision: control?.revision ?? 0, enabled: control?.enabled ?? false, pauseNewSearches: control?.pauseNewSearches ?? false,
      settingsVersionId: control?.settingsVersionId ?? null, candidateIds: control?.candidateIds ?? [] };
  },
});

export const saveControl = mutation({
  args: { expectedRevision: v.number(), enabled: v.boolean(), pauseNewSearches: v.boolean(),
    settingsVersionId: v.id('brokerageSettingsVersions'), candidateIds: v.array(v.id('brokerageCandidates')) },
  returns: v.object({ revision: v.number() }),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    if (admin.accountStatus === 'deletion_pending') throw new Error('ACCOUNT_CLOSED');
    const previous = await searchControl(ctx);
    if (!Number.isSafeInteger(args.expectedRevision) || args.expectedRevision < 0 || args.expectedRevision >= Number.MAX_SAFE_INTEGER
      || args.expectedRevision !== (previous?.revision ?? 0)) throw new Error('BROKERAGE_STALE_REVISION');
    // A broken catalog/image must never prevent stopping new searches. This
    // exception only permits the unchanged existing configuration to be stopped;
    // reopening or editing its references always runs full validation again.
    const stoppingExisting = previous && (!args.enabled || args.pauseNewSearches)
      && previous.settingsVersionId === args.settingsVersionId
      && JSON.stringify(previous.candidateIds) === JSON.stringify(args.candidateIds);
    if (!stoppingExisting) await validatedSearchConfiguration(ctx, args);
    if (args.enabled && !args.pauseNewSearches && !args.candidateIds.length) throw new Error('BROKERAGE_EMPTY_POOL');
    const revision = args.expectedRevision + 1;
    const data = { key: 'current' as const, revision, enabled: args.enabled, pauseNewSearches: args.pauseNewSearches,
      settingsVersionId: args.settingsVersionId, candidateIds: args.candidateIds, updatedAt: Date.now(), updatedBy: admin._id };
    if (previous) await ctx.db.patch(previous._id, data); else await ctx.db.insert('brokerageSearchControl', data);
    await recordAdminAction(ctx, admin, { action: 'brokerage_search_control', detail: `r${revision}; enabled:${args.enabled}; pause:${args.pauseNewSearches}; settings:${args.settingsVersionId}; candidates:${args.candidateIds.length}` });
    return { revision };
  },
});
