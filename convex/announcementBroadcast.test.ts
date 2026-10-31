import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';

import schema from './schema';
import { internal } from './_generated/api';
import { modules } from './test.setup';

const basePlayer = (suffix: string, userId: never) => ({
  userId,
  role: 'player' as const,
  displayName: suffix,
  username: suffix.toLocaleLowerCase('en-US'),
  avatarInitials: 'PP',
  city: 'İstanbul',
  balance: 0,
  xp: 0,
  level: 1,
  levelTitle: 'Yeni Sürücü',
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
  profileFrame: 'default',
  unlockedProfileFrames: ['default'],
  showcaseVehicleIds: [],
  createdAt: Date.now(),
});

describe('duyuru yayını', () => {
  it('parti sınırının ötesindeki oyunculara da ulaşır ve sistem/silinen hesapları atlar', async () => {
    const t = convexTest(schema, modules);
    const TOTAL = 250; // parti boyutu 100 → üç parti

    const announcementId = await t.run(async (ctx) => {
      for (let index = 0; index < TOTAL; index += 1) {
        const userId = await ctx.db.insert('users', { email: `player${index}@example.com` });
        await ctx.db.insert('players', basePlayer(`Player${index}`, userId as never));
      }
      // Bildirim almaması gereken hesaplar.
      const systemUser = await ctx.db.insert('users', { email: 'system@example.com' });
      await ctx.db.insert('players', { ...basePlayer('SistemPazari', systemUser as never), username: 'sistempazari' });
      const goneUser = await ctx.db.insert('users', { email: 'gone@example.com' });
      await ctx.db.insert('players', { ...basePlayer('Silinen', goneUser as never), accountStatus: 'deletion_pending' });

      return await ctx.db.insert('announcements', {
        title: 'Bakım duyurusu',
        body: 'Sunucu bakımı yapılacaktır.',
        kind: 'info' as const,
        active: true,
        createdById: (await ctx.db.query('players').first())!._id,
        createdByName: 'Yönetici',
        createdAt: Date.now(),
      });
    });

    // Zincirin tamamı: her parti bir sonrakini scheduler ile planlar.
    let cursor: string | undefined;
    let guard = 0;
    let done = false;
    while (!done && guard < 20) {
      const result: { notified: number; isDone: boolean } = await t.mutation(
        internal.announcements.notifyBatch,
        { announcementId, title: 'Bakım duyurusu', message: 'Sunucu bakımı yapılacaktır.', cursor },
      );
      done = result.isDone;
      cursor = await t.run(async (ctx) => {
        const page = await ctx.db.query('players').paginate({ cursor: cursor ?? null, numItems: 100 });
        return page.continueCursor;
      });
      guard += 1;
    }
    expect(guard).toBeGreaterThan(2); // tek partide bitmedi

    const notifications = await t.run((ctx) => ctx.db.query('notifications').collect());
    expect(notifications).toHaveLength(TOTAL);
    expect(notifications.every((row) => row.type === 'announcement')).toBe(true);
  });

  it('duyuru yayından kaldırılırsa zincir durur', async () => {
    const t = convexTest(schema, modules);
    const announcementId = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { email: 'a@example.com' });
      const playerId = await ctx.db.insert('players', basePlayer('Tek', userId as never));
      return await ctx.db.insert('announcements', {
        title: 'Kapalı',
        body: 'Kapalı duyuru',
        kind: 'info' as const,
        active: false,
        createdById: playerId,
        createdByName: 'Yönetici',
        createdAt: Date.now(),
      });
    });

    const result = await t.mutation(internal.announcements.notifyBatch, {
      announcementId,
      title: 'Kapalı',
      message: 'Kapalı duyuru',
    });
    expect(result).toEqual({ notified: 0, isDone: true });
    const notifications = await t.run((ctx) => ctx.db.query('notifications').collect());
    expect(notifications).toHaveLength(0);
  });
});
