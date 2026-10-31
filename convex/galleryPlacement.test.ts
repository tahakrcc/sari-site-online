import { convexTest } from 'convex-test';
import { describe, expect, it, vi } from 'vitest';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { modules } from './test.setup';
import { withHistoryTriggers } from './functions';

function playerDocument(userId: Id<'users'>) {
  return {
    userId,
    role: 'player' as const,
    displayName: 'Özet Oyuncusu',
    username: 'ownership_summary_player',
    avatarInitials: 'ÖO',
    city: 'İstanbul',
    balance: 1_000_000,
    xp: 0,
    level: 1,
    levelTitle: 'Yeni',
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
    profileFrame: 'standard',
    unlockedProfileFrames: ['standard'],
    showcaseVehicleIds: [],
    createdAt: 1_700_000_000_000,
  };
}

function vehicleDocument(gameId: string, playerId: Id<'players'>, archived = false) {
  return {
    gameId,
    brand: 'Aurin',
    model: 'Scale',
    trim: 'Base',
    year: 2025,
    mileage: 0,
    color: 'black',
    colorName: 'Siyah',
    fuel: 'Benzin',
    transmission: 'Otomatik',
    marketValue: 1_000_000,
    lastSalePrice: 1_000_000,
    rarity: 'standard',
    ownerType: 'player' as const,
    ownerId: playerId,
    ownerName: 'Özet Oyuncusu',
    deletionArchiveState: archived ? 'grace' as const : undefined,
    ownershipHistory: [],
    createdAt: 1_700_000_000_000,
  };
}


async function setup() {
  const t = convexTest(schema, modules);
  const state = await t.run(async ctx => {
    const user = await ctx.db.insert('users', {});
    const owner = await ctx.db.insert('players', { ...playerDocument(user), gallery: {
      id: 'g', name: 'Test', slug: 'test', description: '', theme: 'official', foundedAt: 1,
      ownedCustomizationIds: ['annex'], equippedCustomizationIds: [], garageOwned: true,
    } });
    const otherUser = await ctx.db.insert('users', {});
    const other = await ctx.db.insert('players', { ...playerDocument(otherUser), username: 'other' });
    const cars = [];
    for (let i = 0; i < 5; i++) cars.push(await ctx.db.insert('vehicles', vehicleDocument(`CAR-${i}`, owner)));
    return { user, owner, other, cars };
  });
  return { t, ...state, client: t.withIdentity({ subject: state.user }) };
}

describe('persisted gallery placement', () => {
  it('moves between garage and showcase idempotently, replacing only the selection', async () => {
    const { t, owner, cars, client } = await setup();
    await client.mutation(api.players.toggleShowcase, { vehicleGameId: 'CAR-0', selected: true });
    await client.mutation(api.players.placeGalleryVehicle, { vehicleGameId: 'CAR-0', destination: 'garage' });
    await client.mutation(api.players.placeGalleryVehicle, { vehicleGameId: 'CAR-0', destination: 'garage' });
    expect(await client.query(api.players.galleryPlacement, {})).toEqual({ showcaseVehicleIds: [], garageVehicleId: 'CAR-0' });
    await client.mutation(api.players.placeGalleryVehicle, { vehicleGameId: 'CAR-1', destination: 'garage' });
    expect((await t.run(ctx => ctx.db.get(cars[0])))!.ownerId).toBe(owner);
    await client.mutation(api.players.toggleShowcase, { vehicleGameId: 'CAR-1', selected: true });
    expect(await client.query(api.players.galleryPlacement, {})).toEqual({ showcaseVehicleIds: ['CAR-1'], garageVehicleId: null });
    await client.mutation(api.players.placeGalleryVehicle, { vehicleGameId: 'CAR-1', destination: 'none' });
    expect((await t.run(ctx => ctx.db.get(cars[1])))!.ownerId).toBe(owner);
  });
  it('does not lose a garage selection when the showcase is full', async () => {
    const { client } = await setup();
    for (let i = 0; i < 3; i++) await client.mutation(api.players.placeGalleryVehicle, { vehicleGameId: `CAR-${i}`, destination: 'showcase' });
    await client.mutation(api.players.placeGalleryVehicle, { vehicleGameId: 'CAR-3', destination: 'garage' });
    await expect(client.mutation(api.players.placeGalleryVehicle, { vehicleGameId: 'CAR-3', destination: 'showcase' })).rejects.toThrow('en fazla 3');
    expect((await client.query(api.players.galleryPlacement, {})).garageVehicleId).toBe('CAR-3');
  });
  it('rejects foreign, archived and missing vehicles, locked garages and anonymous callers', async () => {
    const { t, owner, other, cars, client } = await setup();
    await t.run(async ctx => {
      await ctx.db.patch(cars[0], { ownerId: other });
      await ctx.db.patch(cars[1], { deletionArchiveState: 'grace' });
      const p = (await ctx.db.get(owner))!;
      await ctx.db.patch(owner, { gallery: { ...p.gallery!, garageOwned: false } });
    });
    for (const vehicleGameId of ['CAR-0', 'CAR-1', 'missing']) {
      await expect(client.mutation(api.players.placeGalleryVehicle, { vehicleGameId, destination: 'showcase' })).rejects.toThrow();
    }
    await expect(client.mutation(api.players.toggleShowcase, { vehicleGameId: 'CAR-1' })).rejects.toThrow();
    await expect(client.mutation(api.players.placeGalleryVehicle, { vehicleGameId: 'CAR-2', destination: 'garage' })).rejects.toThrow('satın');
    await expect(t.mutation(api.players.placeGalleryVehicle, { vehicleGameId: 'CAR-2', destination: 'showcase' })).rejects.toThrow();
  });
  it.each(['transfer', 'system', 'archive', 'delete'] as const)('cleans both placements on %s without losing purchased rights', async change => {
    const { t, owner, other, cars, client } = await setup();
    await client.mutation(api.players.placeGalleryVehicle, { vehicleGameId: 'CAR-0', destination: 'garage' });
    await client.mutation(api.players.placeGalleryVehicle, { vehicleGameId: 'CAR-1', destination: 'showcase' });
    await t.run(async ctx => {
      const db = withHistoryTriggers(ctx).db;
      for (const car of cars.slice(0, 2)) {
        if (change === 'delete') await db.delete(car);
        else await db.patch(car, change === 'transfer' ? { ownerId: other } : change === 'system' ? { ownerType: 'system' } : { deletionArchiveState: 'grace' });
      }
    });
    expect(await client.query(api.players.galleryPlacement, {})).toEqual({ showcaseVehicleIds: [], garageVehicleId: null });
    expect((await t.run(ctx => ctx.db.get(owner)))!.gallery!.garageOwned).toBe(true);
  });
  it('does not leave a selection when transfer races placement', async () => {
    const { t, other, cars, client } = await setup();
    await Promise.allSettled([
      client.mutation(api.players.placeGalleryVehicle, { vehicleGameId: 'CAR-0', destination: 'garage' }),
      t.run(ctx => withHistoryTriggers(ctx).db.patch(cars[0], { ownerId: other })),
    ]);
    expect((await t.run(ctx => ctx.db.get(cars[0])))!.ownerId).toBe(other);
    expect((await client.query(api.players.galleryPlacement, {})).garageVehicleId).toBeNull();
  });
  it('rolls placement cleanup back with a failed transfer', async () => {
    const { t, other, cars, client } = await setup();
    await client.mutation(api.players.placeGalleryVehicle, { vehicleGameId: 'CAR-0', destination: 'garage' });
    await expect(t.run(async ctx => { await withHistoryTriggers(ctx).db.patch(cars[0], { ownerId: other }); throw new Error('rollback'); })).rejects.toThrow('rollback');
    expect((await client.query(api.players.galleryPlacement, {})).garageVehicleId).toBe('CAR-0');
  });
  it('keeps parked vehicles out of daily usage even when the annex is hidden', async () => {
    const { t, cars, client } = await setup();
    await client.mutation(api.players.placeGalleryVehicle, { vehicleGameId: 'CAR-0', destination: 'garage' });
    await client.mutation(api.players.placeGalleryVehicle, { vehicleGameId: 'CAR-1', destination: 'showcase' });
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.9);
    try { await t.mutation(internal.lib.vehicleLifecycle.simulateDailyUsage, {}); } finally { random.mockRestore(); }
    const mileage = await t.run(async ctx => Promise.all(cars.map(async id => (await ctx.db.get(id))!.mileage)));
    expect(mileage.slice(0, 2)).toEqual([0, 0]);
    expect(mileage[2]).toBeGreaterThan(0);
  });
  it('photo-only updates keep placement, explicit showcase adds move out of the garage', async () => {
    const { t, owner, client } = await setup();
    await client.mutation(api.players.placeGalleryVehicle, { vehicleGameId: 'CAR-0', destination: 'garage' });
    const storageId = await t.run(async ctx => {
      const id = await ctx.storage.store(new Blob(['photo'], { type: 'image/jpeg' }));
      await ctx.db.insert('listingMediaUploads', { playerId: owner, storageId: id, contentType: 'image/jpeg', size: 5, createdAt: Date.now() });
      return id;
    });
    await client.mutation(api.vehicles.setShowcasePhoto, { vehicleGameId: 'CAR-0', storageId });
    expect((await client.query(api.players.galleryPlacement, {})).garageVehicleId).toBe('CAR-0');
    await client.mutation(api.vehicles.setShowcasePhoto, { vehicleGameId: 'CAR-0', storageId, addToShowcase: true });
    expect(await client.query(api.players.galleryPlacement, {})).toEqual({ showcaseVehicleIds: ['CAR-0'], garageVehicleId: null });
  });
});
