import { convexTest } from 'convex-test';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { api, internal } from './_generated/api';
import { Id } from './_generated/dataModel';
import schema from './schema';
import { modules } from './test.setup';
import { LISTING_EDIT_APPROVAL_TTL_MS } from '../shared/listingEdits';
import { conditionFingerprint, ensureVehicleCondition } from './lib/inspection';

async function createPlayer(t: ReturnType<typeof convexTest>, name: string, gallery = false) {
  const userId = await t.run((ctx) => ctx.db.insert('users', { email: `${name}@example.com` }));
  const playerId = await t.run((ctx) => ctx.db.insert('players', {
    userId,
    role: 'player' as const,
    displayName: name,
    username: name.toLocaleLowerCase('tr-TR'),
    avatarInitials: name.slice(0, 2).toUpperCase(),
    city: 'İstanbul',
    balance: 10_000_000,
    xp: 0,
    level: gallery ? 15 : 5,
    levelTitle: 'Sürücü',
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
    ...(gallery ? { gallery: {
      id: `gallery-${name}`,
      name: `${name} Galeri`,
      slug: name.toLocaleLowerCase('tr-TR'),
      description: '',
      foundedAt: Date.now(),
      theme: 'classic',
      logoText: 'TG',
      ownedCustomizationIds: [],
      equippedCustomizationIds: [],
    } } : {}),
  }));
  return { playerId, client: t.withIdentity({ subject: userId }) };
}

async function createVehicleAndListing(
  t: ReturnType<typeof convexTest>,
  galleryId: Id<'players'>,
  ownerId: Id<'players'>,
  suffix: string,
) {
  const vehicleGameId = `vehicle-${suffix}`;
  const vehicleId = await t.run((ctx) => ctx.db.insert('vehicles', {
    gameId: vehicleGameId,
    brand: 'Auron', model: 'A5', trim: 'Prime', year: 2024, mileage: 12_000,
    color: 'blue', colorName: 'Mavi', fuel: 'Benzin', transmission: 'Otomatik',
    marketValue: 2_000_000, lastSalePrice: 1_900_000, rarity: 'standard',
    ownerType: 'player' as const, ownerId, ownerName: 'Araç Sahibi',
    ownershipHistory: [], createdAt: Date.now(),
  }));
  const listingGameId = `listing-${suffix}`;
  await t.run((ctx) => ctx.db.insert('listings', {
    gameId: listingGameId,
    vehicleGameId,
    title: 'Eski başlık',
    brand: 'Auron', model: 'A5', trim: 'Prime', year: 2024, mileage: 12_000,
    price: 2_000_000, location: 'İstanbul', description: 'Eski açıklama',
    sellerType: 'player' as const, sellerId: galleryId, sellerName: 'Test Galeri', sellerRating: 5,
    status: 'active' as const, fuel: 'Benzin', transmission: 'Otomatik', color: 'blue',
    consignedById: ownerId, listedByGalleryId: galleryId, inspectionShared: false,
    postedAtLabel: 'Bugün', publishedAt: Date.now(),
  }));
  await t.run(async ctx => {
    const vehicle = await ctx.db.get(vehicleId);
    const condition = await ensureVehicleCondition(ctx, vehicle!);
    await ctx.db.insert('inspections', {
      listingGameId, vehicleGameId, requestedBy: galleryId, fee: 8_000, inspectedAt: Date.now(),
      conditionFingerprint: conditionFingerprint(condition),
      condition: {
        enginePercent: condition.enginePercent, transmissionPercent: condition.transmissionPercent,
        bodyPercent: condition.bodyPercent, paintedParts: condition.paintedParts, replacedParts: condition.replacedParts,
        damageRecord: condition.damageRecord, airbagStatus: condition.airbagStatus,
        mileageVerified: condition.mileageVerified, overallPercent: condition.overallPercent,
      },
    });
  });
  return { vehicleGameId, listingGameId };
}

const proposed = {
  title: 'Yeni ilan başlığı',
  price: 1_850_000,
  location: 'Ankara',
  description: 'Yeni açıklama',
  inspectionShared: true,
};

afterEach(() => vi.useRealTimers());

describe('galeri ilan düzenleme onayı', () => {
  it('fiyat ekranı güncel piyasa değerini yalnız ilanı yöneten satıcıya gösterir', async () => {
    const t = convexTest(schema, modules);
    const gallery = await createPlayer(t, 'DegerGaleri', true);
    const owner = await createPlayer(t, 'DegerSahibi');
    const outsider = await createPlayer(t, 'DigerOyuncu');
    const { vehicleGameId, listingGameId } = await createVehicleAndListing(t, gallery.playerId, owner.playerId, 'market-value');

    expect(await gallery.client.query(api.listings.priceContext, { gameId: listingGameId }))
      .toEqual({ marketValue: 2_000_000 });
    expect(await owner.client.query(api.listings.priceContext, { gameId: listingGameId })).toBeNull();
    expect(await outsider.client.query(api.listings.priceContext, { gameId: listingGameId })).toBeNull();

    await t.run(async ctx => {
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', vehicleGameId)).unique();
      await ctx.db.patch(vehicle!._id, { marketValue: 2_250_000 });
    });
    expect(await gallery.client.query(api.listings.priceContext, { gameId: listingGameId }))
      .toEqual({ marketValue: 2_250_000 });
    await t.run(async ctx => {
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', vehicleGameId)).unique();
      await ctx.db.patch(vehicle!._id, { marketValue: 0 });
    });
    expect(await gallery.client.query(api.listings.priceContext, { gameId: listingGameId }))
      .toEqual({ marketValue: null });
  });

  it('konsinye değişikliğini araç sahibinin onayına gönderir ve yalnızca bir kez uygular', async () => {
    const t = convexTest(schema, modules);
    const gallery = await createPlayer(t, 'Galerici', true);
    const owner = await createPlayer(t, 'Sahip');
    const { listingGameId } = await createVehicleAndListing(t, gallery.playerId, owner.playerId, 'approve');

    const submitted = await gallery.client.mutation(api.listingEdits.submit, { listingGameId, proposed });
    expect(submitted.mode).toBe('pending');
    if (submitted.mode !== 'pending') throw new Error('Bekleyen istek oluşturulmadı.');

    const first = await owner.client.mutation(api.listingEdits.respond, { requestId: submitted.requestId, decision: 'approve' });
    const second = await owner.client.mutation(api.listingEdits.respond, { requestId: submitted.requestId, decision: 'approve' });
    expect(first).toBe('approved');
    expect(second).toBe('approved');
    await t.run(async (ctx) => {
      const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', listingGameId)).unique();
      expect(listing).toMatchObject(proposed);
      expect(listing?.consignmentMinimumSalePrice).toBe(proposed.price);
    });
  });

  it('24 saat dolunca fiyat değişikliğini onaysız uygulamaz', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-14T12:00:00Z'));
    const t = convexTest(schema, modules);
    const gallery = await createPlayer(t, 'OtoGaleri', true);
    const owner = await createPlayer(t, 'OtoSahip');
    const { listingGameId } = await createVehicleAndListing(t, gallery.playerId, owner.playerId, 'auto');

    const submitted = await gallery.client.mutation(api.listingEdits.submit, { listingGameId, proposed });
    if (submitted.mode !== 'pending') throw new Error('Bekleyen istek oluşturulmadı.');
    vi.advanceTimersByTime(LISTING_EDIT_APPROVAL_TTL_MS + 1);
    const status = await t.mutation(internal.listingEdits.autoApprove, { requestId: submitted.requestId });
    expect(status).toBe('cancelled');
    await t.run(async (ctx) => {
      const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', listingGameId)).unique();
      expect(listing?.price).toBe(2_000_000);
      expect(listing?.consignmentMinimumSalePrice).toBeUndefined();
      expect(listing?.inspectionShared).toBe(false);
    });
  });

  it('fiyat dışındaki düzenlemeyi süre sonunda otomatik onaylar', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-14T12:00:00Z'));
    const t = convexTest(schema, modules);
    const gallery = await createPlayer(t, 'MetinGaleri', true);
    const owner = await createPlayer(t, 'MetinSahip');
    const { listingGameId } = await createVehicleAndListing(t, gallery.playerId, owner.playerId, 'auto-text');

    const submitted = await gallery.client.mutation(api.listingEdits.submit, {
      listingGameId,
      proposed: { ...proposed, price: 2_000_000 },
    });
    if (submitted.mode !== 'pending') throw new Error('Bekleyen istek oluşturulmadı.');
    vi.advanceTimersByTime(LISTING_EDIT_APPROVAL_TTL_MS + 1);
    expect(await t.mutation(internal.listingEdits.autoApprove, { requestId: submitted.requestId }))
      .toBe('auto_approved');
    await t.run(async (ctx) => {
      const listing = await ctx.db.query('listings').withIndex('by_gameId', (q) => q.eq('gameId', listingGameId)).unique();
      expect(listing?.title).toBe(proposed.title);
      expect(listing?.price).toBe(2_000_000);
      expect(listing?.consignmentMinimumSalePrice).toBeUndefined();
    });
  });

  it('galerinin kendi aracındaki değişikliği bekletmeden uygular', async () => {
    const t = convexTest(schema, modules);
    const gallery = await createPlayer(t, 'Kendi', true);
    const { listingGameId } = await createVehicleAndListing(t, gallery.playerId, gallery.playerId, 'direct');

    const result = await gallery.client.mutation(api.listingEdits.submit, { listingGameId, proposed });
    expect(result).toEqual({ mode: 'applied', requestId: null });
    await t.run(async (ctx) => {
      const requests = await ctx.db.query('listingEditRequests').withIndex('by_requesterId_and_status', (q) => q.eq('requesterId', gallery.playerId).eq('status', 'pending')).collect();
      expect(requests).toHaveLength(0);
    });
  });
});
