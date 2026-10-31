import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import { api, internal } from './_generated/api';
import schema from './schema';
import { modules } from './test.setup';

async function player(t: ReturnType<typeof convexTest>, name: string, city: string, gallery = true) {
  const userId = await t.run(ctx => ctx.db.insert('users', {}));
  const id = await t.run(ctx => ctx.db.insert('players', {
    userId, role: 'player', displayName: name, username: name, avatarInitials: 'GG', city,
    balance: 1_000_000, xp: 0, level: 25, levelTitle: 'Galeri Sahibi', reputationRating: 5,
    reputationReviewCount: 0, purchaseCount: 0, saleCount: 0, successfulSaleCount: 0,
    totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [],
    achievements: [], profileFrame: 'default', unlockedProfileFrames: ['default'],
    showcaseVehicleIds: [], createdAt: Date.now(),
    ...(gallery ? { gallery: { id: `gallery-${name}`, name, slug: name, description: '', theme: 'classic', foundedAt: Date.now(), logoText: 'GG' } } : {}),
  }));
  return { id, userId, client: t.withIdentity({ subject: userId }) };
}

describe('same-city gallery district', () => {
  it('city index skips non-gallery players and visits remain open below25', async () => {
    const t = convexTest(schema, modules);
    const visitor = await player(t, 'visitor', 'Ankara', false);
    await t.run(ctx => ctx.db.patch(visitor.id, { level: 1 }));
    await player(t, 'not-a-gallery', 'Adana', false);
    const first = await player(t, 'adana-first', 'Adana');
    await player(t, 'istanbul-other', 'İstanbul');
    const second = await player(t, 'adana-second', 'Adana');
    const firstPage = await visitor.client.query(api.players.galleriesPaged, { city: 'Adana', paginationOpts: { cursor: null, numItems: 1 } });
    expect(firstPage.page.map(g => g.ownerId)).toEqual([first.id]);
    expect(firstPage.isDone).toBe(false);
    const last = await visitor.client.query(api.players.galleriesPaged, { city: 'Adana', paginationOpts: { cursor: firstPage.continueCursor, numItems: 1 } });
    expect(last.page.map(g => g.ownerId)).toEqual([second.id]);
    expect(last.isDone).toBe(true);
    expect((await visitor.client.query(api.players.galleriesPaged, { city: 'Bursa', paginationOpts: { cursor: null, numItems: 10 } })).page).toEqual([]);
    // Old clients can omit city and still discover all eligible galleries.
    expect((await visitor.client.query(api.players.galleriesPaged, { paginationOpts: { cursor: null, numItems: 100 } })).page).toHaveLength(3);
  });

  it('city streets retain creation order when trust/followers change and hide unavailable/blocked identities', async () => {
    const t = convexTest(schema, modules);
    const viewer = await player(t, 'viewer', 'Ankara', false);
    const first = await player(t, 'first', 'Adana');
    const second = await player(t, 'second', 'Adana');
    const outgoing = await player(t, 'blocked-out', 'Adana');
    const incoming = await player(t, 'blocked-in', 'Adana');
    const deleted = await player(t, 'deleted', 'Adana');
    const pending = await player(t, 'pending', 'Adana');
    const admin = await player(t, 'admin-account', 'Adana');
    const system = await player(t, 'system-market', 'Adana');
    await t.run(async ctx => {
      await ctx.db.patch(second.id, { followerCount: 99_999, successfulSaleCount: 100, saleCount: 100 });
      await ctx.db.patch(deleted.id, { accountStatus: 'deleted' });
      await ctx.db.patch(pending.id, { deletionRequestedAt: Date.now() });
      await ctx.db.patch(admin.id, { role: 'admin' });
      await ctx.db.patch(system.id, { username: 'system-market' });
      await ctx.db.insert('playerBlocks', { blockerId: viewer.id, blockedId: outgoing.id, createdAt: Date.now() });
      await ctx.db.insert('playerBlocks', { blockerId: incoming.id, blockedId: viewer.id, createdAt: Date.now() });
    });
    const page = await viewer.client.query(api.players.galleriesPaged, { city: 'Adana', paginationOpts: { cursor: null, numItems: 100 } });
    expect(page.page.map(g => g.ownerId)).toEqual([first.id, second.id]);
    expect(page.page.every(g => g.city === 'Adana')).toBe(true);
  });
});

it('normalizes legacy cities idempotently and hides stale showcase ids from counts', async () => {
  const t = convexTest(schema, modules);
  const owner = await player(t, 'legacy-city', 'adana');
  await t.run(ctx => ctx.db.patch(owner.id, { showcaseVehicleIds: ['missing-vehicle'] }));
  const first = await t.mutation(internal.migrations.normalizePlayerCities.run, {});
  expect(first.updated).toBe(1);
  expect((await t.mutation(internal.migrations.normalizePlayerCities.run, {})).updated).toBe(0);
  const result = await owner.client.query(api.players.galleriesPaged, { city: 'ADANA', paginationOpts: { cursor: null, numItems: 30 } });
  expect(result.page).toHaveLength(1);
  expect(result.page[0]).toMatchObject({ city: 'Adana', showcaseCount: 0 });
});

it('district receives actual building floors and ownership, independent of business tier', async () => {
  const t = convexTest(schema, modules);
  const owner = await player(t, 'building-state', 'Adana');
  await t.run(async ctx => {
    const p = (await ctx.db.get(owner.id))!;
    await ctx.db.patch(owner.id, { gallery: { ...p.gallery!, floorCount: 3, garageOwned: true, ownedCustomizationIds: ['annex'], equippedCustomizationIds: ['annex'] } });
  });
  const result = await owner.client.query(api.players.galleriesPaged, { city: 'Adana', paginationOpts: { cursor: null, numItems: 30 } });
  expect(result.page[0]).toMatchObject({ floorCount: 3, garageOwned: true, ownedCustomizationIds: ['annex'], equippedCustomizationIds: ['annex'] });
});
