import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { Id } from './_generated/dataModel';
import { requirePlayer, currentPlayer } from './lib/players';
import { settleSale } from './lib/trade';
import { availableBalance } from './lib/balance';
import { assertAmount } from './lib/validate';
import { checkRateLimit } from './lib/rateLimit';

const uuid = () => crypto.randomUUID();

// Girişli oyuncunun aldığı/verdiği teklifler.
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return [];
    const asBuyer = await ctx.db
      .query('offers')
      .withIndex('by_buyer', (q) => q.eq('buyerId', player._id))
      .collect();
    const asSeller = await ctx.db
      .query('offers')
      .withIndex('by_seller', (q) => q.eq('sellerId', player._id))
      .collect();
    const merged = [...asBuyer, ...asSeller].sort((a, b) => b.updatedAt - a.updatedAt);
    return merged.map((o) => ({ ...o, id: o._id }));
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
    return offers.filter((o) => o.buyerId === player._id || o.sellerId === player._id).map((o) => ({ ...o, id: o._id }));
  },
});

// Alıcı, oyuncu ilanına teklif verir (sistem ilanları sabit fiyatlıdır).
export const submit = mutation({
  args: { listingGameId: v.string(), amount: v.number() },
  handler: async (ctx, args) => {
    const buyer = await requirePlayer(ctx);
    await checkRateLimit(ctx, buyer._id, 'submitOffer', 20, 60_000);
    assertAmount(args.amount, 'Teklif');
    const vehicleListing = await ctx.db
      .query('listings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId))
      .unique();
    const classifiedListing = vehicleListing ? null : await ctx.db
      .query('classifiedListings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId))
      .unique();
    const listing = vehicleListing ?? classifiedListing;
    if (!listing || listing.status !== 'active') throw new Error('Bu ilan artık aktif değil.');
    if (vehicleListing?.sellerType === 'system') throw new Error('Bu ilan sabit fiyatlıdır.');
    if (listing.sellerId === buyer._id) throw new Error('Kendi ilanınıza teklif veremezsiniz.');
    if (args.amount <= 0 || args.amount >= listing.price) throw new Error('Teklif, ilan fiyatından düşük ve sıfırdan büyük olmalıdır.');
    if (args.amount < listing.price * 0.5) throw new Error('Teklif ilan fiyatının en az yarısı olmalıdır.');

    const existing = await ctx.db
      .query('offers')
      .withIndex('by_listing', (q) => q.eq('listingGameId', listing.gameId))
      .collect();
    if (existing.some((o) => o.buyerId === buyer._id && (o.status === 'pending' || o.status === 'countered'))) {
      throw new Error('Bu ilan için zaten aktif teklifiniz var.');
    }

    const now = Date.now();
    const id = await ctx.db.insert('offers', {
      listingGameId: listing.gameId,
      listingKind: vehicleListing ? 'vehicle' : 'classified',
      vehicleGameId: vehicleListing?.vehicleGameId,
      classifiedSection: classifiedListing?.section,
      buyerId: buyer._id,
      buyerName: buyer.displayName,
      sellerType: vehicleListing?.sellerType ?? 'player',
      sellerId: listing.sellerId,
      sellerName: listing.sellerName,
      askingPrice: listing.price,
      amount: args.amount,
      status: 'pending',
      events: [{ id: `event-${uuid()}`, type: 'offer', actorName: buyer.displayName, amount: args.amount, createdAt: now }],
      createdAt: now,
      updatedAt: now,
    });
    // satıcıya bildirim
    if (!vehicleListing || vehicleListing.sellerType === 'player') {
      await ctx.db.insert('notifications', { playerId: listing.sellerId as Id<'players'>, listingGameId: listing.gameId, vehicleGameId: vehicleListing?.vehicleGameId, type: 'offer', title: 'Yeni teklif aldınız', message: `${buyer.displayName} ${new Intl.NumberFormat('tr-TR').format(args.amount)} ₺ teklif verdi.`, read: false, createdAt: now });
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
  handler: async (ctx, args) => {
    const actor = await requirePlayer(ctx);
    const offer = await ctx.db.get(args.offerId);
    if (!offer) throw new Error('Teklif bulunamadı.');
    if (offer.status !== 'pending' && offer.status !== 'countered') throw new Error('Bu teklif artık işlem kabul etmiyor.');
    const isSeller = actor._id === offer.sellerId;
    const isBuyer = actor._id === offer.buyerId;
    if (!isSeller && !isBuyer) throw new Error('Bu teklif için işlem yetkiniz yok.');
    const now = Date.now();

    if (args.action === 'reject') {
      if (offer.status === 'pending' && !isSeller) throw new Error('Bekleyen teklifi yalnızca satıcı reddedebilir.');
      if (offer.status === 'countered' && !isBuyer) throw new Error('Karşı teklifi yalnızca alıcı reddedebilir.');
      await ctx.db.patch(offer._id, {
        status: 'rejected',
        updatedAt: now,
        events: [...offer.events, { id: `event-${uuid()}`, type: 'rejected', actorName: actor.displayName, createdAt: now }],
      });
      return;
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
      return;
    }

    // accept / accept_counter -> satış
    if (args.action === 'accept' && !isSeller) throw new Error('Teklifi yalnızca satıcı kabul edebilir.');
    if (args.action === 'accept_counter' && (!isBuyer || offer.status !== 'countered')) throw new Error('Karşı teklifi yalnızca alıcı kabul edebilir.');
    const price = args.action === 'accept_counter' ? offer.counterAmount : offer.amount;
    if (!price) throw new Error('Satış tutarı bulunamadı.');

    if (offer.listingKind === 'classified') {
      const classifiedListing = await ctx.db
        .query('classifiedListings')
        .withIndex('by_gameId', (q) => q.eq('gameId', offer.listingGameId))
        .unique();
      if (!classifiedListing || classifiedListing.status !== 'active') throw new Error('İlan artık aktif değil.');
      await ctx.db.patch(offer._id, {
        status: 'accepted',
        updatedAt: now,
        events: [...offer.events, { id: `event-${uuid()}`, type: 'accepted', actorName: actor.displayName, amount: price, createdAt: now }],
      });
      return { price, requiresCheckout: true };
    }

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
    if (vehicle.ownerId !== offer.sellerId) throw new Error('Araç sahipliği satıcı hesabıyla eşleşmiyor.');
    const buyer = await ctx.db.get(offer.buyerId);
    if (!buyer) throw new Error('Alıcı hesabı bulunamadı.');
    if (availableBalance(buyer) < price) throw new Error('Alıcının kullanılabilir bakiyesi bu tutar için yetersiz.');

    await settleSale(ctx, { buyer, listing, vehicle, price, source: 'offer' });

    // bu teklifi kabul edildi işaretle, aynı ilandaki diğer aktif teklifleri reddet
    await ctx.db.patch(offer._id, {
      status: 'accepted',
      updatedAt: now,
      events: [...offer.events, { id: `event-${uuid()}`, type: 'accepted', actorName: actor.displayName, amount: price, createdAt: now }],
    });
    const siblings = await ctx.db
      .query('offers')
      .withIndex('by_listing', (q) => q.eq('listingGameId', offer.listingGameId))
      .collect();
    for (const sib of siblings) {
      if (sib._id !== offer._id && (sib.status === 'pending' || sib.status === 'countered')) {
        await ctx.db.patch(sib._id, { status: 'rejected', updatedAt: now });
      }
    }
    return { price };
  },
});
