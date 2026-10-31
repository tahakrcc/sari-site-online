import { mutation } from './functions';
import { v } from 'convex/values';
import { query } from './_generated/server';
import { requirePlayer } from './lib/players';
import { availableBalance } from './lib/balance';
import { patchPlayerWithMetrics } from './lib/metrics';
import { galleryUpgradeKinds, galleryUpgradeOffer } from '../shared/galleryUpgrades';
import { galleryBuildingOffer, galleryBuildingProductIds } from '../shared/galleryBuildingUpgrades';
const kindValidator = v.union(v.literal('inventory'), v.literal('listings'), v.literal('consignment'));
const buildingKindValidator = v.union(v.literal('floor-2'), v.literal('floor-3'), v.literal('garage'));

export const buildingOffers = query({
  args: {},
  returns: v.union(v.null(), v.object({
    balance: v.number(), floorCount: v.number(), garageOwned: v.boolean(),
    items: v.array(v.object({ kind: buildingKindValidator, title: v.string(), price: v.number(), owned: v.boolean(),
      requirement: v.union(v.null(), v.literal('annex'), v.literal('floor-2')) })),
  })),
  handler: async ctx => {
    const player = await requirePlayer(ctx);
    if (!player.gallery) return null;
    return { balance: availableBalance(player), floorCount: player.gallery.floorCount ?? 1,
      garageOwned: player.gallery.garageOwned === true,
      items: galleryBuildingProductIds.map(kind => galleryBuildingOffer(player.gallery!, kind)) };
  },
});

export const purchaseBuilding = mutation({
  args: { kind: buildingKindValidator },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (!player.gallery) throw new Error('Önce galeri kurmalısınız.');
    const offer = galleryBuildingOffer(player.gallery, args.kind);
    // Fixed product IDs make retries idempotent, including concurrent confirmations.
    if (offer.owned) return false;
    if (offer.requirement === 'annex') throw new Error('Önce yan binayı satın almalısınız.');
    if (offer.requirement === 'floor-2') throw new Error('Önce ikinci katı satın almalısınız.');
    if (availableBalance(player) < offer.price) throw new Error('Kullanılabilir bakiye yetersiz.');
    const building = args.kind === 'garage' ? { garageOwned: true }
      : { floorCount: args.kind === 'floor-2' ? 2 as const : 3 as const };
    await patchPlayerWithMetrics(ctx, player, {
      balance: player.balance - offer.price,
      gallery: { ...player.gallery, ...building },
    });
    return true;
  },
});
export const offers = query({
  args: {},
  returns: v.union(v.null(), v.object({ balance: v.number(), items: v.array(v.object({
    kind: kindValidator, title: v.string(), description: v.string(), slots: v.number(), price: v.number(),
    level: v.number(), maxLevel: v.number(), requiredTier: v.number(), locked: v.boolean(), limit: v.number(),
  })) })),
  handler: async ctx => {
    const player = await requirePlayer(ctx);
    if (!player.gallery) return null;
    return { balance: availableBalance(player), items: galleryUpgradeKinds.map(kind => galleryUpgradeOffer(player, kind)) };
  },
});
export const purchase = mutation({
  args: { kind: kindValidator, expectedLevel: v.number() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (!player.gallery) throw new Error('Önce galeri kurmalısınız.');
    const offer = galleryUpgradeOffer(player, args.kind);
    // A repeated/stale confirmation cannot buy a subsequent level or charge twice.
    if (offer.level !== args.expectedLevel) return false;
    if (offer.level >= offer.maxLevel) throw new Error('Bu geliştirme en üst kademede.');
    if (offer.locked) throw new Error(`Galeri seviyesi ${offer.requiredTier} gerekli.`);
    if (availableBalance(player) < offer.price) throw new Error('Kullanılabilir bakiye yetersiz.');
    const levels = { inventory: 0, listings: 0, consignment: 0, ...player.gallery.upgradeLevels, [args.kind]: offer.level + 1 };
    await patchPlayerWithMetrics(ctx, player, { balance: player.balance - offer.price, gallery: { ...player.gallery, upgradeLevels: levels } });
    return true;
  },
});
