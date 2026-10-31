/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import { api } from './_generated/api';
import schema from './schema';
import { modules } from './test.setup';
import { BP_ACTIVITY_XP } from '../shared/battlePass';
import { istanbulDayKey, recordBattlePassActivity } from './lib/battlePass';

describe('Battle Pass', () => {
  it('günlük XP ve seviye ödülünü bir kez verir; envanter sandığı jeton harcamadan açılır', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const { userId, playerId } = await t.run(async ctx => {
      const userId = await ctx.db.insert('users', { email: 'bp-player@example.com' });
      const playerId = await ctx.db.insert('players', {
        userId, role: 'player', displayName: 'BP Oyuncusu', username: 'bp_player', avatarInitials: 'BP', city: 'Adana',
        balance: 0, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 0, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard',
        unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: now,
      });
      await ctx.db.insert('tkWallets', { playerId, balance: 0, seals: 0, updatedAt: now });
      const photo = await ctx.storage.store(new Blob(['photo'], { type: 'image/png' }));
      const model = await ctx.storage.store(new Blob(['model'], { type: 'model/gltf-binary' }));
      const catalogId = await ctx.db.insert('vehicleCatalog', { brand: 'Fiot', model: 'Pando', model3d: 'fiot-pando',
        category: 'automobile', bodyType: 'Hatchback', defaultFuel: 'Benzin', defaultTransmission: 'Manuel',
        baseMarketValue: 400_000, photos: [photo], createdAt: now });
      await ctx.db.insert('vehicleModels', { slug: 'fiot-pando', storageId: model, updatedAt: now });
      const seasonId = await ctx.db.insert('battlePassSeasons', { key: 'bp-season-one', title: 'İlk Sezon', status: 'active',
        startsAt: now - 1000, endsAt: now + 86_400_000, updatedAt: now, updatedBy: playerId });
      await ctx.db.insert('battlePassSeasonChests', { seasonId, tier: 'city', configVersion: 1,
        entries: [{ catalogId, weight: 10_000,
          template: { minYear: 2024, maxYear: 2024, minMileage: 15_000, maxMileage: 15_000,
            minCondition: 80, maxCondition: 80 },
          snapshot: { brand: 'Fiot', model: 'Pando', category: 'automobile', bodyType: 'Hatchback',
            defaultFuel: 'Benzin', defaultTransmission: 'Manuel', model3d: 'fiot-pando',
            photoStorageId: photo, baseMarketValue: 400_000 } }] });
      await ctx.db.insert('battlePassProgress', { playerId, seasonId, xp: 1500, updatedAt: now });
      return { userId, playerId };
    });
    const player = t.withIdentity({ subject: userId });
    expect(await player.mutation(api.battlePass.checkIn, {})).toBe(true);
    expect(await player.mutation(api.battlePass.checkIn, {})).toBe(false);
    expect((await player.query(api.battlePass.status, {}))?.checkedInToday).toBe(true);
    expect((await player.query(api.battlePass.status, {}))?.quizCompletedToday).toBe(false);
    expect((await player.query(api.battlePass.status, {}))?.xp).toBe(1500 + BP_ACTIVITY_XP.dailyCheckIn);
    expect(await player.mutation(api.battlePass.claim, { level: 1 })).toBe(true);
    expect(await player.mutation(api.battlePass.claim, { level: 3 })).toBe(true);
    expect(await player.mutation(api.battlePass.claim, { level: 8 })).toBe(true);
    expect(await player.mutation(api.battlePass.claim, { level: 8 })).toBe(false);
    const filled = await t.run(async ctx => {
      const pool = (await ctx.db.query('battlePassSeasonChests').first())!;
      const entry = pool.entries[0];
      const ids = [];
      for (let index = 0; index < 3; index++) ids.push(await ctx.db.insert('battlePassChestInventory', {
        playerId, seasonId: pool.seasonId, level: 20 + index, tier: 'city', configVersion: pool.configVersion,
        catalogId: entry.catalogId, weight: entry.weight, template: entry.template, snapshot: entry.snapshot,
        grantedAt: now,
      }));
      return ids;
    });
    await expect(player.mutation(api.battlePass.claim, { level: 15 })).rejects.toThrow('Sandık envanteriniz dolu');
    await expect(player.mutation(api.battlePass.claimAll, {})).rejects.toThrow('Sandık envanteriniz dolu');
    await t.run(async ctx => {
      expect(await ctx.db.query('battlePassClaims').collect()).toHaveLength(3);
      for (const id of filled) await ctx.db.delete(id);
    });
    expect(await player.mutation(api.battlePass.claim, { level: 15 })).toBe(true);
    expect(await player.mutation(api.battlePass.claim, { level: 15 })).toBe(false);
    const inventory = await player.query(api.battlePass.chestInventory, {});
    expect(inventory).toHaveLength(1);
    const args = { tier: 'city' as const, inventoryId: inventory[0].id,
      requestId: 'bp-gift-open-0001', expectedVersion: 1, expectedPrice: 0 };
    const first = await player.mutation(api.tkChests.open, args);
    const retry = await player.mutation(api.tkChests.open, args);
    expect(first.vehicleGameId).toBe(retry.vehicleGameId);
    expect(first.delivered).toBe(false);
    await t.run(async ctx => {
      expect(await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', first.vehicleGameId)).unique()).toBeNull();
    });
    expect(await player.query(api.tkChests.pending, {})).toMatchObject({ requestId: args.requestId, inventoryId: inventory[0].id });
    expect(await player.mutation(api.tkChests.complete, { requestId: args.requestId })).toMatchObject({ delivered: true });
    expect(await player.query(api.tkChests.pending, {})).toBeNull();
    expect(first).toMatchObject({ brand: 'Fiot', model: 'Pando', balance: 5, price: 0 });
    expect(await player.query(api.battlePass.chestInventory, {})).toHaveLength(0);
    await expect(player.mutation(api.tkChests.open, { ...args, inventoryId: undefined }))
      .rejects.toThrow('envanter ödülüne ait');
    const otherGiftId = await t.run(async ctx => {
      const original = (await ctx.db.get('battlePassChestInventory', inventory[0].id))!;
      return ctx.db.insert('battlePassChestInventory', { playerId, seasonId: original.seasonId,
        level: 30, tier: original.tier, configVersion: original.configVersion,
        catalogId: original.catalogId, weight: original.weight, template: original.template,
        snapshot: original.snapshot, grantedAt: now });
    });
    await expect(player.mutation(api.tkChests.open, { ...args, inventoryId: otherGiftId }))
      .rejects.toThrow('farklı bir ödüle ait');
    expect(await player.query(api.battlePass.chestInventory, {})).toHaveLength(1);
    await t.run(async ctx => {
      expect((await ctx.db.query('tkWallets').first())?.balance).toBe(5);
      expect(await ctx.db.query('tkLedger').collect()).toHaveLength(1);
      expect(await ctx.db.query('tkChestOpens').collect()).toHaveLength(1);
      expect(await ctx.db.query('battlePassClaims').collect()).toHaveLength(4);
      expect(await ctx.db.query('battlePassXpEvents').collect()).toHaveLength(1);
      expect((await ctx.db.get(playerId))?.balance).toBe(30_000);
      expect(await ctx.db.query('promotionEntitlements').collect()).toHaveLength(1);
    });
    expect(await player.mutation(api.battlePass.claimAll, {})).toBe(11);
    expect(await player.mutation(api.battlePass.claimAll, {})).toBe(0);
    await t.run(async ctx => {
      expect((await ctx.db.get(playerId))?.balance).toBe(270_000);
      expect((await ctx.db.query('tkWallets').first())?.balance).toBe(20);
      expect(await ctx.db.query('battlePassClaims').collect()).toHaveLength(15);
      expect(await ctx.db.query('battlePassChestInventory').collect()).toHaveLength(2);
    });
    expect(await t.run(ctx => recordBattlePassActivity(ctx, playerId, 'weekly_mission', 'test-week:mission', BP_ACTIVITY_XP.weeklyMission, now))).toBe(true);
    expect(await t.run(ctx => recordBattlePassActivity(ctx, playerId, 'weekly_mission', 'test-week:mission', BP_ACTIVITY_XP.weeklyMission, now))).toBe(false);
    expect((await player.query(api.battlePass.status, {}))?.xp).toBe(1500 + BP_ACTIVITY_XP.dailyCheckIn + BP_ACTIVITY_XP.weeklyMission);
    await t.run(async ctx => { expect(await ctx.db.query('battlePassXpEvents').collect()).toHaveLength(2); });

    await t.run(async ctx => {
      for (const chest of await ctx.db.query('battlePassChestInventory').collect()) await ctx.db.delete(chest._id);
      const cityPool = (await ctx.db.query('battlePassSeasonChests').first())!;
      await ctx.db.insert('battlePassSeasonChests', {
        seasonId: cityPool.seasonId, tier: 'garage', configVersion: cityPool.configVersion, entries: cityPool.entries,
      });
      const progress = (await ctx.db.query('battlePassProgress').first())!;
      await ctx.db.patch(progress._id, { xp: 4000, updatedAt: now });
    });
    expect((await player.query(api.battlePass.status, {}))?.level).toBe(40);
    expect(await player.mutation(api.battlePass.claimAll, {})).toBe(25);
    expect(await player.mutation(api.battlePass.claimAll, {})).toBe(0);
    await t.run(async ctx => {
      expect(await ctx.db.query('battlePassClaims').collect()).toHaveLength(40);
      const chests = await ctx.db.query('battlePassChestInventory').collect();
      expect(chests.map(chest => chest.level)).toEqual([30, 40]);
      expect((await ctx.db.query('tkWallets').first())?.balance).toBe(55);
    });
    expect((await player.query(api.battlePass.status, {}))?.claimedLevels).toHaveLength(40);
    const dayKey = istanbulDayKey(Date.now());
    expect(await t.run(ctx => recordBattlePassActivity(ctx, playerId, 'quiz', dayKey, BP_ACTIVITY_XP.dailyQuiz))).toBe(true);
    expect(await t.run(ctx => recordBattlePassActivity(ctx, playerId, 'duel', dayKey, BP_ACTIVITY_XP.dailyDuel))).toBe(true);
    expect(await player.query(api.battlePass.status, {})).toMatchObject({ quizCompletedToday: true, duelVotedToday: true });
  });
});
