import { convexTest } from "convex-test";
import { expect, test, describe } from "vitest";
import schema from "./schema";
import { api } from "./_generated/api";
import { deterministicRepairRoll } from "./lib/vehicleDamage";

const modules = import.meta.glob('./**/*.*s');

describe("Scrapyard Mechanics (Hurdalık Sistemi)", () => {
  test("Only heavily damaged vehicles can be scrapped", async () => {
    const t = convexTest(schema, modules);

    // Create a mock user
    const userId = await t.run(async (ctx) => await ctx.db.insert("users", {}));
    const playerId = await t.run(async (ctx) => {
      return await ctx.db.insert("players", {
        userId: userId,
        role: "player",
        displayName: "Test Player",
        username: "testplayer",
        city: "Istanbul",
        balance: 1000000,
        xp: 0,
        level: 1,
        levelTitle: "Çırak",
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
        profileFrame: "default",
        unlockedProfileFrames: ["default"],
        showcaseVehicleIds: [],
        avatarInitials: "TP",
        createdAt: Date.now(),
      });
    });

    const vehicleGameId = "SSO-1234-5678";
    const vehicleId = await t.run(async (ctx) => {
      return await ctx.db.insert("vehicles", {
        gameId: vehicleGameId,
        brand: "Test",
        model: "Test",
        trim: "Test",
        year: 2020,
        mileage: 10000,
        color: "Red",
        colorName: "Red",
        fuel: "Benzin",
        transmission: "Otomatik",
        marketValue: 1000000,
        lastSalePrice: 1000000,
        rarity: "common",
        ownerType: "player",
        ownerId: playerId,
        ownerName: "Test Player",
        ownershipHistory: [{
          id: "owner-player",
          ownerType: "player",
          ownerId: playerId,
          ownerName: "Test Player",
          acquiredAt: Date.now() - 1000,
          acquiredPrice: 700000,
        }],
        createdAt: Date.now(),
      });
    });

    await t.run(async (ctx) => {
      // Lightly damaged vehicle (not heavily damaged)
      await ctx.db.insert("vehicleConditions", {
        vehicleGameId: vehicleGameId,
        enginePercent: 90,
        transmissionPercent: 90,
        bodyPercent: 90,
        paintedParts: [],
        replacedParts: [],
        damagedParts: ["front_bumper"], // Only 1 part, not enough for scrap
        damageClass: "light",
        repairCost: 30000, // < 40% of marketValue
        damageRecord: 0,
        airbagStatus: "original",
        mileageVerified: true,
        overallPercent: 90,
      });
    });

    const authedClient = t.withIdentity({ subject: userId });

    // Should fail because it's not heavily damaged
    await expect(authedClient.mutation(api.vehicles.requestScrapOffer, { vehicleGameId })).rejects.toThrow("Aracın hasarı yeterince ağır değil");
    await expect(authedClient.mutation(api.vehicles.scrapVehicle, { vehicleGameId })).rejects.toThrow("Aracın hasarı yeterince ağır değil");

    // Make it heavily damaged
    await t.run(async (ctx) => {
      const condition = await ctx.db.query("vehicleConditions").first();
      if (condition) {
         await ctx.db.patch(condition._id, {
             damagedParts: ["front_bumper", "hood", "roof", "left_front_door", "right_front_door"], // 5 parts
             damageClass: "heavy",
             repairCost: 450000 // 45% of 1M
         });
      }
    });

    // Now requestScrapOffer should succeed and return between 200,000 and 400,000
    const offer = await authedClient.mutation(api.vehicles.requestScrapOffer, { vehicleGameId });
    expect(offer).toBeGreaterThanOrEqual(200000);
    expect(offer).toBeLessThanOrEqual(400000);

    // Scrap the vehicle
    await authedClient.mutation(api.vehicles.scrapVehicle, { vehicleGameId });

    // Player balance should increase
    const player = await t.run(async (ctx) => ctx.db.get(playerId));
    expect(player?.balance).toBe(1000000 + offer);

    // Vehicle should be owned by system-scrap
    const vehicle = await t.run(async (ctx) => ctx.db.get(vehicleId));
    expect(vehicle?.ownerId).toBe("system-scrap");
    expect(vehicle?.ownerType).toBe("system");
    expect(vehicle?.ownershipHistory).toHaveLength(2);
    expect(vehicle?.ownershipHistory[0].releasedAt).toEqual(expect.any(Number));
    expect(vehicle?.ownershipHistory[1]).toMatchObject({
      ownerType: "system",
      ownerId: "system-scrap",
      ownerName: "Hurdalık",
      acquiredPrice: offer,
    });

    // A listing should be created with 1.3x price
    const listing = await t.run(async (ctx) => ctx.db.query("listings").filter(q => q.eq(q.field("vehicleGameId"), vehicleGameId)).first());
    expect(listing).not.toBeNull();
    expect(listing?.price).toBe(Math.floor(offer * 1.3));
    expect(listing?.sellerId).toBe("system-scrap");
    expect(listing?.sellerDeclaration?.bodyParts.hood).toBe("damaged");
    expect(listing?.sellerDeclaration?.bodyParts.front_bumper).toBe("damaged");

    const publicListing = await authedClient.query(api.listings.get, { gameId: `LST-SCRAP-${vehicleGameId.substring(4)}` });
    expect(publicListing?.conditionSource).toBe("system");
    expect(publicListing?.sellerDeclaration?.bodyParts.roof).toBe("damaged");
    const transaction = await t.run(async (ctx) => ctx.db.query("transactions").first());
    expect(transaction?.scrapDisposition).toBe("resale");
  });

  test("Repairing a scrap vehicle applies a 70% discount", async () => {
    const t = convexTest(schema, modules);

    // Create a mock user
    const userId = await t.run(async (ctx) => await ctx.db.insert("users", {}));
    const playerId = await t.run(async (ctx) => {
      return await ctx.db.insert("players", {
        userId: userId,
        role: "player",
        displayName: "Buyer Player",
        username: "buyer",
        city: "Istanbul",
        balance: 1000000,
        xp: 0,
        level: 1,
        levelTitle: "Çırak",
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
        profileFrame: "default",
        unlockedProfileFrames: ["default"],
        showcaseVehicleIds: [],
        avatarInitials: "BP",
        createdAt: Date.now(),
      });
    });

    const vehicleGameId = "SSO-SCRAP-9999";
    await t.run(async (ctx) => {
      await ctx.db.insert("vehicles", {
        gameId: vehicleGameId,
        brand: "Test",
        model: "Test",
        trim: "Test",
        year: 2020,
        mileage: 10000,
        color: "Red",
        colorName: "Red",
        fuel: "Benzin",
        transmission: "Otomatik",
        marketValue: 1000000,
        lastSalePrice: 1000000,
        rarity: "common",
        ownerType: "player",
        ownerId: playerId, // Buyer bought it
        ownerName: "Buyer Player",
        ownershipHistory: [
          // Previous owner was system-scrap!
          { id: "h1", ownerType: "system", ownerId: "system-scrap", ownerName: "Hurdalık", acquiredAt: Date.now(), acquiredPrice: 300000 }
        ],
        createdAt: Date.now(),
      });

      await ctx.db.insert("vehicleConditions", {
        vehicleGameId: vehicleGameId,
        enginePercent: 50,
        transmissionPercent: 50,
        bodyPercent: 50,
        localPaintedParts: [],
        paintedParts: [],
        replacedParts: [],
        damagedParts: ["front_bumper", "hood", "roof", "left_front_door", "right_front_door"], 
        damageSeverityByPart: {
          front_bumper: 20,
          hood: 45,
          roof: 90,
          left_front_door: 30,
          right_front_door: 66,
        },
        scrapOffer: 275000,
        repairCost: 500000, // 500k base repair cost
        damageRecord: 0,
        airbagStatus: "original",
        mileageVerified: true,
        overallPercent: 50,
      });
    });

    const authedClient = t.withIdentity({ subject: userId });

    const declaration = await authedClient.query(api.vehicles.myDeclarationDefaults, { gameId: vehicleGameId });
    expect(declaration.repairCost).toBe(150000);

    // Repair the vehicle
    const repairResult = await authedClient.mutation(api.vehicles.repairVehicle, { vehicleGameId });

    // The repair cost should be 500k * 0.3 = 150k because of scrap history discount!
    // Player balance should be 1000000 - 150000 = 850000.
    const player = await t.run(async (ctx) => ctx.db.get(playerId));
    expect(player?.balance).toBe(850000);

    // Damaged parts should be empty
    const condition = await t.run(async (ctx) => ctx.db.query("vehicleConditions").first());
    expect(condition?.damagedParts?.length).toBe(0);
    expect(condition?.damageSeverityByPart).toEqual({});
    expect(condition?.repairCost).toBe(0);
    expect(condition?.scrapOffer).toBeUndefined();

    expect(condition?.localPaintedParts?.sort()).toEqual(["front_bumper", "left_front_door"]);
    expect(condition?.paintedParts).toEqual(["hood"]);
    expect(condition?.replacedParts?.sort()).toEqual(["right_front_door", "roof"]);
    const totalRepaired =
      (condition?.localPaintedParts?.length || 0) +
      (condition?.paintedParts?.length || 0) +
      (condition?.replacedParts?.length || 0);
    expect(totalRepaired).toBe(5);
    expect(repairResult).toEqual({
      status: "success",
      cost: 150000,
      outcomes: [
        { part: "front_bumper", status: "local_paint" },
        { part: "hood", status: "painted" },
        { part: "roof", status: "replaced" },
        { part: "left_front_door", status: "local_paint" },
        { part: "right_front_door", status: "replaced" },
      ],
      totals: { localPainted: 2, painted: 1, replaced: 2 },
      successChance: 100,
    });
  });

  test("Hiding an event only removes it from the owner's personal list", async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run(async (ctx) => await ctx.db.insert("users", {}));
    const playerId = await t.run(async (ctx) => ctx.db.insert("players", {
      userId,
      role: "player",
      displayName: "Event Owner",
      username: "eventowner",
      city: "Istanbul",
      balance: 1000000,
      xp: 0,
      level: 1,
      levelTitle: "Çırak",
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
      profileFrame: "default",
      unlockedProfileFrames: ["default"],
      showcaseVehicleIds: [],
      avatarInitials: "EO",
      createdAt: Date.now(),
    }));
    const vehicleGameId = "SSO-EVENT-0001";
    const hiddenEventId = await t.run(async (ctx) => {
      await ctx.db.insert("vehicles", {
        gameId: vehicleGameId,
        brand: "Test",
        model: "Event",
        trim: "Base",
        year: 2024,
        mileage: 100,
        color: "White",
        colorName: "White",
        fuel: "Benzin",
        transmission: "Otomatik",
        marketValue: 1000000,
        lastSalePrice: 1000000,
        rarity: "common",
        ownerType: "player",
        ownerId: playerId,
        ownerName: "Event Owner",
        ownershipHistory: [],
        createdAt: Date.now(),
      });
      const eventId = await ctx.db.insert("vehicleEvents", {
        vehicleGameId,
        playerId,
        type: "accident",
        title: "Gizlenecek olay",
        description: "Hafif hasar",
        location: "Istanbul",
        accidentSeverity: "light",
        damagedParts: ["front_bumper"],
        createdAt: Date.now(),
      });
      await ctx.db.insert("vehicleEvents", {
        vehicleGameId,
        playerId,
        type: "maintenance",
        title: "Kalacak olay",
        description: "Bakım",
        location: "Istanbul",
        createdAt: Date.now() + 1,
      });
      return eventId;
    });

    const client = t.withIdentity({ subject: userId });
    expect((await client.query(api.vehicles.myVehicleEventsPaged, { paginationOpts: { cursor: null, numItems: 10 } })).page).toHaveLength(2);
    await client.mutation(api.vehicles.hideVehicleEvent, { eventId: hiddenEventId });
    await client.mutation(api.vehicles.hideVehicleEvent, { eventId: hiddenEventId });

    const personalEvents = (await client.query(api.vehicles.myVehicleEventsPaged, { paginationOpts: { cursor: null, numItems: 10 } })).page;
    expect(personalEvents.map((event) => event.title)).toEqual(["Kalacak olay"]);
    expect((await client.query(api.vehicles.eventsPaged, { vehicleGameId, paginationOpts: { cursor: null, numItems: 10 } })).page).toHaveLength(2);
    const hiddenRows = await t.run(async (ctx) => ctx.db.query("hiddenVehicleEvents").collect());
    expect(hiddenRows).toHaveLength(1);

    await t.run(async (ctx) => {
      for (let index = 0; index < 12; index += 1) {
        await ctx.db.insert("vehicleEvents", {
          vehicleGameId,
          playerId,
          type: "maintenance",
          title: `Sayfalı olay ${index}`,
          description: "Bakım",
          createdAt: 10_000 + index,
        });
      }
    });
    const firstPage = await client.query(api.vehicles.myVehicleEventsPaged, { paginationOpts: { cursor: null, numItems: 10 } });
    const secondPage = await client.query(api.vehicles.myVehicleEventsPaged, { paginationOpts: { cursor: firstPage.continueCursor, numItems: 10 } });
    expect(firstPage.page.map((event) => event.createdAt)).toEqual([...firstPage.page.map((event) => event.createdAt)].sort((a, b) => b - a));
    expect(Math.min(...firstPage.page.map((event) => event.createdAt))).toBeGreaterThan(Math.max(...secondPage.page.map((event) => event.createdAt)));
  });

  test("A failed total-loss repair charges 10% and cannot be retried", async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run(async (ctx) => await ctx.db.insert("users", {}));
    const playerId = await t.run(async (ctx) => ctx.db.insert("players", {
      userId,
      role: "player",
      displayName: "Pert Owner",
      username: "pertowner",
      city: "Istanbul",
      balance: 1000000,
      xp: 0,
      level: 1,
      levelTitle: "Çırak",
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
      profileFrame: "default",
      unlockedProfileFrames: ["default"],
      showcaseVehicleIds: [],
      avatarInitials: "PO",
      createdAt: Date.now(),
    }));
    const damageVersion = 3;
    let vehicleGameId = "";
    for (let index = 0; index < 100; index += 1) {
      const candidate = `SSO-PERT-${index.toString().padStart(4, "0")}`;
      if (deterministicRepairRoll(candidate, damageVersion) >= 15) {
        vehicleGameId = candidate;
        break;
      }
    }
    expect(vehicleGameId).not.toBe("");
    const damagedParts = [
      "front_bumper", "hood", "roof", "trunk", "rear_bumper",
      "left_front_fender", "right_front_fender", "left_front_door",
    ];
    await t.run(async (ctx) => {
      await ctx.db.insert("vehicles", {
        gameId: vehicleGameId,
        brand: "Test",
        model: "Pert",
        trim: "Base",
        year: 2022,
        mileage: 10000,
        color: "Black",
        colorName: "Black",
        fuel: "Benzin",
        transmission: "Otomatik",
        marketValue: 2000000,
        lastSalePrice: 2000000,
        rarity: "common",
        ownerType: "player",
        ownerId: playerId,
        ownerName: "Pert Owner",
        ownershipHistory: [],
        createdAt: Date.now(),
      });
      await ctx.db.insert("vehicleConditions", {
        vehicleGameId,
        enginePercent: 35,
        transmissionPercent: 40,
        bodyPercent: 25,
        localPaintedParts: [],
        paintedParts: [],
        replacedParts: [],
        damagedParts,
        damageSeverityByPart: Object.fromEntries(damagedParts.map((part) => [part, 90])),
        damageClass: "total_loss",
        damageVersion,
        repairCost: 800000,
        damageRecord: 800000,
        airbagStatus: "deployed",
        mileageVerified: true,
        overallPercent: 30,
      });
    });

    const client = t.withIdentity({ subject: userId });
    expect(await client.mutation(api.vehicles.repairVehicle, { vehicleGameId })).toEqual({
      status: "failed",
      cost: 80000,
      successChance: 15,
    });
    expect((await t.run(async (ctx) => ctx.db.get(playerId)))?.balance).toBe(920000);
    const condition = await t.run(async (ctx) => ctx.db.query("vehicleConditions").first());
    expect(condition?.damagedParts).toEqual(damagedParts);
    expect(condition?.repairAttemptOutcome).toBe("failed");
    await expect(client.mutation(api.vehicles.repairVehicle, { vehicleGameId })).rejects.toThrow("Yeniden denenemez");
    expect((await t.run(async (ctx) => ctx.db.get(playerId)))?.balance).toBe(920000);

    // Başarısız tamirden sonra hurdacı yalnızca %10 parça bedeli verir.
    expect(await client.mutation(api.vehicles.requestScrapOffer, { vehicleGameId })).toBe(200000);
    await client.mutation(api.vehicles.scrapVehicle, { vehicleGameId });

    const retiredVehicle = await t.run(async (ctx) => ctx.db
      .query("vehicles")
      .withIndex("by_gameId", (q) => q.eq("gameId", vehicleGameId))
      .unique());
    expect(retiredVehicle).toMatchObject({
      ownerType: "system",
      ownerId: "system-scrap-parts",
      ownerName: "Hurdalık · Parçalama",
      deletionArchiveState: "pool",
      eligibleForReplenishment: false,
    });
    expect((await t.run(async (ctx) => ctx.db.get(playerId)))?.balance).toBe(1120000);
    const activeListings = await t.run(async (ctx) => ctx.db
      .query("listings")
      .withIndex("by_vehicle_status", (q) => q.eq("vehicleGameId", vehicleGameId).eq("status", "active"))
      .take(2));
    expect(activeListings).toHaveLength(0);
    const partsTransaction = await t.run(async (ctx) => ctx.db.query("transactions").first());
    expect(partsTransaction).toMatchObject({
      source: "scrap",
      scrapDisposition: "parts",
      price: 200000,
      buyerId: "system-scrap-parts",
    });
  });
});
