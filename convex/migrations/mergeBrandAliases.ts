import { v } from 'convex/values';
import { internal } from '../_generated/api';
import { internalQuery } from '../_generated/server';
import { internalMutation } from '../functions';
import type { Id } from '../_generated/dataModel';
import { catalogSearchText } from '../lib/catalogSearch';
import { patchPlayerWithMetrics } from '../lib/metrics';

const KEY = '2026-10-brand-alias-merge' as const;
const ALIASES: Record<string, string> = { Chevron: 'Chevrol', Beneto: 'Benetto' };
// Positions must be converted before the old quotes are archived. Scans use
// creation order so changing a brand index never skips the next page.
const TABLES = [
  'brandPositions', 'brandWatchlists', 'vehicleCatalog', 'vehicles', 'listings',
  'marketAggregations', 'marketBrandAggregations', 'listingSellerBrandStats',
  'brandMarketActivityBuckets', 'brandTrades', 'buyRequests', 'wantedRequests',
  'weeklyBrandWeeks', 'weeklyBrandChanges', 'weeklyBrandPlayers',
  'weeklyBrandPurchases', 'galleryBrandRanks', 'transactions',
  'systemGenerationJobs', 'emergencySettings', 'tkChestEntries',
  'tkChestOpens', 'battlePassSeasonChests', 'battlePassChestInventory',
  'dailyDuelMatches', 'brandMarkets',
] as const;

function canonical(value: unknown): string | undefined {
  return typeof value === 'string' ? ALIASES[value] : undefined;
}

function renameText(value: string | undefined) {
  if (!value) return value;
  let result = value;
  for (const [before, after] of Object.entries(ALIASES)) {
    result = result.replaceAll(before, after)
      .replaceAll(before.toLocaleLowerCase('tr-TR'), after.toLocaleLowerCase('tr-TR'));
  }
  return result;
}

function renameList(values: string[] | undefined) {
  return values ? [...new Set(values.map(value => canonical(value) ?? value))] : undefined;
}

function renameSnapshot<T extends { brand: string }>(value: T): T {
  const brand = canonical(value.brand);
  return brand ? { ...value, brand } : value;
}

function patchFor(table: typeof TABLES[number], row: any): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  const brand = canonical(row.brand);
  if (brand) patch.brand = brand;
  if (table === 'vehicleCatalog' && brand) {
    patch.normalizedKey = `${brand}__${row.model}`.toLocaleLowerCase('tr-TR');
    patch.searchText = catalogSearchText(brand, row.model);
  }
  if (table === 'vehicles' && brand) {
    if (row.searchText) patch.searchText = renameText(row.searchText);
    if (row.wantedMatchKey) patch.wantedMatchKey = renameText(row.wantedMatchKey);
  }
  if (table === 'listings' && brand) {
    if (row.title) patch.title = renameText(row.title);
    if (row.searchTokens) patch.searchTokens = renameText(row.searchTokens);
  }
  if (table === 'transactions') {
    const vehicleBrand = canonical(row.vehicleBrand);
    if (vehicleBrand) patch.vehicleBrand = vehicleBrand;
    if (row.vehicleTitle && renameText(row.vehicleTitle) !== row.vehicleTitle) patch.vehicleTitle = renameText(row.vehicleTitle);
  }
  if (table === 'systemGenerationJobs') {
    const currentBrand = canonical(row.currentBrand);
    if (currentBrand) patch.currentBrand = currentBrand;
  }
  if (table === 'weeklyBrandWeeks') {
    if (row.brands?.some((value: string) => canonical(value))) patch.brands = renameList(row.brands);
    if (row.candidatePool?.some((item: { brand: string }) => canonical(item.brand))) patch.candidatePool = row.candidatePool.map(renameSnapshot);
  }
  if (table === 'weeklyBrandChanges') {
    if (canonical(row.oldBrand)) patch.oldBrand = canonical(row.oldBrand);
    if (canonical(row.newBrand)) patch.newBrand = canonical(row.newBrand);
  }
  if (table === 'weeklyBrandPlayers') {
    if (row.missionBrands?.some((value: string) => canonical(value))) patch.missionBrands = renameList(row.missionBrands);
    if (row.claimedBrands?.some((value: string) => canonical(value))) patch.claimedBrands = renameList(row.claimedBrands);
  }
  if (table === 'tkChestEntries' && row.snapshot && canonical(row.snapshot.brand)) patch.snapshot = renameSnapshot(row.snapshot);
  if (table === 'tkChestOpens' && row.reward && canonical(row.reward.brand)) patch.reward = renameSnapshot(row.reward);
  if (table === 'battlePassSeasonChests' && row.entries?.some((item: { snapshot: { brand: string } }) => canonical(item.snapshot.brand))) {
    patch.entries = row.entries.map((item: { snapshot: { brand: string } }) => ({ ...item, snapshot: renameSnapshot(item.snapshot) }));
  }
  if (table === 'battlePassChestInventory') {
    if (row.snapshot && canonical(row.snapshot.brand)) patch.snapshot = renameSnapshot(row.snapshot);
    if (row.poolEntries?.some((item: { snapshot: { brand: string } }) => canonical(item.snapshot.brand))) {
      patch.poolEntries = row.poolEntries.map((item: { snapshot: { brand: string } }) => ({ ...item, snapshot: renameSnapshot(item.snapshot) }));
    }
  }
  if (table === 'dailyDuelMatches') {
    if (row.vehicleA && canonical(row.vehicleA.brand)) patch.vehicleA = renameSnapshot(row.vehicleA);
    if (row.vehicleB && canonical(row.vehicleB.brand)) patch.vehicleB = renameSnapshot(row.vehicleB);
  }
  return patch;
}

export const status = internalQuery({
  args: {},
  returns: v.union(v.null(), v.object({ status: v.string(), stage: v.number(), table: v.string(), examined: v.number(), changed: v.number() })),
  handler: async ctx => {
    const job = await ctx.db.query('brandAliasMergeJobs').withIndex('by_key', q => q.eq('key', KEY)).unique();
    return job ? { status: job.status, stage: job.stage, table: TABLES[job.stage] ?? 'done', examined: job.examined, changed: job.changed } : null;
  },
});

export const start = internalMutation({
  args: {},
  returns: v.object({ started: v.boolean() }),
  handler: async ctx => {
    const existing = await ctx.db.query('brandAliasMergeJobs').withIndex('by_key', q => q.eq('key', KEY)).unique();
    if (existing) return { started: false };
    for (const [before, after] of Object.entries(ALIASES)) {
      const oldMarket = await ctx.db.query('brandMarkets').withIndex('by_brand', q => q.eq('brand', before)).unique();
      const newMarket = await ctx.db.query('brandMarkets').withIndex('by_brand', q => q.eq('brand', after)).unique();
      if (!oldMarket || !newMarket || oldMarket.price <= 0 || newMarket.price <= 0) {
        throw new Error(`Piyasa eşleşmesi güvenli değil: ${before} → ${after}`);
      }
    }
    await ctx.db.insert('brandAliasMergeJobs', { key: KEY, status: 'running', stage: 0, examined: 0, changed: 0, updatedAt: Date.now() });
    await ctx.scheduler.runAfter(0, internal.migrations.mergeBrandAliases.step, {});
    return { started: true };
  },
});

export const step = internalMutation({
  args: {},
  returns: v.null(),
  handler: async ctx => {
    const job = await ctx.db.query('brandAliasMergeJobs').withIndex('by_key', q => q.eq('key', KEY)).unique();
    if (!job || job.status !== 'running') return null;
    const table = TABLES[job.stage];
    if (!table) {
      await ctx.db.patch(job._id, { status: 'completed', updatedAt: Date.now() });
      return null;
    }
    const page = await (ctx.db as any).query(table).paginate({ cursor: job.cursor ?? null, numItems: 40 });
    let changed = 0;
    for (const row of page.page as any[]) {
      const brand = canonical(row.brand);
      if (table === 'brandPositions' && brand) {
        const [sourceMarket, targetMarket, target] = await Promise.all([
          ctx.db.query('brandMarkets').withIndex('by_brand', q => q.eq('brand', row.brand)).unique(),
          ctx.db.query('brandMarkets').withIndex('by_brand', q => q.eq('brand', brand)).unique(),
          ctx.db.query('brandPositions').withIndex('by_player_brand', q => q.eq('playerId', row.playerId).eq('brand', brand)).unique(),
        ]);
        if (!sourceMarket || !targetMarket) throw new Error(`Eksik piyasa: ${row.brand}`);
        const value = Math.round(row.quantity * sourceMarket.price);
        const quantity = Math.floor(value / targetMarket.price);
        const cash = Math.round(value - quantity * targetMarket.price);
        const costBasis = value > 0 ? Math.round(row.costBasis * (value - cash) / value) : 0;
        if (![value, quantity, cash, costBasis].every(Number.isSafeInteger) || cash < 0) throw new Error('Pay dönüşümü güvenli aralık dışında.');
        const player = await ctx.db.get(row.playerId as Id<'players'>);
        if (!player || !Number.isSafeInteger(player.balance + cash)) throw new Error('Bakiye dönüşümü güvenli değil.');
        if (cash) await patchPlayerWithMetrics(ctx, player, { balance: player.balance + cash });
        await ctx.db.insert('brandAliasPositionConversions', {
          playerId: row.playerId, oldBrand: row.brand, newBrand: brand,
          originalQuantity: row.quantity, convertedQuantity: quantity,
          originalCostBasis: row.costBasis, convertedCostBasis: costBasis,
          cash, oldPrice: sourceMarket.price, newPrice: targetMarket.price,
          createdAt: Date.now(),
        });
        if (target) {
          if (!Number.isSafeInteger(target.quantity + quantity) || !Number.isSafeInteger(target.costBasis + costBasis)) throw new Error('Birleşik pozisyon güvenli aralık dışında.');
          await ctx.db.patch(target._id, { quantity: target.quantity + quantity, costBasis: target.costBasis + costBasis, updatedAt: Date.now() });
        } else if (quantity) {
          await ctx.db.patch(row._id, { brand, quantity, costBasis, updatedAt: Date.now() });
        }
        if (target || !quantity) await ctx.db.delete(row._id);
        changed += 1;
        continue;
      }
      if (table === 'brandWatchlists' && brand) {
        const target = await ctx.db.query('brandWatchlists').withIndex('by_player_brand', q => q.eq('playerId', row.playerId).eq('brand', brand)).unique();
        const [sourceMarket, targetMarket] = await Promise.all([
          ctx.db.query('brandMarkets').withIndex('by_brand', q => q.eq('brand', row.brand)).unique(),
          ctx.db.query('brandMarkets').withIndex('by_brand', q => q.eq('brand', brand)).unique(),
        ]);
        if (!sourceMarket || !targetMarket) throw new Error(`Eksik piyasa: ${row.brand}`);
        const convertedTarget = row.alertTargetPrice === undefined ? undefined
          : Math.round(row.alertTargetPrice * targetMarket.price / sourceMarket.price * 100) / 100;
        if (target) {
          const newest = target.updatedAt >= row.updatedAt ? target : row;
          await ctx.db.patch(target._id, { favorite: target.favorite || row.favorite,
            alertsEnabled: newest.alertsEnabled, alertTargetPrice: newest === row ? convertedTarget : newest.alertTargetPrice,
            alertDirection: newest.alertDirection, alertTriggeredAt: newest.alertTriggeredAt, updatedAt: Date.now() });
          await ctx.db.delete(row._id);
        } else await ctx.db.patch(row._id, { brand, alertTargetPrice: convertedTarget });
        changed += 1;
        continue;
      }
      if (table === 'brandMarkets' && brand) {
        const target = await ctx.db.query('brandMarkets').withIndex('by_brand', q => q.eq('brand', brand)).unique();
        if (!target) throw new Error(`Eksik hedef piyasa: ${brand}`);
        const archive = await ctx.db.query('brandMarketRepairArchives').withIndex('by_originalId', q => q.eq('originalId', row._id)).unique();
        if (!archive) await ctx.db.insert('brandMarketRepairArchives', { brand, originalId: row._id, originalData: row, archivedAt: Date.now() });
        await ctx.db.patch(target._id, { totalVolume: target.totalVolume + row.totalVolume, lastCandledVolume: target.lastCandledVolume + row.lastCandledVolume });
        await ctx.db.delete(row._id);
        changed += 1;
        continue;
      }
      if (table === 'marketBrandAggregations' && brand) {
        const target = await ctx.db.query('marketBrandAggregations').withIndex('by_brand', q => q.eq('brand', brand)).unique();
        if (target) {
          await ctx.db.patch(target._id, { count: target.count + row.count, updatedAt: Date.now() });
          await ctx.db.delete(row._id);
        } else await ctx.db.patch(row._id, { brand });
        changed += 1;
        continue;
      }
      if (table === 'listingSellerBrandStats' && brand) {
        const target = await ctx.db.query('listingSellerBrandStats')
          .withIndex('by_seller_brand', q => q.eq('sellerId', row.sellerId).eq('brand', brand)).unique();
        if (target) {
          await ctx.db.patch(target._id, {
            activeCount: target.activeCount + row.activeCount,
            rareCount: target.rareCount + row.rareCount,
            consignmentCount: target.consignmentCount + row.consignmentCount,
          });
          await ctx.db.delete(row._id);
        } else await ctx.db.patch(row._id, { brand });
        changed += 1;
        continue;
      }
      if (table === 'galleryBrandRanks' && brand) {
        const target = await ctx.db.query('galleryBrandRanks')
          .withIndex('by_ownerId_and_brand', q => q.eq('ownerId', row.ownerId).eq('brand', brand)).unique();
        if (target) {
          await ctx.db.patch(target._id, { sales: target.sales + row.sales });
          await ctx.db.delete(row._id);
        } else await ctx.db.patch(row._id, { brand });
        changed += 1;
        continue;
      }
      const patch = patchFor(table, row);
      if (Object.keys(patch).length) {
        await (ctx.db as any).patch(row._id, patch);
        changed += 1;
      }
    }
    await ctx.db.patch(job._id, { stage: page.isDone ? job.stage + 1 : job.stage,
      cursor: page.isDone ? undefined : page.continueCursor,
      examined: job.examined + page.page.length, changed: job.changed + changed, updatedAt: Date.now() });
    await ctx.scheduler.runAfter(0, internal.migrations.mergeBrandAliases.step, {});
    return null;
  },
});
