import { v } from 'convex/values';
import { query } from './_generated/server';
import { mutation } from './functions';
import { assertBrokerageRevision, brokerageDeadline, requireOwnedBrokerageSession, validateBrokerageTruth } from './lib/brokerage';
import { searchPlayerState, validateRequestId } from './lib/brokerageSearch';
import { availableBalance } from './lib/balance';
import { playerCanTrade } from './lib/players';
import { galleryInventoryCapacity, notifyLevelUp, publicBuyerName, transferVehicle } from './lib/trade';
import { insertTransactionWithMetrics, insertVehicleWithMetrics } from './lib/metrics';
import { setVehicleConditionAvailability } from './lib/vehicleAvailability';
import { applyXpAndPatch } from './lib/playerXp';
import { levelUpBonus, marketValueXpBonus, xpRewards } from './lib/leveling';
import { recordWeeklyActivity } from './lib/weeklyLeaderboard';
import { checkAchievements } from './lib/achievements';
import { brokerageDay, brokerageRemaining } from './lib/brokerageDailyLimits';

export const receiptView = v.object({ vehicleGameId: v.string(), price: v.number(), inspectionFees: v.number(), repairCosts: v.number(),
  saleFees: v.union(v.number(), v.null()), proceeds: v.union(v.number(), v.null()), netProfit: v.union(v.number(), v.null()), createdAt: v.number() });
export const receipt = (r: import('./_generated/dataModel').Doc<'brokeragePurchases'>) => ({ vehicleGameId: r.vehicleGameId, price: r.price,
  inspectionFees: r.inspectionFees, repairCosts: r.repairCosts, saleFees: r.saleFees ?? null, proceeds: r.proceeds ?? null,
  netProfit: r.netProfit ?? null, createdAt: r.createdAt });

export const readiness = query({
  args: { sessionId: v.id('brokerageSessions') },
  returns: v.object({ revision: v.number(), price: v.union(v.number(), v.null()), balance: v.number(),
    canPurchase: v.boolean(), reason: v.union(v.string(), v.null()), receipt: v.union(receiptView, v.null()) }),
  handler: async (ctx, args) => {
    const s = await requireOwnedBrokerageSession(ctx, args.sessionId), player = (await ctx.db.get(s.playerId))!;
    const prior = await ctx.db.query('brokeragePurchases').withIndex('by_sessionId', q => q.eq('sessionId', s._id)).unique();
    const day = brokerageDay(Date.now());
    const usage = await ctx.db.query('brokerageDailyUsage').withIndex('by_playerId_and_day', q => q.eq('playerId', player._id).eq('day', day)).unique();
    const capacity = await galleryInventoryCapacity(ctx, player);
    const reason = prior ? 'purchased' : !playerCanTrade(player, Date.now()) ? 'player_unavailable'
      : s.status !== 'agreed' ? 'not_agreed' : Date.now() >= brokerageDeadline(s) ? 'expired'
      : s.inspectionStatus === 'pending' ? 'inspection_pending' : !brokerageRemaining(s.settingsSnapshot.dailyBuyLimit ?? 3, usage?.buyCompleted ?? 0) ? 'daily_limit' : capacity.full ? 'gallery_full'
      : availableBalance(player) < (s.acceptedPrice ?? Infinity) ? 'insufficient_balance' : null;
    return { revision: s.revision, price: s.acceptedPrice ?? null, balance: availableBalance(player), canPurchase: reason === null,
      reason, receipt: prior ? receipt(prior) : null };
  },
});

export const purchase = mutation({
  args: { sessionId: v.id('brokerageSessions'), expectedRevision: v.number(), quotedPrice: v.number(), requestId: v.string(), confirmed: v.literal(true) },
  returns: v.object({ receipt: receiptView, replayed: v.boolean() }),
  handler: async (ctx, args) => {
    const s = await requireOwnedBrokerageSession(ctx, args.sessionId), now = Date.now();
    validateRequestId(args.requestId);
    if (!Number.isSafeInteger(args.quotedPrice) || args.quotedPrice <= 0) throw new Error('BROKERAGE_INVALID_AMOUNT');
    const fingerprint = JSON.stringify([s._id, args.expectedRevision, args.quotedPrice]);
    const keyed = await ctx.db.query('brokeragePurchases').withIndex('by_playerId_and_requestId', q => q.eq('playerId', s.playerId).eq('requestId', args.requestId)).unique();
    if (keyed && keyed.payloadFingerprint !== fingerprint) throw new Error('BROKERAGE_REQUEST_CONFLICT');
    const prior = keyed ?? await ctx.db.query('brokeragePurchases').withIndex('by_sessionId', q => q.eq('sessionId', s._id)).unique();
    if (prior) {
      if (prior.price !== args.quotedPrice) throw new Error('BROKERAGE_PRICE_CHANGED');
      return { receipt: receipt(prior), replayed: true };
    }
    assertBrokerageRevision(s, args.expectedRevision);
    if (s.status !== 'agreed' || s.acceptedPrice !== args.quotedPrice) throw new Error('BROKERAGE_NOT_AGREED');
    if (now >= brokerageDeadline(s)) throw new Error('BROKERAGE_EXPIRED');
    if (s.inspectionStatus === 'pending') throw new Error('BROKERAGE_INSPECTION_PENDING');
    const player = (await ctx.db.get(s.playerId))!, state = await searchPlayerState(ctx, s.playerId);
    if (!playerCanTrade(player, now)) throw new Error('BROKERAGE_PLAYER_UNAVAILABLE');
    if (state?.activeSessionId !== s._id) throw new Error('BROKERAGE_ACTIVE_POINTER_MISMATCH');
    const day = brokerageDay(now);
    const usage = await ctx.db.query('brokerageDailyUsage').withIndex('by_playerId_and_day', q => q.eq('playerId', player._id).eq('day', day)).unique();
    if (!brokerageRemaining(s.settingsSnapshot.dailyBuyLimit ?? 3, usage?.buyCompleted ?? 0)) throw new Error('BROKERAGE_DAILY_BUY_LIMIT');
    if (availableBalance(player) < args.quotedPrice) throw new Error('BROKERAGE_INSUFFICIENT_BALANCE');
    if ((await galleryInventoryCapacity(ctx, player)).full) throw new Error('BROKERAGE_GALLERY_FULL');
    const truth = await ctx.db.query('brokerageSessionSecrets').withIndex('by_sessionId', q => q.eq('sessionId', s._id)).unique();
    if (!truth || truth.playerId !== player._id) throw new Error('BROKERAGE_MISSING_TRUTH');
    validateBrokerageTruth(truth, s);
    if (args.quotedPrice < truth.floorPrice || args.quotedPrice > s.claim.askingPrice) throw new Error('BROKERAGE_INVALID_AGREEMENT');
    if (!s.model3d) throw new Error('BROKERAGE_MISSING_MODEL');
    const gameId = `brokerage-${s._id}`, sellerId = 'system-brokerage';
    const vehicleId = await insertVehicleWithMetrics(ctx, {
      gameId, brand: s.claim.brand, model: s.claim.model, trim: 'Standart', year: s.claim.year,
      mileage: truth.trueMileage, color: 'Beyaz', colorName: 'Beyaz', fuel: s.claim.fuel, transmission: s.claim.transmission,
      model3d: s.model3d, marketValue: truth.referenceValue, lastSalePrice: args.quotedPrice, rarity: 'standard',
      ...(s.vehicleMetadata ?? {}),
      ownerType: 'system', ownerId: sellerId, ownerName: s.sellerName,
      ownershipHistory: [{ id: `${gameId}:npc`, ownerType: 'system', ownerId: sellerId, ownerName: s.sellerName,
        acquiredAt: now, acquiredPrice: 0 }], createdAt: now,
    });
    const condition = {
      vehicleGameId: gameId, enginePercent: truth.enginePercent, transmissionPercent: truth.transmissionPercent,
      bodyPercent: truth.bodyPercent, paintedParts: truth.paintedParts, replacedParts: truth.replacedParts,
      damagedParts: truth.damagedParts, damageClass: truth.currentDamageClass, damageVersion: 1,
      repairCost: truth.repairCost, damageRecord: 0, damageRecordKnown: false,
      airbagStatus: ({ intact: 'original', replaced: 'repaired', faulty: 'deployed' } as const)[truth.airbagCondition],
      mileageVerified: true, overallPercent: Math.round((truth.enginePercent + truth.transmissionPercent + truth.bodyPercent) / 3),
      permanentHistory: { worstDamageClass: truth.worstHistoricalDamageClass, hasTotalLossHistory: truth.hasTotalLossHistory },
      structuralCondition: truth.structuralCondition, ...(truth.drivability ? { drivability: truth.drivability } : {}),
    };
    await ctx.db.insert('vehicleConditions', condition);
    await setVehicleConditionAvailability(ctx, gameId, condition);
    const vehicle = (await ctx.db.get(vehicleId))!;
    const xp = await applyXpAndPatch(ctx, player,
      [{ reason: 'purchase', label: 'Simsarlık araç alımı', amount: xpRewards.purchase + marketValueXpBonus(vehicle.marketValue) }],
      next => ({ balance: player.balance - args.quotedPrice + levelUpBonus(player.level, next.level),
        purchaseCount: player.purchaseCount + 1, totalTradeVolume: player.totalTradeVolume + args.quotedPrice }));
    await recordWeeklyActivity(ctx, player, { buys: 1, volume: args.quotedPrice, xp: xp.xp - player.xp, trades: 1 });
    await notifyLevelUp(ctx, player._id, xp.level, levelUpBonus(player.level, xp.level), now);
    await checkAchievements(ctx, player._id);
    await transferVehicle(ctx, vehicle, player, args.quotedPrice, now);
    const transactionId = await insertTransactionWithMetrics(ctx, {
      listingGameId: gameId, vehicleGameId: gameId, buyerType: 'player', buyerId: player._id,
      buyerName: publicBuyerName(player, gameId), sellerType: 'system', sellerId, sellerName: s.sellerName,
      price: args.quotedPrice, source: 'brokerage', vehicleTitle: `${s.claim.brand} ${s.claim.model}`, completedAt: now,
    });
    const inspections = await Promise.all((['visual', 'records', 'comprehensive'] as const).map(kind =>
      ctx.db.query('brokerageInspections').withIndex('by_sessionId_and_kind', q => q.eq('sessionId', s._id).eq('kind', kind)).unique()));
    const id = await ctx.db.insert('brokeragePurchases', { playerId: player._id, sessionId: s._id, requestId: args.requestId,
      payloadFingerprint: fingerprint, vehicleGameId: gameId, transactionId, price: args.quotedPrice,
      inspectionFees: inspections.reduce((sum, row) => sum + (row?.chargedFee ?? 0), 0), repairCosts: 0, createdAt: now });
    if (usage) await ctx.db.patch(usage._id, { buyCompleted: usage.buyCompleted + 1, updatedAt: now });
    else await ctx.db.insert('brokerageDailyUsage', { playerId: player._id, day, buyCompleted: 1, sellCompleted: 0, updatedAt: now });
    await ctx.db.patch(s._id, { status: 'purchased', purchasedVehicleGameId: gameId, revision: s.revision + 1, closedAt: now, updatedAt: now, offerEnabled: false });
    if (s.campaignId) {
      const campaign = await ctx.db.get(s.campaignId);
      if (campaign) await ctx.db.patch(campaign._id, { purchasedCount: campaign.purchasedCount + 1 });
    }
    await ctx.db.patch(state._id, { activeSessionId: undefined, lastSessionId: s._id, cooldownUntil: now + s.settingsSnapshot.cooldownMs,
      revision: state.revision + 1, updatedAt: now });
    return { receipt: receipt((await ctx.db.get(id))!), replayed: false };
  },
});
