import { MutationCtx } from '../_generated/server';
import { Doc, Id } from '../_generated/dataModel';
import { applyXp } from './xp';
import { xpRewards, levelUpBonus } from './leveling';
import { checkAchievements } from './achievements';
import { marketFee, notifyLevelUp } from './trade';
import { mergeAvatarUnlocks } from '../../lib/avatarProgression';
import { blockedPlayerIds } from './blocks';
import { inventorySlots } from './gallery';

const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);

// Bir açık artırmayı atomik olarak sonuçlandırır: kazananı belirler, parayı
// kazanandan satıcıya aktarır, aracı devreder, XP verir, bildirim yollar.
// Hem cron (internal) hem manuel settle çağırır. Idempotent: ended ise dokunmaz.
export async function settleAuctionDoc(ctx: MutationCtx, auction: Doc<'auctions'>, nowMs: number) {
  if (auction.status === 'ended') return auction;
  if (nowMs < auction.endsAt) return auction;

  const winningBid = [...auction.bids].sort(
    (a, b) => b.amount - a.amount || a.placedAt - b.placedAt,
  )[0];

  // Teklif yoksa: kazananı olmadan kapat.
  if (!winningBid) {
    await ctx.db.patch(auction._id, { status: 'ended', settledAt: nowMs });
    return { ...auction, status: 'ended' as const, settledAt: nowMs };
  }

  const vehicle = await ctx.db
    .query('vehicles')
    .withIndex('by_gameId', (q) => q.eq('gameId', auction.vehicleGameId))
    .unique();
  const winner = await ctx.db.get(winningBid.bidderId);
  const seller = auction.sellerType === 'player'
    ? await ctx.db.get(auction.sellerId as Id<'players'>)
    : null;
  const price = winningBid.amount;

  // Kazananın bu açık artırma için bloke ettiği (escrow) tutarı serbest bırakmak için yardımcı.
  const releaseHold = (reserved: number) => Math.max(0, reserved - price);

  const sellerStillOwnsVehicle =
    vehicle?.ownerId === auction.sellerId && vehicle.ownerType === auction.sellerType;
  const interactionBlocked = Boolean(
    winner && auction.sellerType === 'player' && (await blockedPlayerIds(ctx, winner._id)).has(auction.sellerId),
  );
  let winnerInventoryFull = false;
  if (winner?.gallery) {
    const owned = await ctx.db.query('vehicles').withIndex('by_owner', (q) => q.eq('ownerId', winner._id)).collect();
    const limit = inventorySlots(winner.level) + (winner.gallery.extraInventorySlots ?? 0);
    winnerInventoryFull = owned.length >= limit;
  }

  // Araç/satıcı durumu değiştiyse veya bakiye yetmezse: kazanansız kapat,
  // fakat kazananın açık artırma blokesini mutlaka çöz.
  if (!vehicle || !sellerStillOwnsVehicle || !winner || winner.balance < price || interactionBlocked || winnerInventoryFull || (auction.sellerType === 'player' && !seller)) {
    if (winner) await ctx.db.patch(winner._id, { reservedBalance: releaseHold(winner.reservedBalance ?? 0) });
    await ctx.db.patch(auction._id, { status: 'ended', settledAt: nowMs });
    return { ...auction, status: 'ended' as const, settledAt: nowMs };
  }

  // Kazanan: blokeyi çöz + bakiye düş + istatistik + açık artırma XP'si
  const winnerXp = applyXp(winner, [
    { reason: 'purchase', label: 'Açık artırmadan alım', amount: xpRewards.purchase },
    { reason: 'auction_win', label: 'Açık artırma kazanma', amount: xpRewards.auction_win },
  ]);
  const winnerBonus = levelUpBonus(winner.level, winnerXp.level);
  await ctx.db.patch(winner._id, {
    balance: winner.balance - price + winnerBonus,
    reservedBalance: releaseHold(winner.reservedBalance ?? 0),
    purchaseCount: winner.purchaseCount + 1,
    totalTradeVolume: winner.totalTradeVolume + price,
    ...winnerXp,
    unlockedAvatarStyles: mergeAvatarUnlocks(winnerXp.unlockedAvatarStyles, vehicle.rarity !== 'standard' ? ['collector', `vehicle:${vehicle.gameId}`] : []),
  });
  await notifyLevelUp(ctx, winner._id, winnerXp.level, winnerBonus);
  await checkAchievements(ctx, winner._id);

  // Satıcı: gerçek oyuncuysa bakiye + satış istatistiği + XP
  if (auction.sellerType === 'player') {
    if (seller) {
      // Piyasa komisyonu doğrudan satışlarla aynı oranda uygulanır.
      const fee = marketFee(price);
      const net = price - fee;
      const profit = net - vehicle.lastSalePrice;
      const nextSaleCount = seller.saleCount + 1;
      const awards = [{ reason: 'sale', label: 'Açık artırma satışı', amount: xpRewards.sale }];
      if (seller.saleCount === 0) awards.push({ reason: 'first_sale', label: 'İlk satış bonusu', amount: xpRewards.first_sale });
      if (nextSaleCount % 10 === 0) awards.push({ reason: 'sales_milestone', label: `${nextSaleCount} satış kilometre taşı`, amount: xpRewards.sales_milestone });
      const sellerXp = applyXp(seller, awards);
      const sellerBonus = levelUpBonus(seller.level, sellerXp.level);
      await ctx.db.patch(seller._id, {
        balance: seller.balance + net + sellerBonus,
        saleCount: nextSaleCount,
        successfulSaleCount: seller.successfulSaleCount + 1,
        totalTradeVolume: seller.totalTradeVolume + price,
        totalProfit: seller.totalProfit + profit,
        showcaseVehicleIds: seller.showcaseVehicleIds.filter((id) => id !== vehicle.gameId),
        ...sellerXp,
      });
      await notifyLevelUp(ctx, seller._id, sellerXp.level, sellerBonus);
      await checkAchievements(ctx, seller._id);
    }
  }

  // Araç devri
  const history = vehicle.ownershipHistory.map((record, index) =>
    index === vehicle.ownershipHistory.length - 1 ? { ...record, releasedAt: nowMs } : record,
  );
  await ctx.db.patch(vehicle._id, {
    ownerType: 'player',
    ownerId: winner._id,
    ownerName: winner.displayName,
    lastSalePrice: price,
    ownershipHistory: [
      ...history,
      {
        id: `own-${crypto.randomUUID()}`,
        ownerType: 'player' as const,
        ownerId: winner._id,
        ownerName: winner.displayName,
        acquiredAt: nowMs,
        acquiredPrice: price,
      },
    ],
  });

  // İşlem defteri
  await ctx.db.insert('transactions', {
    listingGameId: `auction-${auction.gameId}`,
    vehicleGameId: vehicle.gameId,
    buyerType: 'player',
    buyerId: winner._id,
    buyerName: winner.displayName,
    sellerType: auction.sellerType,
    sellerId: auction.sellerId,
    sellerName: auction.sellerName,
    price,
    source: 'auction',
    completedAt: nowMs,
  });

  // Bildirimler
  await ctx.db.insert('notifications', {
    playerId: winner._id,
    vehicleGameId: vehicle.gameId,
    type: 'auction_won',
    title: 'Açık artırmayı kazandın',
    message: `${vehicle.brand} ${vehicle.model} ${fmt(price)} ₺ ile senin oldu.`,
    read: false,
    createdAt: nowMs,
  });
  if (auction.sellerType === 'player') {
    await ctx.db.insert('notifications', {
      playerId: auction.sellerId as Id<'players'>,
      vehicleGameId: vehicle.gameId,
      type: 'auction_sold',
      title: 'Açık artırman sonuçlandı',
      message: `${vehicle.brand} ${vehicle.model} ${fmt(price)} ₺ ile ${winner.displayName} tarafından kazanıldı.`,
      read: false,
      createdAt: nowMs,
    });
  }

  const ended = {
    ...auction,
    status: 'ended' as const,
    winnerId: winner._id,
    winnerName: winner.displayName,
    winningPrice: price,
    settledAt: nowMs,
  };
  await ctx.db.patch(auction._id, {
    status: 'ended',
    winnerId: winner._id,
    winnerName: winner.displayName,
    winningPrice: price,
    settledAt: nowMs,
  });
  return ended;
}
