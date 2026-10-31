import { describe, expect, it } from 'vitest';
import { convexTest } from 'convex-test';
import { api, internal } from './_generated/api';
import { Id } from './_generated/dataModel';
import schema from './schema';

const modules = import.meta.glob('./**/*.*s');

const playerDocument = (userId: Id<'users'>, username: string) => ({
  userId,
  username,
  displayName: username,
  avatarInitials: username.substring(0, 2).toUpperCase(),
  avatarStyle: 'driver',
  unlockedAvatarStyles: ['driver'],
  city: 'Test City',
  balance: 10_000_000,
  xp: 15000,
  level: 25,
  levelTitle: 'Pazar Ustası',
  reputationRating: 4.8,
  reputationReviewCount: 15,
  purchaseCount: 20,
  saleCount: 20,
  successfulSaleCount: 18,
  totalTradeVolume: 50_000_000,
  totalProfit: 5_000_000,
  followerCount: 120,
  followingPlayerIds: [],
  achievements: [],
  profileFrame: 'standard',
  unlockedProfileFrames: ['standard'],
  showcaseVehicleIds: [],
  locale: 'tr' as const,
  tutorialVersion: 1,
  tutorialCompletedSteps: [],
  createdAt: Date.now(),
});

describe('Admin System Logic', () => {
  it('allows admins to perform admin actions and blocks normal players', async () => {
    const t = convexTest(schema, modules);
    const regularUserId = await t.run(async (ctx) => await ctx.db.insert('users', {}));
    const adminUserId = await t.run(async (ctx) => await ctx.db.insert('users', { email: 'admin@test.com' }));

    // Mock Players
    const adminSessionId = await t.run(async (ctx) => {
      await ctx.db.insert('players', { ...playerDocument(regularUserId, 'RegularPlayer'), role: 'player' });
      const adminPlayerId = await ctx.db.insert('players', { ...playerDocument(adminUserId, 'AdminPlayer'), role: 'admin' });
      const sessionId = await ctx.db.insert('authSessions', { userId: adminUserId, expirationTime: Date.now() + 86_400_000 });
      await ctx.db.insert('adminWebSessions', { playerId: adminPlayerId, authSessionId: sessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 86_400_000 });
      return sessionId;
    });

    const clientRegular = t.withIdentity({ subject: regularUserId });
    const clientAdmin = t.withIdentity({ subject: `${adminUserId}|${adminSessionId}` });

    const paginationOpts = { cursor: null, numItems: 20 };
    await expect(clientRegular.query(api.catalog.listPaged, { paginationOpts })).rejects.toThrow('admin');
    await expect(clientRegular.query(api.catalog.listForPhotosPaged, { paginationOpts })).rejects.toThrow('admin');
    expect((await clientAdmin.query(api.catalog.listPaged, { paginationOpts })).page).toEqual([]);

    // 1. Announcements (Duyurular)
    await expect(clientRegular.mutation(api.announcements.create, {
      title: 'Normal Player Title',
      body: 'Body',
      kind: 'info',
    })).rejects.toThrow('admin');

    const announcementId = await clientAdmin.mutation(api.announcements.create, {
      title: 'Admin System Maintenance',
      body: 'Maintenance will occur tonight.',
      kind: 'info',
      notify: false,
    });
    expect(announcementId).toBeTruthy();

    const activeAnnouncements = await clientRegular.query(api.announcements.active);
    expect(activeAnnouncements).toHaveLength(1);
    expect(activeAnnouncements[0].title).toBe('Admin System Maintenance');

    // 2. System Vehicles (Sistem Araçları Üretimi)
    const draft = {
      brand: 'TestBrand',
      model: 'TestModel',
      trim: 'TestTrim',
      year: 2024,
      mileage: 0,
      color: 'Kırmızı',
      colorName: 'Kan Kırmızı',
      fuel: 'Elektrik',
      transmission: 'Otomatik',
      bodyType: 'Sedan',
      motorPower: 500,
      engineVolume: 0,
      traction: '4x4',
      marketValue: 3_000_000,
      salePrice: 2_800_000,
      rarity: 'standard' as const,
      publishAsListing: false,
    };

    await expect(clientRegular.mutation(api.admin.createSystemVehicle, { draft: { ...draft, engineVolume: 0 } as any })).rejects.toThrow('admin');

    await clientAdmin.mutation(api.admin.createSystemVehicle, { draft: { ...draft, engineVolume: 0 } as any });

    // Verify vehicle was created
    const systemVehicles = await t.run(async (ctx) => {
      return ctx.db.query('vehicles').collect();
    });
    expect(systemVehicles.length).toBe(1);
    expect(systemVehicles[0].ownerType).toBe('system');

    // 3. Force Remove Listing
    const listingId = await t.run(async (ctx) => {
      const p = await ctx.db.query('players').withIndex('by_user', q => q.eq('userId', regularUserId)).unique();
      const v = await ctx.db.query('vehicles').unique();
      await ctx.db.patch(v!._id, { ownerType: 'player', ownerId: p!._id, ownerName: p!.displayName });

      await ctx.db.insert('listings', {
        gameId: 'LIST-1234',
        vehicleGameId: v!.gameId,
        sellerId: p!._id,
        sellerName: p!.displayName,
        brand: v!.brand,
        model: v!.model,
        trim: v!.trim,
        year: v!.year,
        mileage: v!.mileage,
        price: 3_000_000,
        location: 'Istanbul',
        sellerType: 'player',
        sellerRating: 5.0,
        status: 'active',
        publishedAt: Date.now(),
        postedAtLabel: 'Bugün',
        color: v!.color,
        transmission: v!.transmission,
        fuel: v!.fuel,
        bodyType: v!.bodyType,
        category: v!.category,
        categoryLabel: v!.categoryLabel,
      });
      return 'LIST-1234';
    });

    await expect(clientRegular.mutation(api.admin.forceRemoveListing, { gameId: listingId })).rejects.toThrow('admin');

    await clientAdmin.mutation(api.admin.forceRemoveListing, { gameId: listingId });

    // Verify listing is closed
    await t.run(async (ctx) => {
      const l = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', listingId)).unique();
      expect(l!.status).toBe('closed');
    });

    // 4. Reports (Şikayetler)
    const reportId = await t.run(async (ctx) => {
      const p = await ctx.db.query('players').withIndex('by_user', q => q.eq('userId', regularUserId)).unique();
      return ctx.db.insert('reports', {
        reporterId: p!._id,
        listingGameId: listingId,
        reason: 'spam',
        note: 'This is spam.',
        status: 'open',
        createdAt: Date.now(),
      });
    });

    await expect(clientRegular.mutation(api.reports.markListingReviewed, {
      reportId,
      action: 'removed',
      note: 'Spam removed',
    })).rejects.toThrow('admin');

    await clientAdmin.mutation(api.reports.markListingReviewed, {
      reportId,
      action: 'removed',
      note: 'Spam removed',
    });

    // Verify report is reviewed and notification is sent
    await t.run(async (ctx) => {
      const r = await ctx.db.get(reportId);
      expect(r!.status).toBe('reviewed');
      expect(r!.resolutionAction).toBe('removed');

      const p = await ctx.db.query('players').withIndex('by_user', q => q.eq('userId', regularUserId)).unique();
      const notifications = await ctx.db.query('notifications').withIndex('by_player', q => q.eq('playerId', p!._id)).collect();
      expect(notifications.some(n => n.type === 'report_resolved')).toBe(true);
    });
  });
});

describe('Admin bulk system generation', () => {
  async function setup() {
    const t = convexTest(schema, modules);
    const playerUserId = await t.run(async (ctx) => ctx.db.insert('users', {}));
    const adminUserId = await t.run(async (ctx) => ctx.db.insert('users', {}));
    const adminSessionId = await t.run(async (ctx) => {
      await ctx.db.insert('players', { ...playerDocument(playerUserId, 'Player'), role: 'player' });
      const adminPlayerId = await ctx.db.insert('players', { ...playerDocument(adminUserId, 'Admin'), role: 'admin' });
      const sessionId = await ctx.db.insert('authSessions', { userId: adminUserId, expirationTime: Date.now() + 86_400_000 });
      await ctx.db.insert('adminWebSessions', { playerId: adminPlayerId, authSessionId: sessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 86_400_000 });
      await ctx.db.insert('vehicleCatalog', {
        brand: 'TestBrand',
        model: 'TestModel',
        model3d: 'test-model',
        category: 'automobile',
        bodyType: 'Sedan',
        defaultFuel: 'Benzin',
        defaultTransmission: 'Otomatik',
        baseMarketValue: 1_000_000,
        yearsData: [
          { year: 2023, marketValue: 900_000 },
          { year: 2024, marketValue: 1_000_000 },
        ],
        createdAt: 1,
      });
      return sessionId;
    });
    return {
      t,
      player: t.withIdentity({ subject: playerUserId }),
      admin: t.withIdentity({ subject: `${adminUserId}|${adminSessionId}` }),
    };
  }

  it('denies anonymous and player callers', async () => {
    const { t, player } = await setup();
    await expect(t.mutation(api.admin.generateBulkAction, {
      idempotencyKey: 'anonymous-attempt',
    })).rejects.toThrow();
    await expect(player.mutation(api.admin.generateBulkAction, {
      idempotencyKey: 'player-attempt',
    })).rejects.toThrow('admin');
  });

  it('starts once, reuses an active job, and completes in scheduled batches', async () => {
    const { t, admin } = await setup();
    const first = await admin.mutation(api.admin.generateBulkAction, {
      idempotencyKey: 'bulk-test-1',
      targetPerYear: 2,
      batchSize: 2,
    });
    expect(first.reused).toBe(false);
    expect(first.status).toBe('queued');

    const sameKey = await admin.mutation(api.admin.generateBulkAction, {
      idempotencyKey: 'bulk-test-1',
      targetPerYear: 2,
      batchSize: 2,
    });
    expect(sameKey).toEqual({ ...first, reused: true });

    const concurrent = await admin.mutation(api.admin.generateBulkAction, {
      idempotencyKey: 'bulk-test-2',
      targetPerYear: 2,
      batchSize: 2,
    });
    expect(concurrent.jobId).toBe(first.jobId);
    expect(concurrent.reused).toBe(true);

    const firstBatch = await t.mutation(internal.admin.processBulkGenerationBatch, { jobId: first.jobId });
    expect(firstBatch).toEqual({ completed: false, created: 2, processed: 2 });
    expect(await admin.query(api.admin.bulkGenerationStatus, { jobId: first.jobId })).toMatchObject({
      status: 'running',
      processed: 2,
      created: 2,
    });

    await t.finishAllScheduledFunctions(() => {});

    const status = await admin.query(api.admin.bulkGenerationStatus, { jobId: first.jobId });
    expect(status).toMatchObject({ status: 'completed', processed: 4, created: 4, skipped: 0 });
    await t.run(async (ctx) => {
      expect(await ctx.db.query('systemGenerationSlots').collect()).toHaveLength(4);
      expect(await ctx.db.query('vehicles').collect()).toHaveLength(4);
      expect(await ctx.db.query('listings').collect()).toHaveLength(4);
      const actions = await ctx.db.query('adminActions').withIndex('by_created').collect();
      expect(actions.map((entry) => entry.action)).toEqual([
        'start_system_generation',
        'complete_system_generation',
      ]);
    });
  });

  it('skips previously filled target slots when a later job runs', async () => {
    const { t, admin } = await setup();
    const first = await admin.mutation(api.admin.generateBulkAction, {
      idempotencyKey: 'first-fill',
      targetPerYear: 1,
      batchSize: 1,
    });
    await t.finishAllScheduledFunctions(() => {});
    expect((await admin.query(api.admin.bulkGenerationStatus, { jobId: first.jobId }))?.created).toBe(2);

    const second = await admin.mutation(api.admin.generateBulkAction, {
      idempotencyKey: 'second-fill',
      targetPerYear: 1,
      batchSize: 1,
    });
    await t.finishAllScheduledFunctions(() => {});
    expect(await admin.query(api.admin.bulkGenerationStatus, { jobId: second.jobId })).toMatchObject({
      status: 'completed',
      created: 0,
      skipped: 2,
    });
  });
});

describe('Admin bounded per-brand generation', () => {
  it('creates the requested count for each known brand and rejects unsafe input', async () => {
    const t = convexTest(schema, modules);
    const adminUserId = await t.run(async (ctx) => ctx.db.insert('users', {}));
    const adminSessionId = await t.run(async (ctx) => {
      const adminPlayerId = await ctx.db.insert('players', { ...playerDocument(adminUserId, 'Admin'), role: 'admin' });
      const sessionId = await ctx.db.insert('authSessions', { userId: adminUserId, expirationTime: Date.now() + 86_400_000 });
      await ctx.db.insert('adminWebSessions', { playerId: adminPlayerId, authSessionId: sessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 86_400_000 });
      for (const [brand, model, createdAt] of [
        ['BrandA', 'A1', 1],
        ['BrandA', 'A2', 2],
        ['BrandB', 'B1', 3],
      ] as const) {
        await ctx.db.insert('vehicleCatalog', {
          brand,
          model,
          model3d: `${brand}-${model}`.toLowerCase(),
          category: 'automobile',
          bodyType: 'Sedan',
          defaultFuel: 'Benzin',
          defaultTransmission: 'Otomatik',
          baseMarketValue: 1_000_000,
          createdAt,
        });
      }
      return sessionId;
    });
    const admin = t.withIdentity({ subject: `${adminUserId}|${adminSessionId}` });

    const brandJob = await admin.mutation(api.admin.generateRandom, {
      kind: 'vehicle-sale',
      idempotencyKey: 'brand-random-job',
      perBrand: [
        { brand: 'BrandA', count: 3 },
        { brand: 'BrandB', count: 2 },
      ],
    });
    expect(brandJob).toMatchObject({ total: 5, status: 'queued', reused: false, kind: 'vehicle-sale' });
    await t.finishAllScheduledFunctions(() => undefined);

    await t.run(async (ctx) => {
      const listings = await ctx.db.query('listings').collect();
      expect(listings.filter((listing) => listing.brand === 'BrandA')).toHaveLength(3);
      expect(listings.filter((listing) => listing.brand === 'BrandB')).toHaveLength(2);
    });

    await expect(admin.mutation(api.admin.generateRandom, {
      kind: 'vehicle-sale',
      idempotencyKey: 'unknown-brand-job',
      perBrand: [{ brand: 'Unknown', count: 1 }],
    })).rejects.toThrow('Katalogda marka bulunamadı');
    await expect(admin.mutation(api.admin.generateRandom, {
      kind: 'vehicle-sale',
      idempotencyKey: 'too-many-brand-job',
      perBrand: [
        { brand: 'BrandA', count: 150 },
        { brand: 'BrandB', count: 51 },
      ],
    })).rejects.toThrow('en fazla 200');
    await expect(admin.mutation(api.admin.generateRandom, {
      kind: 'vehicle-sale',
      idempotencyKey: 'duplicate-brand-job',
      perBrand: [
        { brand: 'BrandA', count: 1 },
        { brand: 'BrandA', count: 1 },
      ],
    })).rejects.toThrow('birden fazla');
  });

  it('combines brand and exact model counts while rotating listing covers', async () => {
    const t = convexTest(schema, modules);
    const adminUserId = await t.run(async (ctx) => ctx.db.insert('users', {}));
    const setup = await t.run(async (ctx) => {
      const adminPlayerId = await ctx.db.insert('players', { ...playerDocument(adminUserId, 'Admin'), role: 'admin' });
      const sessionId = await ctx.db.insert('authSessions', { userId: adminUserId, expirationTime: Date.now() + 86_400_000 });
      await ctx.db.insert('adminWebSessions', { playerId: adminPlayerId, authSessionId: sessionId, verifiedAt: Date.now(), verifiedUntil: Date.now() + 86_400_000 });
      const photos = [];
      for (let index = 0; index < 4; index += 1) photos.push(await ctx.storage.store(new Blob([`photo-${index}`], { type: 'image/png' })));
      const exactModelId = await ctx.db.insert('vehicleCatalog', {
        brand: 'ExactBrand', model: 'ExactModel', model3d: 'exact-model', category: 'automobile', bodyType: 'Sedan',
        defaultFuel: 'Benzin', defaultTransmission: 'Otomatik', baseMarketValue: 1_000_000, photos, createdAt: 1,
      });
      await ctx.db.insert('vehicleCatalog', {
        brand: 'RandomBrand', model: 'RandomModel', model3d: 'random-model', category: 'automobile', bodyType: 'Sedan',
        defaultFuel: 'Benzin', defaultTransmission: 'Otomatik', baseMarketValue: 1_000_000, createdAt: 2,
      });
      return { sessionId, exactModelId, photos };
    });
    const admin = t.withIdentity({ subject: `${adminUserId}|${setup.sessionId}` });

    const mixedJob = await admin.mutation(api.admin.generateRandom, {
      kind: 'vehicle-sale',
      idempotencyKey: 'mixed-random-job',
      perBrand: [{ brand: 'RandomBrand', count: 2 }],
      perModel: [{ catalogId: setup.exactModelId, count: 4 }],
    });
    expect(mixedJob).toMatchObject({ total: 6, status: 'queued', reused: false, kind: 'vehicle-sale' });
    await t.finishAllScheduledFunctions(() => undefined);

    await t.run(async (ctx) => {
      const listings = await ctx.db.query('listings').collect();
      const exact = listings.filter((listing) => listing.model === 'ExactModel');
      expect(exact).toHaveLength(4);
      expect(listings.filter((listing) => listing.brand === 'RandomBrand')).toHaveLength(2);
      expect(new Set(exact.map((listing) => String(listing.mediaStorageIds?.[0])))).toEqual(new Set(setup.photos.map(String)));
      for (const listing of exact) {
        expect(new Set(listing.mediaStorageIds?.map(String))).toEqual(new Set(setup.photos.map(String)));
      }
    });

    await expect(admin.mutation(api.admin.generateRandom, {
      kind: 'vehicle-sale',
      idempotencyKey: 'duplicate-model-job',
      perModel: [
        { catalogId: setup.exactModelId, count: 1 },
        { catalogId: setup.exactModelId, count: 1 },
      ],
    })).rejects.toThrow('birden fazla');
  });
});
