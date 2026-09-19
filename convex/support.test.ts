import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';

import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

function playerDocument(userId: Id<'users'>, name: string, role: 'player' | 'owner' = 'player') {
  return {
    userId, role, displayName: name, username: name.toLocaleLowerCase('tr-TR'), city: 'İstanbul', balance: 0,
    xp: 0, level: 1, levelTitle: 'Yeni Üye', reputationRating: 0, reputationReviewCount: 0,
    purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
    followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'default',
    unlockedProfileFrames: ['default'], showcaseVehicleIds: [], avatarInitials: name.slice(0, 2), createdAt: Date.now(),
  };
}

describe('destek mesaj sınırı ve kapatma akışı', () => {
  test('oyuncu üç mesajdan sonra admin yanıtını bekler; yanıt hakkı yeniler', async () => {
    const t = convexTest(schema, modules);
    const { playerUserId, adminUserId, adminSessionId } = await t.run(async (ctx) => {
      const playerUserId = await ctx.db.insert('users', {});
      const adminUserId = await ctx.db.insert('users', {});
      await ctx.db.insert('players', playerDocument(playerUserId, 'Oyuncu'));
      await ctx.db.insert('players', playerDocument(adminUserId, 'Yönetici', 'owner'));
      const adminSessionId = await ctx.db.insert('authSessions', { userId: adminUserId, expirationTime: Date.now() + 60_000 });
      return { playerUserId, adminUserId, adminSessionId };
    });
    const player = t.withIdentity({ subject: playerUserId });
    const admin = t.withIdentity({ subject: `${adminUserId}|${adminSessionId}` });
    const threadId = await player.mutation(api.support.ensureThread, {});

    for (let index = 1; index <= 3; index += 1) {
      await player.mutation(api.support.sendMessage, { threadId, text: `Mesaj ${index}` });
    }
    expect((await player.query(api.support.getThread, { threadId }))?.playerMessagesRemaining).toBe(0);
    await expect(player.mutation(api.support.sendMessage, { threadId, text: 'Dördüncü mesaj' })).rejects.toThrow('3 mesaj hakkınızı');

    await admin.mutation(api.support.sendMessage, { threadId, text: 'Yönetici yanıtı' });
    expect((await player.query(api.support.getThread, { threadId }))?.playerMessagesRemaining).toBe(3);
    await player.mutation(api.support.sendMessage, { threadId, text: 'Yeni mesaj' });
    // Date.now() çözünürlüğü iki ardışık mutation için aynı olabilir. Eşitliği
    // bilinçli oluşturarak gerçek sıralamanın _creationTime ile korunduğunu kanıtla.
    await t.run(async (ctx) => {
      const messages = await ctx.db.query('supportMessages')
        .withIndex('by_thread_sentAt', (q) => q.eq('threadId', threadId))
        .collect();
      for (const message of messages) await ctx.db.patch(message._id, { sentAt: 1_000_000 });
    });
    expect((await player.query(api.support.getThread, { threadId }))?.playerMessagesRemaining).toBe(2);
  });

  test('admin kapatınca yazışma durur; oyuncu silince yalnızca kendi listesinden gizlenir', async () => {
    const t = convexTest(schema, modules);
    const { playerUserId, adminUserId, adminSessionId } = await t.run(async (ctx) => {
      const playerUserId = await ctx.db.insert('users', {});
      const adminUserId = await ctx.db.insert('users', {});
      await ctx.db.insert('players', playerDocument(playerUserId, 'Oyuncu'));
      await ctx.db.insert('players', playerDocument(adminUserId, 'Yönetici', 'owner'));
      const adminSessionId = await ctx.db.insert('authSessions', { userId: adminUserId, expirationTime: Date.now() + 60_000 });
      return { playerUserId, adminUserId, adminSessionId };
    });
    const player = t.withIdentity({ subject: playerUserId });
    const admin = t.withIdentity({ subject: `${adminUserId}|${adminSessionId}` });
    const threadId = await player.mutation(api.support.ensureThread, {});

    expect((await player.query(api.support.getMyThreads, {})).map((item) => item.id)).toContain(threadId);
    expect((await admin.query(api.support.getAllThreads, {})).map((item) => item.id)).toContain(threadId);

    await admin.mutation(api.support.closeThread, { threadId });
    expect((await player.query(api.support.getThread, { threadId }))?.status).toBe('closed');
    await expect(player.mutation(api.support.sendMessage, { threadId, text: 'Kapalıyken mesaj' })).rejects.toThrow('kapatıldı');
    await player.mutation(api.support.hideClosedThread, { threadId });

    expect(await player.query(api.support.getThread, { threadId })).toBeNull();
    expect((await player.query(api.support.myThreadsPaged, { paginationOpts: { cursor: null, numItems: 20 } })).page).toHaveLength(0);
    expect(await player.query(api.support.getMyThreads, {})).toHaveLength(0);
    expect((await admin.query(api.support.allThreadsPaged, { paginationOpts: { cursor: null, numItems: 20 } })).page.map((item) => item.id)).toContain(threadId);
    expect((await admin.query(api.support.getAllThreads, {})).map((item) => item.id)).toContain(threadId);
    expect((await admin.query(api.support.getThread, { threadId }))?.status).toBe('closed');
  });

  test('500 mesajı aşan yeni ve eski destek geçmişini sayfalar', async () => {
    const t = convexTest(schema, modules);
    const { playerUserId, threadId } = await t.run(async (ctx) => {
      const playerUserId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', playerDocument(playerUserId, 'Uzun Geçmiş'));
      const legacyMessages = Array.from({ length: 25 }, (_, index) => ({
        id: `legacy-support-${index}`,
        text: `Eski destek mesajı ${index}`,
        senderRole: index % 2 === 0 ? 'player' as const : 'admin' as const,
        sentAt: index + 1,
        readByAdmin: true,
        readByPlayer: true,
      }));
      const threadId = await ctx.db.insert('supportThreads', {
        playerId,
        playerName: 'Uzun Geçmiş',
        status: 'open',
        messages: legacyMessages,
        unreadForAdmin: 0,
        unreadForPlayer: 0,
        createdAt: 1,
        updatedAt: 575,
      });
      for (let index = 0; index < 550; index += 1) {
        await ctx.db.insert('supportMessages', {
          threadId,
          text: `Yeni destek mesajı ${index}`,
          senderRole: index % 2 === 0 ? 'player' : 'admin',
          sentAt: 26 + index,
          readByAdmin: true,
          readByPlayer: true,
        });
      }
      return { playerUserId, threadId };
    });
    const player = t.withIdentity({ subject: playerUserId });
    const messages = await collectPages((cursor) => player.query(
      api.support.messagesPaged,
      { threadId, paginationOpts: { numItems: 37, cursor } },
    ));
    expect(messages).toHaveLength(575);
    expect(new Set(messages.map((message) => message.id)).size).toBe(575);
    expect(messages[0]?.text).toBe('Yeni destek mesajı 549');
    expect(messages[messages.length - 1]?.text).toBe('Eski destek mesajı 0');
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
