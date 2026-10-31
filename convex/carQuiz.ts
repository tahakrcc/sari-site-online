import { v } from 'convex/values';
import { internal } from './_generated/api';
import { query } from './_generated/server';
import type { QueryCtx } from './_generated/server';
import { internalMutation, mutation } from './functions';
import type { Doc, Id } from './_generated/dataModel';
import { requirePlayer, assertPlayerCanTrade } from './lib/players';
import { patchPlayerWithMetrics } from './lib/metrics';
import { hasUnlimitedMoney } from '../shared/economyPrivileges';
import { vehicleCatalog } from '../data/catalog';
import { quizAnswer, quizView } from './lib/carQuizValidators';
import { CAR_QUIZ_QUESTIONS, CAR_QUIZ_MAX_RUNS, CAR_QUIZ_CORRECT_CASH, CAR_QUIZ_DAY_MS, carQuizDay } from '../shared/carQuiz';

import { buildQuizQuestions, canAskModel, quizCatalog, quizPeers, shuffleQuiz as shuffled } from '../shared/carQuizQuestions';
import { recordBattlePassActivity } from './lib/battlePass';
import { BP_ACTIVITY_XP } from '../shared/battlePass';

// Operational publisher only. Supply a reviewed list of 15 distinct model
// slugs. File existence is checked here; visual suitability is an editorial
// prerequisite. Published packs stay stable; legacy choice rules are upgraded
// once before a new session starts. Active sessions keep their snapshots.
export const publishPack = internalMutation({
  args: { dayKey: v.string(), slugs: v.array(v.string()) }, returns: v.id('carQuizPacks'),
  handler: async (ctx, { dayKey, slugs }) => {
    const today = carQuizDay(Date.now());
    const date = Date.parse(`${dayKey}T00:00:00+03:00`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey) || !Number.isFinite(date) || carQuizDay(date).dayKey !== dayKey
      || date < today.startsAt || date > today.startsAt + 7 * CAR_QUIZ_DAY_MS) throw new Error('Gün geçersiz.');
    if (slugs.length !== CAR_QUIZ_QUESTIONS * CAR_QUIZ_MAX_RUNS || new Set(slugs).size !== slugs.length) throw new Error('15 farklı araç gerekli.');
    const existing = await ctx.db.query('carQuizPacks').withIndex('by_dayKey', q => q.eq('dayKey', dayKey)).unique();
    if (existing) throw new Error('Günün soru seti zaten hazır.');
    const catalog = vehicleCatalog.flatMap(brand => brand.models.map(model => ({ slug: model.model3d, label: `${brand.name} ${model.name}`, category: model.category })));
    const selected: { slug: string; label: string; category: string; storageId: Id<'_storage'> }[] = [];
    const storageIds = new Set<string>();
    const labels = new Set<string>();
    for (const slug of slugs) {
      const matches = catalog.filter(item => item.slug === slug);
      if (matches.length !== 1) throw new Error('Katalogda tek bir modele karşılık gelmeyen araç.');
      const model = await ctx.db.query('vehicleModels').withIndex('by_slug', q => q.eq('slug', slug)).unique();
      if (!model || !await ctx.storage.getUrl(model.storageId)) throw new Error('3D dosyası hazır değil.');
      if (storageIds.has(model.storageId) || labels.has(matches[0].label)) throw new Error('Aynı model birden fazla kez kullanılamaz.');
      storageIds.add(model.storageId); labels.add(matches[0].label);
      selected.push({ ...matches[0], storageId: model.storageId });
    }
    const questions = buildQuizQuestions(selected.map(({ slug, storageId }) => ({ slug, storageId })));
    return ctx.db.insert('carQuizPacks', { dayKey, questions, createdAt: Date.now() });
  },
});

// At most the fixed application catalog is inspected, once per day, never per
// player. Prepare tomorrow too; retries do not replace an existing daily pack.
export const prepareDailyPacks = internalMutation({
  args: {}, returns: v.number(),
  handler: async ctx => {
    let prepared = 0;
    for (const offset of [0, CAR_QUIZ_DAY_MS]) {
      const dayKey = carQuizDay(Date.now() + offset).dayKey;
      if (await ctx.db.query('carQuizPacks').withIndex('by_dayKey', q => q.eq('dayKey', dayKey)).unique()) continue;
      const source = vehicleCatalog.flatMap(brand => brand.models.map(model => ({ slug: model.model3d, label: `${brand.name} ${model.name}` })));
      const counts = new Map<string, number>();
      for (const item of source) counts.set(item.slug, (counts.get(item.slug) ?? 0) + 1);
      const catalog = shuffled(source.filter(item => counts.get(item.slug) === 1 && quizCatalog.some(model => model.slug === item.slug && quizPeers(model).length >= 2)));
      const slugs: string[] = [], files = new Set<string>(), labels = new Set<string>();
      for (const item of catalog) {
        if (slugs.includes(item.slug) || labels.has(item.label)) continue;
        const model = await ctx.db.query('vehicleModels').withIndex('by_slug', q => q.eq('slug', item.slug)).unique();
        if (!model || files.has(model.storageId) || !await ctx.storage.getUrl(model.storageId)) continue;
        slugs.push(item.slug); files.add(model.storageId); labels.add(item.label);
        // Gather a small reserve of hard-question candidates for three runs.
        if (slugs.length >= 15 && slugs.filter(slug => canAskModel(quizCatalog.find(model => model.slug === slug)!)).length >= 6) break;
      }
      if (slugs.length < 15) continue;
      const hard = slugs.filter(slug => canAskModel(quizCatalog.find(model => model.slug === slug)!));
      const reserved = hard.slice(0, 6);
      const rest = slugs.filter(slug => !reserved.includes(slug));
      const arranged: string[] = [];
      for (let run = 0; run < 3; run++) {
        const difficult = reserved.splice(0, 2);
        arranged.push(...rest.splice(0, 5 - difficult.length), ...difficult);
      }
      const id: Id<'carQuizPacks'> = await ctx.runMutation(internal.carQuiz.publishPack, { dayKey, slugs: arranged });
      if (id) prepared++;
    }
    return prepared;
  },
});

async function playableDay(ctx: QueryCtx, playerId: Id<'players'>, now: number) {
  const today = carQuizDay(now);
  // A late verified ad belongs to yesterday, not today's quota. Allow that
  // unused right during the same one-hour grace period as unfinished runs.
  if (now < today.startsAt + 3_600_000) {
    const yesterday = carQuizDay(now - CAR_QUIZ_DAY_MS);
    const previous = await ctx.db.query('carQuizDays').withIndex('by_playerId_and_dayKey', q => q.eq('playerId', playerId).eq('dayKey', yesterday.dayKey)).unique();
    if (previous && previous.runsStarted < previous.unlockedRuns) return yesterday;
  }
  return today;
}

// Admin model replacement may remove an older storage file. The slug still
// identifies the same catalog model, so resume with its current asset.
async function modelUrl(ctx: QueryCtx, question: Doc<'carQuizSessions'>['questions'][number]) {
  const original = await ctx.storage.getUrl(question.storageId);
  if (original) return original;
  const current = await ctx.db.query('vehicleModels').withIndex('by_slug', q => q.eq('slug', question.slug)).unique();
  return current ? ctx.storage.getUrl(current.storageId) : null;
}

export const status = query({
  args: { now: v.number() },
  returns: v.object({ dayKey: v.string(), ready: v.boolean(), runsStarted: v.number(), unlockedRuns: v.number(), pendingAdNonce: v.union(v.string(), v.null()),
    activeSessionId: v.union(v.id('carQuizSessions'), v.null()), latestSessionId: v.union(v.id('carQuizSessions'), v.null()) }),
  handler: async (ctx, { now }) => {
    const player = await requirePlayer(ctx); assertPlayerCanTrade(player);
    if (!Number.isFinite(now)) throw new Error('Zaman geçersiz.');
    const { dayKey } = await playableDay(ctx, player._id, now);
    const [day, pack, active, latest] = await Promise.all([
      ctx.db.query('carQuizDays').withIndex('by_playerId_and_dayKey', q => q.eq('playerId', player._id).eq('dayKey', dayKey)).unique(),
      ctx.db.query('carQuizPacks').withIndex('by_dayKey', q => q.eq('dayKey', dayKey)).unique(),
      ctx.db.query('carQuizSessions').withIndex('by_playerId_and_status', q => q.eq('playerId', player._id).eq('status', 'active')).unique(),
      ctx.db.query('carQuizSessions').withIndex('by_playerId_and_dayKey', q => q.eq('playerId', player._id).eq('dayKey', dayKey)).order('desc').first(),
    ]);
    const pendingAd = day && day.unlockedRuns < 3 ? await ctx.db.query('carQuizAdIntents')
      .withIndex('by_playerId_and_dayKey_and_targetRun', q => q.eq('playerId', player._id).eq('dayKey', dayKey).eq('targetRun', day.unlockedRuns + 1)).unique() : null;
    return { dayKey, ready: !!pack, pendingAdNonce: pendingAd && !pendingAd.completedAt && pendingAd.expiresAt > 0 && pendingAd.expiresAt + 15 * 60_000 > now ? pendingAd.nonce : null, runsStarted: day?.runsStarted ?? 0, unlockedRuns: Math.min(CAR_QUIZ_MAX_RUNS, day?.unlockedRuns ?? 1),
      activeSessionId: active && active.expiresAt > now ? active._id : null, latestSessionId: latest?._id ?? null };
  },
});

async function view(ctx: QueryCtx, session: Doc<'carQuizSessions'>, now: number) {
  const status = session.status === 'active' && session.expiresAt <= now ? 'expired' as const : session.status;
  const current = status === 'active' ? session.questions[session.answers.length] : undefined;
  const next = current ? session.questions[session.answers.length + 1] : undefined;
  return {
    nextModelUrl: next ? await modelUrl(ctx, next) : null,
    sessionId: session._id, dayKey: session.dayKey, run: session.run, status, expiresAt: session.expiresAt,
    earnedCash: session.earnedCash, answers: session.answers,
    question: current ? { index: session.answers.length, kind: current.kind ?? 'vehicle', prompt: current.prompt ?? 'Bu araç hangisi?', rewardCash: current.rewardCash ?? session.rewardPerCorrect, options: current.options, modelUrl: await modelUrl(ctx, current) } : null,
  };
}

export const start = mutation({
  args: {}, returns: quizView,
  handler: async ctx => {
    const player = await requirePlayer(ctx); assertPlayerCanTrade(player);
    const now = Date.now();
    const active = await ctx.db.query('carQuizSessions').withIndex('by_playerId_and_status', q => q.eq('playerId', player._id).eq('status', 'active')).unique();
    if (active && active.expiresAt > now) return view(ctx, active, now);
    if (active) await ctx.db.patch(active._id, { status: 'expired' });
    const { dayKey, endsAt } = await playableDay(ctx, player._id, now);
    const day = await ctx.db.query('carQuizDays').withIndex('by_playerId_and_dayKey', q => q.eq('playerId', player._id).eq('dayKey', dayKey)).unique();
    const run = day?.runsStarted ?? 0;
    if (run >= Math.min(CAR_QUIZ_MAX_RUNS, day?.unlockedRuns ?? 1)) throw new Error('Günlük ücretsiz veya açılmış tur hakkın tamamlandı.');
    const pack = await ctx.db.query('carQuizPacks').withIndex('by_dayKey', q => q.eq('dayKey', dayKey)).unique();
    if (!pack) throw new Error('Bugünün soruları henüz hazır değil.');
    // Upgrade unstarted legacy packs once. Active sessions retain their snapshots.
    if (pack.questions.some(question => !question.kind)) {
      pack.questions = buildQuizQuestions(pack.questions.map(({ slug, storageId }) => ({ slug, storageId })));
      await ctx.db.patch(pack._id, { questions: pack.questions });
    }
    const questions = pack.questions.slice(run * CAR_QUIZ_QUESTIONS, (run + 1) * CAR_QUIZ_QUESTIONS).map(question => {
      const correctLabel = question.options[question.correctOption];
      const options = shuffled([correctLabel, ...shuffled(question.options.filter((_, index) => index !== question.correctOption)).slice(0, 2)]);
      return { ...question, options, correctOption: options.indexOf(correctLabel) };
    });
    if (questions.length !== CAR_QUIZ_QUESTIONS) throw new Error('Soru seti eksik.');
    // Failure rolls back before any right is spent. Network/viewer errors can
    // resume the same persisted question without spending another run.
    for (const question of questions) if (!await modelUrl(ctx, question)) throw new Error('3D dosyası hazır değil.');
    if (day) await ctx.db.patch(day._id, { runsStarted: run + 1 });
    else await ctx.db.insert('carQuizDays', { playerId: player._id, dayKey, runsStarted: 1, unlockedRuns: 1, createdAt: now });
    const id = await ctx.db.insert('carQuizSessions', {
      playerId: player._id, dayKey, run: run + 1, status: 'active', questions, answers: [],
      rewardPerCorrect: CAR_QUIZ_CORRECT_CASH, earnedCash: 0, createdAt: now,
      // Old-day run gets a one-hour grace period, charged to its original day.
      expiresAt: endsAt + 3_600_000,
    });
    return view(ctx, (await ctx.db.get(id))!, now);
  },
});

export const session = query({
  args: { sessionId: v.id('carQuizSessions'), now: v.number() }, returns: quizView,
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx); assertPlayerCanTrade(player);
    const row = await ctx.db.get(args.sessionId);
    if (!row || row.playerId !== player._id) throw new Error('Tur bulunamadı.');
    if (!Number.isFinite(args.now)) throw new Error('Zaman geçersiz.');
    // Time is presentation-only; all writes enforce server time.
    return view(ctx, row, args.now);
  },
});

export const answer = mutation({
  args: { sessionId: v.id('carQuizSessions'), questionIndex: v.number(), optionIndex: v.number() }, returns: quizAnswer,
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx); assertPlayerCanTrade(player);
    const row = await ctx.db.get(args.sessionId);
    if (!row || row.playerId !== player._id) throw new Error('Tur bulunamadı.');
    if (!Number.isInteger(args.questionIndex) || args.questionIndex < 0 || args.questionIndex >= CAR_QUIZ_QUESTIONS
      || !Number.isInteger(args.optionIndex) || args.optionIndex < 0 || args.optionIndex > 3) throw new Error('Cevap geçersiz.');
    const previous = row.answers[args.questionIndex];
    if (previous) {
      if (previous.optionIndex !== args.optionIndex) throw new Error('Bu soruya zaten cevap verdin.');
      return previous;
    }
    if (row.status !== 'active' || row.expiresAt <= Date.now()) throw new Error('Tur sona erdi.');
    if (args.questionIndex !== row.answers.length) throw new Error('Önce sıradaki soruyu cevapla.');
    const question = row.questions[args.questionIndex];
    if (!await modelUrl(ctx, question)) throw new Error('3D dosyası hazır değil.');
    if (args.optionIndex >= question.options.length) throw new Error('Cevap geçersiz.');
    const correct = args.optionIndex === question.correctOption;
    const cash = correct ? (question.rewardCash ?? row.rewardPerCorrect) : 0;
    const receipt = { questionIndex: args.questionIndex, optionIndex: args.optionIndex, correct, cash, correctLabel: question.options[question.correctOption] };
    // Answer receipt and balance credit commit together, including under retry.
    if (cash && !hasUnlimitedMoney(player)) await patchPlayerWithMetrics(ctx, player, { balance: player.balance + cash });
    const answers = [...row.answers, receipt];
    await ctx.db.patch(row._id, { answers, earnedCash: row.earnedCash + cash, status: answers.length === CAR_QUIZ_QUESTIONS ? 'completed' : 'active' });
    if (answers.length === CAR_QUIZ_QUESTIONS) await recordBattlePassActivity(ctx, player._id, 'quiz', row.dayKey, BP_ACTIVITY_XP.dailyQuiz);
    return receipt;
  },
});

export const cleanup = internalMutation({
  args: {}, returns: v.number(),
  handler: async ctx => {
    const cutoff = Date.now() - 30 * CAR_QUIZ_DAY_MS;
    const sessions = await ctx.db.query('carQuizSessions').withIndex('by_expiresAt', q => q.lt('expiresAt', cutoff)).take(50);
    const days = await ctx.db.query('carQuizDays').withIndex('by_createdAt', q => q.lt('createdAt', cutoff)).take(50);
    const packs = await ctx.db.query('carQuizPacks').withIndex('by_createdAt', q => q.lt('createdAt', cutoff)).take(20);
    const intents = await ctx.db.query('carQuizAdIntents').withIndex('by_expiresAt', q => q.lt('expiresAt', cutoff)).take(50);
    const rewards = await ctx.db.query('carQuizAdRewards').withIndex('by_expiresAt', q => q.lt('expiresAt', cutoff)).take(50);
    for (const row of [...sessions, ...days, ...packs, ...intents, ...rewards]) await ctx.db.delete(row._id);
    if (sessions.length === 50 || days.length === 50 || packs.length === 20 || intents.length === 50 || rewards.length === 50) await ctx.scheduler.runAfter(250, internal.carQuiz.cleanup, {});
    return sessions.length + days.length + packs.length + intents.length + rewards.length;
  },
});
