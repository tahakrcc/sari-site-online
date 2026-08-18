import { v } from 'convex/values';
import { mutation, query, internalMutation } from './_generated/server';
import { Doc } from './_generated/dataModel';
import { currentPlayer, requirePlayer } from './lib/players';
import { assertPlayersCanInteract, blockedPlayerIds } from './lib/blocks';
import { GALLERY_CONTEST_REWARDS, getContestWeek } from './lib/contest';

const iso = (ms: number) => new Date(ms).toISOString();
const fmt = (value: number) => new Intl.NumberFormat('tr-TR').format(value);

function scoreEntry(entry: Doc<'contestEntries'>, votes: Doc<'contestVotes'>[]) {
  return entry.baseVoteCount + votes.filter((vote) => vote.entryId === entry._id).length;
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
    const week = getContestWeek(Date.now());
    const player = await currentPlayer(ctx);
    const entries = await ctx.db
      .query('contestEntries')
      .withIndex('by_week', (q) => q.eq('weekKey', week.weekKey))
      .collect();
    const votes = await ctx.db
      .query('contestVotes')
      .withIndex('by_week', (q) => q.eq('weekKey', week.weekKey))
      .collect();
    const ranked = [...entries]
      .map((entry) => ({ entry, score: scoreEntry(entry, votes) }))
      .sort((a, b) => b.score - a.score || a.entry.joinedAt - b.entry.joinedAt);
    const ended = Date.now() >= week.endsAt;
    const myVote = player ? votes.find((vote) => vote.voterId === player._id) : undefined;
    const myEntry = player ? entries.find((entry) => entry.playerId === player._id) : undefined;
    const blockedIds = player ? await blockedPlayerIds(ctx, player._id) : new Set<string>();
    const visibleRanked = ranked.filter(({ entry }) => !blockedIds.has(entry.playerId));
    return {
      weekKey: week.weekKey,
      startsAt: iso(week.startsAt),
      endsAt: iso(week.endsAt),
      ended,
      rewards: GALLERY_CONTEST_REWARDS.map((reward) => ({ ...reward })),
      entries: visibleRanked.map(({ entry, score }) => ({
        id: entry._id,
        playerId: entry.playerId,
        playerName: entry.playerName,
        galleryName: entry.galleryName,
        showcaseVehicleIds: entry.showcaseVehicleIds,
        score,
        joinedAt: iso(entry.joinedAt),
      })),
      myEntryId: myEntry?._id ?? null,
      myVoteEntryId: myVote?.entryId ?? null,
      winner: ended && ranked[0] ? { playerId: ranked[0].entry.playerId, playerName: ranked[0].entry.playerName, galleryName: ranked[0].entry.galleryName, score: ranked[0].score, vehicleId: ranked[0].entry.showcaseVehicleIds[0] } : undefined,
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
    const entries = await ctx.db
      .query('contestEntries')
      .withIndex('by_week', (q) => q.eq('weekKey', week.weekKey))
      .collect();
    if (entries.some((entry) => entry.playerId === player._id)) return;
    await ctx.db.insert('contestEntries', {
      weekKey: week.weekKey,
      playerId: player._id,
      playerName: player.displayName,
      galleryName: player.gallery.name,
      showcaseVehicleIds: player.showcaseVehicleIds.slice(0, 3),
      baseVoteCount: 0,
      joinedAt: Date.now(),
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
  },
});

// Süresi biten haftaların ilk üç galerisine haftalık ödülü verir (idempotent). Cron çağırır.
export const finalizeDue = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const entries = await ctx.db.query('contestEntries').collect();
    const weekKeys = [...new Set(entries.map((e) => e.weekKey))];
    for (const weekKey of weekKeys) {
      const weekEntries = entries.filter((e) => e.weekKey === weekKey);
      const endsAt = weekEntries[0] ? getContestWeek(weekEntries[0].joinedAt).endsAt : 0;
      if (now < endsAt) continue;
      const votes = await ctx.db
        .query('contestVotes')
        .withIndex('by_week', (q) => q.eq('weekKey', weekKey))
        .collect();
      const ranked = [...weekEntries].sort((a, b) => scoreEntry(b, votes) - scoreEntry(a, votes) || a.joinedAt - b.joinedAt);
      const winner = ranked[0];
      if (!winner) continue;
      const existingResult = await ctx.db.query('contestResults').withIndex('by_week', (q) => q.eq('weekKey', weekKey)).unique();
      if (!existingResult) {
        await ctx.db.insert('contestResults', {
          weekKey,
          winnerPlayerId: winner.playerId,
          winnerName: winner.playerName,
          galleryName: winner.galleryName,
          voteCount: scoreEntry(winner, votes),
          vehicleGameId: winner.showcaseVehicleIds[0] ?? '',
          finalizedAt: now,
        });
      }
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
    }
  },
});
