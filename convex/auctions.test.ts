/// <reference types="vite/client" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { convexTest } from 'convex-test';
import schema from './schema';
import { auctionPeople } from './lib/auctionPeople';
import { api, internal } from './_generated/api';
import { modules } from './test.setup';
import type { Id } from './_generated/dataModel';

afterEach(() => vi.useRealTimers());
async function setup() {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-04T10:00:00Z'));
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const profiles = [];
    for (const name of ['admin', 'a', 'b']) {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', {
        userId, username: name, displayName: name, role: name === 'admin' ? 'admin' : 'player',
        avatarInitials: name.toUpperCase(), avatarStyle: 'driver', unlockedAvatarStyles: ['driver'], city: 'İstanbul',
        balance: 2_000_000, xp: 0, level: 1, levelTitle: 'Yeni', reputationRating: 5, reputationReviewCount: 0,
        purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
        followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'standard', unlockedProfileFrames: ['standard'],
        showcaseVehicleIds: [], createdAt: Date.now(),
      });
      const sessionId = await ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 86_400_000 });
      if (name === 'admin') await ctx.db.insert('adminWebSessions', { playerId, authSessionId: sessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 86_400_000 });
      profiles.push({ userId, playerId, sessionId });
    }
    const modelId = await ctx.db.insert('vehicleCatalog', { brand: 'Aurin', model: 'A4', model3d: 'aurin-a4', category: 'automobile', bodyType: 'Sedan', defaultFuel: 'Benzin', defaultTransmission: 'Otomatik', baseMarketValue: 1_000_000, createdAt: Date.now() });
    return { profiles, modelId };
  });
  return { t, ids, admin: t.withIdentity({ subject: `${ids.profiles[0].userId}|${ids.profiles[0].sessionId}` }),
    a: t.withIdentity({ subject: ids.profiles[1].userId }), b: t.withIdentity({ subject: ids.profiles[2].userId }) };
}
const draft = (modelId: Awaited<ReturnType<typeof setup>>['ids']['modelId'], startsAt = Date.now()) => ({ modelId, startsAt, durationMinutes: 3, openingPrice: 500_000, minimumIncrement: 10_000 });
async function openBidding(t: Awaited<ReturnType<typeof setup>>['t'], auctionId: Id<'auctions'>) {
  const row = (await t.run(ctx => ctx.db.get(auctionId)))!;
  vi.setSystemTime(row.startsAt);
  await t.mutation(internal.auctions.processOne, { auctionId });
}

describe('açık artırma', () => {
  it('requires five-minute lobby, rule acceptance and membership, then shows recent bidders and notifies entrants', async () => {
    const { t, ids, admin, a, b } = await setup();
    await t.run(async ctx => {
      await ctx.db.patch(ids.profiles[1].playerId, { displayName: 'Taha Karaca' });
      await ctx.db.patch(ids.profiles[2].playerId, { displayName: 'Berk Can' });
    });
    const auctionId = await admin.mutation(api.auctions.adminCreate, draft(ids.modelId));
    const created = (await t.run(ctx => ctx.db.get(auctionId)))!;
    expect(created.startsAt - created.lobbyOpensAt!).toBe(5 * 60_000);
    expect(created.status).toBe('scheduled');
    await expect(a.mutation(api.auctions.join, { auctionId, rulesAccepted: false })).rejects.toThrow('kuralları');
    await a.mutation(api.auctions.join, { auctionId, rulesAccepted: true });
    await a.mutation(api.auctions.join, { auctionId, rulesAccepted: true });
    await b.mutation(api.auctions.join, { auctionId, rulesAccepted: true });
    expect((await t.run(ctx => ctx.db.get(auctionId)))?.participantCount).toBe(2);
    await expect(a.mutation(api.auctions.placeBid, { auctionId, amount: 500_000 })).rejects.toThrow('teklif kabul etmiyor');
    await openBidding(t, auctionId);
    await t.mutation(internal.auctions.startNoticePage, { auctionId });
    const starts = (await t.run(ctx => ctx.db.query('notifications').collect())).filter(n => n.type === 'auction_started');
    expect(starts).toHaveLength(2);
    await a.mutation(api.auctions.placeBid, { auctionId, amount: 500_000 });
    await b.mutation(api.auctions.placeBid, { auctionId, amount: 510_000 });
    const view = await a.query(api.auctions.detail, { auctionId });
    expect(view?.viewer).toMatchObject({ joined: true, balance: 2_000_000, garageFull: false });
    expect(view?.lastFive.map((bid: { name: string }) => bid.name)).toEqual(['Be** ***', 'Ta** ******']);
    expect(view?.participants.map((participant: { name: string }) => participant.name)).toEqual(['Be** ***', 'Ta** ******']);
    expect(view?.participantPreview).toEqual(['Be** ***', 'Ta** ******']);
    expect(view?.brand).toBe('Aurin');
  });

  it('blocks entry when the garage is full and allows entry after a slot is freed', async () => {
    const { t, ids, admin, a } = await setup();
    const auctionId = await admin.mutation(api.auctions.adminCreate, draft(ids.modelId));
    const vehicleIds = await t.run(async ctx => {
      const created = [];
      for (let index = 0; index < 12; index++) created.push(await ctx.db.insert('vehicles', {
        gameId: `join-capacity-${index}`, brand: 'Aurin', model: 'A4', trim: 'Standard', year: 2024, mileage: 0,
        color: '#ffffff', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik', marketValue: 1_000_000,
        lastSalePrice: 1_000_000, rarity: 'standard', ownerType: 'player', ownerId: ids.profiles[1].playerId,
        ownerName: 'a', ownershipHistory: [], createdAt: Date.now(),
      }));
      return created;
    });
    await expect(a.mutation(api.auctions.join, { auctionId, rulesAccepted: true })).rejects.toThrow('Garajın dolu');
    await t.run(ctx => ctx.db.delete(vehicleIds[0]));
    await a.mutation(api.auctions.join, { auctionId, rulesAccepted: true });
    expect((await t.run(ctx => ctx.db.get(auctionId)))?.participantCount).toBe(1);
  });

  it('blocks unauthorized creation, broadcasts, and lets players set or remove a reminder', async () => {
    const { t, ids, admin, a } = await setup();
    const start = Date.now() + 30 * 60_000;
    await expect(a.mutation(api.auctions.adminCreate, draft(ids.modelId, start))).rejects.toThrow('admin');
    const auctionId = await admin.mutation(api.auctions.adminCreate, draft(ids.modelId, start));
    const jobs = await t.run(ctx => ctx.db.query('auctionBroadcastJobs').collect());
    expect(jobs).toHaveLength(1);
    await t.mutation(internal.auctions.broadcastPage, { jobId: jobs[0]._id });
    expect((await t.run(ctx => ctx.db.query('notifications').collect())).filter(n => n.type === 'auction_announcement')).toHaveLength(3);
    expect(await a.mutation(api.auctions.toggleReminder, { auctionId })).toBe(true);
    expect(await a.mutation(api.auctions.toggleReminder, { auctionId })).toBe(false);
    expect(await a.mutation(api.auctions.toggleReminder, { auctionId })).toBe(true);
    vi.setSystemTime(start - 10 * 60_000);
    await t.mutation(internal.auctions.reminderPage, { auctionId });
    await t.mutation(internal.auctions.reminderPage, { auctionId });
    const reminders = (await t.run(ctx => ctx.db.query('notifications').collect())).filter(n => n.type === 'auction_reminder');
    expect(reminders).toHaveLength(1);
  });

  it('holds only available money, refunds an outbid player, extends a late bid, settles once and queues the purchase scene', async () => {
    const { t, ids, admin, a, b } = await setup();
    const auctionId = await admin.mutation(api.auctions.adminCreate, draft(ids.modelId));
    await a.mutation(api.auctions.join, { auctionId, rulesAccepted: true });
    await b.mutation(api.auctions.join, { auctionId, rulesAccepted: true });
    await openBidding(t, auctionId);
    await a.mutation(api.auctions.placeBid, { auctionId, amount: 500_000 });
    expect(await t.run(ctx => ctx.db.get(ids.profiles[1].playerId))).toMatchObject({ balance: 1_500_000, blockedBalance: 500_000 });
    await a.mutation(api.auctions.placeBid, { auctionId, amount: 510_000 });
    expect(await t.run(ctx => ctx.db.get(ids.profiles[1].playerId))).toMatchObject({ balance: 1_490_000, blockedBalance: 510_000 });
    await b.mutation(api.auctions.placeBid, { auctionId, amount: 520_000 });
    expect(await t.run(ctx => ctx.db.get(ids.profiles[1].playerId))).toMatchObject({ balance: 2_000_000, blockedBalance: 0 });
    await expect(a.mutation(api.auctions.placeBid, { auctionId, amount: 520_000 })).rejects.toThrow('minimum');
    const oldEnd = (await t.run(ctx => ctx.db.get(auctionId)))!.endsAt;
    vi.setSystemTime(oldEnd - 20_000);
    const late = await a.mutation(api.auctions.placeBid, { auctionId, amount: 530_000 });
    expect(late.endsAt).toBeGreaterThan(oldEnd);
    vi.setSystemTime(late.endsAt);
    await t.mutation(internal.auctions.processOne, { auctionId });
    await t.mutation(internal.auctions.processOne, { auctionId });
    const result = await t.run(async ctx => ({ row: await ctx.db.get(auctionId), transactions: await ctx.db.query('transactions').collect(), celebrations: await ctx.db.query('purchaseCelebrations').collect(), a: await ctx.db.get(ids.profiles[1].playerId), b: await ctx.db.get(ids.profiles[2].playerId) }));
    expect(result.row?.status).toBe('settled');
    expect(result.transactions).toHaveLength(1);
    expect(result.transactions[0]).toMatchObject({ source: 'auction', price: 530_000 });
    expect(result.celebrations).toHaveLength(1);
    expect(result.a?.blockedBalance).toBe(0);
    expect(result.b).toMatchObject({ balance: 2_000_000, blockedBalance: 0 });
    expect(await t.run(async ctx => (await ctx.db.query('vehicles').collect())[0].ownerId)).toBe(ids.profiles[1].playerId);
  });

  it('cancels an active auction and returns the top held amount without a sale', async () => {
    const { t, ids, admin, a } = await setup();
    const auctionId = await admin.mutation(api.auctions.adminCreate, draft(ids.modelId));
    await a.mutation(api.auctions.join, { auctionId, rulesAccepted: true });
    await openBidding(t, auctionId);
    await a.mutation(api.auctions.placeBid, { auctionId, amount: 500_000 });
    await admin.mutation(api.auctions.adminCancel, { auctionId });
    await admin.mutation(api.auctions.adminCancel, { auctionId }).then(() => { throw new Error('expected rejection'); }, () => undefined);
    expect(await t.run(ctx => ctx.db.get(ids.profiles[1].playerId))).toMatchObject({ balance: 2_000_000, blockedBalance: 0 });
    expect(await t.run(ctx => ctx.db.query('transactions').collect())).toHaveLength(0);
  });

  it('kalıcı silinmiş hesabın sıfırlanan bakiyesini sonradan iade ile canlandırmaz', async () => {
    const { t, ids, admin, a } = await setup();
    const auctionId = await admin.mutation(api.auctions.adminCreate, draft(ids.modelId));
    await a.mutation(api.auctions.join, { auctionId, rulesAccepted: true });
    await openBidding(t, auctionId);
    await a.mutation(api.auctions.placeBid, { auctionId, amount: 500_000 });
    await t.run(async (ctx) => {
      await ctx.db.patch(ids.profiles[1].playerId, {
        accountStatus: 'deleted',
        balance: 0,
        blockedBalance: 0,
      });
    });
    const auction = (await t.run((ctx) => ctx.db.get(auctionId)))!;
    vi.setSystemTime(auction.endsAt);
    await t.mutation(internal.auctions.processOne, { auctionId });

    expect(await t.run((ctx) => ctx.db.get(ids.profiles[1].playerId)))
      .toMatchObject({ accountStatus: 'deleted', balance: 0, blockedBalance: 0 });
    expect((await t.run((ctx) => ctx.db.get(auction.highestBidId!)))?.status).toBe('refunded');
  });

  it.each(['deleted', 'deletion_pending', 'banned'] as const)('outbid refund respects %s account state', async status => {
    const { t, ids, admin, a, b } = await setup();
    const auctionId = await admin.mutation(api.auctions.adminCreate, draft(ids.modelId));
    await a.mutation(api.auctions.join, { auctionId, rulesAccepted: true });
    await b.mutation(api.auctions.join, { auctionId, rulesAccepted: true });
    await openBidding(t, auctionId);
    await a.mutation(api.auctions.placeBid, { auctionId, amount: 500_000 });
    const previousBidId = (await t.run(ctx => ctx.db.get(auctionId)))!.highestBidId!;
    await t.run(ctx => ctx.db.patch(ids.profiles[1].playerId,
      status === 'deleted' ? { accountStatus: 'deleted', balance: 0, blockedBalance: 0 }
        : status === 'deletion_pending' ? { accountStatus: 'deletion_pending', deletionRequestedAt: Date.now() }
          : { banPermanent: true }));
    await expect(a.mutation(api.auctions.placeBid, { auctionId, amount: 510_000 })).rejects.toThrow();
    await b.mutation(api.auctions.placeBid, { auctionId, amount: 510_000 });
    expect(await t.run(ctx => ctx.db.get(ids.profiles[1].playerId)))
      .toMatchObject({ balance: status === 'deleted' ? 0 : 2_000_000, blockedBalance: 0 });
    expect((await t.run(ctx => ctx.db.get(previousBidId)))!.status).toBe('outbid');
    const before = await t.run(ctx => ctx.db.get(ids.profiles[1].playerId));
    await admin.mutation(api.auctions.adminCancel, { auctionId });
    await t.mutation(internal.auctions.processOne, { auctionId });
    expect(await t.run(ctx => ctx.db.get(ids.profiles[1].playerId))).toEqual(before);
    expect(await t.run(ctx => ctx.db.get(ids.profiles[2].playerId))).toMatchObject({ balance: 2_000_000, blockedBalance: 0 });
  });

  it.each(['deletion_pending', 'banned'] as const)('settlement refunds %s winner once without delivering the vehicle', async status => {
    const { t, ids, admin, a } = await setup();
    const auctionId = await admin.mutation(api.auctions.adminCreate, draft(ids.modelId));
    await a.mutation(api.auctions.join, { auctionId, rulesAccepted: true });
    await openBidding(t, auctionId);
    await a.mutation(api.auctions.placeBid, { auctionId, amount: 500_000 });
    await t.run(ctx => ctx.db.patch(ids.profiles[1].playerId,
      status === 'deletion_pending' ? { accountStatus: 'deletion_pending', deletionRequestedAt: Date.now() } : { banPermanent: true }));
    const auction = (await t.run(ctx => ctx.db.get(auctionId)))!;
    vi.setSystemTime(auction.endsAt);
    await t.mutation(internal.auctions.processOne, { auctionId });
    await t.mutation(internal.auctions.processOne, { auctionId });
    expect(await t.run(ctx => ctx.db.get(ids.profiles[1].playerId))).toMatchObject({ balance: 2_000_000, blockedBalance: 0 });
    expect(await t.run(ctx => ctx.db.get(auctionId))).toMatchObject({ status: 'unsold' });
    expect(await t.run(ctx => ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', auction.vehicleGameId)).unique())).toMatchObject({ ownerType: 'system' });
  });

  it('refunds the winner and keeps the vehicle in the system when the garage fills after bidding', async () => {
    const { t, ids, admin, a } = await setup();
    const auctionId = await admin.mutation(api.auctions.adminCreate, draft(ids.modelId));
    await a.mutation(api.auctions.join, { auctionId, rulesAccepted: true });
    await openBidding(t, auctionId);
    await a.mutation(api.auctions.placeBid, { auctionId, amount: 500_000 });
    await t.run(async ctx => {
      for (let index = 0; index < 12; index += 1) {
        await ctx.db.insert('vehicles', {
          gameId: `capacity-${index}`,
          brand: 'Aurin', model: 'A4', trim: 'Standard', year: 2024, mileage: 0,
          color: '#ffffff', colorName: 'Beyaz', fuel: 'Benzin', transmission: 'Otomatik',
          marketValue: 1_000_000, lastSalePrice: 1_000_000, rarity: 'standard',
          ownerType: 'player', ownerId: ids.profiles[1].playerId, ownerName: 'a',
          ownershipHistory: [], createdAt: Date.now(),
        });
      }
    });
    const auction = (await t.run(ctx => ctx.db.get(auctionId)))!;
    vi.setSystemTime(auction.endsAt);
    await t.mutation(internal.auctions.processOne, { auctionId });

    const result = await t.run(async ctx => ({
      auction: await ctx.db.get(auctionId),
      bid: auction.highestBidId ? await ctx.db.get(auction.highestBidId) : null,
      player: await ctx.db.get(ids.profiles[1].playerId),
      vehicle: await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', auction.vehicleGameId)).unique(),
      transactions: await ctx.db.query('transactions').collect(),
      celebrations: await ctx.db.query('purchaseCelebrations').collect(),
      notifications: await ctx.db.query('notifications').collect(),
    }));
    expect(result.auction?.status).toBe('unsold');
    expect(result.bid?.status).toBe('refunded');
    expect(result.player).toMatchObject({ balance: 2_000_000, blockedBalance: 0, purchaseCount: 0, xp: 0 });
    expect(result.vehicle).toMatchObject({ ownerType: 'system', ownerId: 'system-market' });
    expect(result.transactions).toHaveLength(0);
    expect(result.celebrations).toHaveLength(0);
    expect(result.notifications.some(row => row.type === 'auction_refund' && row.title === 'Açık artırma teslimatı yapılamadı')).toBe(true);
  });

  it('does not enable the retired random auction generator', async () => {
    const { t } = await setup();
    await t.mutation(internal.auctions.tick, {});
    expect(await t.run(ctx => ctx.db.query('auctions').collect())).toHaveLength(0);
    vi.setSystemTime(Date.now() + 31 * 60_000);
    await t.mutation(internal.auctions.tick, {});
    expect(await t.run(ctx => ctx.db.query('auctions').collect())).toHaveLength(0);
  });

  it('reveals three cars at 19.45 and runs one joined session sequentially from 20.00', async () => {
    const { t, ids, admin, a } = await setup();
    const modelIds = await t.run(async ctx => [ids.modelId,
      await ctx.db.insert('vehicleCatalog', { brand: 'Forde', model: 'Fokus', model3d: 'forde-fokus', category: 'automobile', bodyType: 'Sedan', defaultFuel: 'Benzin', defaultTransmission: 'Otomatik', baseMarketValue: 900_000, createdAt: Date.now() }),
      await ctx.db.insert('vehicleCatalog', { brand: 'Toyoda', model: 'Korolo', model3d: 'toyoda-korolo', category: 'automobile', bodyType: 'Sedan', defaultFuel: 'Benzin', defaultTransmission: 'Otomatik', baseMarketValue: 800_000, createdAt: Date.now() }),
    ]);
    const startsAt = Date.parse('2026-10-04T20:00:00+03:00');
    const sessionId = await admin.mutation(api.auctions.adminCreateSession, { startsAt,
      lots: modelIds.map(modelId => ({ modelId, openingPrice: 500_000, minimumIncrement: 10_000 })) });
    const created = (await t.run(ctx => ctx.db.get(sessionId)))!;
    expect(created.revealAt).toBe(Date.parse('2026-10-04T19:45:00+03:00'));
    expect(created.auctionIds).toHaveLength(3);
    expect((await a.query(api.auctions.sessionDetail, { sessionId }))?.lots).toHaveLength(0);
    expect(await a.query(api.auctions.detail, { auctionId: created.auctionIds[0] })).toBeNull();
    expect(await a.mutation(api.auctions.toggleSessionReminder, { sessionId })).toBe(true);
    vi.setSystemTime(created.revealAt);
    await t.mutation(internal.auctions.revealSession, { sessionId });
    expect((await a.query(api.auctions.sessionDetail, { sessionId }))?.lots).toHaveLength(3);
    const job = await t.run(ctx => ctx.db.query('auctionSessionBroadcastJobs').first());
    await t.mutation(internal.auctions.sessionBroadcastPage, { jobId: job!._id });
    const announcements = (await t.run(ctx => ctx.db.query('notifications').collect())).filter(row => row.type === 'auction_announcement');
    expect(announcements).toHaveLength(3);
    expect(announcements[0]?.targetPath).toBe(`/auction-session/${sessionId}`);
    vi.setSystemTime(startsAt - 10 * 60_000);
    await t.mutation(internal.auctions.sessionReminderPage, { sessionId });
    const reminders = (await t.run(ctx => ctx.db.query('notifications').collect())).filter(row => row.type === 'auction_reminder');
    expect(reminders).toHaveLength(1);
    await a.mutation(api.auctions.joinSession, { sessionId, rulesAccepted: true });
    await a.mutation(api.auctions.joinSession, { sessionId, rulesAccepted: true });
    expect((await t.run(ctx => ctx.db.get(sessionId)))?.participantCount).toBe(1);
    await expect(a.mutation(api.auctions.placeBid, { auctionId: created.auctionIds[0], amount: 500_000 })).rejects.toThrow('teklif kabul etmiyor');
    vi.setSystemTime(startsAt);
    await t.mutation(internal.auctions.processOne, { auctionId: created.auctionIds[0] });
    await a.mutation(api.auctions.placeBid, { auctionId: created.auctionIds[0], amount: 500_000 });
    const first = (await t.run(ctx => ctx.db.get(created.auctionIds[0])))!;
    vi.setSystemTime(first.endsAt);
    await t.mutation(internal.auctions.processOne, { auctionId: created.auctionIds[0] });
    const second = (await t.run(ctx => ctx.db.get(created.auctionIds[1])))!;
    expect(second.startsAt).toBe(first.endsAt + 60_000);
    await t.mutation(internal.auctions.processOne, { auctionId: second._id });
    expect((await t.run(ctx => ctx.db.get(second._id)))?.status).toBe('scheduled');
    vi.setSystemTime(second.startsAt);
    await t.mutation(internal.auctions.processOne, { auctionId: second._id });
    expect((await a.query(api.auctions.detail, { auctionId: second._id }))?.viewer?.joined).toBe(true);
    await a.mutation(api.auctions.placeBid, { auctionId: second._id, amount: 500_000 });
    vi.setSystemTime(second.endsAt);
    await t.mutation(internal.auctions.processOne, { auctionId: second._id });
    const third = (await t.run(ctx => ctx.db.get(created.auctionIds[2])))!;
    expect(third.startsAt).toBe(second.endsAt + 60_000);
    vi.setSystemTime(third.startsAt);
    await t.mutation(internal.auctions.processOne, { auctionId: third._id });
    vi.setSystemTime(third.endsAt);
    await t.mutation(internal.auctions.processOne, { auctionId: third._id });
    expect((await t.run(ctx => ctx.db.get(sessionId)))?.status).toBe('finished');
  });

  it('limits last-second extensions and refunds a cancelled session atomically', async () => {
    const { t, ids, admin, a } = await setup();
    const modelIds = await t.run(async ctx => [ids.modelId,
      await ctx.db.insert('vehicleCatalog', { brand: 'Forde', model: 'Fokus', model3d: 'forde-fokus', category: 'automobile', bodyType: 'Sedan', defaultFuel: 'Benzin', defaultTransmission: 'Otomatik', baseMarketValue: 900_000, createdAt: Date.now() }),
      await ctx.db.insert('vehicleCatalog', { brand: 'Toyoda', model: 'Korolo', model3d: 'toyoda-korolo', category: 'automobile', bodyType: 'Sedan', defaultFuel: 'Benzin', defaultTransmission: 'Otomatik', baseMarketValue: 800_000, createdAt: Date.now() }),
    ]);
    const startsAt = Date.parse('2026-10-04T20:00:00+03:00');
    const sessionId = await admin.mutation(api.auctions.adminCreateSession, { startsAt,
      lots: modelIds.map(modelId => ({ modelId, openingPrice: 500_000, minimumIncrement: 10_000 })) });
    const session = (await t.run(ctx => ctx.db.get(sessionId)))!;
    vi.setSystemTime(session.revealAt);
    await t.mutation(internal.auctions.revealSession, { sessionId });
    await a.mutation(api.auctions.joinSession, { sessionId, rulesAccepted: true });
    vi.setSystemTime(startsAt);
    await t.mutation(internal.auctions.processOne, { auctionId: session.auctionIds[0] });
    await a.mutation(api.auctions.placeBid, { auctionId: session.auctionIds[0], amount: 500_000 });
    const first = (await t.run(ctx => ctx.db.get(session.auctionIds[0])))!;
    vi.setSystemTime(first.endsAt - 10_000);
    const late = await a.mutation(api.auctions.placeBid, { auctionId: first._id, amount: 510_000 });
    expect(late.endsAt).toBe(first.endsAt + 10_000);
    await admin.mutation(api.auctions.adminCancelSession, { sessionId });
    const state = await t.run(async ctx => ({ session: await ctx.db.get(sessionId), lots: await Promise.all(session.auctionIds.map(id => ctx.db.get(id))), player: await ctx.db.get(ids.profiles[1].playerId) }));
    expect(state.session?.status).toBe('cancelled');
    expect(state.lots.map(row => row?.status)).toEqual(['cancelled', 'cancelled', 'cancelled']);
    expect(state.player).toMatchObject({ balance: 2_000_000, blockedBalance: 0 });
    vi.setSystemTime(late.endsAt);
    await t.mutation(internal.auctions.processOne, { auctionId: first._id });
    expect((await t.run(ctx => ctx.db.get(first._id)))?.status).toBe('cancelled');
  });

  it('keeps an unsold system vehicle available for a later auction', async () => {
    const { t, ids, admin } = await setup();
    const oldId = await admin.mutation(api.auctions.adminCreate, draft(ids.modelId));
    const old = (await t.run(ctx => ctx.db.get(oldId)))!;
    vi.setSystemTime(old.endsAt);
    await t.mutation(internal.auctions.processOne, { auctionId: oldId });
    expect((await t.run(ctx => ctx.db.get(oldId)))?.status).toBe('unsold');
    const nextId = await admin.mutation(api.auctions.adminRestart, { previousAuctionId: oldId,
      startsAt: Date.now() + 5 * 60_000, durationMinutes: 3, openingPrice: 450_000, minimumIncrement: 10_000 });
    expect((await t.run(ctx => ctx.db.get(nextId)))?.vehicleGameId).toBe(old.vehicleGameId);
    await expect(admin.mutation(api.auctions.adminRestart, { previousAuctionId: oldId,
      startsAt: Date.now() + 5 * 60_000, durationMinutes: 3, openingPrice: 450_000, minimumIncrement: 10_000 })).rejects.toThrow();
  });
});

 it('hydrates repeated auction people once per request and observes later profile changes', async () => {
  const { t, ids } = await setup();
  const id = ids.profiles[1].playerId;
  await t.run(async ctx => {
    const get = vi.fn(ctx.db.get.bind(ctx.db));
    const people = await auctionPeople({ db: { ...ctx.db, get } as typeof ctx.db }, Array(25).fill(id));
    expect(get).toHaveBeenCalledTimes(1);
    expect(people.get(id)?.displayName).toBe('a');
  });
  await t.run(ctx => ctx.db.patch(id, { displayName: 'Updated' }));
  await t.run(async ctx => {
    expect((await auctionPeople(ctx, [id])).get(id)?.displayName).toBe('Updated');
  });
  await t.run(ctx => ctx.db.delete(id));
  await t.run(async ctx => { expect((await auctionPeople(ctx, [id, id])).get(id)).toBeNull(); });
});
