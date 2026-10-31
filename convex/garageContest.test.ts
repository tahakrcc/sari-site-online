/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import { api, internal } from './_generated/api';
import schema from './schema';
import { modules } from './test.setup';
import { getContestWeek } from './lib/contest';

function rankingKey(score: number, joinedAt: number) {
  const inverseTime = 9_999_999_999_999 - joinedAt;
  return `${score.toString().padStart(12, '0')}:${inverseTime.toString().padStart(13, '0')}`;
}

async function insertContestPlayer(t: ReturnType<typeof convexTest>, index: number) {
  const userId = await t.run((ctx) => ctx.db.insert('users', { email: `contest-${index}@example.com` }));
  return await t.run((ctx) => ctx.db.insert('players', {
    userId,
    role: 'player',
    displayName: `Galeri ${index}`,
    username: `contest_player_${index}`,
    avatarInitials: `G${index}`,
    city: 'İstanbul',
    balance: 1_000_000,
    xp: 0,
    level: 1,
    levelTitle: 'Acemi Satıcı',
    reputationRating: 5,
    reputationReviewCount: 0,
    purchaseCount: 0,
    saleCount: 0,
    successfulSaleCount: 0,
    totalTradeVolume: 0,
    totalProfit: 0,
    followerCount: 0,
    followingPlayerIds: [],
    achievements: [],
    profileFrame: 'standard',
    unlockedProfileFrames: ['standard'],
    showcaseVehicleIds: [`vehicle-${index}`],
    gallery: {
      id: `gallery-${index}`,
      name: `Galeri ${index}`,
      slug: `galeri-${index}`,
      description: '',
      foundedAt: Date.now(),
      theme: 'classic',
    },
    createdAt: Date.now(),
  }));
}

describe('haftalık galeri yarışması ödülleri', () => {
  it('20. seviyede galeri olmadan oy verilebilir, katılım için 25. seviye gerekir', async () => {
    const t = convexTest(schema, modules);
    const ownerId = await insertContestPlayer(t, 31);
    const voterId = await insertContestPlayer(t, 32);
    const week = getContestWeek(Date.now());
    const entryId = await t.run(async (ctx) => {
      await ctx.db.patch(voterId, { level: 19, gallery: undefined, showcaseVehicleIds: [] });
      return ctx.db.insert('contestEntries', {
        weekKey: week.weekKey,
        playerId: ownerId,
        playerName: 'Galeri 31',
        galleryName: 'Galeri 31',
        showcaseVehicleIds: ['vehicle-31'],
        baseVoteCount: 0,
        joinedAt: Date.now(),
      });
    });
    const voterUserId = await t.run(async (ctx) => (await ctx.db.get(voterId))!.userId);
    const voter = t.withIdentity({ subject: voterUserId });

    await expect(voter.mutation(api.garageContest.vote, { entryId })).rejects.toThrow('Seviye 20');
    await t.run(async (ctx) => ctx.db.patch(voterId, { level: 20 }));
    await expect(voter.mutation(api.garageContest.vote, { entryId })).resolves.toBeNull();
    await expect(voter.mutation(api.garageContest.join, {})).rejects.toThrow('Seviye 25');
    await t.run(async (ctx) => {
      const votes = await ctx.db.query('contestVotes')
        .withIndex('by_week_voter', (q) => q.eq('weekKey', week.weekKey).eq('voterId', voterId))
        .collect();
      expect(votes).toHaveLength(1);
    });
  });

  it('ilk üçe yükseltilmiş nakit ve XP ödülünü yalnızca bir kez verir', async () => {
    const t = convexTest(schema, modules);
    const playerIds = await Promise.all([1, 2, 3].map((index) => insertContestPlayer(t, index)));
    const week = getContestWeek(Date.now() - 7 * 24 * 60 * 60 * 1_000);

    await t.run(async (ctx) => {
      for (const [index, playerId] of playerIds.entries()) {
        const score = 3 - index;
        const joinedAt = week.startsAt + index;
        await ctx.db.insert('contestEntries', {
          weekKey: week.weekKey,
          playerId,
          playerName: `Galeri ${index + 1}`,
          galleryName: `Galeri ${index + 1}`,
          showcaseVehicleIds: [`vehicle-${index + 1}`],
          baseVoteCount: score,
          score,
          rankingKey: rankingKey(score, joinedAt),
          joinedAt,
        });
      }
    });

    await t.mutation(internal.garageContest.backfillScores, {});
    await t.finishAllScheduledFunctions(() => undefined);

    await expect(t.mutation(internal.garageContest.finalizeDue, {})).resolves.toMatchObject({ finalized: true, participantCount: 3 });
    await expect(t.mutation(internal.garageContest.finalizeDue, {})).resolves.toMatchObject({ finalized: false });

    await t.run(async (ctx) => {
      const first = await ctx.db.get(playerIds[0]);
      const second = await ctx.db.get(playerIds[1]);
      const third = await ctx.db.get(playerIds[2]);
      expect(first).toMatchObject({ balance: 2_135_000, xp: 1_000, level: 6 });
      expect(second).toMatchObject({ balance: 1_702_000, xp: 650, level: 5 });
      expect(third).toMatchObject({ balance: 1_422_000, xp: 400, level: 4 });
      expect(first?.garageContestAwards).toHaveLength(1);
      expect(second?.garageContestAwards).toHaveLength(1);
      expect(third?.garageContestAwards).toHaveLength(1);
    });
  });

  it('10.000 üzeri oyu cursor ile eksiksiz sayar ve tekrar çalıştırmada çoğaltmaz', async () => {
    const t = convexTest(schema, modules);
    const [entryOwnerId, voterId] = await Promise.all([
      insertContestPlayer(t, 10),
      insertContestPlayer(t, 11),
    ]);
    const week = getContestWeek(Date.now());
    const joinedAt = week.startsAt + 1;
    const entryId = await t.run((ctx) => ctx.db.insert('contestEntries', {
      weekKey: week.weekKey,
      playerId: entryOwnerId,
      playerName: 'Büyük Galeri',
      galleryName: 'Büyük Galeri',
      showcaseVehicleIds: ['vehicle-scale'],
      baseVoteCount: 7,
      joinedAt,
    }));

    for (let offset = 0; offset < 10_001; offset += 250) {
      const count = Math.min(250, 10_001 - offset);
      await t.run(async (ctx) => {
        for (let index = 0; index < count; index += 1) {
          await ctx.db.insert('contestVotes', {
            weekKey: week.weekKey,
            entryId,
            voterId,
            createdAt: joinedAt + offset + index,
          });
        }
      });
    }

    await t.mutation(internal.garageContest.backfillScores, {});
    const interrupted = await t.mutation(internal.garageContest.processScoreBackfill, { entryId });
    expect(interrupted).toEqual({ processed: 500, completed: false });
    await t.run(async (ctx) => {
      const job = await ctx.db.query('contestScoreBackfillJobs')
        .withIndex('by_entryId', (q) => q.eq('entryId', entryId))
        .unique();
      expect(job).toMatchObject({ status: 'running', processedVotes: 500, countedVotes: 500 });
      expect(job?.cursor).toBeTypeOf('string');
    });
    await t.finishAllScheduledFunctions(() => undefined);
    await t.mutation(internal.garageContest.backfillScores, {});
    await t.finishAllScheduledFunctions(() => undefined);
    await expect(t.mutation(internal.garageContest.processScoreBackfill, { entryId }))
      .resolves.toEqual({ processed: 0, completed: true });

    await t.run(async (ctx) => {
      const entry = await ctx.db.get(entryId);
      const job = await ctx.db.query('contestScoreBackfillJobs')
        .withIndex('by_entryId', (q) => q.eq('entryId', entryId))
        .unique();
      const state = await ctx.db.query('contestScoreBackfillState')
        .withIndex('by_key', (q) => q.eq('key', 'contest_scores_v1'))
        .unique();
      expect(entry).toMatchObject({ score: 10_008, scoreVersion: 1, rankingKey: rankingKey(10_008, joinedAt) });
      expect(job).toMatchObject({ status: 'completed', countedVotes: 10_001, processedVotes: 10_001 });
      expect(state).toMatchObject({ status: 'completed', pendingJobs: 0 });
    });
  }, 60_000);
});
