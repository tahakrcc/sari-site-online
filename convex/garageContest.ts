import { mutation, internalMutation } from './functions';
import { v } from 'convex/values';
import { query } from './_generated/server';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { internal } from './_generated/api';
import { Doc } from './_generated/dataModel';
import { currentPlayer, requirePlayer } from './lib/players';
import { assertPlayersCanInteract, blockedPlayerIds } from './lib/blocks';
import { GALLERY_CONTEST_REWARDS, getContestWeek } from './lib/contest';
import { levelUpBonus } from './lib/leveling';
import { applyXpAndPatch } from './lib/playerXp';
import { notifyLevelUp } from './lib/trade';
import { insertNotification } from './lib/commonCounters';

import { GARAGE_CONTEST_VOTE_MIN_LEVEL, GARAGE_CONTEST_JOIN_MIN_LEVEL } from '../shared/economyConfig';

const iso = (ms: number) => new Date(ms).toISOString();
const fmt = (value: number) => new Intl.NumberFormat('tr-TR').format(value);
const SCORE_VERSION = 1;
const SCORE_BACKFILL_KEY = 'contest_scores_v1';
const SCORE_BACKFILL_PAGE_SIZE = 500;
const SCORE_BACKFILL_STALE_MS = 5 * 60 * 1_000;
const entryClientValidator = v.object({
  id: v.id('contestEntries'),
  playerId: v.id('players'),
  playerName: v.string(),
  galleryName: v.string(),
  showcaseVehicleIds: v.array(v.string()),
  score: v.number(),
  joinedAt: v.string(),
});

function rankingKey(score: number, joinedAt: number) {
  const inverseTime = 9_999_999_999_999 - Math.min(9_999_999_999_999, Math.max(0, Math.floor(joinedAt)));
  return `${Math.max(0, Math.floor(score)).toString().padStart(12, '0')}:${inverseTime.toString().padStart(13, '0')}`;
}

function scoreEntry(entry: Doc<'contestEntries'>) {
  return entry.score ?? entry.baseVoteCount;
}

// En son sonuçlanmış haftanın gerçek şampiyonu.
export const previousWinner = query({
  args: {},
  returns: v.union(v.null(), v.object({
    weekKey: v.string(),
    winnerPlayerId: v.id('players'),
    winnerName: v.string(),
    galleryName: v.string(),
    voteCount: v.number(),
    vehicleId: v.string(),
    finalizedAt: v.string(),
  })),
  handler: async (ctx) => {
    const results = await ctx.db.query('contestResults').withIndex('by_finalized').order('desc').take(1);
    const result = results[0];
    return result ? {
      weekKey: result.weekKey,
      winnerPlayerId: result.winnerPlayerId,
      winnerName: result.winnerName,
      galleryName: result.galleryName,
      voteCount: result.voteCount,
      vehicleId: result.vehicleGameId,
      finalizedAt: iso(result.finalizedAt),
    } : null;
  },
});

// Bu haftanın yarışma durumu + girişli oyuncunun katılımı/oyu.
export const current = query({
  args: { weekStart: v.number() },
  returns: v.object({
    weekKey: v.string(),
    startsAt: v.string(),
    endsAt: v.string(),
    ended: v.boolean(),
    rewards: v.array(v.object({ rank: v.number(), amount: v.number(), xp: v.number(), title: v.string() })),
    myEntryId: v.union(v.id('contestEntries'), v.null()),
    myVoteEntryId: v.union(v.id('contestEntries'), v.null()),
    winner: v.optional(v.object({
      playerId: v.id('players'),
      playerName: v.string(),
      galleryName: v.string(),
      score: v.number(),
      vehicleId: v.optional(v.string()),
    })),
  }),
  handler: async (ctx, args) => {
    const week = getContestWeek(args.weekStart);
    const player = await currentPlayer(ctx);
    const ended = false;
    const [myVote, myEntry] = player ? await Promise.all([
      ctx.db.query('contestVotes').withIndex('by_week_voter', (q) => q.eq('weekKey', week.weekKey).eq('voterId', player._id)).unique(),
      ctx.db.query('contestEntries').withIndex('by_week_and_playerId', (q) => q.eq('weekKey', week.weekKey).eq('playerId', player._id)).unique(),
    ]) : [null, null];
    return {
      weekKey: week.weekKey,
      startsAt: iso(week.startsAt),
      endsAt: iso(week.endsAt),
      ended,
      rewards: GALLERY_CONTEST_REWARDS.map((reward) => ({ ...reward })),
      myEntryId: myEntry?._id ?? null,
      myVoteEntryId: myVote?.entryId ?? null,
      winner: undefined,
    };
  },
});

export const entriesPaged = query({
  args: { paginationOpts: paginationOptsValidator, weekStart: v.number() },
  returns: paginationResultValidator(entryClientValidator),
  handler: async (ctx, args) => {
    const week = getContestWeek(args.weekStart);
    const player = await currentPlayer(ctx);
    const page = await ctx.db.query('contestEntries')
      .withIndex('by_week_and_rankingKey', (q) => q.eq('weekKey', week.weekKey))
      .order('desc')
      .paginate(args.paginationOpts);
    const blockedIds = player ? await blockedPlayerIds(ctx, player._id, page.page.map((entry) => entry.playerId)) : new Set<string>();
    return {
      ...page,
      page: page.page.filter((entry) => !blockedIds.has(entry.playerId)).map((entry) => ({
        id: entry._id,
        playerId: entry.playerId,
        playerName: entry.playerName,
        galleryName: entry.galleryName,
        showcaseVehicleIds: entry.showcaseVehicleIds,
        score: scoreEntry(entry),
        joinedAt: iso(entry.joinedAt),
      })),
    };
  },
});

export const join = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    if (player.level < GARAGE_CONTEST_JOIN_MIN_LEVEL) throw new Error(`Yarışmaya katılmak için Seviye ${GARAGE_CONTEST_JOIN_MIN_LEVEL} olmalısınız.`);
    const week = getContestWeek(Date.now());
    if (Date.now() >= week.endsAt) throw new Error('Bu haftanın katılım süresi sona erdi.');
    if (!player.gallery) throw new Error('Yarışmaya katılmak için aktif galeri gerekir.');
    if (!player.showcaseVehicleIds.length) throw new Error('Yarışmaya katılmak için vitrinde en az bir araç olmalıdır.');
    const existing = await ctx.db.query('contestEntries')
      .withIndex('by_week_and_playerId', (q) => q.eq('weekKey', week.weekKey).eq('playerId', player._id))
      .unique();
    if (existing) return null;
    const joinedAt = Date.now();
    await ctx.db.insert('contestEntries', {
      weekKey: week.weekKey,
      playerId: player._id,
      playerName: player.displayName,
      galleryName: player.gallery.name,
      showcaseVehicleIds: player.showcaseVehicleIds.slice(0, 3),
      baseVoteCount: 0,
      score: 0,
      scoreVersion: SCORE_VERSION,
      rankingKey: rankingKey(0, joinedAt),
      joinedAt,
    });
    return null;
  },
});

export const vote = mutation({
  args: { entryId: v.id('contestEntries') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (player.level < GARAGE_CONTEST_VOTE_MIN_LEVEL) throw new Error(`Oy kullanmak için en az Seviye ${GARAGE_CONTEST_VOTE_MIN_LEVEL} olmalısınız.`);
    const week = getContestWeek(Date.now());
    if (Date.now() >= week.endsAt) throw new Error('Bu haftanın oylaması sona erdi.');
    const entry = await ctx.db.get(args.entryId);
    if (!entry || entry.weekKey !== week.weekKey) throw new Error('Yarışma katılımı bulunamadı.');
    if (entry.playerId === player._id) throw new Error('Kendi galerinize oy veremezsiniz.');
    await assertPlayersCanInteract(ctx, player._id, entry.playerId);
    const already = await ctx.db
      .query('contestVotes')
      .withIndex('by_week_voter', (q) => q.eq('weekKey', week.weekKey).eq('voterId', player._id))
      .unique();
    if (already) throw new Error('Bu hafta oy hakkınızı kullandınız.');
    await ctx.db.insert('contestVotes', { weekKey: week.weekKey, entryId: args.entryId, voterId: player._id, createdAt: Date.now() });
    const score = scoreEntry(entry) + 1;
    await ctx.db.patch(entry._id, { score, rankingKey: rankingKey(score, entry.joinedAt) });
    return null;
  },
});

// Süresi biten haftaların ilk üç galerisine haftalık ödülü verir (idempotent). Cron çağırır.
export const finalizeDue = internalMutation({
  args: {},
  returns: v.object({ weekKey: v.string(), finalized: v.boolean(), participantCount: v.number() }),
  handler: async (ctx) => {
    const now = Date.now();
    // Cron yalnızca henüz kapanmış olan haftayı ele alır. Böylece her saat bütün
    // tarihsel katılım/vote tabloları yeniden okunmaz.
    const previousWeek = getContestWeek(now - 7 * 24 * 60 * 60 * 1000);
    const weekKey = previousWeek.weekKey;
    const scoreBackfill = await ctx.db
      .query('contestScoreBackfillState')
      .withIndex('by_key', (q) => q.eq('key', SCORE_BACKFILL_KEY))
      .unique();
    if (scoreBackfill?.status !== 'completed') {
      await ctx.scheduler.runAfter(0, internal.garageContest.backfillScores, {});
      return { weekKey, finalized: false, participantCount: 0 };
    }
    const existingResult = await ctx.db
      .query('contestResults')
      .withIndex('by_week', (q) => q.eq('weekKey', weekKey))
      .unique();
    if (existingResult) return { weekKey, finalized: false, participantCount: 0 };

    const ranked = await ctx.db.query('contestEntries')
      .withIndex('by_week_and_rankingKey', (q) => q.eq('weekKey', weekKey))
      .order('desc')
      .take(GALLERY_CONTEST_REWARDS.length);
    if (ranked.length === 0) return { weekKey, finalized: false, participantCount: 0 };
    const winner = ranked[0];
    await ctx.db.insert('contestResults', {
      weekKey,
      winnerPlayerId: winner.playerId,
      winnerName: winner.playerName,
      galleryName: winner.galleryName,
      voteCount: scoreEntry(winner),
      vehicleGameId: winner.showcaseVehicleIds[0] ?? '',
      finalizedAt: now,
    });
    for (const [index, placement] of ranked.slice(0, GALLERY_CONTEST_REWARDS.length).entries()) {
      const reward = GALLERY_CONTEST_REWARDS[index];
      const player = await ctx.db.get(placement.playerId);
      if (!player) continue;
      const awards = player.garageContestAwards ?? [];
      if (awards.some((award) => award.weekKey === weekKey)) continue;
      const xpResult = await applyXpAndPatch(
        ctx,
        player,
        [{ reason: 'achievement', label: `${reward.title}: ${reward.rank}. sıra`, amount: reward.xp }],
        (xp) => ({
          balance: player.balance + reward.amount + levelUpBonus(player.level, xp.level),
          garageContestAwards: [
            { weekKey, rank: reward.rank, title: reward.title, expiresAt: now + 7 * 24 * 60 * 60 * 1000 },
            ...awards,
          ],
        }),
      );
      const bonus = levelUpBonus(player.level, xpResult.level);
      await insertNotification(ctx, {
        playerId: player._id,
        type: 'gallery_contest_reward',
        title: `${reward.rank}. sıra galeri ödülü`,
        message: `${placement.galleryName}, haftalık oylamayı ${reward.rank}. sırada tamamladı. ${fmt(reward.amount)} ₺ ve ${fmt(reward.xp)} XP hesabına eklendi.`,
        read: false,
        createdAt: now,
      });
      await notifyLevelUp(ctx, player._id, xpResult.level, bonus, now);
    }
    return { weekKey, finalized: true, participantCount: ranked.length };
  },
});

export const backfillScores = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ processed: v.number(), completed: v.boolean() }),
  handler: async (ctx, args) => {
    const now = Date.now();
    let state = await ctx.db
      .query('contestScoreBackfillState')
      .withIndex('by_key', (q) => q.eq('key', SCORE_BACKFILL_KEY))
      .unique();
    if (state?.status === 'completed') return { processed: 0, completed: true };
    if (!state) {
      const id = await ctx.db.insert('contestScoreBackfillState', {
        key: SCORE_BACKFILL_KEY,
        status: 'running',
        cursor: args.cursor,
        scanCompleted: false,
        pendingJobs: 0,
        processedEntries: 0,
        updatedAt: now,
      });
      state = await ctx.db.get(id);
      if (!state) throw new Error('Yarışma sayaç geçişi başlatılamadı.');
    }
    const page = await ctx.db.query('contestEntries').paginate({ cursor: state.cursor ?? null, numItems: 25 });
    let pendingJobs = state.pendingJobs;
    for (const entry of page.page) {
      if (entry.scoreVersion === SCORE_VERSION && entry.score !== undefined && entry.rankingKey) continue;
      const job = await ctx.db
        .query('contestScoreBackfillJobs')
        .withIndex('by_entryId', (q) => q.eq('entryId', entry._id))
        .unique();
      if (!job) {
        await ctx.db.insert('contestScoreBackfillJobs', {
          entryId: entry._id,
          status: 'queued',
          countedVotes: 0,
          processedVotes: 0,
          updatedAt: now,
        });
        pendingJobs += 1;
        await ctx.scheduler.runAfter(0, internal.garageContest.processScoreBackfill, { entryId: entry._id });
      } else if (job.status !== 'completed' && (job.status === 'queued' || now - job.updatedAt >= SCORE_BACKFILL_STALE_MS)) {
        await ctx.db.patch(job._id, { status: 'running', updatedAt: now });
        await ctx.scheduler.runAfter(0, internal.garageContest.processScoreBackfill, { entryId: entry._id });
      }
    }
    const completed = page.isDone && pendingJobs === 0;
    await ctx.db.patch(state._id, {
      status: completed ? 'completed' : 'running',
      cursor: page.isDone ? undefined : page.continueCursor,
      scanCompleted: page.isDone,
      pendingJobs,
      processedEntries: state.processedEntries + page.page.length,
      updatedAt: now,
      completedAt: completed ? now : undefined,
    });
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.garageContest.backfillScores, {});
    return { processed: page.page.length, completed };
  },
});

export const processScoreBackfill = internalMutation({
  args: { entryId: v.id('contestEntries') },
  returns: v.object({ processed: v.number(), completed: v.boolean() }),
  handler: async (ctx, args) => {
    const [entry, job] = await Promise.all([
      ctx.db.get(args.entryId),
      ctx.db.query('contestScoreBackfillJobs').withIndex('by_entryId', (q) => q.eq('entryId', args.entryId)).unique(),
    ]);
    if (!entry || !job || job.status === 'completed') return { processed: 0, completed: true };

    const page = await ctx.db
      .query('contestVotes')
      .withIndex('by_entryId', (q) => q.eq('entryId', entry._id))
      .paginate({ cursor: job.cursor ?? null, numItems: SCORE_BACKFILL_PAGE_SIZE });
    const countedVotes = job.countedVotes + page.page.length;
    const processedVotes = job.processedVotes + page.page.length;
    const now = Date.now();

    if (page.isDone) {
      const score = entry.baseVoteCount + countedVotes;
      await ctx.db.patch(entry._id, {
        score,
        scoreVersion: SCORE_VERSION,
        rankingKey: rankingKey(score, entry.joinedAt),
      });
      await ctx.db.patch(job._id, {
        status: 'completed',
        cursor: undefined,
        countedVotes,
        processedVotes,
        updatedAt: now,
        completedAt: now,
      });
      const state = await ctx.db
        .query('contestScoreBackfillState')
        .withIndex('by_key', (q) => q.eq('key', SCORE_BACKFILL_KEY))
        .unique();
      if (state && state.status !== 'completed') {
        const pendingJobs = Math.max(0, state.pendingJobs - 1);
        const completed = state.scanCompleted && pendingJobs === 0;
        await ctx.db.patch(state._id, {
          pendingJobs,
          status: completed ? 'completed' : 'running',
          updatedAt: now,
          completedAt: completed ? now : state.completedAt,
        });
      }
      return { processed: page.page.length, completed: true };
    }

    await ctx.db.patch(job._id, {
      status: 'running',
      cursor: page.continueCursor,
      countedVotes,
      processedVotes,
      updatedAt: now,
    });
    await ctx.scheduler.runAfter(0, internal.garageContest.processScoreBackfill, { entryId: entry._id });
    return { processed: page.page.length, completed: false };
  },
});
