import { v } from 'convex/values';
import { internalMutation, mutation, query } from './_generated/server';
import { Id } from './_generated/dataModel';
import { requirePlayer, currentPlayer } from './lib/players';
import { settleSale } from './lib/trade';
import { availableBalance } from './lib/balance';
import { assertAmount } from './lib/validate';
import { checkRateLimit } from './lib/rateLimit';
import { assertListingMatchesVehicle, rejectActiveOffers } from './lib/listingLifecycle';
import { assertPlayersCanInteract, blockedPlayerIds } from './lib/blocks';
import { notify } from './lib/notify';

const uuid = () => crypto.randomUUID();
const OFFER_LIST_LIMIT = 100;

export const rejectClosedBatch = internalMutation({
  args: { listingGameId: v.string() },
  returns: v.object({ rejected: v.number(), hasMore: v.boolean() }),
  handler: async (ctx, args) => rejectActiveOffers(ctx, args.listingGameId),
});

// Girişli oyuncunun aldığı/verdiği teklifler.
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const asBuyer = await ctx.db
      .query('offers')
      .withIndex('by_buyer_updatedAt', (q) => q.eq('buyerId', player._id))
      .order('desc')
      .take(OFFER_LIST_LIMIT);
    const asSeller = await ctx.db
      .query('offers')
      .withIndex('by_seller_updatedAt', (q) => q.eq('sellerId', player._id))
      .order('desc')
      .take(OFFER_LIST_LIMIT);
    const blockedIds = await blockedPlayerIds(ctx, player._id);
    const merged = [...asBuyer, ...asSeller]
      .filter((offer) => !blockedIds.has(offer.buyerId === player._id ? offer.sellerId : offer.buyerId))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, OFFER_LIST_LIMIT);

    return Promise.all(merged.map(async (o) => {
      let otherAvatar, otherFrame, otherBadge;
      const otherId = o.buyerId === player._id ? o.sellerId : o.buyerId;
      if (!otherId.startsWith('system-')) {
        const otherPlayer = await ctx.db.get(otherId as Id<'players'>);
        if (otherPlayer) {
          otherAvatar = otherPlayer.avatarStyle;
          otherFrame = otherPlayer.profileFrame;
          otherBadge = otherPlayer.equippedBadgeId;
        }
      }
      return { ...o, id: o._id, otherAvatar, otherFrame, otherBadge };
    }));
  },
});

export const forListing = query({
  args: { listingGameId: v.string() },
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const offers = await ctx.db
      .query('offers')
      .withIndex('by_listing', (q) => q.eq('listingGameId', args.listingGameId))
      .collect();
    const blockedIds = await blockedPlayerIds(ctx, player._id);
    const offersToReturn = offers
      .filter((o) => o.buyerId === player._id || o.sellerId === player._id)
      .filter((o) => !blockedIds.has(o.buyerId === player._id ? o.sellerId : o.buyerId));

    return Promise.all(offersToReturn.map(async (o) => {
      let otherAvatar, otherFrame, otherBadge;
      const otherId = o.buyerId === player._id ? o.sellerId : o.buyerId;
      if (!otherId.startsWith('system-')) {
        const otherPlayer = await ctx.db.get(otherId as Id<'players'>);
        if (otherPlayer) {
          otherAvatar = otherPlayer.avatarStyle;
          otherFrame = otherPlayer.profileFrame;
          otherBadge = otherPlayer.equippedBadgeId;
        }
      }
      return { ...o, id: o._id, otherAvatar, otherFrame, otherBadge };
    }));
  },
});

// Alıcı, oyuncu ilanına teklif verir (sistem ilanları sabit fiyatlıdır).
export const submit = mutation({
  args: { listingGameId: v.string(), amount: v.number() },
  returns: v.id('offers'),
  handler: async (ctx, args) => {
    const buyer = await requirePlayer(ctx);
    await checkRateLimit(ctx, buyer._id, 'submitOffer', 20, 60_000);
    assertAmount(args.amount, 'Teklif');
    const vehicleListing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId))
      .unique();
    if (!vehicleListing || vehicleListing.status !== 'active') throw new Error('Bu ilan artık aktif değil.');
    if (vehicleListing.sellerType === 'system') throw new Error('Bu ilan sabit fiyatlıdır.');
    if (vehicleListing.sellerId === buyer._id) throw new Error('Kendi ilanınıza teklif veremezsiniz.');
    await assertPlayersCanInteract(ctx, buyer._id, vehicleListing.sellerId as Id<'players'>);
    if (args.amount <= 0 || args.amount >= vehicleListing.price) throw new Error('Teklif, ilan fiyatından düşük ve sıfırdan büyük olmalıdır.');
    if (args.amount < vehicleListing.price * 0.5) throw new Error('Teklif ilan fiyatının en az yarısı olmalıdır.');

    const [pending, countered] = await Promise.all([
      ctx.db.query('offers').withIndex('by_listing_buyer_status', (q) => q.eq('listingGameId', vehicleListing.gameId).eq('buyerId', buyer._id).eq('status', 'pending')).first(),
      ctx.db.query('offers').withIndex('by_listing_buyer_status', (q) => q.eq('listingGameId', vehicleListing.gameId).eq('buyerId', buyer._id).eq('status', 'countered')).first(),
    ]);
    if (pending || countered) {
      throw new Error('Bu ilan için zaten aktif teklifiniz var.');
    }

    const now = Date.now();
    const id = await ctx.db.insert('offers', {
      listingGameId: vehicleListing.gameId,
      vehicleGameId: vehicleListing.vehicleGameId,
      buyerId: buyer._id,
      buyerName: buyer.displayName,
      sellerType: vehicleListing.sellerType,
      sellerId: vehicleListing.sellerId,
      sellerName: vehicleListing.sellerName,
      askingPrice: vehicleListing.price,
      amount: args.amount,
      status: 'pending',
      events: [{ id: `event-${uuid()}`, type: 'offer', actorName: buyer.displayName, amount: args.amount, createdAt: now }],
      createdAt: now,
      updatedAt: now,
    });
    // satıcıya bildirim (push dahil)
    if (!vehicleListing.sellerId.startsWith('system-')) {
      await notify(ctx, { playerId: vehicleListing.sellerId as Id<'players'>, listingGameId: vehicleListing.gameId, vehicleGameId: vehicleListing.vehicleGameId, type: 'offer', title: 'Yeni teklif aldınız', message: `${buyer.displayName} ${new Intl.NumberFormat('tr-TR').format(args.amount)} ₺ teklif verdi.`, now });
    }
    return id;
  },
});

export const respond = mutation({
  args: {
    offerId: v.id('offers'),
    action: v.union(v.literal('accept'), v.literal('reject'), v.literal('counter'), v.literal('accept_counter')),
    counterAmount: v.optional(v.number()),
  },
  returns: v.union(v.null(), v.object({ price: v.number() })),
  handler: async (ctx, args) => {
    const actor = await requirePlayer(ctx);
    const offer = await ctx.db.get(args.offerId);
    if (!offer) throw new Error('Teklif bulunamadı.');
    if (offer.status !== 'pending' && offer.status !== 'countered') throw new Error('Bu teklif artık işlem kabul etmiyor.');
    const isSeller = actor._id === offer.sellerId;
    const isBuyer = actor._id === offer.buyerId;
    if (!isSeller && !isBuyer) throw new Error('Bu teklif için işlem yetkiniz yok.');
    await assertPlayersCanInteract(ctx, offer.buyerId, offer.sellerId as Id<'players'>);
    const now = Date.now();

    if (args.action === 'reject') {
      if (offer.status === 'pending' && !isSeller) throw new Error('Bekleyen teklifi yalnızca satıcı reddedebilir.');
      if (offer.status === 'countered' && !isBuyer) throw new Error('Karşı teklifi yalnızca alıcı reddedebilir.');
      await ctx.db.patch(offer._id, {
        status: 'rejected',
        updatedAt: now,
        events: [...offer.events, { id: `event-${uuid()}`, type: 'rejected', actorName: actor.displayName, createdAt: now }],
      });
      return null;
    }

    if (args.action === 'counter') {
      if (!isSeller || offer.status !== 'pending') throw new Error('Yalnızca satıcı bekleyen teklife karşı teklif verebilir.');
      const counter = args.counterAmount ?? 0;
      assertAmount(counter, 'Karşı teklif');
      if (counter <= offer.amount || counter > offer.askingPrice) throw new Error('Karşı teklif, tekliften yüksek ve ilan fiyatından fazla olmamalıdır.');
      await ctx.db.patch(offer._id, {
        status: 'countered',
        counterAmount: counter,
        updatedAt: now,
        events: [...offer.events, { id: `event-${uuid()}`, type: 'counter', actorName: actor.displayName, amount: counter, createdAt: now }],
      });
      return null;
    }

    // accept / accept_counter -> satış
    if (args.action === 'accept' && (!isSeller || offer.status !== 'pending')) {
      throw new Error('Bekleyen teklifi yalnızca satıcı kabul edebilir.');
    }
    if (args.action === 'accept_counter' && (!isBuyer || offer.status !== 'countered')) throw new Error('Karşı teklifi yalnızca alıcı kabul edebilir.');
    const price = args.action === 'accept_counter' ? offer.counterAmount : offer.amount;
    if (!price) throw new Error('Satış tutarı bulunamadı.');

    const listing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', offer.listingGameId))
      .unique();
    if (!listing || listing.status !== 'active') throw new Error('İlan artık aktif değil.');
    const vehicle = await ctx.db
      .query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', offer.vehicleGameId!))
      .unique();
    if (!vehicle) throw new Error('Araç kaydı bulunamadı.');
    if (listing.sellerId !== offer.sellerId) throw new Error('Teklifin satıcısı güncel ilanla eşleşmiyor.');
    assertListingMatchesVehicle(listing, vehicle);
    const buyer = await ctx.db.get(offer.buyerId);
    if (!buyer) throw new Error('Alıcı hesabı bulunamadı.');
    if (availableBalance(buyer) < price) throw new Error('Alıcının kullanılabilir bakiyesi bu tutar için yetersiz.');

    await settleSale(ctx, { buyer, listing, vehicle, price, source: 'offer' });

    // settleSale aynı ilandaki aktif teklifleri kapatır; seçili teklifi kabul edildi işaretle.
    await ctx.db.patch(offer._id, {
      status: 'accepted',
      updatedAt: now,
      events: [...offer.events, { id: `event-${uuid()}`, type: 'accepted', actorName: actor.displayName, amount: price, createdAt: now }],
    });
    return { price };
  },
});
