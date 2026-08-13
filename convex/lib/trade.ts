import { MutationCtx } from '../_generated/server';
import { Doc, Id } from '../_generated/dataModel';
import { applyXp } from './xp';
import { xpRewards } from './leveling';
import { checkAchievements } from './achievements';
import { commissionAmount } from './gallery';
import { availableBalance } from './balance';
import { assertAmount } from './validate';
import { assertListingMatchesVehicle, expectedVehicleOwnerId, rejectActiveOffers } from './listingLifecycle';

const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);

// Aracı yeni sahibe (oyuncu) devreder ve sahiplik geçmişini günceller.
async function transferVehicle(ctx: MutationCtx, vehicle: Doc<'vehicles'>, buyer: Doc<'players'>, price: number, now: number) {
  const history = vehicle.ownershipHistory.map((record, index) =>
    index === vehicle.ownershipHistory.length - 1 ? { ...record, releasedAt: now } : record,
  );
  await ctx.db.patch(vehicle._id, {
    ownerType: 'player',
    ownerId: buyer._id,
    ownerName: buyer.displayName,
    lastSalePrice: price,
    ownershipHistory: [
      ...history,
      {
        id: `own-${crypto.randomUUID()}`,
        ownerType: 'player' as const,
        ownerId: buyer._id,
        ownerName: buyer.displayName,
        acquiredAt: now,
        acquiredPrice: price,
      },
    ],
  });
}

// Satıcıya (gerçek oyuncu) satış ödemesini yapar; istatistik + XP + kilometre taşı bonusları.
async function paySeller(ctx: MutationCtx, seller: Doc<'players'>, amount: number, saleProfitBasis: number, price: number, vehicleGameId: string) {
  const profit = amount - saleProfitBasis;
  const nextSaleCount = seller.saleCount + 1;
  const awards = [{ reason: 'sale', label: 'Başarılı araç satışı', amount: xpRewards.sale }];
  if (seller.saleCount === 0) awards.push({ reason: 'first_sale', label: 'İlk satış bonusu', amount: xpRewards.first_sale });
  if (nextSaleCount % 10 === 0) awards.push({ reason: 'sales_milestone', label: `${nextSaleCount} satış kilometre taşı`, amount: xpRewards.sales_milestone });
  const sellerXp = applyXp(seller, awards);
  await ctx.db.patch(seller._id, {
    balance: seller.balance + amount,
    saleCount: nextSaleCount,
    successfulSaleCount: seller.successfulSaleCount + 1,
    totalTradeVolume: seller.totalTradeVolume + price,
    totalProfit: seller.totalProfit + profit,
    showcaseVehicleIds: seller.showcaseVehicleIds.filter((id) => id !== vehicleGameId),
    ...sellerXp,
  });
  await checkAchievements(ctx, seller._id);
}

// Bir satışı atomik olarak işler: alıcıdan düşer, satıcıya ekler, aracı devreder,
// ilanı kapatır, işlem defterine yazar, XP verir. Hem alıcı hem satıcı GERÇEK
// oyuncu kayıtlarıdır (satıcı sistemse para kaynağa gider). Çok oyunculunun özü.
//
// Konsinye ilan ise (listing.consignedById): fiyat bölünür → komisyon galeriye,
// kalan asıl sahibe; araç alıcıya geçer.
export async function settleSale(
  ctx: MutationCtx,
  params: {
    buyer: Doc<'players'>;
    listing: Doc<'listings'>;
    vehicle: Doc<'vehicles'>;
    price: number;
    source: 'listing' | 'offer' | 'auction';
  },
) {
  const { buyer, listing, vehicle, price } = params;
  const now = Date.now();
  assertAmount(price, 'Satış tutarı');
  if (listing.status !== 'active') throw new Error('Bu ilan artık aktif değil.');
  assertListingMatchesVehicle(listing, vehicle);
  if (buyer._id === expectedVehicleOwnerId(listing)) throw new Error('Kendi aracınızı satın alamazsınız.');
  if (availableBalance(buyer) < price) throw new Error('Satın alma için kullanılabilir bakiyeniz yetersiz.');

  const isConsignment = listing.consignedById !== undefined;
  if (isConsignment && (!listing.listedByGalleryId || listing.commissionRate === undefined)) {
    throw new Error('Konsinye ilan bilgileri eksik.');
  }
  const standardSeller = !isConsignment && vehicle.ownerType === 'player'
    ? await ctx.db.get(vehicle.ownerId as Id<'players'>)
    : null;
  if (!isConsignment && vehicle.ownerType === 'player' && !standardSeller) {
    throw new Error('Satıcı hesabı bulunamadı; satış güvenle tamamlanamıyor.');
  }

  // --- Alıcı: bakiye düş, istatistik + XP ---
  const buyerXp = applyXp(buyer, [{ reason: 'purchase', label: 'Başarılı araç satın alma', amount: xpRewards.purchase }]);
  await ctx.db.patch(buyer._id, {
    balance: buyer.balance - price,
    purchaseCount: buyer.purchaseCount + 1,
    totalTradeVolume: buyer.totalTradeVolume + price,
    ...buyerXp,
  });
  await checkAchievements(ctx, buyer._id);

  const sellerName = vehicle.ownerName;

  if (isConsignment) {
    // --- Konsinye: komisyon galeriye, kalan asıl sahibe ---
    const commission = commissionAmount(price, listing.commissionRate!);
    const net = price - commission;
    const owner = await ctx.db.get(listing.consignedById!);
    const gallery = await ctx.db.get(listing.listedByGalleryId!);
    if (!owner || !gallery) throw new Error('Konsinye satış taraflarından biri bulunamadı.');
    if (listing.sellerId !== gallery._id) throw new Error('Konsinye ilanı galeri hesabıyla eşleşmiyor.');
    await paySeller(ctx, owner, net, vehicle.lastSalePrice, price, vehicle.gameId);
    {
      const galleryXp = applyXp(gallery, [{ reason: 'sale', label: 'Galeri komisyonu (konsinye satış)', amount: xpRewards.sale }]);
      await ctx.db.patch(gallery._id, {
        balance: gallery.balance + commission,
        totalProfit: gallery.totalProfit + commission,
        ...galleryXp,
      });
      await checkAchievements(ctx, gallery._id);
    }
    await transferVehicle(ctx, vehicle, buyer, price, now);
    await ctx.db.patch(listing._id, { status: 'closed' });
    await rejectActiveOffers(ctx, listing.gameId, now);
    await ctx.db.insert('transactions', {
      listingGameId: listing.gameId,
      vehicleGameId: vehicle.gameId,
      buyerType: 'player',
      buyerId: buyer._id,
      buyerName: buyer.displayName,
      sellerType: 'player',
      sellerId: listing.consignedById!,
      sellerName: owner?.displayName ?? sellerName,
      price,
      source: 'consignment',
      commission,
      galleryId: listing.listedByGalleryId!,
      completedAt: now,
    });
    if (owner) {
      await ctx.db.insert('notifications', {
        playerId: owner._id, listingGameId: listing.gameId, vehicleGameId: vehicle.gameId, type: 'sold',
        title: 'Konsinye aracınız satıldı',
        message: `${vehicle.brand} ${vehicle.model} satıldı. Komisyon sonrası ${fmt(net)} ₺ hesabınıza geçti.`,
        read: false, createdAt: now,
      });
    }
    if (gallery) {
      await ctx.db.insert('notifications', {
        playerId: gallery._id, listingGameId: listing.gameId, vehicleGameId: vehicle.gameId, type: 'commission',
        title: 'Komisyon kazandınız',
        message: `${vehicle.brand} ${vehicle.model} konsinye satışından ${fmt(commission)} ₺ komisyon kazandınız.`,
        read: false, createdAt: now,
      });
    }
    return;
  }

  // --- Standart satış: satıcı gerçek oyuncuysa öde ---
  if (standardSeller) await paySeller(ctx, standardSeller, price, vehicle.lastSalePrice, price, vehicle.gameId);

  await transferVehicle(ctx, vehicle, buyer, price, now);
  await ctx.db.patch(listing._id, { status: 'closed' });
  await rejectActiveOffers(ctx, listing.gameId, now);

  await ctx.db.insert('transactions', {
    listingGameId: listing.gameId,
    vehicleGameId: vehicle.gameId,
    buyerType: 'player',
    buyerId: buyer._id,
    buyerName: buyer.displayName,
    sellerType: vehicle.ownerType,
    sellerId: vehicle.ownerId,
    sellerName,
    price,
    source: params.source,
    completedAt: now,
  });

  if (vehicle.ownerType === 'player') {
    await ctx.db.insert('notifications', {
      playerId: vehicle.ownerId as Id<'players'>,
      listingGameId: listing.gameId,
      vehicleGameId: vehicle.gameId,
      type: 'sold',
      title: 'Aracınız satıldı',
      message: `${vehicle.brand} ${vehicle.model} ${vehicle.trim} ${fmt(price)} ₺ karşılığında satıldı.`,
      read: false,
      createdAt: now,
    });
  }
}

// İlan olmadan doğrudan araç transferi (galeri outright alımı, alım talebi kabulü vb.).
// buyer aracı satın alır; seller (gerçek oyuncuysa) ödemeyi alır.
export async function settleDirectSale(
  ctx: MutationCtx,
  params: {
    buyer: Doc<'players'>;
    seller: Doc<'players'> | null;
    vehicle: Doc<'vehicles'>;
    price: number;
    source: 'direct';
  },
) {
  const { buyer, seller, vehicle, price } = params;
  const now = Date.now();
  assertAmount(price, 'Satış tutarı');
  if (availableBalance(buyer) < price) throw new Error('Alıcının kullanılabilir bakiyesi bu satış için yetersiz.');
  if (vehicle.ownerType === 'player' && (!seller || seller._id !== vehicle.ownerId)) {
    throw new Error('Araç sahipliği satıcı hesabıyla eşleşmiyor.');
  }
  if (seller?._id === buyer._id) throw new Error('Kendi aracınızı satın alamazsınız.');

  const buyerXp = applyXp(buyer, [{ reason: 'purchase', label: 'Araç alımı', amount: xpRewards.purchase }]);
  await ctx.db.patch(buyer._id, {
    balance: buyer.balance - price,
    purchaseCount: buyer.purchaseCount + 1,
    totalTradeVolume: buyer.totalTradeVolume + price,
    ...buyerXp,
  });
  await checkAchievements(ctx, buyer._id);

  if (seller) await paySeller(ctx, seller, price, vehicle.lastSalePrice, price, vehicle.gameId);

  await transferVehicle(ctx, vehicle, buyer, price, now);

  await ctx.db.insert('transactions', {
    listingGameId: `direct-${crypto.randomUUID()}`,
    vehicleGameId: vehicle.gameId,
    buyerType: 'player',
    buyerId: buyer._id,
    buyerName: buyer.displayName,
    sellerType: 'player',
    sellerId: vehicle.ownerId,
    sellerName: vehicle.ownerName,
    price,
    source: 'direct',
    completedAt: now,
  });

  if (seller) {
    await ctx.db.insert('notifications', {
      playerId: seller._id, vehicleGameId: vehicle.gameId, type: 'sold',
      title: 'Aracınız satıldı',
      message: `${vehicle.brand} ${vehicle.model} ${fmt(price)} ₺ karşılığında ${buyer.displayName} tarafından alındı.`,
      read: false, createdAt: now,
    });
  }
}
