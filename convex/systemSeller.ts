import { v, type Infer } from 'convex/values';
import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { query, type MutationCtx } from './_generated/server';
import { mutation, internalMutation } from './functions';
import { internal } from './_generated/api';
import { requireAdmin, recordAdminAction } from './lib/admin';
import { systemMarketAdmin } from './lib/systemAccounts';
import { DEFAULT_SELLER_BANDS, sellerPriceLimits, sellerReplyDelayMs } from '../shared/systemSellerPolicy';

const KEY = 'default' as const;
const bandValidator = v.object({ firstCounterPercent: v.number(), floorPercent: v.number(), maxLossPercent: v.number() });
const settingsValidator = v.object({ enabled: v.boolean(), dryRun: v.boolean(), minimumReplySeconds: v.number(),
  maximumReplySeconds: v.number(), autoInspection: v.boolean(), followupLimit: v.number(),
  tradeAutoAccept: v.boolean(), bands: v.array(bandValidator) });
const defaults: Infer<typeof settingsValidator> = { enabled: false, dryRun: true, minimumReplySeconds: 60,
  maximumReplySeconds: 180, autoInspection: true, followupLimit: 2, tradeAutoAccept: false,
  bands: DEFAULT_SELLER_BANDS };

function validateSettings(settings: Infer<typeof settingsValidator>) {
  const integer = (value: number, min: number, max: number) => Number.isSafeInteger(value) && value >= min && value <= max;
  if (!integer(settings.minimumReplySeconds, 60, 180) || !integer(settings.maximumReplySeconds, settings.minimumReplySeconds, 180))
    throw new Error('Yanıt süresi 60–180 saniye arasında olmalıdır.');
  if (!integer(settings.followupLimit, 0, 2) || settings.bands.length !== 4) throw new Error('Takip ve fiyat bandı ayarları geçersiz.');
  for (const band of settings.bands) {
    if (!integer(band.floorPercent, 80, 100) || !integer(band.firstCounterPercent, band.floorPercent, 100)
      || !integer(band.maxLossPercent, 0, 30)) throw new Error('Fiyat bandı yüzdeleri geçersiz.');
  }
}

export const getSettings = query({
  args: {}, returns: settingsValidator,
  handler: async ctx => {
    await requireAdmin(ctx);
    const row = await ctx.db.query('systemSellerSettings').withIndex('by_key', q => q.eq('key', KEY)).unique();
    return row ? { enabled: row.enabled, dryRun: row.dryRun, minimumReplySeconds: row.minimumReplySeconds,
      maximumReplySeconds: row.maximumReplySeconds, autoInspection: row.autoInspection,
      followupLimit: row.followupLimit, tradeAutoAccept: row.tradeAutoAccept, bands: row.bands } : defaults;
  },
});

export const saveSettings = mutation({
  args: { settings: settingsValidator }, returns: v.null(),
  handler: async (ctx, { settings }) => {
    const admin = await requireAdmin(ctx);
    validateSettings(settings);
    const row = await ctx.db.query('systemSellerSettings').withIndex('by_key', q => q.eq('key', KEY)).unique();
    if (row) await ctx.db.patch(row._id, { ...settings, updatedAt: Date.now() });
    else await ctx.db.insert('systemSellerSettings', { key: KEY, ...settings, updatedAt: Date.now() });
    await recordAdminAction(ctx, admin, { action: 'system_seller_settings', detail: settings.enabled ? 'Sistem Satıcısı açık' : 'Sistem Satıcısı kapalı' });
    return null;
  },
});

export const setMode = mutation({
  args: { listingGameId: v.string(), mode: v.union(v.literal('auto'), v.literal('manual')) }, returns: v.null(),
  handler: async (ctx, { listingGameId, mode }) => {
    const admin = await requireAdmin(ctx);
    const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', listingGameId)).unique();
    if (!listing || listing.sellerType !== 'system') throw new Error('Sistem Pazarı ilanı bulunamadı.');
    const row = await ctx.db.query('systemSellerControls').withIndex('by_listing', q => q.eq('listingGameId', listingGameId)).unique();
    if (row) await ctx.db.patch(row._id, { mode, updatedAt: Date.now(), updatedBy: admin._id });
    else await ctx.db.insert('systemSellerControls', { listingGameId, mode, updatedAt: Date.now(), updatedBy: admin._id });
    await log(ctx, listingGameId, 'mode', 'admin', mode, mode === 'manual' ? 'Yönetici görüşmeyi devraldı.' : 'Otomatik yanıt açıldı.');
    return null;
  },
});

const actionValidator = v.object({ listingGameId: v.string(), kind: v.string(), actor: v.union(v.literal('bot'), v.literal('admin')),
  outcome: v.string(), reason: v.string(), amount: v.optional(v.number()), offerId: v.optional(v.id('offers')),
  tradeOfferId: v.optional(v.id('tradeOffers')), threadId: v.optional(v.id('messageThreads')),
  buyerId: v.optional(v.id('players')), createdAt: v.number() });
export const actionsPaged = query({
  args: { paginationOpts: paginationOptsValidator }, returns: paginationResultValidator(actionValidator),
  handler: async (ctx, { paginationOpts }) => {
    await requireAdmin(ctx);
    const page = await ctx.db.query('systemSellerActions').withIndex('by_createdAt').order('desc').paginate(paginationOpts);
    return { ...page, page: page.page.map(({ _id, _creationTime, ...row }) => row) };
  },
});

export const controlsForAdmin = query({
  args: { listingGameId: v.string() }, returns: v.union(v.literal('auto'), v.literal('manual')),
  handler: async (ctx, { listingGameId }) => {
    await requireAdmin(ctx);
    const row = await ctx.db.query('systemSellerControls').withIndex('by_listing', q => q.eq('listingGameId', listingGameId)).unique();
    return row?.mode ?? 'auto';
  },
});

export const activeCases = query({
  args: {},
  returns: v.object({ offers: v.array(v.object({ id: v.id('offers'), listingGameId: v.string(), buyerName: v.string(),
    askingPrice: v.number(), amount: v.number(), counterAmount: v.optional(v.number()), status: v.string(), mode: v.string(), updatedAt: v.number() })),
    trades: v.array(v.object({ id: v.id('tradeOffers'), listingGameId: v.string(), proposerName: v.string(),
      offeredVehicleTitle: v.string(), offeredVehicleValue: v.number(), cashAmount: v.number(),
      counterCashAmount: v.optional(v.number()), status: v.string(), mode: v.string(), updatedAt: v.number() })) }),
  handler: async ctx => {
    await requireAdmin(ctx);
    const account = await systemMarketAdmin(ctx);
    if (!account) return { offers: [], trades: [] };
    const [pending, countered, tradePending, tradeCountered] = await Promise.all([
      ctx.db.query('offers').withIndex('by_seller_status_updatedAt', q => q.eq('sellerId', account._id).eq('status', 'pending')).order('desc').take(50),
      ctx.db.query('offers').withIndex('by_seller_status_updatedAt', q => q.eq('sellerId', account._id).eq('status', 'countered')).order('desc').take(50),
      ctx.db.query('tradeOffers').withIndex('by_recipient_status', q => q.eq('recipientId', account._id).eq('status', 'pending')).take(50),
      ctx.db.query('tradeOffers').withIndex('by_recipient_status', q => q.eq('recipientId', account._id).eq('status', 'countered')).take(50),
    ]);
    const all = [...pending, ...countered].filter(row => row.sellerType === 'system');
    const trades = [...tradePending, ...tradeCountered];
    const modes = await Promise.all([...new Set([...all, ...trades].map(row => row.listingGameId))].map(async id => {
      const control = await ctx.db.query('systemSellerControls').withIndex('by_listing', q => q.eq('listingGameId', id)).unique();
      return [id, control?.mode ?? 'auto'] as const;
    }));
    const modeByListing = new Map(modes);
    return { offers: all.map(row => ({ id: row._id, listingGameId: row.listingGameId, buyerName: row.buyerName,
      askingPrice: row.askingPrice, amount: row.amount, counterAmount: row.counterAmount, status: row.status,
      mode: modeByListing.get(row.listingGameId) ?? 'auto', updatedAt: row.updatedAt })),
      trades: trades.map(row => ({ id: row._id, listingGameId: row.listingGameId, proposerName: row.proposerName,
        offeredVehicleTitle: row.offeredVehicleTitle, offeredVehicleValue: row.offeredVehicleValue,
        cashAmount: row.cashAmount, counterCashAmount: row.counterCashAmount, status: row.status,
        mode: modeByListing.get(row.listingGameId) ?? 'auto', updatedAt: row.updatedAt })) };
  },
});

export const conversations = query({
  args: {}, returns: v.array(v.object({ threadId: v.id('messageThreads'), listingGameId: v.string(),
    buyerName: v.string(), lastMessage: v.string(), lastMessageAt: v.number(), mode: v.string() })),
  handler: async ctx => {
    await requireAdmin(ctx);
    const account = await systemMarketAdmin(ctx);
    if (!account) return [];
    const [first, second] = await Promise.all([
      ctx.db.query('messageThreads').withIndex('by_p1_updatedAt', q => q.eq('participant1Id', account._id)).order('desc').take(30),
      ctx.db.query('messageThreads').withIndex('by_p2_updatedAt', q => q.eq('participant2Id', account._id)).order('desc').take(30),
    ]);
    const selected = [...first, ...second].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 30);
    const rows = await Promise.all(selected.map(async thread => {
      const listingGameId = thread.activeListingGameId;
      if (!listingGameId) return null;
      const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', listingGameId)).unique();
      if (listing?.sellerType !== 'system') return null;
      const control = await ctx.db.query('systemSellerControls').withIndex('by_listing', q => q.eq('listingGameId', listingGameId)).unique();
      const latest = await ctx.db.query('marketMessages').withIndex('by_thread_sentAt', q => q.eq('threadId', thread._id)).order('desc').first();
      return { threadId: thread._id, listingGameId, buyerName: thread.participant1Id === account._id ? thread.participant2Name : thread.participant1Name,
        lastMessage: latest ? `${latest.senderName}: ${latest.text}` : 'Henüz mesaj yok', lastMessageAt: latest?.sentAt ?? thread.updatedAt,
        mode: control?.mode ?? 'auto' };
    }));
    return rows.filter((row): row is NonNullable<typeof row> => row !== null);
  },
});

export const pendingInspections = query({
  args: {}, returns: v.array(v.object({ listingGameId: v.string(), buyerName: v.string(),
    threadId: v.optional(v.id('messageThreads')), requestedAt: v.number() })),
  handler: async ctx => {
    await requireAdmin(ctx);
    const admin = await systemMarketAdmin(ctx);
    if (!admin) return [];
    const requests = await ctx.db.query('inspectionPermissions').withIndex('by_seller_status_updatedAt', q =>
      q.eq('sellerId', admin._id).eq('status', 'pending')).order('desc').take(50);
    const rows = await Promise.all(requests.map(async request => {
      const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', request.listingGameId)).unique();
      if (listing?.sellerType !== 'system' || listing.status !== 'active') return null;
      const [first, second] = [admin._id, request.buyerId].sort();
      const thread = await ctx.db.query('messageThreads').withIndex('by_pair', q => q.eq('participant1Id', first).eq('participant2Id', second)).first();
      const buyer = await ctx.db.get(request.buyerId);
      return { listingGameId: request.listingGameId, buyerName: buyer?.displayName ?? 'Oyuncu',
        threadId: thread?._id, requestedAt: request.updatedAt };
    }));
    return rows.filter((row): row is NonNullable<typeof row> => row !== null);
  },
});

const messageValidator = v.object({ senderName: v.string(), text: v.string(), sentAt: v.number() });
export const conversationDetail = query({
  args: { threadId: v.id('messageThreads'), listingGameId: v.string(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(messageValidator),
  handler: async (ctx, { threadId, listingGameId, paginationOpts }) => {
    await requireAdmin(ctx);
    const admin = await systemMarketAdmin(ctx);
    const thread = await ctx.db.get(threadId);
    if (!admin || !thread || (thread.participant1Id !== admin._id && thread.participant2Id !== admin._id))
      return { page: [], isDone: true, continueCursor: '' };
    const listing = await ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', listingGameId)).unique();
    if (listing?.sellerType !== 'system') return { page: [], isDone: true, continueCursor: '' };
    const page = await ctx.db.query('marketMessages').withIndex('by_thread_listing_sentAt', q =>
      q.eq('threadId', threadId).eq('listingGameId', listingGameId)).order('desc').paginate(paginationOpts);
    return { ...page, page: page.page.map(row => ({ senderName: row.senderName, text: row.text, sentAt: row.sentAt })) };
  },
});

async function log(ctx: MutationCtx, listingGameId: string, kind: string, actor: 'bot' | 'admin', outcome: string,
  reason: string, extra: { amount?: number; offerId?: any; tradeOfferId?: any; threadId?: any; buyerId?: any } = {}) {
  await ctx.db.insert('systemSellerActions', { listingGameId, kind, actor, outcome, reason, ...extra, createdAt: Date.now() });
}

async function canAutomate(ctx: MutationCtx, listingGameId: string) {
  const [settings, control, listing] = await Promise.all([
    ctx.db.query('systemSellerSettings').withIndex('by_key', q => q.eq('key', KEY)).unique(),
    ctx.db.query('systemSellerControls').withIndex('by_listing', q => q.eq('listingGameId', listingGameId)).unique(),
    ctx.db.query('listings').withIndex('by_gameId', q => q.eq('gameId', listingGameId)).unique(),
  ]);
  return settings?.enabled && control?.mode !== 'manual' && listing?.sellerType === 'system'
    && listing.status === 'active' && listing.category !== 'scrap' ? { settings, listing } : null;
}

export const handleOffer = internalMutation({
  args: { offerId: v.id('offers'), expectedUpdatedAt: v.number() }, returns: v.null(),
  handler: async (ctx, { offerId, expectedUpdatedAt }) => {
    const offer = await ctx.db.get(offerId);
    if (!offer || offer.status !== 'pending' || offer.sellerType !== 'system' || offer.updatedAt !== expectedUpdatedAt) return null;
    const active = await canAutomate(ctx, offer.listingGameId);
    if (!active || active.listing.gameId !== offer.listingGameId || active.listing.price !== offer.askingPrice) return null;
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', offer.vehicleGameId)).unique();
    if (!vehicle || vehicle.ownerType !== 'system' || vehicle.ownerId !== active.listing.sellerId) return null;
    const { floor, firstCounter } = sellerPriceLimits(active.listing.price, vehicle.marketValue, vehicle.lastSalePrice, active.settings.bands);
    if (floor > active.listing.price || (offer.negotiationRound ?? 0) > 2) {
      await log(ctx, offer.listingGameId, 'offer', 'bot', 'manual_review', 'Fiyat sınırı veya pazarlık turu yönetici incelemesi gerektiriyor.', { offerId, buyerId: offer.buyerId, amount: offer.amount });
      return null;
    }
    const action = offer.amount >= floor ? 'accept' as const : 'counter' as const;
    const previousCounter = [...offer.events].reverse().find(event => event.type === 'counter')?.amount;
    const counterAmount = action === 'counter' ? Math.max(floor,
      offer.negotiationRound ? Math.ceil((offer.amount + (previousCounter ?? firstCounter)) / 2) : firstCounter) : undefined;
    if (active.settings.dryRun) {
      await log(ctx, offer.listingGameId, 'offer', 'bot', 'dry_run', `${action === 'accept' ? 'Kabul' : 'Karşı teklif'} önerisi; taban ${floor} ₺.`, { offerId, buyerId: offer.buyerId, amount: counterAmount ?? offer.amount });
      return null;
    }
    try {
      const result = await ctx.runMutation(internal.offers.respondAsSystemSeller, { offerId, action, counterAmount });
      await log(ctx, offer.listingGameId, 'offer', 'bot', result?.outcome === 'awaiting_funds' ? 'awaiting_funds'
        : action === 'accept' ? 'accepted' : 'countered',
        `Fiyat bandı tabanı ${floor} ₺.`, { offerId, buyerId: offer.buyerId, amount: counterAmount ?? offer.amount });
    } catch (error) {
      await log(ctx, offer.listingGameId, 'offer', 'bot', 'manual_review',
        error instanceof Error ? error.message.slice(0, 180) : 'İşlem tamamlanamadı.', { offerId, buyerId: offer.buyerId });
    }
    return null;
  },
});

export const handleTrade = internalMutation({
  args: { tradeOfferId: v.id('tradeOffers'), expectedUpdatedAt: v.number() }, returns: v.null(),
  handler: async (ctx, { tradeOfferId, expectedUpdatedAt }) => {
    const offer = await ctx.db.get(tradeOfferId);
    if (!offer || offer.status !== 'pending' || offer.updatedAt !== expectedUpdatedAt) return null;
    const active = await canAutomate(ctx, offer.listingGameId);
    if (!active) return null;
    const target = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', offer.targetVehicleGameId)).unique();
    const offered = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', offer.offeredVehicleGameId)).unique();
    if (!target || !offered || target.ownerType !== 'system' || target.ownerId !== active.listing.sellerId
      || offered.ownerId !== offer.proposerId) return null;
    const { floor } = sellerPriceLimits(active.listing.price, target.marketValue, target.lastSalePrice, active.settings.bands);
    if (floor > active.listing.price) {
      await log(ctx, offer.listingGameId, 'trade', 'bot', 'manual_review', 'Piyasa tabanı ilan fiyatını aşıyor.', { tradeOfferId, buyerId: offer.proposerId });
      return null;
    }
    const offeredValue = Math.min(offer.offeredVehicleValue, offered.marketValue);
    const total = offeredValue + offer.cashAmount;
    if (total >= floor && !active.settings.tradeAutoAccept) {
      if (!active.settings.dryRun) await ctx.runMutation(internal.messaging.sendSystemSellerMessage, {
        listingGameId: offer.listingGameId, buyerId: offer.proposerId, presetId: 'send_offer',
        text: 'Takas teklifinizi değerlendiriyorum. Kısa süre içinde dönüş yapacağım.',
      });
      await log(ctx, offer.listingGameId, 'trade', 'bot', 'manual_review',
        `Takas değer toplamı ${total} ₺; otomatik takas kabulü kapalı.`, { tradeOfferId, buyerId: offer.proposerId, amount: total });
      return null;
    }
    const action = total >= floor ? 'accept' as const : 'counter' as const;
    const counterCashAmount = action === 'counter' ? Math.max(0, floor - offeredValue) : undefined;
    if (counterCashAmount !== undefined && counterCashAmount > 1_000_000_000) {
      await log(ctx, offer.listingGameId, 'trade', 'bot', 'manual_review', 'Nakit farkı sınırı aşıldı.', { tradeOfferId, buyerId: offer.proposerId });
      return null;
    }
    if (active.settings.dryRun) {
      await log(ctx, offer.listingGameId, 'trade', 'bot', 'dry_run', `${action === 'accept' ? 'Kabul' : 'Karşı teklif'} önerisi; taban ${floor} ₺.`,
        { tradeOfferId, buyerId: offer.proposerId, amount: counterCashAmount ?? total });
      return null;
    }
    try {
      await ctx.runMutation(internal.tradeOffers.respondAsSystemSeller, { tradeOfferId, action, counterCashAmount });
      await log(ctx, offer.listingGameId, 'trade', 'bot', action === 'accept' ? 'accepted' : 'countered',
        `Takas değer toplamı ${total} ₺, taban ${floor} ₺.`, { tradeOfferId, buyerId: offer.proposerId, amount: counterCashAmount ?? total });
    } catch (error) {
      await log(ctx, offer.listingGameId, 'trade', 'bot', 'manual_review',
        error instanceof Error ? error.message.slice(0, 180) : 'Takas tamamlanamadı.', { tradeOfferId, buyerId: offer.proposerId });
    }
    return null;
  },
});

export const followUpRejected = internalMutation({
  args: { offerId: v.id('offers'), followupNumber: v.number() }, returns: v.null(),
  handler: async (ctx, { offerId, followupNumber }) => {
    const offer = await ctx.db.get(offerId);
    if (!offer || offer.sellerType !== 'system' || offer.status !== 'rejected') return null;
    const active = await canAutomate(ctx, offer.listingGameId);
    if (!active || followupNumber > active.settings.followupLimit) return null;
    const admin = await systemMarketAdmin(ctx);
    if (!admin) return null;
    const [first, second] = [admin._id, offer.buyerId].sort();
    const thread = await ctx.db.query('messageThreads').withIndex('by_pair', q => q.eq('participant1Id', first).eq('participant2Id', second)).first();
    if (thread) {
      const recent = await ctx.db.query('marketMessages').withIndex('by_thread_sentAt', q => q.eq('threadId', thread._id)).order('desc').take(30);
      if (recent.some(message => message.listingGameId === offer.listingGameId && message.senderId === offer.buyerId && message.presetId === 'not_interested')) return null;
    }
    const laterOffer = await ctx.db.query('offers').withIndex('by_listing_buyer', q => q.eq('listingGameId', offer.listingGameId).eq('buyerId', offer.buyerId)).order('desc').first();
    if (laterOffer && laterOffer._id !== offerId) return null;
    if (!active.settings.dryRun) await ctx.runMutation(internal.messaging.sendSystemSellerMessage, {
      listingGameId: offer.listingGameId, buyerId: offer.buyerId,
      presetId: 'some_negotiation', text: followupNumber === 1
        ? 'Biraz pazarlık olur. Yeni teklifinizi değerlendirebilirim.'
        : 'Araç hâlâ satışta. Uygun bir teklifiniz olursa değerlendirebilirim.',
    });
    await log(ctx, offer.listingGameId, 'followup', 'bot', active.settings.dryRun ? 'dry_run' : 'sent',
      `${followupNumber}. takip mesajı.`, { offerId, buyerId: offer.buyerId });
    if (followupNumber < active.settings.followupLimit) await ctx.scheduler.runAfter(6 * 3600_000,
      internal.systemSeller.followUpRejected, { offerId, followupNumber: followupNumber + 1 });
    return null;
  },
});

export const replyToMessage = internalMutation({
  args: { threadId: v.id('messageThreads'), messageId: v.string(), listingGameId: v.string() }, returns: v.null(),
  handler: async (ctx, { threadId, messageId, listingGameId }) => {
    const thread = await ctx.db.get(threadId);
    const active = await canAutomate(ctx, listingGameId);
    if (!thread || !active || thread.activeListingGameId !== listingGameId) return null;
    const latest = await ctx.db.query('marketMessages').withIndex('by_thread_sentAt', q => q.eq('threadId', threadId)).order('desc').first();
    if (!latest || latest.messageId !== messageId || latest.senderId === (await systemMarketAdmin(ctx))?._id) return null;
    if (latest.presetId === 'inspection_request' || latest.presetId === 'not_interested') return null;
    const reply = latest.presetId === 'still_available' ? ['available_yes', 'Evet, araç hâlâ satışta.']
      : latest.presetId === 'last_price' || latest.presetId === 'negotiable' ? ['some_negotiation', 'Biraz pazarlık olur. Teklifinizi değerlendirebilirim.']
      : latest.presetId === 'review_offer' ? ['send_offer', 'Teklifinizi değerlendiriyorum.']
      : latest.presetId === 'thanks' ? ['seller_thanks', 'Teşekkür ederim.']
      : ['seller_hello', 'Merhaba. Araçla ilgili sorularınızı yanıtlayabilirim.'];
    const buyerId = latest.senderId as any;
    if (!active.settings.dryRun) await ctx.runMutation(internal.messaging.sendSystemSellerMessage,
      { listingGameId, buyerId, presetId: reply[0], text: reply[1] });
    await log(ctx, listingGameId, 'message', 'bot', active.settings.dryRun ? 'dry_run' : 'sent', reply[1], { threadId, buyerId });
    return null;
  },
});

export const approveInspection = internalMutation({
  args: { listingGameId: v.string(), buyerId: v.id('players'), threadId: v.id('messageThreads') }, returns: v.null(),
  handler: async (ctx, { listingGameId, buyerId, threadId }) => {
    const active = await canAutomate(ctx, listingGameId);
    if (!active?.settings.autoInspection) return null;
    const admin = await systemMarketAdmin(ctx);
    const permission = await ctx.db.query('inspectionPermissions').withIndex('by_listing_buyer', q =>
      q.eq('listingGameId', listingGameId).eq('buyerId', buyerId)).unique();
    if (!admin || !permission || permission.sellerId !== admin._id || permission.status !== 'pending') return null;
    if (!active.settings.dryRun) {
      await ctx.db.patch(permission._id, { status: 'approved', updatedAt: Date.now() });
      await ctx.runMutation(internal.messaging.sendSystemSellerMessage, { listingGameId, buyerId,
        presetId: 'inspection_allowed', text: 'Evet, bu araca ekspertiz yaptırabilirsiniz. İzin verdim.' });
    }
    await log(ctx, listingGameId, 'inspection', 'bot', active.settings.dryRun ? 'dry_run' : 'approved',
      'Ekspertiz izni 3 saniyelik onay akışında değerlendirildi.', { threadId, buyerId });
    return null;
  },
});
