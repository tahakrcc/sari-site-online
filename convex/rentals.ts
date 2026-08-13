import { v } from 'convex/values';
import { mutation, query, internalMutation, MutationCtx } from './_generated/server';
import { Doc } from './_generated/dataModel';
import { currentPlayer, requirePlayer } from './lib/players';
import { applyXp } from './lib/xp';
import { xpRewards } from './lib/leveling';
import { availableBalance } from './lib/balance';
import { checkRateLimit } from './lib/rateLimit';

const DAY = 24 * 60 * 60 * 1000;
const dayFloor = (ms: number) => Math.floor(ms / DAY) * DAY;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const round500 = (n: number) => Math.round(n / 500) * 500;
const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);

// Depozito: günlük kira × 4, makul aralıkta. Onayda kiracıdan bloke edilir (escrow).
function computeDeposit(unitPrice: number) {
  return clamp(round500(unitPrice * 4), 10_000, 200_000);
}

const BODY_PARTS = ['ön tampon', 'kaput', 'sağ ön çamurluk', 'sol ön çamurluk', 'sağ ön kapı', 'sol ön kapı', 'sağ arka kapı', 'sol arka kapı', 'arka tampon', 'bagaj kapağı'];
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

// Yalnızca ONAYLI rezervasyonlar tarihi kapatır (pending kapatmaz — R1).
function confirmedOverlap(b: Doc<'rentalBookings'>, start: number, end: number) {
  return b.status === 'confirmed' && start < b.endDate && end > b.startDate;
}

// Bir ilanın DOLU (onaylı) gün aralıkları — müsaitlik gösterimi için.
export const forListing = query({
  args: { listingGameId: v.string() },
  handler: async (ctx, args) => {
    const bookings = await ctx.db
      .query('rentalBookings')
      .withIndex('by_listing', (q) => q.eq('listingGameId', args.listingGameId))
      .collect();
    return bookings
      .filter((b) => b.status === 'confirmed')
      .map((b) => ({ startDate: b.startDate, endDate: b.endDate, status: b.status }));
  },
});

// Kiralama talebi (pending). Onaysız tarih kapatmaz; aynı tarihe birden çok talep olabilir.
export const request = mutation({
  args: { listingGameId: v.string(), startDate: v.number(), days: v.number() },
  handler: async (ctx, args) => {
    const renter = await requirePlayer(ctx);
    await checkRateLimit(ctx, renter._id, 'rentalRequest', 10, 60_000);
    const listing = await ctx.db
      .query('classifiedListings')
      .withIndex('by_gameId', (q) => q.eq('gameId', args.listingGameId))
      .unique();
    if (!listing || listing.status !== 'active') throw new Error('İlan artık aktif değil.');
    const isDaily = listing.section === 'rental' || listing.category === 'daily-rent';
    if (!isDaily) throw new Error('Bu ilan günlük kiralamaya uygun değil.');
    if (listing.sellerId === renter._id) throw new Error('Kendi ilanınızı kiralayamazsınız.');
    if (!Number.isFinite(args.days) || args.days < 1 || args.days > 60) throw new Error('Kiralama süresi 1–60 gün olmalıdır.');
    const start = dayFloor(args.startDate);
    if (start < dayFloor(Date.now())) throw new Error('Başlangıç tarihi geçmiş olamaz.');
    const end = start + args.days * DAY;

    // Yalnızca ONAYLI çakışma engellenir; pending serbest.
    const existing = await ctx.db
      .query('rentalBookings')
      .withIndex('by_listing', (q) => q.eq('listingGameId', args.listingGameId))
      .collect();
    if (existing.some((b) => confirmedOverlap(b, start, end))) throw new Error('Seçtiğiniz tarihler dolu (onaylı kiralama var). Farklı bir aralık deneyin.');

    const total = args.days * listing.price;
    const deposit = computeDeposit(listing.price);
    const now = Date.now();
    const id = await ctx.db.insert('rentalBookings', {
      listingGameId: listing.gameId,
      section: listing.section,
      title: listing.title,
      vehicleGameId: listing.vehicleGameId,
      ownerId: listing.sellerId,
      ownerName: listing.sellerName,
      renterId: renter._id,
      renterName: renter.displayName,
      startDate: start,
      endDate: end,
      days: args.days,
      unitPrice: listing.price,
      total,
      deposit,
      status: 'pending',
      createdAt: now,
    });
    await ctx.db.insert('notifications', {
      playerId: listing.sellerId,
      listingGameId: listing.gameId,
      type: 'rental_request',
      title: 'Yeni kiralama talebi',
      message: `${renter.displayName}, ${listing.title} için ${args.days} günlük talep gönderdi.`,
      read: false,
      createdAt: now,
    });
    return id;
  },
});

export const respond = mutation({
  args: { bookingId: v.id('rentalBookings'), action: v.union(v.literal('confirm'), v.literal('reject'), v.literal('cancel')) },
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    const booking = await ctx.db.get(args.bookingId);
    if (!booking) throw new Error('Rezervasyon bulunamadı.');
    if (booking.status !== 'pending') throw new Error('Bu talep artık işlem kabul etmiyor.');
    const now = Date.now();

    if (args.action === 'cancel') {
      if (booking.renterId !== player._id) throw new Error('Talebi yalnızca gönderen iptal edebilir.');
      await ctx.db.patch(booking._id, { status: 'cancelled' });
      return;
    }
    if (booking.ownerId !== player._id) throw new Error('Bu talebe yalnızca ilan sahibi yanıt verebilir.');

    if (args.action === 'reject') {
      await ctx.db.patch(booking._id, { status: 'rejected' });
      await ctx.db.insert('notifications', { playerId: booking.renterId, listingGameId: booking.listingGameId, type: 'rental_rejected', title: 'Kiralama talebi reddedildi', message: `${booking.title} talebiniz reddedildi.`, read: false, createdAt: now });
      return;
    }

    const listing = await ctx.db
      .query('classifiedListings')
      .withIndex('by_gameId', (q) => q.eq('gameId', booking.listingGameId))
      .unique();
    if (!listing || listing.status !== 'active' || listing.sellerId !== player._id) {
      throw new Error('Kiralama ilanı artık aktif değil; bu talep onaylanamaz.');
    }
    if (booking.startDate < dayFloor(now)) {
      throw new Error('Kiralama başlangıç tarihi geçti; kiracı yeni bir talep göndermelidir.');
    }
    if (booking.vehicleGameId) {
      const vehicle = await ctx.db
        .query('vehicles')
        .withIndex('by_gameId', (q) => q.eq('gameId', booking.vehicleGameId!))
        .unique();
      if (!vehicle || vehicle.ownerId !== player._id) {
        throw new Error('Araç artık ilan sahibine ait değil; kiralama onaylanamaz.');
      }
    }

    // confirm — çifte rezervasyon guard'ı: onaylı çakışma varsa engelle.
    const siblings = await ctx.db.query('rentalBookings').withIndex('by_listing', (q) => q.eq('listingGameId', booking.listingGameId)).collect();
    if (siblings.some((s) => s._id !== booking._id && confirmedOverlap(s, booking.startDate, booking.endDate))) {
      throw new Error('Bu tarihler başka bir onaylı kiralamaya denk geliyor.');
    }

    const renter = await ctx.db.get(booking.renterId);
    if (!renter) throw new Error('Kiracı bulunamadı.');
    const deposit = booking.deposit ?? computeDeposit(booking.unitPrice);
    if (availableBalance(renter) < booking.total + deposit) {
      throw new Error(`Kiracının kullanılabilir bakiyesi kira (${fmt(booking.total)} ₺) + depozito (${fmt(deposit)} ₺) için yetersiz.`);
    }
    // Kira bedeli sahibe geçer; depozito kiracıda BLOKE edilir (escrow).
    await ctx.db.patch(renter._id, {
      balance: renter.balance - booking.total,
      reservedBalance: (renter.reservedBalance ?? 0) + deposit,
      ...applyXp(renter, [{ reason: 'rental', label: 'Kiralama', amount: xpRewards.purchase }]),
    });
    await ctx.db.patch(player._id, { balance: player.balance + booking.total, ...applyXp(player, [{ reason: 'rental_income', label: 'Kiralama geliri', amount: xpRewards.sale }]) });
    await ctx.db.patch(booking._id, { status: 'confirmed', deposit });

    // çakışan diğer bekleyen talepleri reddet
    for (const s of siblings) {
      if (s._id !== booking._id && s.status === 'pending' && booking.startDate < s.endDate && booking.endDate > s.startDate) {
        await ctx.db.patch(s._id, { status: 'rejected' });
      }
    }
    await ctx.db.insert('notifications', { playerId: booking.renterId, listingGameId: booking.listingGameId, type: 'rental_confirmed', title: 'Kiralama onaylandı', message: `${booking.title} onaylandı. ${fmt(booking.total)} ₺ tahsil edildi, ${fmt(deposit)} ₺ depozito bloke edildi.`, read: false, createdAt: now });
  },
});

// --- İade (R2/R3): kira bitince cron otomatik sonuçlandırır -------------------

// Aracın gizli durumuna hasar uygular; kayıt yoksa makul bir varsayılan üretir.
async function applyDamageToCondition(ctx: MutationCtx, vehicleGameId: string, part: string) {
  const existing = await ctx.db.query('vehicleConditions').withIndex('by_vehicle', (q) => q.eq('vehicleGameId', vehicleGameId)).unique();
  if (existing) {
    await ctx.db.patch(existing._id, {
      bodyPercent: clamp(existing.bodyPercent - (4 + Math.floor(Math.random() * 6)), 30, 98),
      overallPercent: clamp(existing.overallPercent - (2 + Math.floor(Math.random() * 4)), 30, 98),
      damageRecord: existing.damageRecord + round500(8000 + Math.random() * 30000),
      replacedParts: existing.replacedParts.includes(part) ? existing.replacedParts : [...existing.replacedParts, part],
    });
  } else {
    await ctx.db.insert('vehicleConditions', {
      vehicleGameId,
      enginePercent: 82, transmissionPercent: 82, bodyPercent: 78,
      paintedParts: [], replacedParts: [part], damageRecord: round500(8000 + Math.random() * 30000),
      airbagStatus: 'original', mileageVerified: true, overallPercent: 78,
    });
  }
}

// Bir kiralamayı iade eder: hasar zarı, depozito kesinti/iade, bildirim.
async function processReturn(ctx: MutationCtx, booking: Doc<'rentalBookings'>, now: number) {
  const renter = await ctx.db.get(booking.renterId);
  const owner = await ctx.db.get(booking.ownerId);
  const deposit = booking.deposit ?? 0;

  // Hasar olasılığı: taban %5 + kiracı seviyesi, tavan %18.
  const level = renter?.level ?? 1;
  const damageChance = clamp(0.05 + level * 0.004, 0, 0.18);
  const damaged = Math.random() < damageChance;
  let depositKept = 0;
  let damagedPart: string | undefined;

  if (damaged) {
    const severity = 0.3 + Math.random() * 0.6; // 0.3–0.9
    depositKept = clamp(round500(deposit * severity), 0, deposit);
    damagedPart = pick(BODY_PARTS);
    if (booking.vehicleGameId) await applyDamageToCondition(ctx, booking.vehicleGameId, damagedPart);
  }

  // Depozito blokesini çöz; hasar varsa kesinti kiracıdan sahibe geçer.
  if (renter) {
    await ctx.db.patch(renter._id, {
      balance: renter.balance - depositKept,
      reservedBalance: Math.max(0, (renter.reservedBalance ?? 0) - deposit),
    });
  }
  if (owner && depositKept > 0) {
    await ctx.db.patch(owner._id, { balance: owner.balance + depositKept });
  }

  await ctx.db.patch(booking._id, { status: 'completed', returnedAt: now, damaged, damagedPart, depositKept });

  // Bildirimler
  await ctx.db.insert('notifications', {
    playerId: booking.ownerId,
    listingGameId: booking.listingGameId,
    vehicleGameId: booking.vehicleGameId,
    type: 'rental_returned',
    title: damaged ? 'Aracınız hasarlı döndü' : 'Aracınız iade edildi',
    message: damaged
      ? `${booking.title} hasarlı döndü (${damagedPart}). Depozitodan ${fmt(depositKept)} ₺ tahsil edildi. Onarım ve temizlik için İade & Bakım'a bak.`
      : `${booking.title} temiz döndü. Depozito kiracıya iade edildi. Temizlikte sürpriz çıkabilir — İade & Bakım'a bak.`,
    read: false,
    createdAt: now,
  });
  if (renter && damaged) {
    await ctx.db.insert('notifications', {
      playerId: booking.renterId,
      type: 'rental_damage',
      title: 'Kiraladığınız araç hasar gördü',
      message: `${booking.title} iadesinde ${damagedPart} hasarı için depozitodan ${fmt(depositKept)} ₺ kesildi.`,
      read: false,
      createdAt: now,
    });
  }
}

// Cron: süresi biten onaylı kiralamaları iade eder.
export const settleDueReturns = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const confirmed = await ctx.db.query('rentalBookings').withIndex('by_status', (q) => q.eq('status', 'confirmed')).collect();
    for (const b of confirmed) {
      if (now >= b.endDate) await processReturn(ctx, b, now);
    }
  },
});

// Sahibi hasarlı aracı parayla boyatır/onarır → hasar kalkar ama araç "boyalı" olur.
export const repairRental = mutation({
  args: { bookingId: v.id('rentalBookings') },
  handler: async (ctx, args) => {
    const owner = await requirePlayer(ctx);
    const booking = await ctx.db.get(args.bookingId);
    if (!booking) throw new Error('Kayıt bulunamadı.');
    if (booking.ownerId !== owner._id) throw new Error('Bu işlemi yalnızca araç sahibi yapabilir.');
    if (booking.status !== 'completed' || !booking.damaged || booking.repaired) throw new Error('Onarılacak hasar yok.');
    if (!booking.vehicleGameId) throw new Error('Bu kiralık gerçek araca dayalı değil.');
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', (q) => q.eq('gameId', booking.vehicleGameId!)).unique();
    const paintCost = clamp(round500((vehicle?.marketValue ?? booking.unitPrice * 50) * 0.01), 5_000, 60_000);
    if (availableBalance(owner) < paintCost) throw new Error('Onarım için kullanılabilir bakiyeniz yetersiz.');
    await ctx.db.patch(owner._id, { balance: owner.balance - paintCost });

    const cond = await ctx.db.query('vehicleConditions').withIndex('by_vehicle', (q) => q.eq('vehicleGameId', booking.vehicleGameId!)).unique();
    if (cond && booking.damagedPart) {
      await ctx.db.patch(cond._id, {
        bodyPercent: clamp(cond.bodyPercent + 5, 30, 98),
        overallPercent: clamp(cond.overallPercent + 3, 30, 98),
        paintedParts: cond.paintedParts.includes(booking.damagedPart) ? cond.paintedParts : [...cond.paintedParts, booking.damagedPart],
        replacedParts: cond.replacedParts.filter((p) => p !== booking.damagedPart),
      });
    }
    await ctx.db.patch(booking._id, { repaired: true });
    return { paintCost };
  },
});

// Sahibi iade olan aracı temizletir; şansla unutulmuş eşya bulur (kira geliri sürprizi).
export const cleanRental = mutation({
  args: { bookingId: v.id('rentalBookings') },
  handler: async (ctx, args) => {
    const owner = await requirePlayer(ctx);
    const booking = await ctx.db.get(args.bookingId);
    if (!booking) throw new Error('Kayıt bulunamadı.');
    if (booking.ownerId !== owner._id) throw new Error('Bu işlemi yalnızca araç sahibi yapabilir.');
    if (booking.status !== 'completed' || booking.cleaned) throw new Error('Bu araç zaten temizlendi ya da iade edilmedi.');
    const cleanFee = clamp(round500(booking.unitPrice * 0.5), 1_500, 8_000);
    if (availableBalance(owner) < cleanFee) throw new Error('Temizlik için kullanılabilir bakiyeniz yetersiz.');

    const renter = await ctx.db.get(booking.renterId);
    const level = renter?.level ?? 1;
    const found = Math.random() < 0.15;
    const foundValue = found ? clamp(round500((5_000 + level * 1_500) * (0.4 + Math.random() * 1.2)), 2_000, 25_000) : 0;

    await ctx.db.patch(owner._id, { balance: owner.balance - cleanFee + foundValue });
    await ctx.db.patch(booking._id, { cleaned: true, foundValue });
    if (foundValue > 0) {
      await ctx.db.insert('notifications', { playerId: owner._id, type: 'rental_found', title: 'Araçta unutulmuş eşya!', message: `${booking.title} temizliğinde ${fmt(foundValue)} ₺ değerinde eşya buldun.`, read: false, createdAt: Date.now() });
    }
    return { cleanFee, foundValue };
  },
});

// --- Sorgular ----------------------------------------------------------------

const mapBooking = (b: Doc<'rentalBookings'>) => ({
  id: b._id, listingId: b.listingGameId, title: b.title, section: b.section, vehicleId: b.vehicleGameId,
  renterName: b.renterName, ownerName: b.ownerName, startDate: b.startDate, endDate: b.endDate, days: b.days,
  unitPrice: b.unitPrice, total: b.total, deposit: b.deposit ?? 0, status: b.status, createdAt: b.createdAt,
  returnedAt: b.returnedAt, damaged: b.damaged ?? false, damagedPart: b.damagedPart, depositKept: b.depositKept ?? 0,
  repaired: b.repaired ?? false, cleaned: b.cleaned ?? false, foundValue: b.foundValue ?? 0,
});

// Girişli oyuncunun kiralama talepleri (kiracı) + ilanlarına gelenler (sahip).
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return { asRenter: [], asOwner: [] };
    const asRenter = await ctx.db.query('rentalBookings').withIndex('by_renter', (q) => q.eq('renterId', player._id)).collect();
    const asOwner = await ctx.db.query('rentalBookings').withIndex('by_owner', (q) => q.eq('ownerId', player._id)).collect();
    return {
      asRenter: asRenter.sort((a, b) => b.createdAt - a.createdAt).map(mapBooking),
      asOwner: asOwner.sort((a, b) => b.createdAt - a.createdAt).map(mapBooking),
    };
  },
});

// Profil kartı rozeti: bekleyen gelen talep sayısı.
export const incomingPendingCount = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return 0;
    const asOwner = await ctx.db.query('rentalBookings').withIndex('by_owner', (q) => q.eq('ownerId', player._id)).collect();
    return asOwner.filter((b) => b.status === 'pending').length;
  },
});

// Envanter durumları: şu an aktif (confirmed, bitmemiş) kiralamalar.
// asRenter = benim envanterimde kirada duran araçlar; asOwner = kirada olan ilanlarım.
export const activeRentals = query({
  args: {},
  handler: async (ctx) => {
    const player = await currentPlayer(ctx);
    if (!player) return { asRenter: [], asOwner: [] };
    const now = Date.now();
    const live = (b: Doc<'rentalBookings'>) => b.status === 'confirmed' && now < b.endDate;
    const asRenter = (await ctx.db.query('rentalBookings').withIndex('by_renter', (q) => q.eq('renterId', player._id)).collect()).filter(live);
    const asOwner = (await ctx.db.query('rentalBookings').withIndex('by_owner', (q) => q.eq('ownerId', player._id)).collect()).filter(live);
    const map = (b: Doc<'rentalBookings'>) => ({ id: b._id, listingId: b.listingGameId, vehicleId: b.vehicleGameId, title: b.title, startDate: b.startDate, endDate: b.endDate, daysLeft: Math.max(0, Math.ceil((b.endDate - now) / DAY)), started: now >= b.startDate, counterpartyName: b.ownerName });
    return { asRenter: asRenter.map(map), asOwner: asOwner.map((b) => ({ ...map(b), counterpartyName: b.renterName })) };
  },
});
