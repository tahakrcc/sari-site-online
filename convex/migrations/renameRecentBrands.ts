import { v } from 'convex/values';
import { internal } from '../_generated/api';
import { internalQuery } from '../_generated/server';
import { internalMutation } from '../functions';
import { catalogSearchText } from '../lib/catalogSearch';

const KEY = '2026-10-recent-brands' as const;
const RENAMES: Record<string, string> = {
  Jaguar: 'Jaguor',
  Cupra: 'Cupro',
  'Alfa Romeo': 'Alfa Romen',
  BYD: 'BVD',
  Chery: 'Cherio',
};

// Scans use the creation-time index, so editing a brand index cannot skip rows.
const TABLES = [
  'vehicleCatalog', 'vehicles', 'listings',
  'marketAggregations', 'marketBrandAggregations', 'listingSellerBrandStats',
  'brandMarkets', 'brandMarketCandles', 'brandMarketActivityBuckets', 'brandMarketNews',
  'brandPositions', 'brandWatchlists', 'brandTrades',
  'buyRequests', 'wantedRequests', 'weeklyBrandWeeks', 'weeklyBrandChanges',
  'weeklyBrandPlayers', 'weeklyBrandPurchases', 'galleryBrandRanks',
  'transactions', 'systemGenerationJobs', 'emergencySettings',
  'tkChestEntries', 'tkChestOpens', 'battlePassSeasonChests',
  'battlePassChestInventory', 'dailyDuelMatches',
] as const;

function renamed(value: unknown): string | undefined {
  return typeof value === 'string' ? RENAMES[value] : undefined;
}

function renameList(values: string[] | undefined): string[] | undefined {
  if (!values) return undefined;
  return values.map((value) => renamed(value) ?? value);
}

function renameSearchText(value: string | undefined): string | undefined {
  if (!value) return value;
  let result = value;
  for (const [before, after] of Object.entries(RENAMES)) {
    result = result.replaceAll(before, after)
      .replaceAll(before.toLocaleLowerCase('tr-TR'), after.toLocaleLowerCase('tr-TR'));
  }
  return result;
}

function renameSnapshot<T extends { brand: string }>(snapshot: T): T {
  const next = renamed(snapshot.brand);
  return next ? { ...snapshot, brand: next } : snapshot;
}

function changesFor(table: typeof TABLES[number], row: any): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  const brand = renamed(row.brand);
  if (brand) patch.brand = brand;

  if (table === 'vehicleCatalog' && brand) {
    patch.normalizedKey = `${brand}__${row.model}`.toLocaleLowerCase('tr-TR');
    patch.searchText = catalogSearchText(brand, row.model);
  }
  if (table === 'vehicles' && brand) {
    if (row.searchText) patch.searchText = renameSearchText(row.searchText);
    if (row.wantedMatchKey) patch.wantedMatchKey = renameSearchText(row.wantedMatchKey);
  }
  if (table === 'listings' && brand) {
    if (row.title) patch.title = renameSearchText(row.title);
    if (row.searchTokens) patch.searchTokens = renameSearchText(row.searchTokens);
  }
  if (table === 'transactions') {
    const next = renamed(row.vehicleBrand);
    if (next) patch.vehicleBrand = next;
    if (row.vehicleTitle && renameSearchText(row.vehicleTitle) !== row.vehicleTitle) {
      patch.vehicleTitle = renameSearchText(row.vehicleTitle);
    }
  }
  if (table === 'systemGenerationJobs') {
    const next = renamed(row.currentBrand);
    if (next) patch.currentBrand = next;
  }
  if (table === 'weeklyBrandWeeks') {
    const brands = renameList(row.brands);
    if (brands?.some((value, index) => value !== row.brands[index])) patch.brands = brands;
    if (row.candidatePool?.some((item: { brand: string }) => renamed(item.brand))) {
      patch.candidatePool = row.candidatePool.map((item: { brand: string }) => renameSnapshot(item));
    }
  }
  if (table === 'weeklyBrandChanges') {
    const oldBrand = renamed(row.oldBrand);
    const newBrand = renamed(row.newBrand);
    if (oldBrand) patch.oldBrand = oldBrand;
    if (newBrand) patch.newBrand = newBrand;
  }
  if (table === 'weeklyBrandPlayers') {
    const missionBrands = renameList(row.missionBrands);
    const claimedBrands = renameList(row.claimedBrands);
    if (missionBrands?.some((value, index) => value !== row.missionBrands[index])) patch.missionBrands = missionBrands;
    if (claimedBrands?.some((value, index) => value !== row.claimedBrands[index])) patch.claimedBrands = claimedBrands;
  }
  if (table === 'tkChestEntries' && row.snapshot && renamed(row.snapshot.brand)) {
    patch.snapshot = renameSnapshot(row.snapshot);
  }
  if (table === 'tkChestOpens' && row.reward && renamed(row.reward.brand)) {
    patch.reward = renameSnapshot(row.reward);
  }
  if (table === 'battlePassSeasonChests' && row.entries?.some((item: { snapshot: { brand: string } }) => renamed(item.snapshot.brand))) {
    patch.entries = row.entries.map((item: { snapshot: { brand: string } }) =>
      ({ ...item, snapshot: renameSnapshot(item.snapshot) }));
  }
  if (table === 'battlePassChestInventory') {
    if (row.snapshot && renamed(row.snapshot.brand)) patch.snapshot = renameSnapshot(row.snapshot);
    if (row.poolEntries?.some((item: { snapshot: { brand: string } }) => renamed(item.snapshot.brand))) {
      patch.poolEntries = row.poolEntries.map((item: { snapshot: { brand: string } }) =>
        ({ ...item, snapshot: renameSnapshot(item.snapshot) }));
    }
  }
  if (table === 'dailyDuelMatches') {
    if (row.vehicleA && renamed(row.vehicleA.brand)) patch.vehicleA = renameSnapshot(row.vehicleA);
    if (row.vehicleB && renamed(row.vehicleB.brand)) patch.vehicleB = renameSnapshot(row.vehicleB);
  }
  return patch;
}

export const status = internalQuery({
  args: {},
  returns: v.union(v.null(), v.object({
    status: v.union(v.literal('running'), v.literal('completed')),
    stage: v.number(), table: v.string(), examined: v.number(), changed: v.number(),
  })),
  handler: async (ctx) => {
    const job = await ctx.db.query('recentBrandRenameJobs').withIndex('by_key', q => q.eq('key', KEY)).unique();
    return job ? {
      status: job.status, stage: job.stage, table: TABLES[job.stage] ?? 'done',
      examined: job.examined, changed: job.changed,
    } : null;
  },
});

export const start = internalMutation({
  args: {},
  returns: v.object({ started: v.boolean() }),
  handler: async (ctx) => {
    const existing = await ctx.db.query('recentBrandRenameJobs').withIndex('by_key', q => q.eq('key', KEY)).unique();
    if (existing) return { started: false };
    for (const [before, after] of Object.entries(RENAMES)) {
      const old = await ctx.db.query('vehicleCatalog').withIndex('by_brand', q => q.eq('brand', before)).first();
      const next = await ctx.db.query('vehicleCatalog').withIndex('by_brand', q => q.eq('brand', after)).first();
      if (!old || next) throw new Error(`Katalog eşleşmesi güvenli değil: ${before} → ${after}`);
    }
    await ctx.db.insert('recentBrandRenameJobs', {
      key: KEY, status: 'running', stage: 0, examined: 0, changed: 0, updatedAt: Date.now(),
    });
    await ctx.scheduler.runAfter(0, internal.migrations.renameRecentBrands.step, {});
    return { started: true };
  },
});

export const step = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const job = await ctx.db.query('recentBrandRenameJobs').withIndex('by_key', q => q.eq('key', KEY)).unique();
    if (!job || job.status !== 'running') return null;
    const table = TABLES[job.stage];
    if (!table) {
      await ctx.db.patch(job._id, { status: 'completed', updatedAt: Date.now() });
      return null;
    }
    // Every table is fixed above and only its existing documents are patched.
    const page = await (ctx.db as any).query(table).paginate({ cursor: job.cursor ?? null, numItems: 60 });
    let changed = 0;
    for (const row of page.page as any[]) {
      const patch = changesFor(table, row);
      if (Object.keys(patch).length === 0) continue;
      await (ctx.db as any).patch(row._id, patch);
      changed += 1;
    }
    await ctx.db.patch(job._id, {
      stage: page.isDone ? job.stage + 1 : job.stage,
      cursor: page.isDone ? undefined : page.continueCursor,
      examined: job.examined + page.page.length,
      changed: job.changed + changed,
      updatedAt: Date.now(),
    });
    await ctx.scheduler.runAfter(0, internal.migrations.renameRecentBrands.step, {});
    return null;
  },
});
