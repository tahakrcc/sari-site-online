import { v } from 'convex/values';
import { mutation, internalMutation } from './functions';
import { query } from './_generated/server';
import { requirePlayer, assertPlayerCanTrade } from './lib/players';
import { carQuizDay } from '../shared/carQuiz';
import { checkRateLimit } from './lib/rateLimit';

export const createIntent = mutation({
  args: {}, returns: v.object({ nonce: v.string(), accountToken: v.string(), expiresAt: v.number(), resumed: v.boolean() }),
  handler: async ctx => {
    const player = await requirePlayer(ctx); assertPlayerCanTrade(player);
    await checkRateLimit(ctx, player._id, 'carQuizAd', 6, 60_000);
    const now = Date.now(), { dayKey } = carQuizDay(now);
    const day = await ctx.db.query('carQuizDays').withIndex('by_playerId_and_dayKey', q => q.eq('playerId', player._id).eq('dayKey', dayKey)).unique();
    if (!day || day.runsStarted < 1) throw new Error('Önce ücretsiz turu tamamla.');
    if (day.unlockedRuns >= 3) throw new Error('Günlük iki reklam hakkın doldu.');
    if (day.unlockedRuns > day.runsStarted) throw new Error('Açılmış turunu önce kullan.');
    const active = await ctx.db.query('carQuizSessions').withIndex('by_playerId_and_status', q => q.eq('playerId', player._id).eq('status', 'active')).unique();
    if (active && active.expiresAt > now) throw new Error('Önce devam eden turunu tamamla.');
    const targetRun = day.unlockedRuns + 1;
    const pack = await ctx.db.query('carQuizPacks').withIndex('by_dayKey', q => q.eq('dayKey', dayKey)).unique();
    const questions = pack?.questions.slice((targetRun - 1) * 5, targetRun * 5) ?? [];
    if (questions.length !== 5) throw new Error('Ek turun araçları henüz hazır değil.');
    await Promise.all(questions.map(async question => {
      if (await ctx.storage.getUrl(question.storageId)) return;
      const replacement = await ctx.db.query('vehicleModels').withIndex('by_slug', q => q.eq('slug', question.slug)).unique();
      if (!replacement || !await ctx.storage.getUrl(replacement.storageId)) throw new Error('Ek turun araçları henüz hazır değil.');
    }));
    const existing = await ctx.db.query('carQuizAdIntents').withIndex('by_playerId_and_dayKey_and_targetRun', q => q.eq('playerId', player._id).eq('dayKey', dayKey).eq('targetRun', targetRun)).unique();
    const accountToken = player.iapAccountToken ?? crypto.randomUUID();
    if (!player.iapAccountToken) await ctx.db.patch(player._id, { iapAccountToken: accountToken });
    if (existing && !existing.completedAt && existing.expiresAt + 15 * 60_000 > now && existing.nonce.startsWith('quiz-')) return { nonce: existing.nonce, accountToken, expiresAt: existing.expiresAt + 15 * 60_000, resumed: true };
    const nonce = `quiz-${crypto.randomUUID()}`, expiresAt = now + 10 * 60_000;
    const fields = { playerId: player._id, dayKey, targetRun, nonce, expiresAt, completedAt: undefined };
    if (existing) await ctx.db.patch(existing._id, fields);
    else await ctx.db.insert('carQuizAdIntents', fields);
    return { nonce, accountToken, expiresAt: expiresAt + 15 * 60_000, resumed: false };
  },
});

export const intentStatus = query({
  args: { nonce: v.string() }, returns: v.object({ state: v.union(v.literal('pending'), v.literal('completed'), v.literal('expired')), expiresAt: v.number() }),
  handler: async (ctx, { nonce }) => {
    const player = await requirePlayer(ctx);
    const intent = await ctx.db.query('carQuizAdIntents').withIndex('by_nonce', q => q.eq('nonce', nonce)).unique();
    if (!intent || intent.playerId !== player._id) throw new Error('Reklam isteği bulunamadı.');
    // Client expiry timer handles time passing without polling this query.
    return { state: intent.completedAt ? 'completed' as const : intent.expiresAt === 0 ? 'expired' as const : 'pending' as const, expiresAt: intent.expiresAt > 0 ? intent.expiresAt + 15 * 60_000 : 0 };
  },
});

export const cancelIntent = mutation({
  args: { nonce: v.string() }, returns: v.null(),
  handler: async (ctx, { nonce }) => {
    const player = await requirePlayer(ctx);
    const intent = await ctx.db.query('carQuizAdIntents').withIndex('by_nonce', q => q.eq('nonce', nonce)).unique();
    if (intent?.playerId === player._id && !intent.completedAt) await ctx.db.patch(intent._id, { expiresAt: 0 });
    return null;
  },
});

// Only the existing signature-verified AdMob HTTP endpoint calls this.
export const grant = internalMutation({
  args: { nonce: v.string(), accountToken: v.string(), providerTransactionId: v.string(), callbackTimestamp: v.number() },
  returns: v.object({ duplicate: v.boolean(), expiresAt: v.number() }),
  handler: async (ctx, args) => {
    const existing = await ctx.db.query('carQuizAdRewards').withIndex('by_providerTransactionId', q => q.eq('providerTransactionId', args.providerTransactionId)).unique();
    if (existing) {
      if (existing.nonce !== args.nonce || existing.accountToken !== args.accountToken) throw new Error('Reklam işlemi eşleşmiyor.');
      return { duplicate: true, expiresAt: existing.expiresAt };
    }
    const promotion = await ctx.db.query('adRewardTransactions').withIndex('by_provider_transaction', q => q.eq('providerTransactionId', args.providerTransactionId)).unique();
    if (promotion) throw new Error('Reklam işlemi zaten kullanıldı.');
    const chest = await ctx.db.query('tkChestAdDays').withIndex('by_provider_transaction', q => q.eq('providerTransactionId', args.providerTransactionId)).unique();
    if (chest) throw new Error('Reklam işlemi zaten kullanıldı.');
    const wheel = await ctx.db.query('dailyWheelAdIntents').withIndex('by_provider_transaction', q => q.eq('providerTransactionId', args.providerTransactionId)).unique();
    if (wheel) throw new Error('Reklam işlemi zaten kullanıldı.');
    const intent = await ctx.db.query('carQuizAdIntents').withIndex('by_nonce', q => q.eq('nonce', args.nonce)).unique();
    const now = Date.now();
    if (!intent || intent.completedAt || intent.expiresAt <= 0 || !Number.isSafeInteger(args.callbackTimestamp)
      || args.callbackTimestamp > intent.expiresAt || args.callbackTimestamp < intent.expiresAt - 10 * 60_000
      || Math.abs(now - args.callbackTimestamp) > 15 * 60_000) throw new Error('Reklam doğrulama süresi geçersiz.');
    const player = await ctx.db.get(intent.playerId);
    if (!player || player.iapAccountToken !== args.accountToken) throw new Error('Reklam hesabı eşleşmiyor.');
    assertPlayerCanTrade(player);
    const day = await ctx.db.query('carQuizDays').withIndex('by_playerId_and_dayKey', q => q.eq('playerId', player._id).eq('dayKey', intent.dayKey)).unique();
    if (!day || day.unlockedRuns >= 3 || day.unlockedRuns + 1 !== intent.targetRun) throw new Error('Günlük reklam sınırı doldu.');
    const expiresAt = Date.parse(`${intent.dayKey}T00:00:00+03:00`) + 25 * 3_600_000;
    if (now >= expiresAt) throw new Error('Günlük tur süresi doldu.');
    await ctx.db.patch(day._id, { unlockedRuns: intent.targetRun });
    await ctx.db.patch(intent._id, { completedAt: now });
    await ctx.db.insert('carQuizAdRewards', { playerId: player._id, nonce: args.nonce, accountToken: args.accountToken,
      providerTransactionId: args.providerTransactionId, expiresAt, verifiedAt: now });
    return { duplicate: false, expiresAt };
  },
});
