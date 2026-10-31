import { mutation } from './functions';
import { v } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query } from './_generated/server';
import { Id } from './_generated/dataModel';
import { currentPlayer, requirePlayer } from './lib/players';
import { checkAchievements } from './lib/achievements';
import { blockedPlayerIds } from './lib/blocks';
import { patchPlayerWithMetrics } from './lib/metrics';
import { notify } from './lib/notify';
import { canBuyerReviewSeller, canSellerRequestReview } from '../shared/reviewEligibility';

const iso = (ms: number) => new Date(ms).toISOString();
import { normalizeReviewTags } from '../shared/reviewTags';
const reviewClientValidator = v.object({
  id: v.id('reviews'),
  transactionId: v.string(),
  vehicleId: v.string(),
  reviewerId: v.id('players'),
  reviewerName: v.string(),
  revieweeId: v.id('players'),
  revieweeName: v.string(),
  rating: v.number(),
  tagIds: v.array(v.string()),
  createdAt: v.string(),
});

// Bir oyuncuya yapılan değerlendirmeler.
export const forPlayerPaged = query({
  args: { playerId: v.id('players'), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(reviewClientValidator),
  handler: async (ctx, args) => {
    const viewer = await currentPlayer(ctx);
    if (viewer && viewer._id !== args.playerId && (await blockedPlayerIds(ctx, viewer._id, [args.playerId])).has(args.playerId)) {
      return { page: [], isDone: true, continueCursor: '' };
    }
    const result = await ctx.db
      .query('reviews')
      .withIndex('by_reviewee_createdAt', (q) => q.eq('revieweeId', args.playerId))
      .order('desc')
      .paginate(args.paginationOpts);
    return { ...result, page: result.page.map((r) => ({ id: r._id, transactionId: r.transactionId, vehicleId: r.vehicleGameId, reviewerId: r.reviewerId, reviewerName: r.reviewerName, revieweeId: r.revieweeId, revieweeName: r.revieweeName, rating: r.rating, tagIds: r.tagIds, createdAt: iso(r.createdAt) })) };
  },
});

// Girişli oyuncunun verdiği değerlendirmelerin işlem kimlikleri (hangi işlemleri puanladı).
export const myGivenTransactionIds = query({
  args: {},
  returns: v.array(v.string()),
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const given = await ctx.db
      .query('reviews')
      .withIndex('by_reviewer', (q) => q.eq('reviewerId', player._id))
      .take(250);
    return given.map((r) => r.transactionId as string);
  },
});

export const mineForTransaction = query({
  args: { transactionId: v.id('transactions') },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return false;
    const review = await ctx.db
      .query('reviews')
      .withIndex('by_reviewer_transaction', (q) =>
        q.eq('reviewerId', player._id).eq('transactionId', args.transactionId),
      )
      .unique();
    return Boolean(review);
  },
});

// Bir işlemin karşı tarafını değerlendirir; itibar puanını günceller.
export const submitReview = mutation({
  args: { transactionId: v.id('transactions'), rating: v.number(), tagIds: v.array(v.string()) },
  returns: v.id('reviews'),
  handler: async (ctx, args) => {
    const reviewer = await requirePlayer(ctx);
    const transaction = await ctx.db.get(args.transactionId);
    if (!transaction) throw new Error('Tamamlanmış işlem bulunamadı.');

    if (!canBuyerReviewSeller(transaction, reviewer._id)) {
      throw new Error('Bu işlem satıcı değerlendirmesine uygun değil.');
    }
    const revieweeIdStr = transaction.sellerId;
    const revieweeName = transaction.sellerName;

    if (!Number.isInteger(args.rating) || args.rating < 1 || args.rating > 5) throw new Error('Yıldız puanı 1 ile 5 arasında olmalıdır.');

    const already = await ctx.db
      .query('reviews')
      .withIndex('by_reviewer_transaction', (q) =>
        q.eq('reviewerId', reviewer._id).eq('transactionId', args.transactionId),
      )
      .unique();
    // Aynı isteğin hızlı çift dokunma veya iki cihazdan yinelenmesi idempotenttir.
    if (already) return already._id;

    const reviewee = await ctx.db.get(revieweeIdStr as Id<'players'>);
    if (!reviewee) throw new Error('Değerlendirilecek oyuncu bulunamadı.');

    const tagIds = normalizeReviewTags(args.rating, args.tagIds);
    const now = Date.now();
    const id = await ctx.db.insert('reviews', {
      transactionId: args.transactionId,
      vehicleGameId: transaction.vehicleGameId,
      reviewerId: reviewer._id,
      reviewerName: reviewer.displayName,
      revieweeId: reviewee._id,
      revieweeName,
      rating: args.rating,
      tagIds,
      createdAt: now,
    });

    // itibar ortalamasını güncelle
    const reviewCount = reviewee.reputationReviewCount + 1;
    const average = (reviewee.reputationRating * reviewee.reputationReviewCount + args.rating) / reviewCount;
    await patchPlayerWithMetrics(ctx, reviewee, { reputationReviewCount: reviewCount, reputationRating: Math.round(average * 10) / 10 });
    await checkAchievements(ctx, reviewee._id);
    return id;
  },
});

// Satın alma başarı kartındaki "Sonra değerlendir" seçimini kalıcılaştırır.
// Değerlendirme hakkı silinmez; yalnızca başarı ekranındaki hatırlatma kapanır.
export const dismissPrompt = mutation({
  args: { transactionId: v.id('transactions') },
  returns: v.number(),
  handler: async (ctx, args) => {
    const buyer = await requirePlayer(ctx);
    const transaction = await ctx.db.get(args.transactionId);
    if (!transaction || !canBuyerReviewSeller(transaction, buyer._id)) {
      throw new Error('Bu işlem satıcı değerlendirmesine uygun değil.');
    }
    if (transaction.reviewPromptDismissedAt) return transaction.reviewPromptDismissedAt;
    const dismissedAt = Date.now();
    await ctx.db.patch(transaction._id, { reviewPromptDismissedAt: dismissedAt });
    return dismissedAt;
  },
});

export const requestReview = mutation({
  args: { transactionId: v.id('transactions') },
  returns: v.object({ sent: v.boolean(), requestedAt: v.number() }),
  handler: async (ctx, args) => {
    const seller = await requirePlayer(ctx);
    const transaction = await ctx.db.get(args.transactionId);
    if (!transaction || !canSellerRequestReview(transaction, seller._id)) {
      throw new Error('Bu işlem için puanlama isteyemezsiniz.');
    }
    if (transaction.reviewRequestedAt) return { sent: false, requestedAt: transaction.reviewRequestedAt };
    const alreadyReviewed = await ctx.db
      .query('reviews')
      .withIndex('by_reviewer_transaction', (q) =>
        q.eq('reviewerId', transaction.buyerId as Id<'players'>).eq('transactionId', transaction._id),
      )
      .unique();
    if (alreadyReviewed) throw new Error('Alıcı bu işlemi zaten değerlendirdi.');
    const now = Date.now();
    await ctx.db.patch(transaction._id, { reviewRequestedAt: now });
    await notify(ctx, {
      playerId: transaction.buyerId as Id<'players'>,
      type: 'review_request',
      title: 'Satıcı puanlama bekliyor',
      message: `${seller.displayName}, ${transaction.vehicleTitle ?? transaction.vehicleGameId} işlemini değerlendirmeni istiyor.`,
      vehicleGameId: transaction.vehicleGameId,
      data: { url: `/review/${transaction._id}` },
      now,
    });
    return { sent: true, requestedAt: now };
  },
});
