/// <reference types="vite/client" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { convexTest } from 'convex-test';

import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { INSPECTION_DURATION_MS, INSPECTION_REPORT_VALIDITY_MS } from '../shared/inspection';

const modules = import.meta.glob('./**/*.*s');

function playerDocument(userId: Id<'users'>, name: string, balance = 100_000) {
  return {
    userId,
    role: 'player' as const,
    displayName: name,
    username: name.toLocaleLowerCase('tr'),
    city: 'İstanbul',
    balance,
    xp: 0,
    level: 1,
    levelTitle: 'Yeni Üye',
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
    avatarInitials: name.slice(0, 2).toUpperCase(),
    createdAt: Date.now(),
  };
}

async function setup() {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-09-15T09:00:00.000Z'));
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const buyerUserId = await ctx.db.insert('users', {});
    const otherUserId = await ctx.db.insert('users', {});
    const adminUserId = await ctx.db.insert('users', {});
    const buyerId = await ctx.db.insert('players', playerDocument(buyerUserId, 'Alıcı'));
    const sellerId = await ctx.db.insert('players', playerDocument(otherUserId, 'Diğer'));
    const adminId = await ctx.db.insert('players', { ...playerDocument(adminUserId, 'Yönetici'), role: 'owner' as const });
    await ctx.db.insert('vehicles', {
      gameId: 'SSO-INSP-0001',
      brand: 'Test',
      model: 'Sedan',
      trim: 'Premium',
      year: 2024,
      mileage: 12_000,
      color: 'white',
      colorName: 'Beyaz',
      fuel: 'Benzin',
      transmission: 'Otomatik',
      marketValue: 1_000_000,
      lastSalePrice: 1_000_000,
      rarity: 'standard',
      ownerType: 'system',
      ownerId: 'system-market',
      ownerName: 'Sistem Pazarı',
      ownershipHistory: [{
        id: 'ownership-insp-1',
        ownerType: 'system',
        ownerId: 'system-market',
        ownerName: 'Sistem Pazarı',
        acquiredAt: Date.now() - 1000,
        acquiredPrice: 1_000_000,
      }],
      createdAt: Date.now(),
    });
    const listingId = await ctx.db.insert('listings', {
      gameId: 'listing-inspection-1',
      vehicleGameId: 'SSO-INSP-0001',
      title: 'Test Sedan Premium',
      brand: 'Test',
      model: 'Sedan',
      trim: 'Premium',
      year: 2024,
      mileage: 12_000,
      price: 1_000_000,
      location: 'İstanbul, Kadıköy',
      sellerType: 'system',
      sellerId: 'system-market',
      sellerName: 'Sistem Pazarı',
      sellerRating: 5,
      status: 'active',
      fuel: 'Benzin',
      transmission: 'Otomatik',
      color: 'white',
      rarity: 'standard',
      postedAtLabel: 'Bugün',
      publishedAt: Date.now(),
    });
    await ctx.db.insert('inspectionPermissions', { listingGameId: 'listing-inspection-1', buyerId, sellerId: adminId,
      status: 'approved', updatedAt: Date.now() });
    return { buyerUserId, otherUserId, buyerId, sellerId, listingId };
  });
  return {
    t,
    ...ids,
    buyer: t.withIdentity({ subject: ids.buyerUserId }),
    other: t.withIdentity({ subject: ids.otherUserId }),
  };
}

afterEach(() => vi.useRealTimers());

describe('ekspertiz tamamlama akışı', () => {
  it('oyuncu satıcı izin vermeden ekspertiz başlamaz; ret ve onay sohbette ayrı işler', async () => {
    const { t, buyer, other, buyerId, sellerId, listingId } = await setup();
    await t.run(async ctx => {
      await ctx.db.patch(listingId, { sellerType: 'player', sellerId, sellerName: 'Diğer' });
      const permission = await ctx.db.query('inspectionPermissions').withIndex('by_listing_buyer', q => q.eq('listingGameId', 'listing-inspection-1').eq('buyerId', buyerId)).unique();
      if (permission) await ctx.db.delete(permission._id);
    });
    const threadId = await buyer.mutation(api.messaging.ensureThread, { otherPlayerId: sellerId, listingGameId: 'listing-inspection-1' });
    expect(await buyer.query(api.inspections.permissionForListing, { listingGameId: 'listing-inspection-1' })).toBe('not_requested');
    await expect(buyer.mutation(api.inspections.beginInspection, { listingGameId: 'listing-inspection-1' })).rejects.toThrow('satıcının onayını');
    await expect(other.mutation(api.messaging.sendPreset, { threadId, presetId: 'inspection_allowed', listingGameId: 'listing-inspection-1' })).rejects.toThrow('Yanıtlanacak');

    await buyer.mutation(api.messaging.sendPreset, { threadId, presetId: 'inspection_request', listingGameId: 'listing-inspection-1' });
    expect(await other.query(api.inspections.permissionForListing, { listingGameId: 'listing-inspection-1', buyerId })).toBe('pending');
    const sellerNotification = await t.run(ctx => ctx.db.query('notifications')
      .withIndex('by_player', q => q.eq('playerId', sellerId)).order('desc').first());
    expect(sellerNotification?.title).toBe('Ekspertiz izni istendi');
    expect(sellerNotification?.targetPath).toBe(`/conversation/${buyerId}?listingId=listing-inspection-1`);
    await other.mutation(api.messaging.sendPreset, { threadId, presetId: 'inspection_denied', listingGameId: 'listing-inspection-1' });
    expect(await buyer.query(api.inspections.permissionForListing, { listingGameId: 'listing-inspection-1' })).toBe('denied');
    await expect(buyer.mutation(api.inspections.beginInspection, { listingGameId: 'listing-inspection-1' })).rejects.toThrow('izin vermedi');

    await buyer.mutation(api.messaging.sendPreset, { threadId, presetId: 'inspection_request', listingGameId: 'listing-inspection-1' });
    await other.mutation(api.messaging.sendPreset, { threadId, presetId: 'inspection_allowed', listingGameId: 'listing-inspection-1' });
    expect(await buyer.query(api.inspections.permissionForListing, { listingGameId: 'listing-inspection-1' })).toBe('approved');
    expect((await buyer.mutation(api.inspections.beginInspection, { listingGameId: 'listing-inspection-1' })).requestId).not.toBeNull();
  });

  it('aynı sohbette ikinci ilanın ekspertiz isteği ayrı onaylanır', async () => {
    const { t, buyer, other, buyerId, sellerId, listingId } = await setup();
    await t.run(async ctx => {
      const first = (await ctx.db.get(listingId))!;
      const { _id, _creationTime, ...copy } = first;
      await ctx.db.patch(listingId, { sellerType: 'player', sellerId, sellerName: 'Diğer' });
      await ctx.db.insert('listings', { ...copy, gameId: 'listing-inspection-2',
        title: 'İkinci Sedan', sellerType: 'player', sellerId, sellerName: 'Diğer' });
      const existing = await ctx.db.query('inspectionPermissions').withIndex('by_listing_buyer', q =>
        q.eq('listingGameId', 'listing-inspection-1').eq('buyerId', buyerId)).unique();
      if (existing) await ctx.db.delete(existing._id);
    });
    const threadId = await buyer.mutation(api.messaging.ensureThread,
      { otherPlayerId: sellerId, listingGameId: 'listing-inspection-1' });
    await buyer.mutation(api.messaging.sendPreset,
      { threadId, presetId: 'inspection_request', listingGameId: 'listing-inspection-1' });
    await other.mutation(api.messaging.sendPreset,
      { threadId, presetId: 'inspection_allowed', listingGameId: 'listing-inspection-1' });
    await buyer.mutation(api.messaging.sendPreset,
      { threadId, presetId: 'inspection_request', listingGameId: 'listing-inspection-2' });

    expect(await other.query(api.inspections.pendingForConversation, { buyerId }))
      .toEqual([{ listingGameId: 'listing-inspection-2', title: 'İkinci Sedan' }]);
    await other.mutation(api.messaging.sendPreset,
      { threadId, presetId: 'inspection_allowed', listingGameId: 'listing-inspection-2' });
    expect(await other.query(api.inspections.pendingForConversation, { buyerId })).toEqual([]);
    expect(await buyer.query(api.inspections.permissionForListing,
      { listingGameId: 'listing-inspection-1' })).toBe('approved');
    expect(await buyer.query(api.inspections.permissionForListing,
      { listingGameId: 'listing-inspection-2' })).toBe('approved');
  });

  it('satıcı onayı tamamlama öncesi geçersizleşirse ücret almaz ve rapor üretmez', async () => {
    const { t, buyer, other, buyerId, sellerId, listingId } = await setup();
    await t.run(async ctx => {
      await ctx.db.patch(listingId, { sellerType: 'player', sellerId, sellerName: 'Diğer' });
      const permission = await ctx.db.query('inspectionPermissions').withIndex('by_listing_buyer', q => q.eq('listingGameId', 'listing-inspection-1').eq('buyerId', buyerId)).unique();
      if (permission) await ctx.db.delete(permission._id);
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'SSO-INSP-0001')).unique();
      await ctx.db.patch(vehicle!._id, { ownerType: 'player', ownerId: sellerId, ownerName: 'Diğer' });
    });
    const threadId = await buyer.mutation(api.messaging.ensureThread, { otherPlayerId: sellerId, listingGameId: 'listing-inspection-1' });
    await buyer.mutation(api.messaging.sendPreset, { threadId, presetId: 'inspection_request', listingGameId: 'listing-inspection-1' });
    await other.mutation(api.messaging.sendPreset, { threadId, presetId: 'inspection_allowed', listingGameId: 'listing-inspection-1' });
    const request = await buyer.mutation(api.inspections.beginInspection, { listingGameId: 'listing-inspection-1' });
    await t.run(async ctx => {
      const permission = await ctx.db.query('inspectionPermissions')
        .withIndex('by_listing_buyer', q => q.eq('listingGameId', 'listing-inspection-1').eq('buyerId', buyerId)).unique();
      await ctx.db.patch(permission!._id, { status: 'denied' });
    });
    vi.setSystemTime(request.readyAt);
    await t.mutation(internal.inspections.completeScheduled, { requestId: request.requestId! });
    expect((await t.run(ctx => ctx.db.get(buyerId)))?.balance).toBe(100_000);
    expect(await buyer.query(api.inspections.myInspectionForListing, { listingGameId: 'listing-inspection-1' })).toBeNull();
    expect(await buyer.query(api.inspections.myPendingForListing, { listingGameId: 'listing-inspection-1' })).toBeNull();
  });

  it('istemci kapanmışken zamanlanan iş raporu tek kez tamamlar ve yeniden açınca görünür', async () => {
    const { t, buyer, buyerId } = await setup();
    const request = await buyer.mutation(api.inspections.beginInspection, { listingGameId: 'listing-inspection-1' });
    expect(request.requestId).not.toBeNull();
    await t.run(async (ctx) => {
      const jobs = await ctx.db.system.query('_scheduled_functions').collect();
      expect(jobs.some((job) => job.name === 'inspections:completeScheduled' && job.args[0].requestId === request.requestId)).toBe(true);
    });
    await vi.advanceTimersByTimeAsync(INSPECTION_DURATION_MS);
    await t.finishInProgressScheduledFunctions();
    const report = await buyer.query(api.inspections.myInspectionForListing, { listingGameId: 'listing-inspection-1' });
    expect(report?.fee).toBe(7_500);
    expect(await buyer.query(api.inspections.myPendingForListing, { listingGameId: 'listing-inspection-1' })).toBeNull();
    await t.mutation(internal.inspections.completeScheduled, { requestId: request.requestId! });
    expect(await buyer.mutation(api.inspections.runInspection, { listingGameId: 'listing-inspection-1', requestId: request.requestId! })).toBe(report?.id);
    expect((await t.run(ctx => ctx.db.get(buyerId)))?.balance).toBe(92_500);
  });

  it('beklerken kapanan ilan sunucu zamanlayıcısında ücretsiz iptal olur', async () => {
    const { t, buyer, buyerId, listingId } = await setup();
    const request = await buyer.mutation(api.inspections.beginInspection, { listingGameId: 'listing-inspection-1' });
    await t.run(ctx => ctx.db.patch(listingId, { status: 'closed' }));
    vi.setSystemTime(request.readyAt);
    await t.mutation(internal.inspections.completeScheduled, { requestId: request.requestId! });
    expect((await t.run(ctx => ctx.db.get(buyerId)))?.balance).toBe(100_000);
    expect(await buyer.query(api.inspections.myPendingForListing, { listingGameId: 'listing-inspection-1' })).toBeNull();
    expect(await buyer.query(api.inspections.myInspectionForListing, { listingGameId: 'listing-inspection-1' })).toBeNull();
  });

  async function paidReport() {
    const state = await setup();
    const request = await state.buyer.mutation(api.inspections.beginInspection, { listingGameId: 'listing-inspection-1' });
    vi.setSystemTime(request.readyAt);
    const reportId = await state.buyer.mutation(api.inspections.runInspection, { listingGameId: 'listing-inspection-1', requestId: request.requestId! });
    return { ...state, reportId, inspectedAt: Date.now() };
  }

  it.each(['active', 'closed'] as const)('eski ücretli raporun kalan hakkını korur: %s ilan', async status => {
    const { t, buyer, buyerId, listingId, reportId, inspectedAt } = await paidReport();
    await t.run(async ctx => {
      await ctx.db.patch(reportId, { conditionFingerprint: undefined, expired: undefined });
      await ctx.db.patch(listingId, { status });
    });
    vi.setSystemTime(inspectedAt + 1000);
    const report = await buyer.query(api.inspections.myInspectionForListing, { listingGameId: 'listing-inspection-1' });
    expect(report?.expiresAt).toBe(inspectedAt + INSPECTION_REPORT_VALIDITY_MS);
    expect((await buyer.mutation(api.inspections.beginInspection, { listingGameId: 'listing-inspection-1' })).requestId).toBeNull();
    expect(await buyer.mutation(api.inspections.runInspection, { listingGameId: 'listing-inspection-1' })).toBe(reportId);
    expect((await t.run(ctx => ctx.db.get(buyerId)))?.balance).toBe(92_500);
    vi.setSystemTime(inspectedAt + INSPECTION_REPORT_VALIDITY_MS);
    expect((await buyer.query(api.inspections.myInspectionForListing, { listingGameId: 'listing-inspection-1' }))!.expiresAt).toBeLessThanOrEqual(Date.now());
  });

  it.each(['snapshot', 'accident', 'maintenance'] as const)('gerçek değişim olan eski raporu geçerli saymaz: %s', async change => {
    const { t, buyer, reportId, inspectedAt } = await paidReport();
    await t.run(async ctx => {
      await ctx.db.patch(reportId, { conditionFingerprint: undefined });
      if (change === 'snapshot') {
        const condition = await ctx.db.query('vehicleConditions').withIndex('by_vehicle', q => q.eq('vehicleGameId', 'SSO-INSP-0001')).unique();
        await ctx.db.patch(condition!._id, { enginePercent: condition!.enginePercent - 1 });
      } else {
        await ctx.db.insert('vehicleEvents', { vehicleGameId: 'SSO-INSP-0001', type: change, title: 'Değişim', description: 'Değişim', createdAt: inspectedAt + 1 });
      }
    });
    expect((await buyer.query(api.inspections.myInspectionForListing, { listingGameId: 'listing-inspection-1' }))?.expiresAt).toBe(0);
  });

  it.each([false, true])('hurda fiyatı raporu geçersiz kılmaz; eski fingerprint=%s', async oldFingerprint => {
    const { t, buyer, reportId, inspectedAt } = await paidReport();
    await t.run(async ctx => {
      const condition = await ctx.db.query('vehicleConditions').withIndex('by_vehicle', q => q.eq('vehicleGameId', 'SSO-INSP-0001')).unique();
      if (oldFingerprint) {
        const { _id, _creationTime, vehicleGameId, ...state } = condition!;
        await ctx.db.patch(reportId, { conditionFingerprint: JSON.stringify(Object.entries({ ...state, scrapOffer: 100 }).sort(([a], [b]) => a.localeCompare(b))) });
      }
      await ctx.db.patch(condition!._id, { scrapOffer: 200 });
    });
    expect((await buyer.query(api.inspections.myInspectionForListing, { listingGameId: 'listing-inspection-1' }))?.expiresAt).toBe(inspectedAt + INSPECTION_REPORT_VALIDITY_MS);
  });

  it('başlatma kaydı olmadan bekleme atlanamaz', async () => {
    const { t, buyer, buyerId } = await setup();
    await expect(buyer.mutation(api.inspections.runInspection, { listingGameId: 'listing-inspection-1' })).rejects.toThrow('önce ekspertizi başlatın');
    expect((await t.run(ctx => ctx.db.get(buyerId)))?.balance).toBe(100_000);
  });

  it('beklerken kapanan ilana ücret veya rapor yazmaz', async () => {
    const { t, buyer, buyerId, listingId } = await setup();
    const request = await buyer.mutation(api.inspections.beginInspection, { listingGameId: 'listing-inspection-1' });
    vi.setSystemTime(request.readyAt);
    await t.run(ctx => ctx.db.patch(listingId, { status: 'closed' }));
    await expect(buyer.mutation(api.inspections.runInspection, { listingGameId: 'listing-inspection-1', requestId: request.requestId! })).rejects.toThrow('ücreti alınmadı');
    await expect(buyer.mutation(api.inspections.runInspection, { listingGameId: 'listing-inspection-1', requestId: request.requestId! })).rejects.toMatchObject({ data: { code: 'INSPECTION_CANCELLED' } });
    expect((await t.run(ctx => ctx.db.get(buyerId)))?.balance).toBe(100_000);
    expect(await buyer.query(api.inspections.myInspectionForListing, { listingGameId: 'listing-inspection-1' })).toBeNull();
  });

  it('satıcı ücretli raporu paylaşabilir; hasar değişince paylaşım ve kişisel rapor geçersizleşir', async () => {
    const { t, buyer, buyerId, listingId } = await setup();
    await t.run(async ctx => {
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'SSO-INSP-0001')).unique();
      await ctx.db.patch(vehicle!._id, { ownerId: buyerId, ownerType: 'player' });
      await ctx.db.patch(listingId, { sellerId: buyerId, sellerType: 'player' });
    });
    await expect(buyer.mutation(api.listings.setInspectionShared, { gameId: 'listing-inspection-1', shared: true })).rejects.toThrow('satın alın');
    const request = await buyer.mutation(api.inspections.beginInspection, { listingGameId: 'listing-inspection-1' });
    vi.setSystemTime(request.readyAt);
    const reportId = await buyer.mutation(api.inspections.runInspection, { listingGameId: 'listing-inspection-1', requestId: request.requestId! });
    await buyer.mutation(api.listings.setInspectionShared, { gameId: 'listing-inspection-1', shared: true });
    expect(await t.query(api.inspections.sharedForListing, { listingGameId: 'listing-inspection-1', now: Date.now() })).not.toBeNull();
    await t.run(ctx => ctx.db.patch(reportId, { expired: undefined }));
    expect(await t.query(api.inspections.sharedForListing, { listingGameId: 'listing-inspection-1', now: Date.now() })).toBeNull();
    await t.run(ctx => ctx.db.patch(reportId, { expired: false }));
    expect(await t.query(api.inspections.sharedForListing, { listingGameId: 'listing-inspection-1' })).toBeNull();
    const report = await t.run(ctx => ctx.db.get(reportId));
    vi.setSystemTime(report!.inspectedAt + INSPECTION_REPORT_VALIDITY_MS + 1);
    expect(await t.query(api.inspections.sharedForListing, { listingGameId: 'listing-inspection-1' })).toBeNull();
    vi.setSystemTime(report!.inspectedAt);
    await t.run(async ctx => {
      const condition = await ctx.db.query('vehicleConditions').withIndex('by_vehicle', q => q.eq('vehicleGameId', 'SSO-INSP-0001')).unique();
      await ctx.db.patch(condition!._id, { damageVersion: 1 });
    });
    expect(await t.query(api.inspections.sharedForListing, { listingGameId: 'listing-inspection-1', now: Date.now() })).toBeNull();
    expect((await buyer.query(api.inspections.myInspectionForListing, { listingGameId: 'listing-inspection-1' }))?.expiresAt).toBe(0);
    await expect(buyer.mutation(api.listings.setInspectionShared, { gameId: 'listing-inspection-1', shared: true })).rejects.toThrow('satın alın');
  });

  it('kalıcı hurda kaydı eski sahiplik dizisinden bağımsız rapora eklenir', async () => {
    const { t, buyer } = await setup();
    await t.run(async ctx => {
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'SSO-INSP-0001')).unique();
      await ctx.db.patch(vehicle!._id, { availability: { hasScrapHistory: true, hasUnrepairedDamage: false, partsOnly: false, updatedAt: Date.now() } });
    });
    const request = await buyer.mutation(api.inspections.beginInspection, { listingGameId: 'listing-inspection-1' });
    vi.setSystemTime(request.readyAt);
    await buyer.mutation(api.inspections.runInspection, { listingGameId: 'listing-inspection-1', requestId: request.requestId! });
    expect((await buyer.query(api.inspections.myInspectionForListing, { listingGameId: 'listing-inspection-1' }))?.condition.scrapNote).toContain('hurdalık geçmişine');
  });

  it('araç maliyetini yalnız mevcut sahibi görür', async () => {
    const { t, buyer, buyerId, other } = await setup();
    await t.run(async ctx => {
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', 'SSO-INSP-0001')).unique();
      await ctx.db.patch(vehicle!._id, { ownerId: buyerId, ownerType: 'player' });
    });
    expect((await buyer.query(api.vehicles.get, { gameId: 'SSO-INSP-0001' }))?.lastSalePrice).toBe(1_000_000);
    expect((await other.query(api.vehicles.get, { gameId: 'SSO-INSP-0001' }))?.lastSalePrice).toBe(0);
    expect((await t.query(api.vehicles.get, { gameId: 'SSO-INSP-0001' }))?.ownershipHistory).toEqual([]);
  });

  it('eski sahip güncel hasar ve onarım bilgisini alamaz', async () => {
    const { t, buyer, buyerId } = await setup();
    await t.run(async ctx => {
      await ctx.db.insert('vehicleEvents', { vehicleGameId: 'SSO-INSP-0001', playerId: buyerId, type: 'accident', title: 'Kaza', description: 'Hasar', createdAt: Date.now() });
    });
    const result = await buyer.query(api.vehicles.myVehicleEventsPaged, { paginationOpts: { cursor: null, numItems: 10 } });
    expect(result.page).toEqual([]);
    expect((await buyer.query(api.vehicles.eventsPaged, { vehicleGameId: 'SSO-INSP-0001', paginationOpts: { cursor: null, numItems: 10 } })).page).toEqual([]);
  });

  it('raporun süresi sunucuda biter, yenilenen raporu eski zamanlayıcı kapatamaz', async () => {
    const { t, buyer } = await setup();
    const request = await buyer.mutation(api.inspections.beginInspection, { listingGameId: 'listing-inspection-1' });
    vi.setSystemTime(request.readyAt);
    const id = await buyer.mutation(api.inspections.runInspection, { listingGameId: 'listing-inspection-1', requestId: request.requestId! });
    const oldTime = Date.now();
    vi.setSystemTime(oldTime + INSPECTION_REPORT_VALIDITY_MS);
    await t.mutation(internal.inspections.expireReport, { reportId: id, inspectedAt: oldTime });
    expect((await t.run(ctx => ctx.db.get(id)))?.expired).toBe(true);
    const next = await buyer.mutation(api.inspections.beginInspection, { listingGameId: 'listing-inspection-1' });
    vi.setSystemTime(next.readyAt);
    await buyer.mutation(api.inspections.runInspection, { listingGameId: 'listing-inspection-1', requestId: next.requestId! });
    await t.mutation(internal.inspections.expireReport, { reportId: id, inspectedAt: oldTime });
    expect((await t.run(ctx => ctx.db.get(id)))?.expired).toBe(false);
  });
  it('aktif ilan için ücreti yalnızca bir kez düşer', async () => {
    const { t, buyer, buyerId } = await setup();
    const request = await buyer.mutation(api.inspections.beginInspection, { listingGameId: 'listing-inspection-1' });
    expect(request.requestId).not.toBeNull();
    expect((await t.run((ctx) => ctx.db.get(buyerId)))?.balance).toBe(100_000);

    await expect(buyer.mutation(api.inspections.runInspection, {
      listingGameId: 'listing-inspection-1',
      requestId: request.requestId!,
    })).rejects.toThrow('henüz tamamlanmadı');

    vi.setSystemTime(request.readyAt);
    const completed = await Promise.all([
      buyer.mutation(api.inspections.runInspection, { listingGameId: 'listing-inspection-1', requestId: request.requestId! }),
      buyer.mutation(api.inspections.runInspection, { listingGameId: 'listing-inspection-1', requestId: request.requestId! }),
    ]);

    expect(completed[0]).toEqual(completed[1]);
    const state = await t.run(async (ctx) => ({
      player: await ctx.db.get(buyerId),
      reports: await ctx.db.query('inspections').withIndex('by_listing_requester', (q) => q.eq('listingGameId', 'listing-inspection-1').eq('requestedBy', buyerId)).take(5),
      requests: await ctx.db.query('inspectionRequests').withIndex('by_listingGameId_and_requestedBy', (q) => q.eq('listingGameId', 'listing-inspection-1').eq('requestedBy', buyerId)).take(5),
    }));
    expect(state.reports).toHaveLength(1);
    expect(state.requests).toHaveLength(0);
    expect(state.player?.balance).toBe(92_500);
  });

  it('başka oyuncunun başlangıç kaydını kabul etmez', async () => {
    const { buyer, other } = await setup();
    const request = await buyer.mutation(api.inspections.beginInspection, { listingGameId: 'listing-inspection-1' });
    vi.setSystemTime(request.readyAt);
    await expect(other.mutation(api.inspections.runInspection, {
      listingGameId: 'listing-inspection-1',
      requestId: request.requestId!,
    })).rejects.toThrow('ait değil');
  });

  it('raporu 24 saat geçerli tutar ve geçerli raporu yeniden ücretlendirmez', async () => {
    const { t, buyer, buyerId } = await setup();
    const request = await buyer.mutation(api.inspections.beginInspection, { listingGameId: 'listing-inspection-1' });
    vi.setSystemTime(request.readyAt);
    const first = await buyer.mutation(api.inspections.runInspection, {
      listingGameId: 'listing-inspection-1',
      requestId: request.requestId!,
    });
    const duplicate = await buyer.mutation(api.inspections.runInspection, { listingGameId: 'listing-inspection-1' });
    expect(duplicate).toBe(first);
    expect((await t.run((ctx) => ctx.db.get(buyerId)))?.balance).toBe(92_500);

    const reports = await buyer.query(api.inspections.myReportsPaged, {
      paginationOpts: { cursor: null, numItems: 10 },
    });
    expect(reports.page[0].expiresAt - new Date(reports.page[0].inspectedAt).getTime()).toBe(INSPECTION_REPORT_VALIDITY_MS);
    expect(request.readyAt - request.startedAt).toBe(INSPECTION_DURATION_MS);
  });
});
