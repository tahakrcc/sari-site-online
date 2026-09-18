import { v } from 'convex/values';

import { internalMutation, internalQuery, mutation, query } from './_generated/server';
import { requirePlayer } from './lib/players';
import { storeProductById } from '../shared/storeProducts';
import { patchPlayerWithMetrics, recordStorePurchaseMetrics } from './lib/metrics';
import { adjustPromotionBalance, insertNotification } from './lib/commonCounters';

const platformValidator = v.union(v.literal('ios'), v.literal('android'));

export const purchaseContext = mutation({
  args: {},
  returns: v.object({ accountToken: v.string() }),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    const accountToken = player.iapAccountToken ?? crypto.randomUUID();
    if (!player.iapAccountToken) await ctx.db.patch(player._id, { iapAccountToken: accountToken });
    return { accountToken };
  },
});

export const ensurePurchaseActor = internalMutation({
  args: {},
  returns: v.object({ playerId: v.id('players'), accountToken: v.string() }),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    const accountToken = player.iapAccountToken ?? crypto.randomUUID();
    if (!player.iapAccountToken) await ctx.db.patch(player._id, { iapAccountToken: accountToken });
    return { playerId: player._id, accountToken };
  },
});

export const isPurchaseRecorded = internalQuery({
  args: {
    externalTransactionId: v.string(),
    platform: platformValidator,
    productId: v.string(),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const purchase = await ctx.db
      .query('storePurchases')
      .withIndex('by_external_transaction', (q) => q.eq('externalTransactionId', args.externalTransactionId))
      .unique();
    return Boolean(
      purchase
      && purchase.platform === args.platform
      && purchase.productId === args.productId,
    );
  },
});

export const grantVerifiedPurchase = internalMutation({
  args: {
    playerId: v.id('players'),
    platform: platformValidator,
    productId: v.string(),
    externalTransactionId: v.string(),
    tokenFingerprint: v.string(),
    environment: v.optional(v.string()),
    serverFinalizationRequired: v.optional(v.boolean()),
  },
  returns: v.object({
    duplicate: v.boolean(),
    balance: v.number(),
    coins: v.number(),
    bonusPromotionCount: v.number(),
  }),
  handler: async (ctx, args) => {
    const product = storeProductById(args.productId);
    if (!product) throw new Error('Bilinmeyen mağaza ürünü.');
    const [existingTransaction, existingToken] = await Promise.all([
      ctx.db.query('storePurchases').withIndex('by_external_transaction', (q) => q.eq('externalTransactionId', args.externalTransactionId)).unique(),
      ctx.db.query('storePurchases').withIndex('by_token_fingerprint', (q) => q.eq('tokenFingerprint', args.tokenFingerprint)).unique(),
    ]);
    const existing = existingTransaction ?? existingToken;
    if (existing) {
      if (existing.playerId !== args.playerId || existing.productId !== args.productId || existing.platform !== args.platform) {
        throw new Error('Bu mağaza işlemi başka bir hesapla eşleşiyor.');
      }
      const player = await ctx.db.get(args.playerId);
      if (!player) throw new Error('Oyuncu bulunamadı.');
      return {
        duplicate: true,
        balance: player.balance,
        coins: existing.coins,
        bonusPromotionCount: existing.bonusPromotionCount,
      };
    }

    const player = await ctx.db.get(args.playerId);
    if (!player) throw new Error('Oyuncu bulunamadı.');
    const now = Date.now();
    const balance = player.balance + product.coins;
    const purchaseId = await ctx.db.insert('storePurchases', {
      playerId: player._id,
      platform: args.platform,
      productId: product.productId,
      externalTransactionId: args.externalTransactionId,
      tokenFingerprint: args.tokenFingerprint,
      environment: args.environment,
      coins: product.coins,
      bonusPromotionCount: product.bonusPromotionCount,
      status: 'granted',
      verifiedAt: now,
      serverFinalizationStatus: args.serverFinalizationRequired ? 'pending' : 'not_required',
      serverFinalizationAttempts: 0,
    });
    await patchPlayerWithMetrics(ctx, player, { balance });
    await recordStorePurchaseMetrics(ctx, { coinsGranted: product.coins, occurredAt: now });
    await ctx.db.insert('walletTransactions', {
      playerId: player._id,
      type: 'iap_credit',
      amount: product.coins,
      balanceAfter: balance,
      referenceId: purchaseId,
      description: `${product.label} · oyun parası`,
      createdAt: now,
    });
    for (let index = 0; index < product.bonusPromotionCount; index += 1) {
      await ctx.db.insert('promotionEntitlements', {
        playerId: player._id,
        source: 'iap',
        durationHours: 3,
        status: 'available',
        purchaseId,
        createdAt: now,
        balanceCounted: true,
      });
    }
    if (product.bonusPromotionCount > 0) await adjustPromotionBalance(ctx, player._id, product.bonusPromotionCount);
    await insertNotification(ctx, {
      playerId: player._id,
      type: 'store_purchase',
      title: 'Oyun parası hesabına eklendi',
      message: `+${new Intl.NumberFormat('tr-TR').format(product.coins)} oyun parası${product.bonusPromotionCount ? ` ve ${product.bonusPromotionCount} adet 3 saatlik öne çıkarma hakkı` : ''} eklendi.`,
      read: false,
      createdAt: now,
    });
    return {
      duplicate: false,
      balance,
      coins: product.coins,
      bonusPromotionCount: product.bonusPromotionCount,
    };
  },
});

export const markServerFinalization = internalMutation({
  args: {
    externalTransactionId: v.string(),
    completed: v.boolean(),
    errorCode: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const purchase = await ctx.db.query('storePurchases')
      .withIndex('by_external_transaction', (q) => q.eq('externalTransactionId', args.externalTransactionId))
      .unique();
    if (!purchase) throw new Error('Mağaza işlemi bulunamadı.');
    if (purchase.serverFinalizationStatus === 'completed') return null;
    const attempts = (purchase.serverFinalizationAttempts ?? 0) + 1;
    await ctx.db.patch(purchase._id, args.completed ? {
      serverFinalizationStatus: 'completed',
      serverFinalizationAttempts: attempts,
      serverFinalizedAt: Date.now(),
      serverFinalizationError: undefined,
    } : {
      serverFinalizationStatus: 'failed',
      serverFinalizationAttempts: attempts,
      serverFinalizationError: args.errorCode ?? 'provider_unavailable',
    });
    return null;
  },
});

export const processServerRefund = internalMutation({
  args: {
    provider: v.union(v.literal('apple'), v.literal('google')),
    eventId: v.string(),
    eventType: v.string(),
    externalTransactionId: v.string(),
  },
  returns: v.object({ duplicate: v.boolean(), outcome: v.union(v.literal('processed'), v.literal('ignored')) }),
  handler: async (ctx, args) => {
    const existing = await ctx.db.query('storeServerEvents')
      .withIndex('by_provider_event', (q) => q.eq('provider', args.provider).eq('eventId', args.eventId))
      .unique();
    if (existing) {
      const outcome: 'processed' | 'ignored' = existing.outcome === 'processed' ? 'processed' : 'ignored';
      return { duplicate: true, outcome };
    }
    const purchase = await ctx.db.query('storePurchases')
      .withIndex('by_external_transaction', (q) => q.eq('externalTransactionId', args.externalTransactionId))
      .unique();
    const now = Date.now();
    if (!purchase || purchase.status === 'refunded') {
      await ctx.db.insert('storeServerEvents', { provider: args.provider, eventId: args.eventId, eventType: args.eventType, externalTransactionId: args.externalTransactionId, outcome: 'ignored', createdAt: now });
      return { duplicate: false, outcome: 'ignored' as const };
    }
    const player = await ctx.db.get(purchase.playerId);
    if (!player) throw new Error('Oyuncu bulunamadı.');
    const balance = player.balance - purchase.coins;
    await patchPlayerWithMetrics(ctx, player, { balance });
    await recordStorePurchaseMetrics(ctx, { refunded: true, occurredAt: now });
    await ctx.db.patch(purchase._id, { status: 'refunded', refundedAt: now });
    await ctx.db.insert('walletTransactions', { playerId: player._id, type: 'iap_refund', amount: -purchase.coins, balanceAfter: balance, referenceId: purchase._id, description: 'Mağaza iadesi', createdAt: now });
    const bonuses = await ctx.db.query('promotionEntitlements').withIndex('by_purchase', (q) => q.eq('purchaseId', purchase._id)).take(10);
    for (const bonus of bonuses) if (bonus.status === 'available') await ctx.db.delete(bonus._id);
    const removedAvailable = bonuses.filter((bonus) => bonus.status === 'available' && bonus.balanceCounted).length;
    if (removedAvailable) await adjustPromotionBalance(ctx, player._id, -removedAvailable);
    await insertNotification(ctx, { playerId: player._id, type: 'store_refund', title: 'Mağaza iadesi işlendi', message: `${new Intl.NumberFormat('tr-TR').format(purchase.coins)} oyun parası bakiyenden düşüldü.`, read: false, createdAt: now });
    await ctx.db.insert('storeServerEvents', { provider: args.provider, eventId: args.eventId, eventType: args.eventType, externalTransactionId: args.externalTransactionId, outcome: 'processed', createdAt: now });
    return { duplicate: false, outcome: 'processed' as const };
  },
});

export const recordServerEvent = internalMutation({
  args: {
    provider: v.union(v.literal('apple'), v.literal('google')),
    eventId: v.string(),
    eventType: v.string(),
    externalTransactionId: v.optional(v.string()),
  },
  returns: v.object({ duplicate: v.boolean() }),
  handler: async (ctx, args) => {
    const existing = await ctx.db.query('storeServerEvents')
      .withIndex('by_provider_event', (q) => q.eq('provider', args.provider).eq('eventId', args.eventId))
      .unique();
    if (existing) return { duplicate: true };
    await ctx.db.insert('storeServerEvents', { provider: args.provider, eventId: args.eventId, eventType: args.eventType, externalTransactionId: args.externalTransactionId, outcome: 'ignored', createdAt: Date.now() });
    return { duplicate: false };
  },
});

export const refundVerifiedPurchase = internalMutation({
  args: { externalTransactionId: v.string() },
  returns: v.union(v.null(), v.object({ playerId: v.id('players'), balance: v.number() })),
  handler: async (ctx, args) => {
    const purchase = await ctx.db.query('storePurchases').withIndex('by_external_transaction', (q) => q.eq('externalTransactionId', args.externalTransactionId)).unique();
    if (!purchase || purchase.status === 'refunded') return null;
    const player = await ctx.db.get(purchase.playerId);
    if (!player) throw new Error('Oyuncu bulunamadı.');
    const now = Date.now();
    const balance = player.balance - purchase.coins;
    await patchPlayerWithMetrics(ctx, player, { balance });
    await recordStorePurchaseMetrics(ctx, { refunded: true, occurredAt: now });
    await ctx.db.patch(purchase._id, { status: 'refunded', refundedAt: now });
    await ctx.db.insert('walletTransactions', {
      playerId: player._id,
      type: 'iap_refund',
      amount: -purchase.coins,
      balanceAfter: balance,
      referenceId: purchase._id,
      description: 'Mağaza iadesi',
      createdAt: now,
    });
    const unusedBonuses = await ctx.db.query('promotionEntitlements').withIndex('by_purchase', (q) => q.eq('purchaseId', purchase._id)).take(10);
    for (const bonus of unusedBonuses) if (bonus.status === 'available') await ctx.db.delete(bonus._id);
    const removedAvailable = unusedBonuses.filter((bonus) => bonus.status === 'available' && bonus.balanceCounted).length;
    if (removedAvailable) await adjustPromotionBalance(ctx, player._id, -removedAvailable);
    await insertNotification(ctx, {
      playerId: player._id,
      type: 'store_refund',
      title: 'Mağaza iadesi işlendi',
      message: `${new Intl.NumberFormat('tr-TR').format(purchase.coins)} oyun parası bakiyenden düşüldü.`,
      read: false,
      createdAt: now,
    });
    return { playerId: player._id, balance };
  },
});

export const history = query({
  args: {},
  returns: v.array(v.object({
    id: v.id('storePurchases'),
    productId: v.string(),
    coins: v.number(),
    bonusPromotionCount: v.number(),
    status: v.union(v.literal('granted'), v.literal('refunded')),
    verifiedAt: v.number(),
  })),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    const purchases = await ctx.db.query('storePurchases').withIndex('by_player_and_verifiedAt', (q) => q.eq('playerId', player._id)).order('desc').take(50);
    return purchases.map((purchase) => ({
      id: purchase._id,
      productId: purchase.productId,
      coins: purchase.coins,
      bonusPromotionCount: purchase.bonusPromotionCount,
      status: purchase.status,
      verifiedAt: purchase.verifiedAt,
    }));
  },
});
