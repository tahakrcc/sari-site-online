import { convexTest } from 'convex-test';
import { describe, expect, test, vi } from 'vitest';

import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

function playerDocument(userId: Id<'users'>, name: string, gallery = false) {
  return {
    userId,
    role: 'player' as const,
    displayName: name,
    username: name.toLocaleLowerCase('tr-TR'),
    city: 'İstanbul',
    balance: 2_000_000,
    xp: 0,
    level: 10,
    levelTitle: 'Galeri Sahibi',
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
    avatarInitials: name.slice(0, 2),
    gallery: gallery ? {
      id: `gallery-${name}`,
      name: `${name} Galeri`,
      slug: name.toLocaleLowerCase('tr-TR'),
      description: 'Test galerisi',
      foundedAt: Date.now(),
      theme: 'classic',
      extraConsignmentSlots: 0,
    } : undefined,
    createdAt: Date.now(),
  };
}

describe('alım talebi sunucu zamanı', () => {
  test('yeni talep yedi günlük son tarihte cron beklemeden kapanır', async () => {
    vi.useFakeTimers();
    try {
      const t = convexTest(schema, modules);
      const userId = await t.run(async ctx => {
        const id = await ctx.db.insert('users', {});
        await ctx.db.insert('players', playerDocument(id, 'Scheduled', true));
        return id;
      });
      const gallery = t.withIdentity({ subject: userId });
      const requestId = await gallery.mutation(api.buyRequests.create, { maxPrice: 100_000 });
      await t.mutation(internal.buyRequests.expireOne, { requestId });
      expect(await gallery.query(api.buyRequests.getActive, { requestId })).not.toBeNull();
      await t.finishAllScheduledFunctions(() => vi.runAllTimers());
      expect(await gallery.query(api.buyRequests.getActive, { requestId })).toBeNull();
      expect((await gallery.query(api.buyRequests.browsePaged, { paginationOpts: { numItems: 10, cursor: null } })).page).toEqual([]);
    } finally { vi.useRealTimers(); }
  });
  test('istemci saati almadan aktif talebi döndürür, süre sonu görevi kapatır', async () => {
    const t = convexTest(schema, modules);
    const { galleryUserId } = await t.run(async (ctx) => {
      const galleryUserId = await ctx.db.insert('users', {});
      await ctx.db.insert('players', playerDocument(galleryUserId, 'Galeri', true));
      return { galleryUserId };
    });
    const gallery = t.withIdentity({ subject: galleryUserId });
    const requestId = await gallery.mutation(api.buyRequests.create, { maxPrice: 1_000_000 });

    expect(await gallery.query(api.buyRequests.getActive, { requestId })).toMatchObject({ id: requestId, status: 'active' });

    await t.run(async (ctx) => ctx.db.patch(requestId, {
      createdAt: Date.now() - 8 * 24 * 60 * 60 * 1000,
      expiresAt: Date.now() - 1,
    }));
    await t.mutation(internal.buyRequests.expireDue, {});

    expect(await gallery.query(api.buyRequests.getActive, { requestId })).toBeNull();
    expect((await t.run((ctx) => ctx.db.get(requestId)))?.status).toBe('closed');
  });
});
