import { setListingStatus } from './aggregations';
import { MutationCtx } from '../_generated/server';
import { Doc, Id } from '../_generated/dataModel';
import { xpRewards, levelUpBonus } from './leveling';
import { checkAchievements } from './achievements';
import { commissionAmount, inventorySlots } from './gallery';
import { availableBalance } from './balance';
import { assertAmount } from './validate';
import { assertListingMatchesVehicle, expectedVehicleOwnerId, rejectActiveOffers } from './listingLifecycle';
import { mergeAvatarUnlocks } from '../../lib/avatarProgression';
import { assertPlayersCanInteract } from './blocks';
import { notify } from './notify';
import { updateSystemStats } from './systemStats';
import { recordWeeklyActivity } from './weeklyLeaderboard';
import { applyXpAndPatch } from './playerXp';

const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);

// Seviye atlama nakit ödülü bildirimini ekler (bonus > 0 ise). Balance eklemesi
// çağıran patch'te yapılır; bu yalnızca bildirimi atar.
export async function notifyLevelUp(ctx: MutationCtx, playerId: Id<'players'>, level: number, bonus: number, now = Date.now()) {
  if (bonus <= 0) return;
  await notify(ctx, {
    playerId,
    type: 'level_up',
    title: `Seviye atladın! Seviye ${level}`,
    message: `Tebrikler, seviye ${level}'e ulaştın. +${fmt(bonus)} ₺ seviye ödülü hesabına eklendi.`,
    now,
  });
}

// Galeri envanteri doluysa yeni araç edinimini engeller (kapasite artırmaya zorlar).
// Galerisi olmayan oyuncularda sınır yoktur.
export async function assertGalleryInventorySpace(ctx: MutationCtx, buyer: Doc<'players'>) {
  if (!buyer.gallery) return;
  const limit = inventorySlots(buyer.level) + (buyer.gallery.extraInventorySlots ?? 0);
  const owned = await ctx.db.query('vehicles').withIndex('by_owner', (q) => q.eq('ownerId', buyer._id)).take(limit);
  if (owned.length >= limit) {
    throw new Error(`Galeri envanterin dolu (${owned.length}/${limit}). Daha fazla araç almak için Galeri Kontrol Merkezi'nden envanter kapasiteni artır.`);
  }
}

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
        ownerType: buyer.role !== 'player' ? 'system' : 'player',
        ownerId: buyer._id,
        ownerName: buyer.role !== 'player' ? 'Sistem Pazarı' : buyer.displayName,
        acquiredAt: now,
        acquiredPrice: price,
      },
    ],
  });
}

// Oyuncular arası satışta sistemin aldığı piyasa komisyonu. İki işlevi var:
// (1) oyuna sürekli para basan ödül kaynaklarına karşı para arzını dengeler,
// (2) aynı aracı iki hesap arasında döndürerek istatistik/görev şişirmeyi (wash
// trading) her turda maliyetli hale getirir. Sistem pazarı satışında uygulanmaz.
export const MARKET_FEE_RATE = 0.02;
export const marketFee = (amount: number) => Math.round(Math.max(0, amount) * MARKET_FEE_RATE);

// Satıcıya (gerçek oyuncu) satış ödemesini yapar; istatistik + XP + kilometre taşı bonusları.
// Piyasa komisyonu satıcıya giden tutardan kesilir ve ekonomiden çıkar.
async function paySeller(ctx: MutationCtx, seller: Doc<'players'>, amount: number, saleProfitBasis: number, price: number, vehicleGameId: string) {
  const fee = marketFee(amount);
  const net = amount - fee;
  const profit = net - saleProfitBasis;
  const nextSaleCount = seller.saleCount + 1;
  const awards = [{ reason: 'sale', label: 'Başarılı araç satışı', amount: xpRewards.sale }];
  if (seller.saleCount === 0) awards.push({ reason: 'first_sale', label: 'İlk satış bonusu', amount: xpRewards.first_sale });
  if (nextSaleCount % 10 === 0) awards.push({ reason: 'sales_milestone', label: `${nextSaleCount} satış kilometre taşı`, amount: xpRewards.sales_milestone });
  const sellerXp = await applyXpAndPatch(ctx, seller, awards, (xp) => ({
    balance: seller.balance + net + levelUpBonus(seller.level, xp.level),
    saleCount: nextSaleCount,
    successfulSaleCount: seller.successfulSaleCount + 1,
    totalTradeVolume: seller.totalTradeVolume + price,
    totalProfit: seller.totalProfit + profit,
    showcaseVehicleIds: seller.showcaseVehicleIds.filter((id) => id !== vehicleGameId),
  }));
  const bonus = levelUpBonus(seller.level, sellerXp.level);
  await recordWeeklyActivity(ctx, seller, {
    sales: 1,
    profit,
    volume: price,
    xp: sellerXp.xp - seller.xp,
    trades: 1,
  });
  if (fee > 0) {
    await ctx.db.insert('notifications', {
      playerId: seller._id,
      type: 'market_fee',
      title: 'Satış tamamlandı',
      message: `${fmt(amount)} ₺ satıştan %${Math.round(MARKET_FEE_RATE * 100)} piyasa komisyonu (${fmt(fee)} ₺) kesildi. Hesabına ${fmt(net)} ₺ geçti.`,
      read: false,
      createdAt: Date.now(),
    });
  }
  await notifyLevelUp(ctx, seller._id, sellerXp.level, bonus);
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
    source: 'listing' | 'offer';
  },
) {
  const { buyer, listing, vehicle, price } = params;
  const now = Date.now();
  assertAmount(price, 'Satış tutarı');
  if (listing.status !== 'active') throw new Error('Bu ilan artık aktif değil.');
  assertListingMatchesVehicle(listing, vehicle);
  if (buyer._id === expectedVehicleOwnerId(listing)) throw new Error('Kendi aracınızı satın alamazsınız.');
  if (availableBalance(buyer) < price) throw new Error('Satın alma için kullanılabilir bakiyeniz yetersiz.');
  await assertGalleryInventorySpace(ctx, buyer);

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
  if (standardSeller) await assertPlayersCanInteract(ctx, buyer._id, standardSeller._id);
  if (isConsignment) {
    await assertPlayersCanInteract(ctx, buyer._id, listing.consignedById!);
    await assertPlayersCanInteract(ctx, buyer._id, listing.listedByGalleryId!);
  }

  // --- Alıcı: bakiye düş, istatistik + XP ---
  const buyerXp = await applyXpAndPatch(
    ctx,
    buyer,
    [{ reason: 'purchase', label: 'Başarılı araç satın alma', amount: xpRewards.purchase }],
    (xp) => ({
      balance: buyer.balance - price + levelUpBonus(buyer.level, xp.level),
      purchaseCount: buyer.purchaseCount + 1,
      totalTradeVolume: buyer.totalTradeVolume + price,
      unlockedAvatarStyles: mergeAvatarUnlocks(xp.unlockedAvatarStyles, vehicle.rarity !== 'standard' ? ['collector', `vehicle:${vehicle.gameId}`] : []),
    }),
  );
  const buyerBonus = levelUpBonus(buyer.level, buyerXp.level);
  await recordWeeklyActivity(ctx, buyer, { volume: price, xp: buyerXp.xp - buyer.xp, trades: 1 });
  await notifyLevelUp(ctx, buyer._id, buyerXp.level, buyerBonus);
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
      const galleryXp = await applyXpAndPatch(
        ctx,
        gallery,
        [{ reason: 'sale', label: 'Galeri komisyonu (konsinye satış)', amount: xpRewards.sale }],
        (xp) => ({
          balance: gallery.balance + commission + levelUpBonus(gallery.level, xp.level),
          totalProfit: gallery.totalProfit + commission,
        }),
      );
      const galleryBonus = levelUpBonus(gallery.level, galleryXp.level);
      await recordWeeklyActivity(ctx, gallery, { profit: commission, xp: galleryXp.xp - gallery.xp, trades: 1 });
      await notifyLevelUp(ctx, gallery._id, galleryXp.level, galleryBonus);
      await checkAchievements(ctx, gallery._id);
    }
    await transferVehicle(ctx, vehicle, buyer, price, now);
    await setListingStatus(ctx, listing._id, 'closed');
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
      await notify(ctx, {
        playerId: owner._id, listingGameId: listing.gameId, vehicleGameId: vehicle.gameId, type: 'sold',
        title: 'Konsinye aracınız satıldı',
        message: `${vehicle.brand} ${vehicle.model} satıldı. Komisyon sonrası ${fmt(net)} ₺ hesabınıza geçti.`,
        now,
      });
    }
    if (gallery) {
      await notify(ctx, {
        playerId: gallery._id, listingGameId: listing.gameId, vehicleGameId: vehicle.gameId, type: 'commission',
        title: 'Komisyon kazandınız',
        message: `${vehicle.brand} ${vehicle.model} konsinye satışından ${fmt(commission)} ₺ komisyon kazandınız.`,
        now,
      });
    }
    return;
  }

  // --- Standart satış: satıcı gerçek oyuncuysa öde ---
  if (standardSeller) {
    await paySeller(ctx, standardSeller, price, vehicle.lastSalePrice, price, vehicle.gameId);
  } else if (vehicle.ownerId === 'system-scrap') {
    await updateSystemStats(ctx, { scrapIncome: price });
  }

  await transferVehicle(ctx, vehicle, buyer, price, now);
  await setListingStatus(ctx, listing._id, 'closed');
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
    await notify(ctx, {
      playerId: vehicle.ownerId as Id<'players'>,
      listingGameId: listing.gameId,
      vehicleGameId: vehicle.gameId,
      type: 'sold',
      title: 'Aracınız satıldı',
      message: `${vehicle.brand} ${vehicle.model} ${vehicle.trim} ${fmt(price)} ₺ karşılığında satıldı.`,
      now,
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
  if (seller) await assertPlayersCanInteract(ctx, buyer._id, seller._id);
  await assertGalleryInventorySpace(ctx, buyer);

  const buyerXp = await applyXpAndPatch(
    ctx,
    buyer,
    [{ reason: 'purchase', label: 'Araç alımı', amount: xpRewards.purchase }],
    (xp) => ({
      balance: buyer.balance - price + levelUpBonus(buyer.level, xp.level),
      purchaseCount: buyer.purchaseCount + 1,
      totalTradeVolume: buyer.totalTradeVolume + price,
      unlockedAvatarStyles: mergeAvatarUnlocks(xp.unlockedAvatarStyles, vehicle.rarity !== 'standard' ? ['collector', `vehicle:${vehicle.gameId}`] : []),
    }),
  );
  const buyerBonus = levelUpBonus(buyer.level, buyerXp.level);
  await recordWeeklyActivity(ctx, buyer, { volume: price, xp: buyerXp.xp - buyer.xp, trades: 1 });
  await notifyLevelUp(ctx, buyer._id, buyerXp.level, buyerBonus);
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
    await notify(ctx, {
      playerId: seller._id, vehicleGameId: vehicle.gameId, type: 'sold',
      title: 'Aracınız satıldı',
      message: `${vehicle.brand} ${vehicle.model} ${fmt(price)} ₺ karşılığında ${buyer.displayName} tarafından alındı.`,
      now,
    });
  }
}
