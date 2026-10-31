import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import { describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import { Id } from './_generated/dataModel';
import schema from './schema';
import { presetsForAudience } from '../data/messagePresets';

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
  test.each(['buyer', 'seller'] as const)('%s can select and send Merhaba without inspection', async (audience) => {
    const greeting = presetsForAudience(audience, false).find(preset => preset.text === 'Merhaba.');
    expect(greeting).toBeDefined();
    const t = convexTest(schema, modules);
    const { senderUserId, senderId, recipientId, token } = await t.run(async (ctx) => {
      const senderUserId = await ctx.db.insert('users', {});
      const recipientUserId = await ctx.db.insert('users', {});
      const senderId = await ctx.db.insert('players', playerDocument(senderUserId, 'Gönderen', 'gonderen'));
      const recipientId = await ctx.db.insert('players', playerDocument(recipientUserId, 'Alıcı', 'alici'));
      const token = 'ExpoPushToken[message_test_token]';
      await ctx.db.insert('pushTokenRegistrations', { token, playerId: recipientId, createdAt: Date.now(), updatedAt: Date.now() });
      return { senderUserId, senderId, recipientId, token };
    });
    const sender = t.withIdentity({ subject: senderUserId });
    const threadId = await sender.mutation(api.messaging.ensureThread, { otherPlayerId: recipientId });
    await sender.mutation(api.messaging.sendPreset, { threadId, presetId: greeting!.id });

    await t.run(async (ctx) => {
      const notices = await ctx.db.query('notifications').withIndex('by_player', (q) => q.eq('playerId', recipientId)).collect();
      expect(notices).toHaveLength(1);
      expect(notices[0]).toMatchObject({ type: 'message', targetPath: `/conversation/${senderId}` });
      const jobs = await ctx.db.system.query('_scheduled_functions').collect();
      const pushJob = jobs.find((job) => job.name === 'push:deliver');
      expect(pushJob?.args[0]).toMatchObject({ recipients: [{ playerId: recipientId, token }] });
    });
  });

  test('galeri sahibinin yeni mesajı ve konuşma kartı garaj kimliğini gösterir', async () => {
    const t = convexTest(schema, modules);
    const data = await t.run(async ctx => {
      const userId = await ctx.db.insert('users', {});
      const recipientUserId = await ctx.db.insert('users', {});
      const senderId = await ctx.db.insert('players', { ...playerDocument(userId, 'Kişisel İsim', 'garaj-saticisi'), gallery: { id: 'gallery-message', name: 'Mesaj Garaj', slug: 'mesaj-garaj', description: '', foundedAt: Date.now(), theme: 'classic' } });
      const recipientId = await ctx.db.insert('players', playerDocument(recipientUserId, 'Alıcı', 'garaj-alicisi'));
      return { userId, recipientUserId, senderId, recipientId };
    });
    const sender = t.withIdentity({ subject: data.userId });
    const recipient = t.withIdentity({ subject: data.recipientUserId });
    const threadId = await sender.mutation(api.messaging.ensureThread, { otherPlayerId: data.recipientId });
    await sender.mutation(api.messaging.sendPreset, { threadId, presetId: 'hello' });
    const threads = await recipient.query(api.messaging.myThreads, {});
    expect(threads[0].otherName).toBe('Mesaj Garaj');
    await t.run(async ctx => {
      const message = await ctx.db.query('marketMessages').withIndex('by_thread_sentAt', q => q.eq('threadId', threadId)).first();
      expect(message?.senderName).toBe('Mesaj Garaj');
    });
  });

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

    const listResult = participant1Id === playerId
      ? await client.query(api.messaging.myThreadsAsParticipant1Paged, { paginationOpts: { numItems: 20, cursor: null } })
      : await client.query(api.messaging.myThreadsAsParticipant2Paged, { paginationOpts: { numItems: 20, cursor: null } });
    const list = listResult.page;
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toEqual(newThreadId);
    const legacyList = await client.query(api.messaging.myThreads, {});
    expect(legacyList).toHaveLength(1);
    expect(legacyList[0]?.id).toEqual(newThreadId);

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

  test('conversation list and normalized message history continue beyond old limits', async () => {
    const t = convexTest(schema, modules);
    const { userId, playerId, historyThreadId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDocument(userId, 'History User', 'history-user'));
      const now = Date.now();
      let historyThreadId: Id<'messageThreads'> | undefined;
      for (let index = 0; index < 125; index += 1) {
        const threadId = await ctx.db.insert('messageThreads', {
          participant1Id: playerId,
          participant2Id: `system-history-${index}`,
          participant1Name: 'History User',
          participant2Name: `Kullanıcı ${index}`,
          messages: [],
          messagesNormalizedAt: now,
          participant1UnreadCount: 0,
          participant2UnreadCount: 0,
          createdAt: now + index,
          updatedAt: now + index,
        });
        if (index === 124) historyThreadId = threadId;
      }
      if (!historyThreadId) throw new Error('History thread missing');
      for (let index = 0; index < 245; index += 1) {
        await ctx.db.insert('marketMessages', {
          threadId: historyThreadId,
          messageId: `history-message-${index}`,
          presetId: 'hello',
          text: `Mesaj ${index}`,
          senderId: index % 2 === 0 ? playerId : 'system-history-124',
          senderName: index % 2 === 0 ? 'History User' : 'Kullanıcı 124',
          sentAt: now + index,
          readByIds: [index % 2 === 0 ? playerId : 'system-history-124'],
        });
      }
      return { userId, playerId, historyThreadId };
    });
    const client = t.withIdentity({ subject: userId });

    const threads = await collectPages((cursor) => client.query(
      api.messaging.myThreadsAsParticipant1Paged,
      { paginationOpts: { numItems: 19, cursor } },
    ));
    const messages = await collectPages((cursor) => client.query(
      api.messaging.threadMessagesPaged,
      { threadId: historyThreadId, paginationOpts: { numItems: 23, cursor } },
    ));
    expect(threads).toHaveLength(125);
    expect(new Set(threads.map((thread) => thread.id)).size).toBe(125);
    expect(messages).toHaveLength(245);
    expect(new Set(messages.map((message) => message.id)).size).toBe(245);
    expect(threads.every((thread) => thread.participant1Id === playerId)).toBe(true);
  });

  test('legacy embedded messages migrate idempotently without losing history', async () => {
    const t = convexTest(schema, modules);
    const { userId, threadId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDocument(userId, 'Legacy User', 'legacy-user'));
      const now = Date.now();
      const messages = Array.from({ length: 75 }, (_, index) => ({
        id: `legacy-${index}`,
        presetId: 'hello',
        text: `Eski mesaj ${index}`,
        senderId: index % 2 === 0 ? playerId : 'system-legacy',
        senderName: index % 2 === 0 ? 'Legacy User' : 'Eski Kullanıcı',
        sentAt: now + index,
        readByIds: [index % 2 === 0 ? playerId : 'system-legacy'],
      }));
      const threadId = await ctx.db.insert('messageThreads', {
        participant1Id: playerId,
        participant2Id: 'system-legacy',
        participant1Name: 'Legacy User',
        participant2Name: 'Eski Kullanıcı',
        messages,
        createdAt: now,
        updatedAt: now + 74,
      });
      return { userId, threadId };
    });
    const migrate = makeFunctionReference<'mutation', {}, { threads: number; messages: number; isDone: boolean }>('migrations/normalizeMarketMessages:run');
    await t.mutation(migrate, {});
    await t.mutation(migrate, {});
    const client = t.withIdentity({ subject: userId });
    const messages = await collectPages((cursor) => client.query(
      api.messaging.threadMessagesPaged,
      { threadId, paginationOpts: { numItems: 16, cursor } },
    ));
    expect(messages).toHaveLength(75);
    await t.run(async (ctx) => {
      expect((await ctx.db.get(threadId))?.messages).toHaveLength(3);
      expect(await ctx.db.query('marketMessages').withIndex('by_thread_sentAt', (q) => q.eq('threadId', threadId)).collect()).toHaveLength(75);
    });
  });
});

async function collectPages<T>(load: (cursor: string | null) => Promise<{ page: T[]; isDone: boolean; continueCursor: string }>) {
  const items: T[] = [];
  let cursor: string | null = null;
  do {
    const result = await load(cursor);
    items.push(...result.page);
    cursor = result.isDone ? null : result.continueCursor;
  } while (cursor !== null);
  return items;
}
