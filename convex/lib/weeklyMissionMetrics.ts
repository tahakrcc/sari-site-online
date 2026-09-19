import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { calendarWeekWindow } from './calendar';

type ReadCtx = Pick<QueryCtx, 'db'>;
type TransactionLike = Pick<
  Doc<'transactions'>,
  'vehicleGameId' | 'buyerType' | 'buyerId' | 'sellerType' | 'sellerId' | 'price' | 'completedAt'
>;

export const WEEKLY_MISSION_BACKFILL_KEY = 'transactions_v1';

export function weeklySpecialWindow(weekKey: number, weekStart: number) {
  const day = 24 * 60 * 60 * 1_000;
  const hour = 60 * 60 * 1_000;
  const rotation = Math.abs(Math.trunc(weekKey)) % 3;
  if (rotation === 0) {
    return { availableFrom: weekStart + 4 * day + 15 * hour, expiresAt: weekStart + 7 * day - 3 * hour };
  }
  if (rotation === 1) {
    return { availableFrom: weekStart + 4 * day + 21 * hour, expiresAt: weekStart + 5 * day + 21 * hour };
  }
  return { availableFrom: weekStart + 5 * day + 21 * hour, expiresAt: weekStart + 7 * day - 3 * hour };
}

export async function weeklyMetricsBackfillCompleted(ctx: ReadCtx): Promise<boolean> {
  const state = await ctx.db
    .query('weeklyMissionMetricsBackfill')
    .withIndex('by_key', (q) => q.eq('key', WEEKLY_MISSION_BACKFILL_KEY))
    .unique();
  return state?.status === 'completed';
}

async function ensureMetricsRow(
  ctx: MutationCtx,
  playerId: Id<'players'>,
  weekKey: number,
  now: number,
) {
  const current = await ctx.db
    .query('weeklyPlayerMetrics')
    .withIndex('by_weekKey_and_playerId', (q) => q.eq('weekKey', weekKey).eq('playerId', playerId))
    .unique();
  if (current) return current;
  const id = await ctx.db.insert('weeklyPlayerMetrics', {
    playerId,
    weekKey,
    buyCount: 0,
    sellCount: 0,
    tradeCount: 0,
    volume: 0,
    limitedTradeCount: 0,
    limitedBuyCount: 0,
    limitedSellCount: 0,
    updatedAt: now,
  });
  const created = await ctx.db.get(id);
  if (!created) throw new Error('Haftalık görev sayacı oluşturulamadı.');
  return created;
}

async function insertEventOnce(
  ctx: MutationCtx,
  values: {
    dedupeKey: string;
    playerId: Id<'players'>;
    weekKey: number;
    metric: 'buy' | 'sell' | 'limitedTrade';
    vehicleGameId: string;
    price: number;
    occurredAt: number;
  },
): Promise<boolean> {
  const existing = await ctx.db
    .query('weeklyMissionVehicleEvents')
    .withIndex('by_dedupeKey', (q) => q.eq('dedupeKey', values.dedupeKey))
    .unique();
  if (existing) return false;
  await ctx.db.insert('weeklyMissionVehicleEvents', values);
  return true;
}

async function recordPlayerSide(
  ctx: MutationCtx,
  values: {
    playerId: Id<'players'>;
    weekKey: number;
    weekStart: number;
    side: 'buy' | 'sell';
    vehicleGameId: string;
    price: number;
    occurredAt: number;
  },
) {
  const sideKey = `${values.weekKey}:${values.playerId}:${values.side}:${values.vehicleGameId}`;
  const sideInserted = await insertEventOnce(ctx, {
    dedupeKey: sideKey,
    playerId: values.playerId,
    weekKey: values.weekKey,
    metric: values.side,
    vehicleGameId: values.vehicleGameId,
    price: values.price,
    occurredAt: values.occurredAt,
  });

  const special = weeklySpecialWindow(values.weekKey, values.weekStart);
  const insideSpecial = values.occurredAt >= special.availableFrom && values.occurredAt < special.expiresAt;
  const limitedTradeInserted = insideSpecial
    ? await insertEventOnce(ctx, {
        dedupeKey: `${values.weekKey}:${values.playerId}:limitedTrade:${values.vehicleGameId}`,
        playerId: values.playerId,
        weekKey: values.weekKey,
        metric: 'limitedTrade',
        vehicleGameId: values.vehicleGameId,
        price: values.price,
        occurredAt: values.occurredAt,
      })
    : false;

  if (!sideInserted && !limitedTradeInserted) return;
  const current = await ensureMetricsRow(ctx, values.playerId, values.weekKey, values.occurredAt);
  await ctx.db.patch(current._id, {
    buyCount: current.buyCount + (sideInserted && values.side === 'buy' ? 1 : 0),
    sellCount: current.sellCount + (sideInserted && values.side === 'sell' ? 1 : 0),
    tradeCount: current.tradeCount + (sideInserted ? 1 : 0),
    volume: current.volume + (sideInserted ? values.price : 0),
    limitedTradeCount: current.limitedTradeCount + (limitedTradeInserted ? 1 : 0),
    limitedBuyCount: current.limitedBuyCount + (sideInserted && insideSpecial && values.side === 'buy' ? 1 : 0),
    limitedSellCount: current.limitedSellCount + (sideInserted && insideSpecial && values.side === 'sell' ? 1 : 0),
    updatedAt: Math.max(current.updatedAt, values.occurredAt),
  });
}

export async function recordWeeklyMissionTransaction(
  ctx: MutationCtx,
  transaction: TransactionLike,
): Promise<void> {
  const { weekKey, start } = calendarWeekWindow(transaction.completedAt);
  const sides: Array<{ type: 'buy' | 'sell'; playerId: string }> = [];
  if (transaction.buyerType === 'player') sides.push({ type: 'buy', playerId: transaction.buyerId });
  if (transaction.sellerType === 'player') sides.push({ type: 'sell', playerId: transaction.sellerId });

  for (const side of sides) {
    // buyerId/sellerId eski veya seed işlemlerde geçerli bir players Id olmayabilir
    // (sistem string'i ya da farklı uzunlukta değer). normalizeId geçersizse null
    // döner; doğrudan ctx.db.get çağırmak "Invalid ID length" fırlatıp TÜM
    // processBackfill mutation'ını çökertir → backfill hiç tamamlanmaz → ödül
    // talepleri kalıcı olarak "eşitleniyor" hatası verir. Bu yüzden önce doğrula.
    const playerId = ctx.db.normalizeId('players', side.playerId);
    if (!playerId) continue;
    const player = await ctx.db.get(playerId);
    if (!player) continue;
    await recordPlayerSide(ctx, {
      playerId: player._id,
      weekKey,
      weekStart: start,
      side: side.type,
      vehicleGameId: transaction.vehicleGameId,
      price: Math.max(0, transaction.price),
      occurredAt: transaction.completedAt,
    });
  }
}
