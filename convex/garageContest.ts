import { v } from 'convex/values';
import { mutation, query, internalMutation } from './_generated/server';
import { paginationOptsValidator } from 'convex/server';
import { internal } from './_generated/api';
import { Doc } from './_generated/dataModel';
import { currentPlayer, requirePlayer } from './lib/players';
import { assertPlayersCanInteract, blockedPlayerIds } from './lib/blocks';
import { GALLERY_CONTEST_REWARDS, getContestWeek } from './lib/contest';

const iso = (ms: number) => new Date(ms).toISOString();
const fmt = (value: number) => new Intl.NumberFormat('tr-TR').format(value);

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
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const week = getContestWeek(now);
    const player = await currentPlayer(ctx);
    const ended = now >= week.endsAt;
    const [myVote, myEntry, winner] = player ? await Promise.all([
      ctx.db.query('contestVotes').withIndex('by_week_voter', (q) => q.eq('weekKey', week.weekKey).eq('voterId', player._id)).unique(),
      ctx.db.query('contestEntries').withIndex('by_week_and_playerId', (q) => q.eq('weekKey', week.weekKey).eq('playerId', player._id)).unique(),
      ctx.db.query('contestEntries').withIndex('by_week_and_rankingKey', (q) => q.eq('weekKey', week.weekKey)).order('desc').first(),
    ]) : [null, null, await ctx.db.query('contestEntries').withIndex('by_week_and_rankingKey', (q) => q.eq('weekKey', week.weekKey)).order('desc').first()];
    return {
      weekKey: week.weekKey,
      startsAt: iso(week.startsAt),
      endsAt: iso(week.endsAt),
      ended,
      rewards: GALLERY_CONTEST_REWARDS.map((reward) => ({ ...reward })),
      myEntryId: myEntry?._id ?? null,
      myVoteEntryId: myVote?.entryId ?? null,
      winner: ended && winner ? { playerId: winner.playerId, playerName: winner.playerName, galleryName: winner.galleryName, score: scoreEntry(winner), vehicleId: winner.showcaseVehicleIds[0] } : undefined,
    };
  },
});

export const entriesPaged = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const week = getContestWeek(Date.now());
    const player = await currentPlayer(ctx);
    const blockedIds = player ? await blockedPlayerIds(ctx, player._id) : new Set<string>();
    const page = await ctx.db.query('contestEntries')
      .withIndex('by_week_and_rankingKey', (q) => q.eq('weekKey', week.weekKey))
      .order('desc')
      .paginate(args.paginationOpts);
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
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    const week = getContestWeek(Date.now());
    if (Date.now() >= week.endsAt) throw new Error('Bu haftanın katılım süresi sona erdi.');
    if (!player.gallery) throw new Error('Yarışmaya katılmak için aktif galeri gerekir.');
    if (!player.showcaseVehicleIds.length) throw new Error('Yarışmaya katılmak için vitrinde en az bir araç olmalıdır.');
    const existing = await ctx.db.query('contestEntries')
      .withIndex('by_week_and_playerId', (q) => q.eq('weekKey', week.weekKey).eq('playerId', player._id))
      .unique();
    if (existing) return;
    const joinedAt = Date.now();
    await ctx.db.insert('contestEntries', {
      weekKey: week.weekKey,
      playerId: player._id,
      playerName: player.displayName,
      galleryName: player.gallery.name,
      showcaseVehicleIds: player.showcaseVehicleIds.slice(0, 3),
      baseVoteCount: 0,
      score: 0,
      rankingKey: rankingKey(0, joinedAt),
      joinedAt,
    });
  },
});

export const vote = mutation({
  args: { entryId: v.id('contestEntries') },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (player.level < 5) throw new Error('Oy kullanmak için en az Seviye 5 olmalısınız.');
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
      await ctx.db.patch(player._id, {
        balance: player.balance + reward.amount,
        garageContestAwards: [
          { weekKey, rank: reward.rank, title: reward.title, expiresAt: now + 7 * 24 * 60 * 60 * 1000 },
          ...awards,
        ],
      });
      await ctx.db.insert('notifications', {
        playerId: player._id,
        type: 'gallery_contest_reward',
        title: `${reward.rank}. sıra galeri ödülü`,
        message: `${placement.galleryName}, haftalık oylamayı ${reward.rank}. sırada tamamladı. ${fmt(reward.amount)} ₺ hesabına eklendi.`,
        read: false,
        createdAt: now,
      });
    }
    return { weekKey, finalized: true, participantCount: ranked.length };
  },
});

export const backfillScores = internalMutation({
  args: { cursor: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const page = await ctx.db.query('contestEntries').paginate({ cursor: args.cursor ?? null, numItems: 50 });
    for (const entry of page.page) {
      if (entry.score !== undefined && entry.rankingKey) continue;
      const votes = await ctx.db.query('contestVotes').withIndex('by_entryId', (q) => q.eq('entryId', entry._id)).take(10_000);
      const score = entry.baseVoteCount + votes.length;
      await ctx.db.patch(entry._id, { score, rankingKey: rankingKey(score, entry.joinedAt) });
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.garageContest.backfillScores, { cursor: page.continueCursor });
    return { processed: page.page.length, completed: page.isDone };
  },
});
