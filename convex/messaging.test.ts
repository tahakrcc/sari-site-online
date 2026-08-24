import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import { Id } from './_generated/dataModel';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

function playerDocument(userId: Id<'users'>, displayName: string, username: string) {
  return {
    userId,
    role: 'player' as const,
    displayName,
    username,
    city: 'İstanbul',
    balance: 1_000_000,
    xp: 0,
    level: 1,
    levelTitle: 'Yeni Üye',
    reputationRating: 0,
    reputationReviewCount: 0,
    purchaseCount: 0,
    saleCount: 0,
    successfulSaleCount: 0,
    totalTradeVolume: 0,
    totalProfit: 0,
    followerCount: 0,
    followingPlayerIds: [],
    achievements: [],
    profileFrame: 'default',
    unlockedProfileFrames: ['default'],
    showcaseVehicleIds: [],
    avatarInitials: displayName.slice(0, 2).toUpperCase(),
    createdAt: Date.now(),
  };
}

describe('Messaging', () => {
  test('support messages are stored outside the thread document', async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run(async (ctx) => ctx.db.insert('users', {}));
    await t.run(async (ctx) => ctx.db.insert('players', playerDocument(userId, 'Support User', 'support-user')));
    const client = t.withIdentity({ subject: userId });
    const threadId = await client.mutation(api.support.ensureThread, {});
    await client.mutation(api.support.sendMessage, { threadId, text: 'Yardıma ihtiyacım var.' });

    const thread = await client.query(api.support.getThread, { threadId });
    expect(thread?.messages[thread.messages.length - 1]?.text).toBe('Yardıma ihtiyacım var.');
    await t.run(async (ctx) => {
      expect((await ctx.db.get(threadId))?.messages).toEqual([]);
      expect(await ctx.db.query('supportMessages').withIndex('by_thread', (q) => q.eq('threadId', threadId)).collect()).toHaveLength(1);
    });
  });

  test('duplicate participant threads resolve to the newest thread without creating another copy', async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run(async (ctx) => ctx.db.insert('users', {}));
    const otherUserId = await t.run(async (ctx) => ctx.db.insert('users', {}));
    const playerId = await t.run(async (ctx) =>
      ctx.db.insert('players', playerDocument(userId, 'Demo Kullanıcı', 'demo-kullanici')),
    );
    const otherPlayerId = await t.run(async (ctx) =>
      ctx.db.insert('players', playerDocument(otherUserId, 'Admin', 'admin')),
    );

    const [participant1Id, participant2Id] = [playerId, otherPlayerId].sort();
    const now = Date.now();
    const oldThreadId = await t.run(async (ctx) =>
      ctx.db.insert('messageThreads', {
        participant1Id,
        participant2Id,
        participant1Name: participant1Id === playerId ? 'Demo Kullanıcı' : 'Admin',
        participant2Name: participant2Id === playerId ? 'Demo Kullanıcı' : 'Admin',
        messages: [],
        createdAt: now - 2_000,
        updatedAt: now - 2_000,
      }),
    );
    const newThreadId = await t.run(async (ctx) =>
      ctx.db.insert('messageThreads', {
        participant1Id,
        participant2Id,
        participant1Name: participant1Id === playerId ? 'Demo Kullanıcı' : 'Admin',
        participant2Name: participant2Id === playerId ? 'Demo Kullanıcı' : 'Admin',
        messages: [],
        createdAt: now - 1_000,
        updatedAt: now - 1_000,
      }),
    );

    const client = t.withIdentity({ subject: userId });
    const thread = await client.query(api.messaging.getThread, { otherPlayerId });
    expect(thread?.id).toEqual(newThreadId);

    const list = await client.query(api.messaging.myThreads, {});
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toEqual(newThreadId);

    await expect(client.mutation(api.messaging.ensureThread, { otherPlayerId })).resolves.toEqual(newThreadId);
    const storedThreadIds = await t.run(async (ctx) =>
      ctx.db
        .query('messageThreads')
        .withIndex('by_pair', (q) => q.eq('participant1Id', participant1Id).eq('participant2Id', participant2Id))
        .collect()
        .then((threads) => threads.map((storedThread) => storedThread._id)),
    );
    expect(storedThreadIds).toEqual(expect.arrayContaining([oldThreadId, newThreadId]));
    expect(storedThreadIds).toHaveLength(2);
  });
});
