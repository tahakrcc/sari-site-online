/// <reference types="vite/client" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { convexTest } from 'convex-test';

import schema from './schema';
import { api, internal } from './_generated/api';
import { modules } from './test.setup';
import { dailyDuelQueryTime, dailyDuelSchedule, dailyDuelWindow } from '../shared/dailyDuels';

afterEach(() => vi.useRealTimers());

async function player(t: ReturnType<typeof convexTest>, name: string, level = 10) {
  const userId = await t.run((ctx) => ctx.db.insert('users', { email: `${name}@example.com` }));
  const playerId = await t.run((ctx) => ctx.db.insert('players', {
    userId, role: 'player' as const, displayName: name, username: name, avatarInitials: name.slice(0, 2),
    city: 'İstanbul', balance: 1_000_000, xp: level >= 10 ? 2_700 : 0, level, levelTitle: 'Oyuncu', reputationRating: 5,
    reputationReviewCount: 0, purchaseCount: 0, saleCount: 0, successfulSaleCount: 0,
    totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
    profileFrame: 'standard', unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: Date.now(),
  }));
  return { playerId, client: t.withIdentity({ subject: userId }) };
}

const car = (id: string) => ({ gameId: id, brand: 'Aurin', model: 'A4', trim: 'S-line', year: 2026, mileage: 1_000, marketValue: 3_000_000, category: 'automobile' });

async function ownedCar(t: ReturnType<typeof convexTest>, playerId: string, id: string, value: number, brand = 'Aurin') {
  await t.run((ctx) => ctx.db.insert('vehicles', {
    gameId: id, brand, model: 'A4', trim: 'S-line', year: 2026, mileage: 1_000,
    color: '#ffffff', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik',
    marketValue: value, lastSalePrice: value, rarity: 'common', category: 'automobile',
    ownerType: 'player', ownerId: playerId, ownerName: playerId, ownershipHistory: [], createdAt: Date.now(),
  }));
}

describe('günlük araç düellosu', () => {
  it('geri sayım her saniye değişse de sorgu yalnızca aşama değişince yenilenir', () => {
    const at = (time: string) => new Date(time).getTime();
    expect(dailyDuelQueryTime(at('2026-10-07T19:05:01Z'))).toBe(dailyDuelQueryTime(at('2026-10-07T20:59:59Z')));
    expect(dailyDuelQueryTime(at('2026-10-07T21:00:00Z'))).not.toBe(dailyDuelQueryTime(at('2026-10-07T20:59:59Z')));
    expect(dailyDuelQueryTime(at('2026-10-07T21:05:00Z'))).not.toBe(dailyDuelQueryTime(at('2026-10-07T21:04:59Z')));
    expect(dailyDuelQueryTime(at('2026-10-07T21:05:01Z'))).toBe(dailyDuelQueryTime(at('2026-10-08T18:59:59Z')));
    expect(dailyDuelQueryTime(at('2026-10-08T19:00:00Z'))).not.toBe(dailyDuelQueryTime(at('2026-10-08T18:59:59Z')));
  });

  it('24 saatlik saniye adımlarında yalnızca dört aşama sınırı sorgu anahtarını değiştirir', () => {
    const start = Date.parse('2026-10-07T19:05:00Z');
    let previous = dailyDuelQueryTime(start);
    const transitions: string[] = [];
    for (let elapsed = 1_000; elapsed <= 86_400_000; elapsed += 1_000) {
      const now = start + elapsed;
      const queryTime = dailyDuelQueryTime(now);
      if (queryTime !== previous) transitions.push(new Date(now).toISOString());
      const actual = dailyDuelSchedule(now);
      const queried = dailyDuelSchedule(queryTime);
      if (actual.dayKey !== queried.dayKey || actual.phase !== queried.phase) {
        throw new Error(`Sorgu aşaması farklı: ${new Date(now).toISOString()}`);
      }
      previous = queryTime;
    }
    expect(transitions).toEqual([
      '2026-10-07T21:00:00.000Z',
      '2026-10-07T21:05:00.000Z',
      '2026-10-08T19:00:00.000Z',
      '2026-10-08T19:05:00.000Z',
    ]);
  });

  it('otomatik seçilen araçları 00.05te eşleştirip bildirim oluşturur', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-07T19:10:00Z'));
    const t = convexTest(schema, modules);
    const first = await player(t, 'pair-a');
    const second = await player(t, 'pair-b');
    await ownedCar(t, first.playerId, 'cheap', 1_000_000);
    await ownedCar(t, first.playerId, 'expensive', 3_000_000);
    await ownedCar(t, second.playerId, 'opponent', 3_200_000, 'BMV');
    await first.client.mutation(api.dailyDuels.setVehicle, { vehicleGameId: 'cheap' });
    await second.client.mutation(api.dailyDuels.setVehicle, { vehicleGameId: 'opponent' });
    expect((await first.client.query(api.dailyDuels.dashboard, { now: Date.now() })).ownMatch).toBeUndefined();

    vi.setSystemTime(new Date('2026-10-07T21:05:00Z'));
    await expect(t.mutation(internal.dailyDuels.matchDailyEntries, {})).resolves.toMatchObject({ matched: expect.any(Number) });
    const board = await first.client.query(api.dailyDuels.dashboard, { now: Date.now() });
    expect(board.ownMatch).toBeDefined();
    expect(['cheap', 'expensive']).toContain(board.selectedVehicleGameId);
    expect([board.ownMatch?.vehicleA.gameId, board.ownMatch?.vehicleB.gameId]).toEqual(expect.arrayContaining([board.selectedVehicleGameId, 'opponent']));
    const notifications = await t.run((ctx) => ctx.db.query('notifications').collect());
    expect(notifications.filter((item) => item.type === 'daily_duel_matched')).toHaveLength(2);
  });

  it('aynı marka araçları eşleştirmez ve farklı marka rakibi seçer', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-07T19:10:00Z'));
    const t = convexTest(schema, modules);
    const first = await player(t, 'brand-a');
    const sameBrand = await player(t, 'brand-b');
    const differentBrand = await player(t, 'brand-c');
    await ownedCar(t, first.playerId, 'aurin-one', 3_000_000, 'Aurin');
    await ownedCar(t, sameBrand.playerId, 'aurin-two', 3_050_000, ' aurin ');
    await ownedCar(t, differentBrand.playerId, 'bmv-one', 3_200_000, 'BMV');
    await first.client.mutation(api.dailyDuels.setVehicle, { vehicleGameId: 'aurin-one' });
    await sameBrand.client.mutation(api.dailyDuels.setVehicle, { vehicleGameId: 'aurin-two' });
    await differentBrand.client.mutation(api.dailyDuels.setVehicle, { vehicleGameId: 'bmv-one' });

    vi.setSystemTime(new Date('2026-10-07T21:05:00Z'));
    await t.mutation(internal.dailyDuels.matchDailyEntries, {});
    const board = await first.client.query(api.dailyDuels.dashboard, { now: Date.now() });
    expect(board.ownMatch).toBeDefined();
    expect(board.ownMatch?.vehicleA.brand.trim().toLocaleLowerCase('tr-TR'))
      .not.toBe(board.ownMatch?.vehicleB.brand.trim().toLocaleLowerCase('tr-TR'));
    expect([board.ownMatch?.vehicleA.gameId, board.ownMatch?.vehicleB.gameId])
      .toEqual(expect.arrayContaining(['aurin-one', 'bmv-one']));
  });

  it('manuel saat sınırı olmadan katılır ve eski istemci tercihini yok sayar', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-07T18:59:00Z'));
    const t = convexTest(schema, modules);
    const owner = await player(t, 'selection-window');
    await ownedCar(t, owner.playerId, 'window-car', 2_000_000);
    await expect(owner.client.mutation(api.dailyDuels.ensureDailyEntry, {})).resolves.toMatchObject({ eligible: true, status: 'waiting' });
    vi.setSystemTime(new Date('2026-10-07T19:05:00Z'));
    await expect(owner.client.mutation(api.dailyDuels.setVehicle, { vehicleGameId: 'window-car' })).resolves.toBeNull();
    const schedule = dailyDuelSchedule(Date.now());
    expect(schedule).toMatchObject({ dayKey: '2026-10-08', phase: 'selection' });
    expect(dailyDuelSchedule(new Date('2026-10-07T21:00:00Z').getTime())).toMatchObject({ dayKey: '2026-10-08', phase: 'locked' });
    expect(dailyDuelSchedule(new Date('2026-10-07T21:05:00Z').getTime())).toMatchObject({ dayKey: '2026-10-08', phase: 'voting' });
  });

  it('açık kalan ekranda istemcinin verdiği saate göre günü ve aşamayı yeniler', async () => {
    const t = convexTest(schema, modules);
    const owner = await player(t, 'clock-refresh');
    const selectionTime = new Date('2026-10-07T19:10:00Z').getTime();
    const votingTime = new Date('2026-10-07T21:05:00Z').getTime();

    await expect(owner.client.query(api.dailyDuels.dashboard, { now: selectionTime }))
      .resolves.toMatchObject({ dayKey: '2026-10-08', phase: 'selection' });
    await expect(owner.client.query(api.dailyDuels.dashboard, { now: votingTime }))
      .resolves.toMatchObject({ dayKey: '2026-10-08', phase: 'voting' });
    await expect(owner.client.query(api.dailyDuels.shortcut, { now: votingTime }))
      .resolves.toMatchObject({ paidVotesRemaining: 5, hasMatch: false, hasVoteableMatch: false });
  });

  it('yalnızca gerçekten oy verilebilen eşleşme varsa kısayol bildirimi verir', async () => {
    const t = convexTest(schema, modules);
    const voter = await player(t, 'shortcut-voter');
    const first = await player(t, 'shortcut-first');
    const second = await player(t, 'shortcut-second');
    const now = new Date('2026-10-07T21:05:00Z').getTime();
    const dayKey = dailyDuelSchedule(now).dayKey;
    const matchId = await t.run(ctx => ctx.db.insert('dailyDuelMatches', {
      dayKey, pairKey: `${first.playerId}:${second.playerId}`,
      playerAId: first.playerId, playerBId: second.playerId,
      vehicleA: car('shortcut-a'), vehicleB: car('shortcut-b'),
      voteCountA: 0, voteCountB: 0, status: 'open', closesAt: now + 60_000, createdAt: now,
    }));
    await expect(voter.client.query(api.dailyDuels.shortcut, { now }))
      .resolves.toMatchObject({ hasVoteableMatch: true });
    await t.run(ctx => ctx.db.insert('dailyDuelVotes', {
      dayKey, matchId, voterId: voter.playerId, choice: 'a', rewarded: true, createdAt: now,
    }));
    await expect(voter.client.query(api.dailyDuels.shortcut, { now }))
      .resolves.toMatchObject({ hasVoteableMatch: false });
  });

  it('seçimden sonra satılan aracı eski sahibi adına eşleştirmez', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-07T19:10:00Z'));
    const t = convexTest(schema, modules);
    const first = await player(t, 'sold-a');
    const second = await player(t, 'sold-b');
    await ownedCar(t, first.playerId, 'sold-after-selection', 3_000_000, 'Aurin');
    await ownedCar(t, second.playerId, 'valid-opponent', 3_100_000, 'BMV');
    await first.client.mutation(api.dailyDuels.setVehicle, { vehicleGameId: 'sold-after-selection' });
    await second.client.mutation(api.dailyDuels.setVehicle, { vehicleGameId: 'valid-opponent' });
    await t.run(async (ctx) => {
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', 'sold-after-selection')).unique();
      if (!vehicle) throw new Error('test vehicle missing');
      await ctx.db.patch(vehicle._id, { ownerId: second.playerId, ownerName: 'sold-b' });
    });

    vi.setSystemTime(new Date('2026-10-07T21:05:00Z'));
    await expect(t.mutation(internal.dailyDuels.matchDailyEntries, {}))
      .resolves.toMatchObject({ matched: 0 });
    // Each continuation processes one entry and at most one candidate page.
    await t.mutation(internal.dailyDuels.matchDailyEntries, {});
    const entries = await t.run((ctx) => ctx.db.query('dailyDuelEntries').collect());
    expect(entries.every((entry) => entry.status === 'bye')).toBe(true);
    expect(await t.run((ctx) => ctx.db.query('dailyDuelMatches').collect())).toHaveLength(0);
  });

  it('ilk beş oyu ödüllendirir, sonraki oyları ödülsüz olarak saymaya devam eder', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-07T10:00:00Z'));
    const t = convexTest(schema, modules);
    const voter = await player(t, 'voter');
    const ownerA = await player(t, 'owner-a');
    const ownerB = await player(t, 'owner-b');
    const { dayKey, closesAt } = dailyDuelWindow(Date.now());
    const matchIds = await t.run(async (ctx) => {
      const ids = [];
      for (let index = 0; index < 6; index += 1) ids.push(await ctx.db.insert('dailyDuelMatches', {
        dayKey, pairKey: `${ownerA.playerId}:${ownerB.playerId}:${index}`, playerAId: ownerA.playerId, playerBId: ownerB.playerId,
        vehicleA: car(`a-${index}`), vehicleB: car(`b-${index}`), voteCountA: 0, voteCountB: 0,
        status: 'open', closesAt, createdAt: Date.now(),
      }));
      return ids;
    });
    const stableArgs = { now: dailyDuelQueryTime(Date.now()) };
    const beforeVoting = await voter.client.query(api.dailyDuels.dashboard, stableArgs);
    expect(beforeVoting.feed.every((match) => match.voteCountA === 0 && match.voteCountB === 0)).toBe(true);
    const results = [];
    for (const matchId of matchIds) results.push(await voter.client.mutation(api.dailyDuels.vote, { matchId, displayedChoice: 'a' }));
    await expect(voter.client.mutation(api.dailyDuels.vote, { matchId: matchIds[0], displayedChoice: 'b' })).rejects.toThrow('daha önce');
    expect(results.map((result) => result.rewarded)).toEqual([true, true, true, true, true, false]);
    expect(results[results.length - 1]?.paidVotesRemaining).toBe(0);
    const updated = await t.run((ctx) => ctx.db.get(voter.playerId));
    expect(updated).toMatchObject({ balance: 1_010_000, xp: 2_715 });
    const progress = await t.run((ctx) => ctx.db.query('dailyDuelVoteProgress').withIndex('by_day_player', (q) => q.eq('dayKey', dayKey).eq('playerId', voter.playerId)).unique());
    expect(progress).toMatchObject({ rewardedVoteCount: 5, totalVoteCount: 6 });
    vi.setSystemTime(Date.now() + 60_000);
    expect({ now: dailyDuelQueryTime(Date.now()) }).toEqual(stableArgs);
    const board = await voter.client.query(api.dailyDuels.dashboard, stableArgs);
    expect(board).toMatchObject({ paidVotesUsed: 5, paidVotesRemaining: 0, totalVotesToday: 6 });
    expect(board.feed).toHaveLength(6);
    expect(board.feed.every((match) => match.myChoice === 'a')).toBe(true);
    expect(board.feed.every((match) => (match.voteCountA ?? 0) + (match.voteCountB ?? 0) === 1)).toBe(true);
  });

  it('yöneticiye para vermeden üstteki beş oy hakkını ilerletir', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-07T10:00:00Z'));
    const t = convexTest(schema, modules);
    const voter = await player(t, 'admin-voter');
    const ownerA = await player(t, 'admin-owner-a');
    const ownerB = await player(t, 'admin-owner-b');
    await t.run((ctx) => ctx.db.patch(voter.playerId, { role: 'admin' }));
    const { dayKey, closesAt } = dailyDuelWindow(Date.now());
    const matchId = await t.run((ctx) => ctx.db.insert('dailyDuelMatches', {
      dayKey, pairKey: `${ownerA.playerId}:${ownerB.playerId}:admin`, playerAId: ownerA.playerId, playerBId: ownerB.playerId,
      vehicleA: car('admin-a'), vehicleB: { ...car('admin-b'), brand: 'BMV' }, voteCountA: 0, voteCountB: 0,
      status: 'open', closesAt, createdAt: Date.now(),
    }));

    await expect(voter.client.mutation(api.dailyDuels.vote, { matchId, displayedChoice: 'a' }))
      .resolves.toMatchObject({ rewarded: false, rewardStatus: 'admin', paidVotesRemaining: 4 });
    const board = await voter.client.query(api.dailyDuels.dashboard, { now: Date.now() });
    expect(board).toMatchObject({ paidVotesUsed: 1, paidVotesRemaining: 4, totalVotesToday: 1 });
    const updated = await t.run((ctx) => ctx.db.get(voter.playerId));
    expect(updated).toMatchObject({ balance: 1_000_000, xp: 2_700 });
  });

  it('sonucu tek kez öder ve üç oyun altındaki eşleşmede katılım ödülü verir', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-07T20:00:00Z'));
    const t = convexTest(schema, modules);
    const ownerA = await player(t, 'final-a');
    const ownerB = await player(t, 'final-b');
    const matchId = await t.run((ctx) => ctx.db.insert('dailyDuelMatches', {
      dayKey: '2026-10-07', pairKey: `${ownerA.playerId}:${ownerB.playerId}`, playerAId: ownerA.playerId, playerBId: ownerB.playerId,
      vehicleA: car('final-a'), vehicleB: car('final-b'), voteCountA: 1, voteCountB: 1,
      status: 'open', closesAt: Date.now() - 1, createdAt: Date.now() - 10_000,
    }));
    await expect(t.mutation(internal.dailyDuels.finalizeMatch, { matchId })).resolves.toBe(true);
    await expect(t.mutation(internal.dailyDuels.finalizeMatch, { matchId })).resolves.toBe(false);
    const [a, b] = await t.run(async (ctx) => Promise.all([ctx.db.get(ownerA.playerId), ctx.db.get(ownerB.playerId)]));
    expect(a).toMatchObject({ balance: 1_005_000, xp: 2_710 });
    expect(b).toMatchObject({ balance: 1_005_000, xp: 2_710 });
    const notices = await t.run((ctx) => ctx.db.query('notifications').withIndex('by_player', q => q.eq('playerId', ownerA.playerId)).take(10));
    expect(notices[0]?.message).toContain('+5.000 ₺ ve +10 XP');
  });

  it('cron fallback waits for the per-match scheduled settlement before claiming stale matches', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-07T20:00:00Z'));
    const t = convexTest(schema, modules);
    const ownerA = await player(t, 'fallback-a');
    const ownerB = await player(t, 'fallback-b');
    const matchId = await t.run((ctx) => ctx.db.insert('dailyDuelMatches', {
      dayKey: '2026-10-07', pairKey: `${ownerA.playerId}:${ownerB.playerId}`,
      playerAId: ownerA.playerId, playerBId: ownerB.playerId,
      vehicleA: car('fallback-a'), vehicleB: car('fallback-b'),
      voteCountA: 1, voteCountB: 1, status: 'open',
      closesAt: Date.now() - 1_000, createdAt: Date.now() - 10_000,
    }));
    expect(await t.mutation(internal.dailyDuels.finalizeDue, {})).toEqual({ processed: 0 });
    expect(await t.run((ctx) => ctx.db.get(matchId))).toMatchObject({ status: 'open' });
    vi.advanceTimersByTime(60_000);
    expect(await t.mutation(internal.dailyDuels.finalizeDue, {})).toEqual({ processed: 1 });
    expect(await t.run((ctx) => ctx.db.get(matchId))).toMatchObject({ status: 'finalized' });
  });
});
