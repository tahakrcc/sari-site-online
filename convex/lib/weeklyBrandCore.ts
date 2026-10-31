import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { calendarWeekWindow } from './calendar';
type WeeklyMissionDifficulty = 'starter' | 'developing' | 'experienced' | 'expert';

const TARGETS: Record<WeeklyMissionDifficulty, readonly number[]> = {
  starter: [1, 1, 1, 2],
  developing: [1, 1, 2, 2],
  experienced: [1, 2, 2, 3],
  expert: [2, 2, 3, 5],
};

export const TK_REWARDS: Record<WeeklyMissionDifficulty, number> = {
  starter: 5,
  developing: 7,
  experienced: 9,
  expert: 10,
};

export const MAX_WEEKLY_BRAND_CHANGES = 100;

export async function weekBrandChanges(ctx: QueryCtx | MutationCtx, weekKey: number) {
  const changes = await ctx.db.query('weeklyBrandChanges')
    .withIndex('by_week_changedAt', q => q.eq('weekKey', weekKey))
    .take(MAX_WEEKLY_BRAND_CHANGES + 1);
  if (changes.length > MAX_WEEKLY_BRAND_CHANGES) throw new Error('Haftalık marka geçmişi sınırı aşıldı.');
  return changes;
}

export function brandRewardClaimed(claimedBrands: string[], brand: string, changes: Doc<'weeklyBrandChanges'>[]) {
  const aliases = new Set([brand]);
  for (const change of [...changes].sort((a, b) => b.changedAt - a.changedAt)) {
    if (aliases.has(change.newBrand)) aliases.add(change.oldBrand);
  }
  return claimedBrands.some(claimed => aliases.has(claimed));
}

export async function tkFeatureEnabled(ctx: QueryCtx | MutationCtx) {
  const settings = await ctx.db.query('tkFeatureSettings').withIndex('by_key', q => q.eq('key', 'tk-token')).unique();
  return settings?.enabled ?? false;
}

function rank(weekKey: number, brand: string) {
  let hash = Math.imul(weekKey, 16777619) >>> 0;
  for (const char of brand) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  return hash;
}

export function playerMissionBrands(week: Doc<'weeklyBrandWeeks'>, row: Doc<'weeklyBrandPlayers'> | null) {
  return row?.missionBrands ?? week.brands;
}

export function targetFor(week: Doc<'weeklyBrandWeeks'>, tier: WeeklyMissionDifficulty, index: number, row?: Doc<'weeklyBrandPlayers'> | null) {
  const available = row?.availableAtStart ?? week.availableAtStart;
  return Math.min(TARGETS[tier][index] ?? 1, Math.max(1, Math.floor((available[index] ?? 1) / 2)));
}

export function personalizedBrands(week: Doc<'weeklyBrandWeeks'>, playerId: Id<'players'>) {
  const pool = week.candidatePool;
  if (!pool || pool.length < 5) return null;
  const ordered = [...pool].sort((a, b) => b.available - a.available || a.brand.localeCompare(b.brand, 'tr'));
  const picks = Array.from({ length: 4 }, (_, group) => {
    const start = Math.floor(group * ordered.length / 4);
    const end = Math.max(start + 1, Math.floor((group + 1) * ordered.length / 4));
    const groupPool = ordered.slice(start, end);
    return groupPool[rank(week.weekKey, `${playerId}:${group}`) % groupPool.length];
  });
  return { brands: picks.map(pick => pick.brand), availableAtStart: picks.map(pick => pick.available) };
}

export async function ensureBrandWeek(ctx: MutationCtx, now = Date.now()) {
  const { weekKey } = calendarWeekWindow(now);
  const existing = await ctx.db.query('weeklyBrandWeeks').withIndex('by_weekKey', q => q.eq('weekKey', weekKey)).unique();
  if (existing?.candidatePool) return existing;
  // Marka başına tek kesin sayaç kullanılır. Model bazlı ilk-N penceresi marka
  // toplamlarını eksik hesaplayabildiği için haftalık seçimde kullanılmaz.
  const rows = await ctx.db.query('marketBrandAggregations').withIndex('by_count').order('desc').take(200);
  const byBrand = new Map<string, number>();
  for (const row of rows) {
    if (row.count > 0) byBrand.set(row.brand, row.count);
  }
  const eligible = [...byBrand].filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'tr'));
  if (existing) {
    if (eligible.length >= 4) {
      await ctx.db.patch(existing._id, {
        candidatePool: eligible.map(([brand, available]) => ({ brand, available })),
      });
      return (await ctx.db.get(existing._id))!;
    }
    return existing;
  }
  if (eligible.length < 4) return null;
  const recentWeeks = await ctx.db.query('weeklyBrandWeeks')
    .withIndex('by_weekKey', q => q.lt('weekKey', weekKey)).order('desc').take(4);
  const recentBrands = new Set(recentWeeks.flatMap(week => week.brands));
  // Arzın yalnızca en yüksek olduğu tek markanın seçilmesini önlemek için
  // dört arz diliminden birer marka seçilir; hafta anahtarı seçimi sabitler.
  const picks = Array.from({ length: 4 }, (_, group) => {
    const start = Math.floor(group * eligible.length / 4);
    const end = Math.floor((group + 1) * eligible.length / 4);
    return eligible.slice(start, Math.max(start + 1, end))
      .sort((a, b) => Number(recentBrands.has(a[0])) - Number(recentBrands.has(b[0])) || rank(weekKey, a[0]) - rank(weekKey, b[0]))[0];
  });
  const id = await ctx.db.insert('weeklyBrandWeeks', {
    weekKey,
    brands: picks.map(([brand]) => brand),
    availableAtStart: picks.map(([, count]) => count),
    candidatePool: eligible.map(([brand, available]) => ({ brand, available })),
    createdAt: now,
  });
  return (await ctx.db.get(id))!;
}

export async function tierForPlayerWeek(ctx: QueryCtx | MutationCtx, playerId: Id<'players'>, weekStart: number): Promise<WeeklyMissionDifficulty> {
  const [priorBuys, priorSells] = await Promise.all([
    ctx.db.query('transactions').withIndex('by_buyer_completedAt', q => q.eq('buyerId', playerId).lt('completedAt', weekStart)).take(40),
    ctx.db.query('transactions').withIndex('by_seller_completedAt', q => q.eq('sellerId', playerId).lt('completedAt', weekStart)).take(40),
  ]);
  const trades = Math.min(40, priorBuys.length + priorSells.length);
  return trades >= 40 ? 'expert' : trades >= 15 ? 'experienced' : trades >= 5 ? 'developing' : 'starter';
}

export async function ensureBrandPlayer(ctx: MutationCtx, playerId: Id<'players'>, week: Doc<'weeklyBrandWeeks'>, weekStart: number, now: number) {
  const weekKey = week.weekKey;
  const existing = await ctx.db.query('weeklyBrandPlayers')
    .withIndex('by_player_week', q => q.eq('playerId', playerId).eq('weekKey', weekKey)).unique();
  if (existing) return existing;
  const tier = await tierForPlayerWeek(ctx, playerId, weekStart);
  const assignment = personalizedBrands(week, playerId);
  const id = await ctx.db.insert('weeklyBrandPlayers', {
    playerId, weekKey, tier, claimedBrands: [], bonusClaimed: false, updatedAt: now,
    ...(assignment ? { missionBrands: assignment.brands, availableAtStart: assignment.availableAtStart } : {}),
  });
  return (await ctx.db.get(id))!;
}

export async function changeTkBalance(ctx: MutationCtx, args: {
  playerId: Id<'players'>;
  eventKey: string;
  kind: Doc<'tkLedger'>['kind'];
  amount: number;
  addSeal?: boolean;
  now: number;
}) {
  const duplicate = await ctx.db.query('tkLedger').withIndex('by_eventKey', q => q.eq('eventKey', args.eventKey)).unique();
  if (duplicate) return null;
  const wallet = await ctx.db.query('tkWallets').withIndex('by_playerId', q => q.eq('playerId', args.playerId)).unique();
  const balance = (wallet?.balance ?? 0) + args.amount;
  if (!Number.isSafeInteger(balance) || balance < 0) throw new Error('TK Jetonu bakiyesi yetersiz.');
  if (wallet) await ctx.db.patch(wallet._id, { balance, seals: wallet.seals + (args.addSeal ? 1 : 0), updatedAt: args.now });
  else await ctx.db.insert('tkWallets', { playerId: args.playerId, balance, seals: args.addSeal ? 1 : 0, updatedAt: args.now });
  await ctx.db.insert('tkLedger', {
    playerId: args.playerId, eventKey: args.eventKey, kind: args.kind,
    amount: args.amount, balanceAfter: balance, createdAt: args.now,
  });
  return balance;
}

export async function recordWeeklyBrandPurchase(ctx: MutationCtx, args: {
  transactionId: Id<'transactions'>;
  buyerId: string;
  buyerType: 'player' | 'system';
  sellerType: 'player' | 'system';
  vehicleGameId: string;
  brand?: string;
  rarity?: string;
  source: string;
  completedAt: number;
}) {
  if (args.buyerType !== 'player' || !args.brand || !['listing', 'offer', 'direct', 'consignment', 'auction', 'brokerage'].includes(args.source)) return;
  if (!await tkFeatureEnabled(ctx)) return;
  if (args.rarity && args.rarity !== 'standard') return;
  const playerId = ctx.db.normalizeId('players', args.buyerId);
  if (!playerId) return;
  const player = await ctx.db.get(playerId);
  if (!player) return;
  const { weekKey, start } = calendarWeekWindow(args.completedAt);
  const week = await ensureBrandWeek(ctx, args.completedAt);
  if (!week || week.weekKey !== weekKey) return;
  const row = await ensureBrandPlayer(ctx, playerId, week, start, args.completedAt);
  if (!playerMissionBrands(week, row).includes(args.brand)) return;
  const duplicate = await ctx.db.query('weeklyBrandPurchases')
    .withIndex('by_player_week_vehicle', q => q.eq('playerId', playerId).eq('weekKey', weekKey).eq('vehicleGameId', args.vehicleGameId)).unique();
  if (duplicate) return;
  await ctx.db.insert('weeklyBrandPurchases', {
    playerId, weekKey, brand: args.brand, vehicleGameId: args.vehicleGameId,
    transactionId: args.transactionId, completedAt: args.completedAt,
  });
}

export async function settleExpiredBrandWeeks(ctx: MutationCtx, playerId: Id<'players'>, currentWeekKey: number, now: number) {
  const pending = await ctx.db.query('weeklyBrandPlayers')
    .withIndex('by_player_settledAt', q => q.eq('playerId', playerId).eq('settledAt', undefined))
    .take(8);
  let credited = 0;
  for (const row of pending) {
    if (row.weekKey >= currentWeekKey) continue;
    const week = await ctx.db.query('weeklyBrandWeeks').withIndex('by_weekKey', q => q.eq('weekKey', row.weekKey)).unique();
    if (!week) { await ctx.db.patch(row._id, { settledAt: now }); continue; }
    const changes = await weekBrandChanges(ctx, row.weekKey);
    const claimedBrands = [...row.claimedBrands];
    const brands = playerMissionBrands(week, row);
    for (let index = 0; index < brands.length; index += 1) {
      const brand = brands[index];
      if (brandRewardClaimed(claimedBrands, brand, changes)) continue;
      const target = targetFor(week, row.tier, index, row);
      const events = await ctx.db.query('weeklyBrandPurchases')
        .withIndex('by_player_week_brand', q => q.eq('playerId', playerId).eq('weekKey', row.weekKey).eq('brand', brand))
        .take(target);
      if (events.length < target) continue;
      const amount = TK_REWARDS[row.tier];
      const balance = await changeTkBalance(ctx, { playerId, eventKey: `tk:mission:${playerId}:${row.weekKey}:${brand}`,
        kind: 'mission', amount, now });
      if (balance !== null) credited += amount;
      claimedBrands.push(brand);
    }
    const currentClaimCount = brands.filter(brand => brandRewardClaimed(claimedBrands, brand, changes)).length;
    const bonusClaimed = row.bonusClaimed || currentClaimCount >= 3;
    if (!row.bonusClaimed && bonusClaimed) {
      const amount = TK_REWARDS[row.tier];
      const balance = await changeTkBalance(ctx, { playerId, eventKey: `tk:bonus:${playerId}:${row.weekKey}`,
        kind: 'weekly_bonus', amount, addSeal: true, now });
      if (balance !== null) credited += amount;
    }
    await ctx.db.patch(row._id, { claimedBrands, bonusClaimed, settledAt: now, updatedAt: now });
  }
  return credited;
}
