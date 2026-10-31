import { internalMutation, mutation } from './functions';
import { v } from 'convex/values';
import { makeFunctionReference } from 'convex/server';

import { internalQuery, query } from './_generated/server';
import type { Doc } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';
import { requirePlayer } from './lib/players';
import { storeProductById } from '../shared/storeProducts';
import { patchPlayerWithMetrics, recordStorePurchaseMetrics } from './lib/metrics';
import { adjustPromotionBalance, insertNotification } from './lib/commonCounters';

const platformValidator = v.union(v.literal('ios'), v.literal('android'));

const finalizeGoogleRef = makeFunctionReference<'action', { externalTransactionId: string }, null>('storeVerification:retryGoogleFinalization');
const MAX_FINALIZATION_ATTEMPTS = 8;

async function enqueueFinalization(ctx: MutationCtx, purchase: Doc<'storePurchases'>, purchaseToken?: string) {
  if (!purchaseToken || purchase.platform !== 'android' || purchase.status !== 'granted'
    || purchase.serverFinalizationStatus === 'completed'
    || purchase.serverFinalizationError === 'retry_exhausted'
    || purchase.serverFinalizationError === 'provider_rejected') return;
  if (purchaseToken.length < 16 || purchaseToken.length > 8_192) throw new Error('Google Play satın alma anahtarı geçersiz.');
  const existing = await ctx.db.query('storeFinalizationJobs').withIndex('by_externalTransactionId', q => q.eq('externalTransactionId', purchase.externalTransactionId)).unique();
  if (existing) return;
  const now = Date.now();
  await ctx.db.insert('storeFinalizationJobs', { externalTransactionId: purchase.externalTransactionId,
    purchaseToken, attempts: 0, nextAttemptAt: now + 60_000, expiresAt: now + 24 * 60 * 60_000 });
  await ctx.scheduler.runAfter(60_000, finalizeGoogleRef, { externalTransactionId: purchase.externalTransactionId });
}

async function clearFinalizationJob(ctx: MutationCtx, externalTransactionId: string) {
  const job = await ctx.db.query('storeFinalizationJobs').withIndex('by_externalTransactionId', q => q.eq('externalTransactionId', externalTransactionId)).unique();
  if (job) await ctx.db.delete(job._id);
}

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
    googlePurchaseToken: v.optional(v.string()),
  },
  returns: v.object({
    duplicate: v.boolean(),
    refunded: v.boolean(),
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
      await enqueueFinalization(ctx, existing, args.googlePurchaseToken);
      return {
        duplicate: true,
        refunded: existing.status === 'refunded',
        balance: player.balance,
        coins: existing.status === 'refunded' ? 0 : existing.coins,
        bonusPromotionCount: existing.status === 'refunded' ? 0 : existing.bonusPromotionCount,
      };
    }

    const player = await ctx.db.get(args.playerId);
    if (!player) throw new Error('Oyuncu bulunamadı.');
    const now = Date.now();
    // The provider verification action and this mutation are separate transactions.
    // Retain refund evidence even if its webhook arrived before the purchase row.
    // Include legacy ignored events, but never ordinary informational events.
    const provider = args.platform === 'ios' ? 'apple' : 'google';
    const refundTypes = provider === 'apple' ? ['REFUND', 'REVOKE'] : ['voided_purchase', 'voided'];
    const refunds = await Promise.all(refundTypes.map(eventType => ctx.db.query('storeServerEvents')
      .withIndex('by_provider_and_externalTransactionId_and_eventType', q => q
        .eq('provider', provider).eq('externalTransactionId', args.externalTransactionId).eq('eventType', eventType))
      .first()));
    if (refunds.some(Boolean)) {
      await ctx.db.insert('storePurchases', {
        playerId: player._id, platform: args.platform, productId: product.productId,
        externalTransactionId: args.externalTransactionId, tokenFingerprint: args.tokenFingerprint,
        environment: args.environment, coins: product.coins, bonusPromotionCount: product.bonusPromotionCount,
        status: 'refunded', verifiedAt: now, refundedAt: now,
        serverFinalizationStatus: 'not_required', serverFinalizationAttempts: 0,
      });
      // No credit, debit, promotion, or success notification is created.
      return { duplicate: false, refunded: true, balance: player.balance, coins: 0, bonusPromotionCount: 0 };
    }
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
    await enqueueFinalization(ctx, (await ctx.db.get(purchaseId))!, args.googlePurchaseToken);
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
      refunded: false,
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
    if (purchase.status === 'refunded' || purchase.serverFinalizationStatus === 'completed') {
      await clearFinalizationJob(ctx, args.externalTransactionId);
      return null;
    }
    if (args.completed) await clearFinalizationJob(ctx, args.externalTransactionId);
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

// Bonusların kullanılmış kısmı geçmişte sağlanan görünürlüğü geri alamaz.
// Ancak iade anından sonraya kalan süre, aynı ilandaki diğer haklara dokunmadan
// geri alınır. revokedAt işareti hem tekrar gelen provider olaylarını hem de
// eski iadelere yönelik tek seferlik onarımı idempotent tutar.
export async function revokeRefundedPromotionRights(
  ctx: MutationCtx,
  purchase: Doc<'storePurchases'>,
  now: number,
) {
  const rights = await ctx.db.query('promotionEntitlements')
    .withIndex('by_purchase', (q) => q.eq('purchaseId', purchase._id))
    .take(11);
  if (rights.length > 10) throw new Error('Satın alma bonusu beklenen sınırı aştı.');
  let removedAvailable = 0;
  const usedByListing = new Map<string, Doc<'promotionEntitlements'>[]>();
  for (const right of rights) {
    if (right.source !== 'iap' || right.revokedAt !== undefined) continue;
    if (right.status === 'available') {
      if (right.balanceCounted) removedAvailable += 1;
      await ctx.db.delete(right._id);
      continue;
    }
    if (!right.listingGameId || !right.expiresAt) {
      await ctx.db.patch(right._id, { revokedAt: now });
      continue;
    }
    const batch = usedByListing.get(right.listingGameId) ?? [];
    batch.push(right);
    usedByListing.set(right.listingGameId, batch);
  }
  if (removedAvailable) await adjustPromotionBalance(ctx, purchase.playerId, -removedAvailable);
  for (const [listingGameId, refundedRights] of usedByListing) {
    const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', listingGameId)).unique();
    if (!listing || listing.status !== 'active' || listing.sellerId !== purchase.playerId || !listing.featuredUntil || listing.featuredUntil <= now) {
      for (const right of refundedRights) await ctx.db.patch(right._id, { revokedAt: now });
      continue;
    }
    // Her iade, kendisinden sonra kullanılan hakları erkene çeker. Düzeltilmiş
    // bitişleri de saklamak farklı satın almaların iade sırasını önemsiz kılar.
    // İadeden sonra eklenen bir hakkın orijinal bitişi önceki bir hakkın
    // orijinal bitişinden erken olabilir; bu yüzden kullanım sırası esastır.
    const timeline = await ctx.db.query('promotionEntitlements')
      .withIndex('by_listingGameId_and_expiresAt', (q) => q.eq('listingGameId', listingGameId).gt('expiresAt', now))
      .take(256);
    if (timeline.length === 256) throw new Error('İlanda çok fazla aktif promosyon hakkı var; iade elle uzlaştırılmalı.');
    const ordered = timeline
      .filter((right) => right.status === 'used' && right.expiresAt !== undefined)
      .sort((a, b) => (a.usedAt ?? a.expiresAt!) - (b.usedAt ?? b.expiresAt!)
        || a.expiresAt! - b.expiresAt!
        || String(a._id).localeCompare(String(b._id)));
    const effectiveEnd = new Map(ordered.map((right) => [right._id, right.adjustedExpiresAt ?? right.expiresAt!]));
    const targetIds = new Set(refundedRights.map((right) => right._id));
    const newlyRevoked = new Set<string>();
    let removedMs = 0;
    for (let index = 0; index < ordered.length; index += 1) {
      const right = ordered[index];
      if (!targetIds.has(right._id)) continue;
      const end = effectiveEnd.get(right._id)!;
      const durationMs = Math.max(0, right.durationHours * 60 * 60 * 1000);
      const remainingMs = Math.max(0, end - Math.max(now, end - durationMs));
      removedMs += remainingMs;
      newlyRevoked.add(right._id);
      await ctx.db.patch(right._id, { revokedAt: now, adjustedExpiresAt: end });
      if (remainingMs === 0) continue;
      for (const later of ordered.slice(index + 1)) {
        if (later.revokedAt !== undefined || newlyRevoked.has(later._id)) continue;
        effectiveEnd.set(later._id, effectiveEnd.get(later._id)! - remainingMs);
      }
    }
    for (const right of refundedRights) {
      if (!newlyRevoked.has(right._id)) await ctx.db.patch(right._id, { revokedAt: now });
    }
    for (const right of ordered) {
      if (right.revokedAt !== undefined || targetIds.has(right._id)) continue;
      const end = effectiveEnd.get(right._id)!;
      if (end !== (right.adjustedExpiresAt ?? right.expiresAt!)) await ctx.db.patch(right._id, { adjustedExpiresAt: end });
    }
    if (removedMs > 0) {
      const nextExpiry = listing.featuredUntil - removedMs;
      await ctx.db.patch(listing._id, { featuredUntil: nextExpiry > now ? nextExpiry : undefined });
    }
  }
}

async function applyVerifiedRefund(ctx: MutationCtx, purchase: Doc<'storePurchases'>, now: number) {
  const player = await ctx.db.get(purchase.playerId);
  if (!player) throw new Error('Oyuncu bulunamadı.');
  const balance = player.balance - purchase.coins;
  await patchPlayerWithMetrics(ctx, player, { balance });
  await recordStorePurchaseMetrics(ctx, { refunded: true, occurredAt: now });
  await ctx.db.patch(purchase._id, { status: 'refunded', refundedAt: now });
  await clearFinalizationJob(ctx, purchase.externalTransactionId);
  await ctx.db.insert('walletTransactions', {
    playerId: player._id, type: 'iap_refund', amount: -purchase.coins,
    balanceAfter: balance, referenceId: purchase._id, description: 'Mağaza iadesi', createdAt: now,
  });
  await revokeRefundedPromotionRights(ctx, purchase, now);
  await insertNotification(ctx, {
    playerId: player._id, type: 'store_refund', title: 'Mağaza iadesi işlendi',
    message: `${new Intl.NumberFormat('tr-TR').format(purchase.coins)} oyun parası bakiyenden düşüldü.`,
    read: false, createdAt: now,
  });
  return { playerId: player._id, balance };
}

export const processServerRefund = internalMutation({
  args: {
    provider: v.union(v.literal('apple'), v.literal('google')),
    eventId: v.string(),
    eventType: v.string(),
    externalTransactionId: v.string(),
  },
  returns: v.object({ duplicate: v.boolean(), outcome: v.union(v.literal('processed'), v.literal('ignored'), v.literal('recorded')) }),
  handler: async (ctx, args) => {
    const existing = await ctx.db.query('storeServerEvents')
      .withIndex('by_provider_event', (q) => q.eq('provider', args.provider).eq('eventId', args.eventId))
      .unique();
    if (existing && (existing.externalTransactionId !== args.externalTransactionId || existing.eventType !== args.eventType)) {
      throw new Error('Mağaza iade bildirimi önceki işlemle eşleşmiyor.');
    }
    if (existing?.outcome === 'processed') return { duplicate: true, outcome: 'processed' as const };
    const purchase = await ctx.db.query('storePurchases')
      .withIndex('by_external_transaction', (q) => q.eq('externalTransactionId', args.externalTransactionId))
      .unique();
    if (purchase && purchase.platform !== (args.provider === 'apple' ? 'ios' : 'android')) {
      throw new Error('Mağaza iade sağlayıcısı işlemle eşleşmiyor.');
    }
    const now = Date.now();
    // "recorded" is durable refund evidence, not a failed delivery. A later
    // grant reads it atomically. Legacy ignored deliveries may be replayed.
    const outcome = !purchase ? 'recorded' as const
      : purchase.status === 'refunded' ? 'ignored' as const : 'processed' as const;
    if (outcome === 'processed' && purchase) await applyVerifiedRefund(ctx, purchase, now);
    if (existing) await ctx.db.patch(existing._id, { outcome });
    else await ctx.db.insert('storeServerEvents', { ...args, outcome, createdAt: now });
    return { duplicate: Boolean(existing), outcome };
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
    const now = Date.now();
    return await applyVerifiedRefund(ctx, purchase, now);
  },
});

export const history = query({
  args: { previewOnly: v.optional(v.boolean()) },
  returns: v.array(v.object({
    id: v.id('storePurchases'),
    productId: v.string(),
    coins: v.number(),
    bonusPromotionCount: v.number(),
    status: v.union(v.literal('granted'), v.literal('refunded')),
    verifiedAt: v.number(),
  })),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const purchases = await ctx.db.query('storePurchases').withIndex('by_player_and_verifiedAt', (q) => q.eq('playerId', player._id)).order('desc').take(args.previewOnly ? 5 : 50);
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

// Lease claims serialize client-independent attempts; a crashed action becomes
// eligible again after two minutes. No purchase token enters scheduler arguments.
export const claimFinalization = internalMutation({
  args: { externalTransactionId: v.string() },
  returns: v.union(v.null(), v.object({ purchaseToken: v.string(), productId: v.string(), attempt: v.number() })),
  handler: async (ctx, args) => {
    const job = await ctx.db.query('storeFinalizationJobs').withIndex('by_externalTransactionId', q => q.eq('externalTransactionId', args.externalTransactionId)).unique();
    if (!job || job.nextAttemptAt > Date.now()) return null;
    const purchase = await ctx.db.query('storePurchases').withIndex('by_external_transaction', q => q.eq('externalTransactionId', args.externalTransactionId)).unique();
    if (!purchase || purchase.status === 'refunded' || purchase.serverFinalizationStatus === 'completed') {
      await ctx.db.delete(job._id); return null;
    }
    if (job.attempts >= MAX_FINALIZATION_ATTEMPTS || job.expiresAt <= Date.now()) {
      await ctx.db.patch(purchase._id, { serverFinalizationStatus: 'failed', serverFinalizationError: 'retry_exhausted' });
      await ctx.db.delete(job._id); return null;
    }
    const attempt = job.attempts + 1;
    await ctx.db.patch(job._id, { attempts: attempt, nextAttemptAt: Date.now() + 120_000 });
    return { purchaseToken: job.purchaseToken, productId: purchase.productId, attempt };
  },
});

export const finishFinalizationAttempt = internalMutation({
  args: { externalTransactionId: v.string(), attempt: v.number(), completed: v.boolean(), permanent: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const job = await ctx.db.query('storeFinalizationJobs').withIndex('by_externalTransactionId', q => q.eq('externalTransactionId', args.externalTransactionId)).unique();
    if (!job || job.attempts !== args.attempt) return null;
    const purchase = await ctx.db.query('storePurchases').withIndex('by_external_transaction', q => q.eq('externalTransactionId', args.externalTransactionId)).unique();
    if (!purchase || purchase.status === 'refunded' || purchase.serverFinalizationStatus === 'completed') {
      await ctx.db.delete(job._id); return null;
    }
    const exhausted = job.attempts >= MAX_FINALIZATION_ATTEMPTS || job.expiresAt <= Date.now();
    await ctx.db.patch(purchase._id, {
      serverFinalizationStatus: args.completed ? 'completed' : 'failed',
      serverFinalizationAttempts: (purchase.serverFinalizationAttempts ?? 0) + 1,
      serverFinalizedAt: args.completed ? Date.now() : undefined,
      serverFinalizationError: args.completed ? undefined : args.permanent ? 'provider_rejected' : exhausted ? 'retry_exhausted' : 'consume_failed',
    });
    if (args.completed || args.permanent || exhausted) await ctx.db.delete(job._id);
    else {
      const delay = Math.min(6 * 60 * 60_000, 60_000 * 2 ** job.attempts);
      await ctx.db.patch(job._id, { nextAttemptAt: Date.now() + delay });
      await ctx.scheduler.runAfter(delay, finalizeGoogleRef, { externalTransactionId: args.externalTransactionId });
    }
    return null;
  },
});

export const recoverFinalizations = internalMutation({
  args: {}, returns: v.null(),
  handler: async (ctx) => {
    const jobs = await ctx.db.query('storeFinalizationJobs').withIndex('by_nextAttemptAt', q => q.lte('nextAttemptAt', Date.now())).take(20);
    for (const job of jobs) await ctx.scheduler.runAfter(0, finalizeGoogleRef, { externalTransactionId: job.externalTransactionId });
    return null;
  },
});
