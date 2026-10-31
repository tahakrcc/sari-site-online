import { convexTest } from 'convex-test';
import { expect, test } from 'vitest';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

function playerData(userId: Id<'users'>, username: string, role: 'player' | 'admin' = 'player') {
  return {
    userId, role, displayName: username, username, directorySearchText: `${username} istanbul`, city: 'İstanbul', balance: 0,
    xp: 0, level: 1, levelTitle: 'Yeni Üye', reputationRating: 0, reputationReviewCount: 0,
    purchaseCount: 0, saleCount: 0, successfulSaleCount: 0, totalTradeVolume: 0, totalProfit: 0,
    followerCount: 0, followingPlayerIds: [], achievements: [], profileFrame: 'default',
    unlockedProfileFrames: ['default'], showcaseVehicleIds: [], avatarInitials: 'OY', createdAt: 1,
  };
}

test('toplam sayı ilk sayfaya bağlı değildir; arama sonradan gelen oyuncuyu bulur', async () => {
  const t = convexTest(schema, modules);
  const { viewerUserId, targetId } = await t.run(async (ctx) => {
    const viewerUserId = await ctx.db.insert('users', {});
    await ctx.db.insert('players', { ...playerData(viewerUserId, 'viewer', 'admin'), directorySearchText: 'viewer istanbul' });
    for (let index = 0; index < 35; index += 1) {
      const userId = await ctx.db.insert('users', {});
      await ctx.db.insert('players', {
        ...playerData(userId, `oyuncu_${index}`),
        directorySearchText: `oyuncu_${index} istanbul`,
      });
    }
    const targetUserId = await ctx.db.insert('users', {});
    const targetId = await ctx.db.insert('players', {
      ...playerData(targetUserId, 'ali_bursa'), displayName: 'Ali Bursa', city: 'Bursa',
      directorySearchText: 'ali bursa ali_bursa',
    });
    const reservedUserId = await ctx.db.insert('users', {});
    await ctx.db.insert('players', playerData(reservedUserId, 'system-market'));
    const adminUserId = await ctx.db.insert('users', {});
    await ctx.db.insert('players', playerData(adminUserId, 'yonetici', 'admin'));
    await ctx.db.insert('systemMetrics', {
      key: 'global', totalPlayers: 39, totalAdmins: 1, totalGalleries: 0, totalVehicles: 0,
      playerOwnedVehicles: 0, activeListings: 0, systemListings: 0, openReports: 0,
      moneySupply: 0, transactionsTotal: 0, totalTradeVolume: 0, updatedAt: 1, backfilledAt: 1,
    });
    return { viewerUserId, targetId };
  });
  const viewer = t.withIdentity({ subject: viewerUserId });
  const first = await viewer.query(api.players.directoryPaged, { paginationOpts: { cursor: null, numItems: 30 } });
  expect(first.page).toHaveLength(30);
  expect(await viewer.query(api.players.directoryTotal, {})).toBe(36);
  const search = await viewer.query(api.players.directorySearchPaged, {
    text: 'bursa', paginationOpts: { cursor: null, numItems: 30 },
  });
  expect(search.page.map((player) => player.id)).toEqual([targetId]);

  await t.run(async (ctx) => {
    const owner = await ctx.db.query('players').withIndex('by_user', (q) => q.eq('userId', viewerUserId)).unique();
    if (!owner) throw new Error('Oyuncu bulunamadı');
    await ctx.db.insert('playerBlocks', { blockerId: owner._id, blockedId: targetId, createdAt: 1 });
  });
  expect((await viewer.query(api.players.directorySearchPaged, {
    text: 'bursa', paginationOpts: { cursor: null, numItems: 30 },
  })).page).toHaveLength(0);
  expect(await viewer.query(api.players.directoryTotal, {})).toBe(36);
});

test('eski oyuncuların arama alanı partiler halinde doldurulur', async () => {
  const t = convexTest(schema, modules);
  const userId = await t.run(async (ctx) => {
    const userId = await ctx.db.insert('users', {});
    await ctx.db.insert('players', { ...playerData(userId, 'eski_oyuncu'), displayName: 'Eski Oyuncu', directorySearchText: undefined });
    return userId;
  });
  await t.mutation(internal.migrations.backfillPlayerDirectorySearch.run, {});
  const player = t.withIdentity({ subject: userId });
  const matches = await player.query(api.players.directorySearchPaged, {
    text: 'eski', paginationOpts: { cursor: null, numItems: 10 },
  });
  // Kişinin kendi profili rehberde görünmez; indeks alanının dolduğu ayrıca kontrol edilir.
  expect(matches.page).toHaveLength(0);
  const indexed = await t.run((ctx) => ctx.db.query('players').withIndex('by_user', (q) => q.eq('userId', userId)).unique());
  expect(indexed?.directorySearchText).toContain('eski oyuncu');
});

test('rehber toplamı yalnızca açık oyuncuları sayar ve silme, geri alma, rol geçişlerinde güncellenir', async () => {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const add = async (username: string, fields: Record<string, unknown> = {}) => {
      const userId = await ctx.db.insert('users', {});
      const playerId = await ctx.db.insert('players', {
        ...playerData(userId, username), directorySearchText: `ortak ${username}`, ...fields,
      });
      return { userId, playerId };
    };
    const viewer = await add('viewer', { role: 'admin' });
    const active = await add('active');
    await add('pending', { accountStatus: 'deletion_pending', deletionRequestedAt: 1 });
    await add('legacy_pending', { deletionRequestedAt: 1 });
    await add('deleted', { accountStatus: 'deleted' });
    await add('system-market');
    await add('admin', { role: 'admin' });
    const owner = await add('owner', { role: 'owner' });
    const ownerSessionId = await ctx.db.insert('authSessions', { userId: owner.userId, expirationTime: Date.now() + 60_000 });
    await ctx.db.insert('adminWebSessions', {
      playerId: owner.playerId, authSessionId: ownerSessionId,
      verifiedAt: Date.now(), verifiedUntil: Date.now() + 60_000,
    });
    await ctx.db.insert('systemMetrics', {
      key: 'global', totalPlayers: 999, totalAdmins: 2, totalGalleries: 0, totalVehicles: 0,
      playerOwnedVehicles: 0, activeListings: 0, systemListings: 0, openReports: 0,
      moneySupply: 0, transactionsTotal: 0, totalTradeVolume: 0, updatedAt: 1, backfilledAt: 1,
    });
    return { viewer, active, owner, ownerSessionId };
  });
  const viewer = t.withIdentity({ subject: ids.viewer.userId });
  const pageArgs = { paginationOpts: { cursor: null, numItems: 20 } };
  expect(await viewer.query(api.players.directoryTotal, {})).toBe(1);
  expect((await viewer.query(api.players.directoryPaged, pageArgs)).page.map((row) => row.id)).toEqual([ids.active.playerId]);
  expect((await viewer.query(api.players.directorySearchPaged, { ...pageArgs, text: 'ortak' })).page.map((row) => row.id))
    .toEqual([ids.active.playerId]);

  expect(await t.mutation(internal.migrations.backfillPlayerDirectoryCount.run, {})).toMatchObject({ done: true });
  expect(await viewer.query(api.players.directoryTotal, {})).toBe(1);
  expect(await t.mutation(internal.migrations.backfillPlayerDirectoryCount.run, {})).toMatchObject({ processed: 0, done: true });
  expect(await viewer.query(api.players.directoryTotal, {})).toBe(1);

  const activeClient = t.withIdentity({ subject: ids.active.userId });
  await activeClient.mutation(api.players.requestAccountDeletion, { confirm: 'HESABIMI SİL' });
  expect(await viewer.query(api.players.directoryTotal, {})).toBe(0);
  expect((await viewer.query(api.players.directoryPaged, pageArgs)).page).toEqual([]);
  const restoreSessionId = await t.run((ctx) => ctx.db.insert('authSessions', {
    userId: ids.active.userId, expirationTime: Date.now() + 60_000,
  }));
  await t.withIdentity({ subject: `${ids.active.userId}|${restoreSessionId}` })
    .mutation(api.players.restoreAccount, { confirm: 'ONAYLIYORUM' });
  expect(await viewer.query(api.players.directoryTotal, {})).toBe(1);

  const owner = t.withIdentity({ subject: `${ids.owner.userId}|${ids.ownerSessionId}` });
  await owner.mutation(internal.adminAccess.commitRoleChange, {
    actorUserId: ids.owner.userId, targetPlayerId: ids.active.playerId, role: 'admin', reason: 'Rol testi',
  });
  expect(await viewer.query(api.players.directoryTotal, {})).toBe(0);
  await owner.mutation(internal.adminAccess.commitRoleChange, {
    actorUserId: ids.owner.userId, targetPlayerId: ids.active.playerId, role: 'player', reason: 'Rol testi',
  });
  expect(await viewer.query(api.players.directoryTotal, {})).toBe(1);

  const newUserId = await t.run((ctx) => ctx.db.insert('users', { email: 'yenioyuncu' }));
  await t.withIdentity({ subject: newUserId }).mutation(api.players.ensureProfile, {
    displayName: 'Yeni Oyuncu', city: 'Ankara', locale: 'tr',
    termsAccepted: true, privacyNoticeAcknowledged: true,
  });
  expect(await viewer.query(api.players.directoryTotal, {})).toBe(2);
});

test('büyük rehberde backfill bitmeden ham veya kısmi toplam gösterilmez', async () => {
  const t = convexTest(schema, modules);
  const adminUserId = await t.run(async ctx => { const id = await ctx.db.insert('users', {}); await ctx.db.insert('players', playerData(id, 'admin', 'admin')); return id; });
  const admin = t.withIdentity({ subject: adminUserId });
  await t.run(async (ctx) => {
    for (let index = 0; index < 101; index += 1) {
      const userId = await ctx.db.insert('users', {});
      await ctx.db.insert('players', playerData(userId, `bulk_${index}`));
    }
  });
  expect(await admin.query(api.players.directoryTotal, {})).toBeNull();
  expect(await t.mutation(internal.migrations.backfillPlayerDirectoryCount.run, {})).toMatchObject({ done: false });
  expect(await admin.query(api.players.directoryTotal, {})).toBeNull();
  await t.finishAllScheduledFunctions(() => {});
  expect(await admin.query(api.players.directoryTotal, {})).toBe(101);
});

test('kapalı profiller doğrudan bağlantıyla açılmaz, banlı profil politikası değişmez', async () => {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const add = async (username: string, extra: Record<string, unknown> = {}) => {
      const userId = await ctx.db.insert('users', {});
      return ctx.db.insert('players', { ...playerData(userId, username), ...extra });
    };
    return {
      active: await add('active_profile'),
      pending: await add('pending_profile', { accountStatus: 'deletion_pending' }),
      legacyPending: await add('legacy_pending_profile', { deletionRequestedAt: 1 }),
      deleted: await add('deleted_profile', { accountStatus: 'deleted' }),
      banned: await add('banned_profile', { banPermanent: true }),
    };
  });
  expect(await t.query(api.players.publicProfile, { playerId: ids.active })).not.toBeNull();
  expect(await t.query(api.players.publicProfile, { playerId: ids.pending })).toBeNull();
  expect(await t.query(api.players.publicProfile, { playerId: ids.legacyPending })).toBeNull();
  expect(await t.query(api.players.publicProfile, { playerId: ids.deleted })).toBeNull();
  expect(await t.query(api.players.publicProfile, { playerId: ids.banned })).not.toBeNull();
});

test('normal players can search and follow friends but cannot browse or count the directory', async () => {
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const userId = await ctx.db.insert('users', {});
    const me = await ctx.db.insert('players', playerData(userId, 'me'));
    const friendUserId = await ctx.db.insert('users', {});
    const friend = await ctx.db.insert('players', playerData(friendUserId, 'friend'));
    return { userId, me, friend };
  });
  const client = t.withIdentity({ subject: ids.userId });
  const paginationOpts = { cursor: null, numItems: 30 };
  expect(await client.query(api.players.directoryPaged, { paginationOpts })).toEqual({
    page: [], isDone: true, continueCursor: '',
  });
  await expect(client.query(api.players.directoryTotal, {})).rejects.toThrow('Yönetici');
  await expect(t.query(api.players.directorySearchPaged, { text: 'friend', paginationOpts })).rejects.toThrow();
  expect((await client.query(api.players.directorySearchPaged, { text: '', paginationOpts })).page).toEqual([]);
  expect((await client.query(api.players.directorySearchPaged, { text: 'friend', paginationOpts })).page.map(p => p.id)).toEqual([ids.friend]);
  expect(await client.query(api.players.publicProfile, { playerId: ids.friend })).not.toBeNull();
  await client.mutation(api.players.toggleFollow, { targetPlayerId: ids.friend });
  expect((await t.run(ctx => ctx.db.get(ids.me)))!.followingPlayerIds).toContain(ids.friend);
});
