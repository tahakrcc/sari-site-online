import { v } from 'convex/values';
import { mutation, query, internalMutation } from './_generated/server';
import { Doc, Id } from './_generated/dataModel';
import { currentPlayer, requirePlayer } from './lib/players';
import { assertGalleryInventorySpace } from './lib/trade';
import { settleAuctionDoc } from './lib/auctionSettle';
import { availableBalance } from './lib/balance';
import { assertAmount } from './lib/validate';
import { checkRateLimit } from './lib/rateLimit';
import { assertVehicleAvailable } from './lib/vehicleAvailability';
import { assertPlayersCanInteract, blockedPlayerIds } from './lib/blocks';

const iso = (ms: number) => new Date(ms).toISOString();
const BID_HISTORY_LIMIT = 200;

function displayStatus(a: Doc<'auctions'>, now: number): 'scheduled' | 'active' | 'ended' {
  if (a.status === 'ended' || now >= a.endsAt) return 'ended';
  if (now < a.startsAt) return 'scheduled';
  return 'active';
}

function toClient(a: Doc<'auctions'>, now: number, blockedIds = new Set<string>()) {
  return {
    id: a.gameId,
    vehicleId: a.vehicleGameId,
    seller: { id: a.sellerId, displayName: a.sellerName, type: a.sellerType },
    startingPrice: a.startingPrice,
    minimumIncrement: a.minimumIncrement,
    startsAt: iso(a.startsAt),
    endsAt: iso(a.endsAt),
    status: displayStatus(a, now),
    bids: a.bids.filter((bid) => !blockedIds.has(bid.bidderId)).map((bid) => ({
      id: bid.id,
      bidder: { id: bid.bidderId, displayName: bid.bidderName, type: 'player' as const },
      amount: bid.amount,
      placedAt: iso(bid.placedAt),
    })),
    winner: a.winnerId && !blockedIds.has(a.winnerId) ? { id: a.winnerId, displayName: a.winnerName ?? '', type: 'player' as const } : undefined,
    winningPrice: a.winningPrice,
    settledAt: a.settledAt ? iso(a.settledAt) : undefined,
  };
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const viewer = await currentPlayer(ctx);
    const blockedIds = viewer ? await blockedPlayerIds(ctx, viewer._id) : new Set<string>();
    const auctions = await ctx.db.query('auctions').order('desc').take(250);
    return auctions.filter((a) => a.sellerType === 'system' || !blockedIds.has(a.sellerId)).map((a) => toClient(a, now, blockedIds));
  },
});

export const get = query({
  args: { gameId: v.string() },
  handler: async (ctx, args) => {
    const auction = await ctx.db
      .query('auctions')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.gameId))
      .unique();
    if (!auction) return null;
    const viewer = await currentPlayer(ctx);
    const blockedIds = viewer ? await blockedPlayerIds(ctx, viewer._id) : new Set<string>();
    if (auction.sellerType === 'player' && blockedIds.has(auction.sellerId)) return null;
    return toClient(auction, Date.now(), blockedIds);
  },
});

const topBid = (auction: Doc<'auctions'>) =>
  [...auction.bids].sort((x, y) => y.amount - x.amount || x.placedAt - y.placedAt)[0];

export const placeBid = mutation({
  args: { gameId: v.string(), amount: v.number() },
  handler: async (ctx, args) => {
    const bidder = await requirePlayer(ctx);
    await checkRateLimit(ctx, bidder._id, 'placeBid', 30, 60_000);
    assertAmount(args.amount, 'Teklif');
    const auction = await ctx.db
      .query('auctions')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.gameId))
      .unique();
    if (!auction) throw new Error('Açık artırma bulunamadı.');
    const now = Date.now();
    if (now < auction.startsAt) throw new Error('Açık artırma henüz başlamadı.');
    if (now >= auction.endsAt || auction.status === 'ended') throw new Error('Açık artırma sona erdi.');
    if (auction.sellerId === bidder._id) throw new Error('Kendi açık artırmanıza teklif veremezsiniz.');
    if (auction.sellerType === 'player') await assertPlayersCanInteract(ctx, bidder._id, auction.sellerId as Id<'players'>);
    // Dolu galeri, kazanıp araç alamayacağı için teklif veremez (kapasite artırmalı).
    await assertGalleryInventorySpace(ctx, bidder);

    const highest = topBid(auction);
    const minimumBid = highest ? highest.amount + auction.minimumIncrement : auction.startingPrice;
    if (args.amount < minimumBid) {
      throw new Error(`Teklif en az ${new Intl.NumberFormat('tr-TR').format(minimumBid)} ₺ olmalıdır.`);
    }

    // Escrow (S1): önde olunan teklif tutarı bakiyeden bloke edilir. Bu açık artırmada
    // hâlihazırda önde isek eski bloke serbest kalır; yeni tutar bloke edilir.
    const ownExistingHold = highest && highest.bidderId === bidder._id ? highest.amount : 0;
    const additionalHold = args.amount - ownExistingHold;
    if (availableBalance(bidder) < additionalHold) {
      throw new Error('Kullanılabilir bakiyeniz bu teklif için yetersiz (açık artırmalarda bloke tutarlar dahil).');
    }

    // Önceki önde olan farklı bir oyuncuysa onun blokesini serbest bırak.
    if (highest && highest.bidderId !== bidder._id) {
      const prev = await ctx.db.get(highest.bidderId);
      if (prev) await ctx.db.patch(prev._id, { reservedBalance: Math.max(0, (prev.reservedBalance ?? 0) - highest.amount) });
    }
    await ctx.db.patch(bidder._id, { reservedBalance: (bidder.reservedBalance ?? 0) + additionalHold });

    const bid = {
      id: `bid-${crypto.randomUUID()}`,
      bidderId: bidder._id,
      bidderName: bidder.displayName,
      amount: args.amount,
      placedAt: now,
    };
    await ctx.db.patch(auction._id, { status: 'active', bids: [bid, ...auction.bids].slice(0, BID_HISTORY_LIMIT) });
  },
});

// Admin: bir aracı açık artırmaya çıkarır (araç sahibi = satıcı).
export const createAuction = mutation({
  args: {
    vehicleGameId: v.string(),
    startingPrice: v.number(),
    minimumIncrement: v.number(),
    startsAt: v.number(),
    endsAt: v.number(),
  },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (player.role !== 'admin') throw new Error('Yalnızca admin açık artırma başlatabilir.');
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.vehicleGameId))
      .unique();
    if (!vehicle) throw new Error('Araç bulunamadı.');
    if (args.endsAt <= args.startsAt) throw new Error('Bitiş zamanı başlangıçtan sonra olmalıdır.');
    if (args.endsAt <= Date.now()) throw new Error('Açık artırmanın bitiş zamanı gelecekte olmalıdır.');
    assertAmount(args.startingPrice, 'Başlangıç fiyatı');
    assertAmount(args.minimumIncrement, 'Minimum artış');
    await assertVehicleAvailable(ctx, vehicle.gameId);

    const gameId = `auction-${vehicle.gameId}-${crypto.randomUUID().slice(0, 6)}`;
    const now = Date.now();
    await ctx.db.insert('auctions', {
      gameId,
      vehicleGameId: vehicle.gameId,
      sellerType: vehicle.ownerType,
      sellerId: vehicle.ownerId,
      sellerName: vehicle.ownerName,
      startingPrice: args.startingPrice,
      minimumIncrement: args.minimumIncrement,
      startsAt: args.startsAt,
      endsAt: args.endsAt,
      status: now >= args.startsAt ? 'active' : 'scheduled',
      bids: [],
    });
    return gameId;
  },
});

// Manuel sonuçlandırma (biten ama henüz kapanmamış açık artırma için).
export const settle = mutation({
  args: { gameId: v.string() },
  handler: async (ctx, args) => {
    await requirePlayer(ctx);
    const auction = await ctx.db
      .query('auctions')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.gameId))
      .unique();
    if (!auction) throw new Error('Açık artırma bulunamadı.');
    await settleAuctionDoc(ctx, auction, Date.now());
  },
});

// Cron: süresi dolan tüm açık artırmaları sonuçlandırır.
export const settleDue = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const active = await ctx.db
      .query('auctions')
      .withIndex('by_status', (q) => q.eq('status', 'active'))
      .collect();
    const scheduled = await ctx.db
      .query('auctions')
      .withIndex('by_status', (q) => q.eq('status', 'scheduled'))
      .collect();
    for (const auction of [...active, ...scheduled]) {
      if (now >= auction.endsAt) await settleAuctionDoc(ctx, auction, now);
    }
  },
});
