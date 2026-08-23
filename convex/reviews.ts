import { v } from 'convex/values';
import { paginationOptsValidator } from 'convex/server';
import { mutation, query } from './_generated/server';
import { Id } from './_generated/dataModel';
import { currentPlayer, requirePlayer } from './lib/players';
import { checkAchievements } from './lib/achievements';
import { blockedPlayerIds } from './lib/blocks';

const iso = (ms: number) => new Date(ms).toISOString();
const ALLOWED_TAGS = ['reliable', 'accurate_listing', 'fast_transfer', 'good_communication'];

// Bir oyuncuya yapılan değerlendirmeler.
export const forPlayerPaged = query({
  args: { playerId: v.id('players'), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const viewer = await currentPlayer(ctx);
    if (viewer && viewer._id !== args.playerId && (await blockedPlayerIds(ctx, viewer._id)).has(args.playerId)) {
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

// Bir işlemin karşı tarafını değerlendirir; itibar puanını günceller.
export const submitReview = mutation({
  args: { transactionId: v.id('transactions'), rating: v.number(), tagIds: v.array(v.string()) },
  handler: async (ctx, args) => {
    const reviewer = await requirePlayer(ctx);
    const transaction = await ctx.db.get(args.transactionId);
    if (!transaction) throw new Error('Tamamlanmış işlem bulunamadı.');

    const isBuyer = transaction.buyerId === reviewer._id;
    const isSeller = transaction.sellerId === reviewer._id;
    if (!isBuyer && !isSeller) throw new Error('Yalnızca işlemin tarafları değerlendirme yapabilir.');

    const revieweeType = isBuyer ? transaction.sellerType : transaction.buyerType;
    const revieweeIdStr = isBuyer ? transaction.sellerId : transaction.buyerId;
    const revieweeName = isBuyer ? transaction.sellerName : transaction.buyerName;
    if (revieweeType !== 'player') throw new Error('Sistem hesapları değerlendirilemez.');

    if (!Number.isInteger(args.rating) || args.rating < 1 || args.rating > 5) throw new Error('Yıldız puanı 1 ile 5 arasında olmalıdır.');

    const already = (
      await ctx.db.query('reviews').withIndex('by_transaction', (q) => q.eq('transactionId', args.transactionId)).collect()
    ).some((r) => r.reviewerId === reviewer._id);
    if (already) throw new Error('Bu işlem için daha önce değerlendirme yaptınız.');

    const reviewee = await ctx.db.get(revieweeIdStr as Id<'players'>);
    if (!reviewee) throw new Error('Değerlendirilecek oyuncu bulunamadı.');

    const tagIds = [...new Set(args.tagIds)].filter((t) => ALLOWED_TAGS.includes(t)).slice(0, 3);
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
    await ctx.db.patch(reviewee._id, { reputationReviewCount: reviewCount, reputationRating: Math.round(average * 10) / 10 });
    await checkAchievements(ctx, reviewee._id);
    return id;
  },
});
