import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import schema from './schema';
import { modules } from './test.setup';
import { api } from './_generated/api';
import { newGalleryProgression } from '../shared/galleryProgression';
import { galleryCapacities, galleryRenderCustomizations } from '../shared/galleryUpgrades';
async function setup(balance = 10_000_000) {
  const t = convexTest(schema, modules);
  const user = await t.run(ctx => ctx.db.insert('users', {}));
  const id = await t.run(ctx => ctx.db.insert('players', {
    userId: user, role: 'player', displayName: 'Test', username: 'upgrade-test', avatarInitials: 'T', city: 'Adana',
    balance, xp: 0, level: 25, levelTitle: 'Test', reputationRating: 5, reputationReviewCount: 0,
    purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
    followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'default', unlockedProfileFrames: [], showcaseVehicleIds: [], createdAt: 1,
    gallery: { id: 'g', name: 'Test', slug: 'test', description: '', theme: 'official', foundedAt: 1, ...newGalleryProgression(0) },
  }));
  return { t, id, client: t.withIdentity({ subject: user }) };
}
describe('gallery capacity upgrades', () => {
  it('charges once for repeated confirmations and keeps capacity types separate', async () => {
    const {t, id, client} = await setup();
    const args = { kind: 'inventory' as const, expectedLevel: 0 };
    expect(await client.mutation(api.galleryUpgrades.purchase, args)).toBe(true);
    expect(await client.mutation(api.galleryUpgrades.purchase, args)).toBe(false);
    const p = await t.run(ctx => ctx.db.get(id));
    expect(p!.balance).toBe(9_750_000);
    expect(galleryCapacities(p!)).toEqual({ inventory: 16, listings: 12, consignment: 15 });
    expect((await client.query(api.listings.feePreview, {}))!.galleryLimit).toBe(12);
  });
  it('enforces tier, balance, maximum and identity on the server', async () => {
    const {t, id, client} = await setup();
    await client.mutation(api.galleryUpgrades.purchase, { kind: 'listings', expectedLevel: 0 });
    await expect(client.mutation(api.galleryUpgrades.purchase, { kind: 'listings', expectedLevel: 1 })).rejects.toThrow('seviyesi 2');
    await t.run(async ctx => { const p = (await ctx.db.get(id))!; await ctx.db.patch(id, { gallery: { ...p.gallery!, earnedTierFloor: 3 } }); });
    await client.mutation(api.galleryUpgrades.purchase, { kind: 'listings', expectedLevel: 1 });
    await client.mutation(api.galleryUpgrades.purchase, { kind: 'listings', expectedLevel: 2 });
    await expect(client.mutation(api.galleryUpgrades.purchase, { kind: 'listings', expectedLevel: 3 })).rejects.toThrow('üst kademede');
    await expect(t.mutation(api.galleryUpgrades.purchase, { kind: 'inventory', expectedLevel: 0 })).rejects.toThrow();
    const poor = await setup(1);
    await expect(poor.client.mutation(api.galleryUpgrades.purchase, { kind: 'inventory', expectedLevel: 0 })).rejects.toThrow('bakiye');
    expect((await poor.t.run(ctx => ctx.db.get(poor.id)))!.balance).toBe(1);
  });
  it('preserves old extra slots and annex rights even with hidden decorations', async () => {
    const {t, id, client} = await setup();
    await t.run(async ctx => { const p = (await ctx.db.get(id))!; await ctx.db.patch(id, { gallery: { ...p.gallery!, extraInventorySlots: 7, extraConsignmentSlots: 9, ownedCustomizationIds: ['annex'], equippedCustomizationIds: [] } }); });
    await client.mutation(api.galleryUpgrades.purchase, { kind: 'consignment', expectedLevel: 0 });
    const p = (await t.run(ctx => ctx.db.get(id)))!;
    expect(galleryCapacities(p)).toEqual({ inventory: 19, listings: 24, consignment: 29 });
    expect(galleryRenderCustomizations(p.gallery!)).toContain('expansion-consignment-1');
    expect((await client.query(api.listings.feePreview, {}))!.galleryLimit).toBe(24);
  });
});


describe('gallery building purchases', () => {
  it('defaults legacy galleries and requires floors in order without granting capacity', async () => {
    const { t, id, client } = await setup();
    const before = (await t.run(ctx => ctx.db.get(id)))!;
    expect(await client.query(api.galleryUpgrades.buildingOffers, {})).toMatchObject({ floorCount: 1, garageOwned: false });
    await expect(client.mutation(api.galleryUpgrades.purchaseBuilding, { kind: 'floor-3' })).rejects.toThrow('ikinci kat');
    expect(await client.mutation(api.galleryUpgrades.purchaseBuilding, { kind: 'floor-2' })).toBe(true);
    expect(await client.mutation(api.galleryUpgrades.purchaseBuilding, { kind: 'floor-2' })).toBe(false);
    expect(await client.mutation(api.galleryUpgrades.purchaseBuilding, { kind: 'floor-3' })).toBe(true);
    expect(await client.mutation(api.galleryUpgrades.purchaseBuilding, { kind: 'floor-3' })).toBe(false);
    const after = (await t.run(ctx => ctx.db.get(id)))!;
    expect(after.gallery!.floorCount).toBe(3);
    expect(after.balance).toBe(7_750_000);
    expect(galleryCapacities(after)).toEqual(galleryCapacities(before));
    expect((await client.query(api.galleryUpgrades.buildingOffers, {}))!.items.slice(0, 2).every(item => item.owned)).toBe(true);
  });
  it('requires annex ownership, preserves hidden annex rights and charges concurrent garage requests once', async () => {
    const { t, id, client } = await setup();
    await expect(client.mutation(api.galleryUpgrades.purchaseBuilding, { kind: 'garage' })).rejects.toThrow('yan binayı');
    await t.run(async ctx => {
      const p = (await ctx.db.get(id))!;
      await ctx.db.patch(id, { gallery: { ...p.gallery!, ownedCustomizationIds: ['annex', 'flag-pair'], equippedCustomizationIds: [], extraInventorySlots: 7 } });
    });
    const before = (await t.run(ctx => ctx.db.get(id)))!;
    const results = await Promise.all([1, 2].map(() => client.mutation(api.galleryUpgrades.purchaseBuilding, { kind: 'garage' })));
    expect(results.sort()).toEqual([false, true]);
    const after = (await t.run(ctx => ctx.db.get(id)))!;
    expect(after.balance).toBe(9_750_000);
    expect(after.gallery).toEqual({ ...before.gallery, garageOwned: true });
    expect(galleryCapacities(after)).toEqual(galleryCapacities(before));
  });
  it('rejects insufficient funds for each product without partial changes', async () => {
    for (const kind of ['floor-2', 'floor-3', 'garage'] as const) {
      const { t, id, client } = await setup(1);
      await t.run(async ctx => {
        const p = (await ctx.db.get(id))!;
        await ctx.db.patch(id, { gallery: { ...p.gallery!, floorCount: 2, ownedCustomizationIds: ['annex'] } });
        if (kind === 'floor-2') await ctx.db.patch(id, { gallery: { ...p.gallery!, floorCount: 1 } });
      });
      const before = await t.run(ctx => ctx.db.get(id));
      await expect(client.mutation(api.galleryUpgrades.purchaseBuilding, { kind })).rejects.toThrow('bakiye');
      expect(await t.run(ctx => ctx.db.get(id))).toEqual(before);
    }
  });
  it('requires authentication and a gallery; invalid products cannot mutate state', async () => {
    const { t, id, client } = await setup();
    await expect(t.mutation(api.galleryUpgrades.purchaseBuilding, { kind: 'floor-2' })).rejects.toThrow();
    await expect(t.query(api.galleryUpgrades.buildingOffers, {})).rejects.toThrow();
    await expect(client.mutation(api.galleryUpgrades.purchaseBuilding, { kind: 'floor-4' as 'floor-2' })).rejects.toThrow();
    expect((await t.run(ctx => ctx.db.get(id)))!.balance).toBe(10_000_000);
    await t.run(ctx => ctx.db.patch(id, { gallery: undefined }));
    expect(await client.query(api.galleryUpgrades.buildingOffers, {})).toBeNull();
    await expect(client.mutation(api.galleryUpgrades.purchaseBuilding, { kind: 'garage' })).rejects.toThrow('galeri kurmalısınız');
  });
});
