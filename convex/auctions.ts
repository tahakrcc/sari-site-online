import { mutation, internalMutation } from './functions';
import { v } from 'convex/values';
import { auctionPeople } from './lib/auctionPeople';
import { query, type MutationCtx, type QueryCtx } from './_generated/server';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { requireAdmin, recordAdminAction } from './lib/admin';
import { currentPlayer, requirePlayer, assertPlayerCanTrade, playerCanTrade } from './lib/players';
import { patchPlayerWithMetrics, insertTransactionWithMetrics } from './lib/metrics';
import { createSystemAuctionVehicleFromModel } from './lib/systemGeneration';
import { assertGalleryInventorySpace, galleryInventoryCapacity, transferVehicle, publicBuyerName, notifyLevelUp } from './lib/trade';
import { applyXpAndPatch } from './lib/playerXp';
import { xpRewards, marketValueXpBonus, levelUpBonus } from './lib/leveling';
import { mergeAvatarUnlocks } from '../lib/avatarProgression';
import { recordWeeklyActivity } from './lib/weeklyLeaderboard';
import { checkAchievements } from './lib/achievements';
import { notify } from './lib/notify';
import { checkRateLimit } from './lib/rateLimit';
import { availableBalance } from './lib/balance';

const MINUTE = 60_000;
const LOBBY_MINUTES = 5;
const SESSION_REVEAL_MINUTES = 15;
const SESSION_LOT_MINUTES = 8;
const SESSION_BREAK_MINUTES = 1;
const RULES_VERSION = 1;
const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);
const title = (vehicle: Doc<'vehicles'>) => `${vehicle.brand} ${vehicle.model} ${vehicle.trim}`;
const maskedName = (value: string) => {
  const name = value.trim().replace(/\s+/gu, ' ');
  if (!name) return '??';
  let visibleLetters = 0;
  return Array.from(name).map(char => {
    if (char === ' ') return char;
    if (/\p{L}/u.test(char) && visibleLetters < 2) {
      visibleLetters += 1;
      return char;
    }
    return '*';
  }).join('');
};

async function auctionView(ctx: QueryCtx | MutationCtx, row: Doc<'auctions'>, playerId?: Id<'players'>,
  loaded?: { vehicle: Doc<'vehicles'> | null; participantPreview: string[] }) {
  const session = row.sessionId ? await ctx.db.get(row.sessionId) : null;
  const vehicle = loaded ? loaded.vehicle : await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', row.vehicleGameId)).unique();
  const reminder = playerId ? row.sessionId
    ? await ctx.db.query('auctionSessionReminders').withIndex('by_session_player', q => q.eq('sessionId', row.sessionId!).eq('playerId', playerId)).unique()
    : await ctx.db.query('auctionReminders').withIndex('by_auction_player', q => q.eq('auctionId', row._id).eq('playerId', playerId)).unique() : null;
  const bids = playerId ? await ctx.db.query('auctionBids').withIndex('by_auction_player', q => q.eq('auctionId', row._id).eq('playerId', playerId)).order('desc').take(1) : [];
  const preview = loaded ? [] : row.sessionId
    ? await ctx.db.query('auctionSessionParticipants').withIndex('by_session_player', q => q.eq('sessionId', row.sessionId!)).take(3)
    : await ctx.db.query('auctionParticipants').withIndex('by_auction_joinedAt', q => q.eq('auctionId', row._id)).order('desc').take(3);
  const participantPreview = loaded ? loaded.participantPreview : await Promise.all(preview.map(async member => maskedName((await ctx.db.get(member.playerId))?.displayName ?? '')));
  const photoId = row.photoStorageId ?? vehicle?.showcasePhotoStorageId ?? vehicle?.acquisitionPhotoStorageId;
  return {
    id: row._id, sessionId: row.sessionId ?? null, sessionSlot: row.sessionSlot ?? null,
    status: row.status, source: row.source, lobbyOpensAt: row.lobbyOpensAt ?? row.startsAt,
    startsAt: row.startsAt, endsAt: row.endsAt, participantCount: session?.participantCount ?? row.participantCount ?? 0, participantPreview,
    openingPrice: row.openingPrice, minimumIncrement: row.minimumIncrement, currentPrice: row.currentPrice,
    bidCount: row.bidCount, vehicleGameId: row.vehicleGameId,
    vehicleTitle: vehicle ? title(vehicle) : 'Araç', brand: vehicle?.brand ?? '', model: vehicle?.model ?? '', year: vehicle?.year ?? 0,
    mileage: vehicle?.mileage ?? 0, marketValue: vehicle?.marketValue ?? 0, model3d: vehicle?.model3d,
    photoUrl: photoId ? await ctx.storage.getUrl(photoId) : null,
    reminded: Boolean(reminder), myBid: bids[0]?.amount ?? null,
    isHighestBidder: Boolean(playerId && row.status === 'live' && row.highestBidderId === playerId),
  };
}

export const browse = query({
  args: {}, returns: v.any(),
  handler: async ctx => {
    const player = await currentPlayer(ctx);
    const [live, upcoming] = await Promise.all([
      ctx.db.query('auctions').withIndex('by_status_endsAt', q => q.eq('status', 'live')).order('asc').take(5),
      ctx.db.query('auctions').withIndex('by_status_startsAt', q => q.eq('status', 'scheduled')).order('asc').take(8),
    ]);
    const [liveSessions, upcomingSessions] = await Promise.all([
      ctx.db.query('auctionSessions').withIndex('by_status_startsAt', q => q.eq('status', 'live')).order('desc').take(2),
      ctx.db.query('auctionSessions').withIndex('by_status_startsAt', q => q.eq('status', 'scheduled')).order('asc').take(7),
    ]);
    return {
      sessions: await Promise.all([...liveSessions, ...upcomingSessions].map(async session => ({
        id: session._id, status: session.status, startsAt: session.startsAt, revealAt: session.revealAt,
        lots: session.announcedAt ? await Promise.all(session.auctionIds.map(async id => {
          const row = await ctx.db.get(id);
          return row ? await auctionView(ctx, row, player?._id) : null;
        })) : [],
      }))),
      live: await Promise.all(live.filter(row => !row.sessionId).map(row => auctionView(ctx, row, player?._id))),
      upcoming: await Promise.all(upcoming.filter(row => !row.sessionId).map(row => auctionView(ctx, row, player?._id))),
    };
  },
});

export const detail = query({
  args: { auctionId: v.id('auctions') }, returns: v.any(),
  handler: async (ctx, { auctionId }) => {
    const row = await ctx.db.get(auctionId);
    if (!row) return null;
    if (row.sessionId) {
      const session = await ctx.db.get(row.sessionId);
      if (!session || !session.announcedAt) return null;
    }
    const player = await currentPlayer(ctx);
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', row.vehicleGameId)).unique();
    const condition = await ctx.db.query('vehicleConditions').withIndex('by_vehicle', q => q.eq('vehicleGameId', row.vehicleGameId)).first();
    const membership = player ? row.sessionId
      ? await ctx.db.query('auctionSessionParticipants').withIndex('by_session_player', q => q.eq('sessionId', row.sessionId!).eq('playerId', player._id)).unique()
      : await ctx.db.query('auctionParticipants').withIndex('by_auction_player', q => q.eq('auctionId', auctionId).eq('playerId', player._id)).unique() : null;
    const capacity = player ? await galleryInventoryCapacity(ctx, player) : null;
    const recentBids = await ctx.db.query('auctionBids').withIndex('by_auction_createdAt', q => q.eq('auctionId', auctionId)).order('desc').take(5);
    const participants = row.sessionId
      ? await ctx.db.query('auctionSessionParticipants').withIndex('by_session_player', q => q.eq('sessionId', row.sessionId!)).take(20)
      : await ctx.db.query('auctionParticipants').withIndex('by_auction_joinedAt', q => q.eq('auctionId', auctionId)).order('desc').take(20);
    const people = await auctionPeople(ctx, [...recentBids.map(bid => bid.playerId), ...participants.map(member => member.playerId)]);
    const lastFive = recentBids.map(bid => ({ id: bid._id, amount: bid.amount, name: maskedName(people.get(bid.playerId)?.displayName ?? ''), createdAt: bid.createdAt }));
    const joinedPlayers = participants.map(participant => ({ id: participant.playerId, name: maskedName(people.get(participant.playerId)?.displayName ?? ''), joinedAt: participant.joinedAt }));
    return { ...await auctionView(ctx, row, player?._id, { vehicle, participantPreview: joinedPlayers.slice(0, 3).map(member => member.name) }), condition: condition ? {
      overallPercent: condition.overallPercent, enginePercent: condition.enginePercent,
      transmissionPercent: condition.transmissionPercent, bodyPercent: condition.bodyPercent,
      damageRecord: condition.damageRecord, airbagStatus: condition.airbagStatus,
      damageRecordKnown: condition.damageRecordKnown, permanentHistory: condition.permanentHistory,
    } : null, fuel: vehicle?.fuel, transmission: vehicle?.transmission,
      viewer: player ? { id: player._id, balance: availableBalance(player), garageUsed: capacity!.used, garageLimit: capacity!.limit, garageFull: capacity!.full, joined: Boolean(membership) } : null,
      lastFive, participants: joinedPlayers,
    };
  },
});

export const join = mutation({
  args: { auctionId: v.id('auctions'), rulesAccepted: v.boolean() }, returns: v.null(),
  handler: async (ctx, { auctionId, rulesAccepted }) => {
    const player = await requirePlayer(ctx);
    assertPlayerCanTrade(player);
    if (!rulesAccepted) throw new Error('Katılmak için kuralları onaylamalısın.');
    const row = await ctx.db.get(auctionId);
    const now = Date.now();
    if (!row || !['scheduled', 'live'].includes(row.status) || now < (row.lobbyOpensAt ?? row.startsAt) || now >= row.endsAt) throw new Error('Katılım henüz açık değil veya açık artırma sona erdi.');
    await assertGalleryInventorySpace(ctx, player);
    const existing = row.sessionId
      ? await ctx.db.query('auctionSessionParticipants').withIndex('by_session_player', q => q.eq('sessionId', row.sessionId!).eq('playerId', player._id)).unique()
      : await ctx.db.query('auctionParticipants').withIndex('by_auction_player', q => q.eq('auctionId', auctionId).eq('playerId', player._id)).unique();
    if (!existing) {
      if (row.sessionId) {
        const session = await ctx.db.get(row.sessionId);
        if (!session) throw new Error('Oturum bulunamadı.');
        await ctx.db.insert('auctionSessionParticipants', { sessionId: row.sessionId, playerId: player._id, rulesVersion: RULES_VERSION, joinedAt: now });
        await ctx.db.patch(session._id, { participantCount: (session.participantCount ?? 0) + 1 });
      }
      else {
        await ctx.db.insert('auctionParticipants', { auctionId, playerId: player._id, rulesVersion: RULES_VERSION, joinedAt: now });
        await ctx.db.patch(auctionId, { participantCount: (row.participantCount ?? 0) + 1 });
      }
    }
    return null;
  },
});

function validateSchedule(startsAt: number, durationMinutes: number, openingPrice: number, minimumIncrement: number) {
  if (!Number.isSafeInteger(startsAt) || startsAt < Date.now() - MINUTE || startsAt > Date.now() + 30 * 24 * 60 * MINUTE) throw new Error('Başlangıç zamanı geçersiz veya 30 günden uzak.');
  if (!Number.isInteger(durationMinutes) || durationMinutes < 3 || durationMinutes > 120) throw new Error('Süre 3–120 dakika olmalı.');
  if (!Number.isSafeInteger(openingPrice) || openingPrice < 1 || openingPrice > 1_000_000_000_000) throw new Error('Başlangıç fiyatı geçersiz.');
  if (!Number.isSafeInteger(minimumIncrement) || minimumIncrement < 1 || minimumIncrement > openingPrice) throw new Error('Minimum artış geçersiz.');
}

const sessionLotsValidator = v.array(v.object({
  modelId: v.id('vehicleCatalog'), openingPrice: v.number(), minimumIncrement: v.number(),
}));

export const adminCreateSession = mutation({
  args: { startsAt: v.number(), lots: sessionLotsValidator }, returns: v.id('auctionSessions'),
  handler: async (ctx, { startsAt, lots }) => {
    const admin = await requireAdmin(ctx);
    const now = Date.now();
    const revealAt = startsAt - SESSION_REVEAL_MINUTES * MINUTE;
    if (!Number.isSafeInteger(startsAt) || revealAt <= now || startsAt > now + 30 * 24 * 60 * MINUTE) throw new Error('Oturum en az 15 dakika önceden ve en fazla 30 gün ileriye planlanmalı.');
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(startsAt);
    const get = (kind: string) => parts.find(part => part.type === kind)?.value ?? '';
    if (get('hour') !== '20' || get('minute') !== '00') throw new Error('Oturum Türkiye saatiyle 20.00’de başlamalı.');
    const dayKey = `${get('year')}-${get('month')}-${get('day')}`;
    if (lots.length !== 3 || new Set(lots.map(lot => String(lot.modelId))).size !== 3) throw new Error('Üç farklı katalog modeli seçmelisin.');
    const previous = await ctx.db.query('auctionSessions').withIndex('by_dayKey', q => q.eq('dayKey', dayKey)).take(20);
    if (previous.some(row => row.status !== 'cancelled')) throw new Error('Bu gün için zaten oturum var.');
    const overlapping = await ctx.db.query('auctions').withIndex('by_status_startsAt', q => q.eq('status', 'scheduled').gte('startsAt', startsAt - 135 * MINUTE).lte('startsAt', startsAt + 40 * MINUTE)).take(51);
    if (overlapping.some(row => !row.sessionId && revealAt < row.maxEndsAt && startsAt + 40 * MINUTE > (row.lobbyOpensAt ?? row.startsAt))) throw new Error('Planlanmış başka açık artırma bu oturumla çakışıyor.');
    const live = await ctx.db.query('auctions').withIndex('by_status_endsAt', q => q.eq('status', 'live')).take(5);
    if (live.some(row => !row.sessionId && revealAt < row.maxEndsAt)) throw new Error('Canlı açık artırma bu oturumla çakışıyor.');
    const models = await Promise.all(lots.map(lot => ctx.db.get(lot.modelId)));
    if (models.some(model => !model)) throw new Error('Seçilen modellerden biri bulunamadı.');
    lots.forEach(lot => validateSchedule(startsAt, SESSION_LOT_MINUTES, lot.openingPrice, lot.minimumIncrement));
    const sessionId = await ctx.db.insert('auctionSessions', { dayKey, revealAt, startsAt, auctionIds: [], participantCount: 0, status: 'scheduled', createdAt: now });
    const auctionIds: Id<'auctions'>[] = [];
    for (let slot = 0; slot < 3; slot++) {
      const lot = lots[slot];
      const model = models[slot]!;
      const plannedStart = startsAt + slot * (SESSION_LOT_MINUTES + SESSION_BREAK_MINUTES) * MINUTE;
      const vehicleGameId = await createSystemAuctionVehicleFromModel(ctx, model, now);
      auctionIds.push(await ctx.db.insert('auctions', {
        sessionId, sessionSlot: slot, vehicleGameId, source: 'manual', status: 'scheduled',
        lobbyOpensAt: revealAt, participantCount: 0, photoStorageId: model.photos?.[0],
        startsAt: plannedStart, endsAt: plannedStart + SESSION_LOT_MINUTES * MINUTE,
        maxEndsAt: plannedStart + (SESSION_LOT_MINUTES + 2) * MINUTE,
        openingPrice: lot.openingPrice, minimumIncrement: lot.minimumIncrement,
        currentPrice: lot.openingPrice, bidCount: 0, createdAt: now,
      }));
    }
    await ctx.db.patch(sessionId, { auctionIds });
    await ctx.scheduler.runAt(revealAt, internal.auctions.revealSession, { sessionId });
    await ctx.scheduler.runAt(startsAt - 10 * MINUTE, internal.auctions.sessionReminderPage, { sessionId, cursor: undefined });
    await ctx.scheduler.runAt(startsAt, internal.auctions.processOne, { auctionId: auctionIds[0] });
    await ctx.scheduler.runAt(startsAt + SESSION_LOT_MINUTES * MINUTE, internal.auctions.processOne, { auctionId: auctionIds[0] });
    await recordAdminAction(ctx, admin, { action: 'auction_session_create', detail: `${dayKey} · ${models.map(model => `${model!.brand} ${model!.model}`).join(', ')}` });
    return sessionId;
  },
});

export const adminSessionList = query({
  args: {}, returns: v.any(),
  handler: async ctx => {
    await requireAdmin(ctx);
    const rows = await ctx.db.query('auctionSessions').withIndex('by_status_startsAt', q => q.eq('status', 'scheduled')).order('asc').take(20);
    const live = await ctx.db.query('auctionSessions').withIndex('by_status_startsAt', q => q.eq('status', 'live')).order('desc').take(3);
    return await Promise.all([...live, ...rows].map(async session => ({
      ...session, lots: await Promise.all(session.auctionIds.map(async id => {
        const row = await ctx.db.get(id);
        return row ? await auctionView(ctx, row) : null;
      })),
    })));
  },
});

export const sessionDetail = query({
  args: { sessionId: v.id('auctionSessions') }, returns: v.any(),
  handler: async (ctx, { sessionId }) => {
    const session = await ctx.db.get(sessionId);
    if (!session) return null;
    const player = await currentPlayer(ctx);
    const member = player ? await ctx.db.query('auctionSessionParticipants').withIndex('by_session_player', q => q.eq('sessionId', sessionId).eq('playerId', player._id)).unique() : null;
    const reminder = player ? await ctx.db.query('auctionSessionReminders').withIndex('by_session_player', q => q.eq('sessionId', sessionId).eq('playerId', player._id)).unique() : null;
    return { id: session._id, status: session.status, revealAt: session.revealAt, startsAt: session.startsAt,
      joined: Boolean(member), reminded: Boolean(reminder),
      lots: session.announcedAt ? await Promise.all(session.auctionIds.map(async id => {
        const row = await ctx.db.get(id);
        return row ? await auctionView(ctx, row, player?._id) : null;
      })) : [],
    };
  },
});

export const joinSession = mutation({
  args: { sessionId: v.id('auctionSessions'), rulesAccepted: v.boolean() }, returns: v.null(),
  handler: async (ctx, { sessionId, rulesAccepted }) => {
    const player = await requirePlayer(ctx);
    assertPlayerCanTrade(player);
    if (!rulesAccepted) throw new Error('Katılım kurallarını onaylamalısın.');
    const session = await ctx.db.get(sessionId);
    const now = Date.now();
    if (!session || !session.announcedAt || !['scheduled', 'live'].includes(session.status)) throw new Error('Oturuma katılım açık değil.');
    await assertGalleryInventorySpace(ctx, player);
    const existing = await ctx.db.query('auctionSessionParticipants').withIndex('by_session_player', q => q.eq('sessionId', sessionId).eq('playerId', player._id)).unique();
    if (!existing) {
      await ctx.db.insert('auctionSessionParticipants', { sessionId, playerId: player._id, rulesVersion: RULES_VERSION, joinedAt: now });
      await ctx.db.patch(sessionId, { participantCount: (session.participantCount ?? 0) + 1 });
    }
    return null;
  },
});

export const toggleSessionReminder = mutation({
  args: { sessionId: v.id('auctionSessions') }, returns: v.boolean(),
  handler: async (ctx, { sessionId }) => {
    const player = await requirePlayer(ctx);
    const session = await ctx.db.get(sessionId);
    if (!session || session.status !== 'scheduled' || session.startsAt <= Date.now()) throw new Error('Bu oturum için hatırlatma kurulamıyor.');
    const existing = await ctx.db.query('auctionSessionReminders').withIndex('by_session_player', q => q.eq('sessionId', sessionId).eq('playerId', player._id)).unique();
    if (existing) { await ctx.db.delete(existing._id); return false; }
    const now = Date.now();
    const immediate = session.startsAt - now <= 10 * MINUTE;
    await ctx.db.insert('auctionSessionReminders', { sessionId, playerId: player._id, createdAt: now, remindedAt: immediate ? now : undefined });
    if (immediate) await notify(ctx, { playerId: player._id, type: 'auction_reminder', title: 'Açık artırma birazdan', message: 'Üç araçlık oturum 20.00’de başlayacak.', data: { url: `/auction-session/${sessionId}` }, now });
    return true;
  },
});

async function createAuction(ctx: MutationCtx, params: {
  source: 'manual' | 'automatic'; startsAt: number;
  durationMinutes: number; openingPrice: number; minimumIncrement: number;
} & ({ model: Doc<'vehicleCatalog'>; vehicleGameId?: never; photoStorageId?: never } | { model?: never; vehicleGameId: string; photoStorageId?: Id<'_storage'> })) {
  const now = Date.now();
  validateSchedule(params.startsAt, params.durationMinutes, params.openingPrice, params.minimumIncrement);
  const lobbyOpensAt = Math.max(now, params.startsAt);
  const startsAt = lobbyOpensAt + LOBBY_MINUTES * MINUTE;
  const live = await ctx.db.query('auctions').withIndex('by_status_endsAt', q => q.eq('status', 'live')).first();
  if (live && lobbyOpensAt <= live.maxEndsAt) throw new Error('Aynı anda ikinci açık artırma başlatılamaz.');
  const endsAt = startsAt + params.durationMinutes * MINUTE;
  const scheduled = await ctx.db.query('auctions').withIndex('by_status_startsAt', q => q.eq('status', 'scheduled').gte('startsAt', lobbyOpensAt - 135 * MINUTE).lte('startsAt', endsAt + 10 * MINUTE)).take(51);
  if (scheduled.length > 50) throw new Error('Planlanmış açık artırma limiti doldu.');
  if (scheduled.some(row => lobbyOpensAt < row.maxEndsAt && endsAt + 10 * MINUTE > (row.lobbyOpensAt ?? row.startsAt))) throw new Error('Planlanan başka bir açık artırma ile çakışıyor.');
  const vehicleGameId = params.vehicleGameId ?? await createSystemAuctionVehicleFromModel(ctx, params.model!, now);
  const id = await ctx.db.insert('auctions', {
    vehicleGameId, source: params.source, status: 'scheduled', lobbyOpensAt, participantCount: 0,
    photoStorageId: params.model?.photos?.[0] ?? params.photoStorageId,
    startsAt, endsAt, maxEndsAt: endsAt + 10 * MINUTE,
    openingPrice: params.openingPrice, minimumIncrement: params.minimumIncrement,
    currentPrice: params.openingPrice, bidCount: 0, createdAt: now,
  });
  const jobId = await ctx.db.insert('auctionBroadcastJobs', { auctionId: id, kind: 'announcement', done: false, processed: 0, updatedAt: now });
  await ctx.scheduler.runAfter(0, internal.auctions.broadcastPage, { jobId });
  await ctx.scheduler.runAt(startsAt, internal.auctions.processOne, { auctionId: id });
  if (startsAt - now > MINUTE) await ctx.scheduler.runAt(Math.max(now, startsAt - 10 * MINUTE), internal.auctions.reminderPage, { auctionId: id, cursor: undefined });
  await ctx.scheduler.runAt(endsAt, internal.auctions.processOne, { auctionId: id });
  return id;
}

export const adminCreate = mutation({
  args: { modelId: v.id('vehicleCatalog'), startsAt: v.number(), durationMinutes: v.number(), openingPrice: v.number(), minimumIncrement: v.number() },
  returns: v.id('auctions'),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const model = await ctx.db.get(args.modelId);
    if (!model) throw new Error('Model bulunamadı.');
    const id = await createAuction(ctx, { model, source: 'manual', ...args });
    await recordAdminAction(ctx, admin, { action: 'auction_create', detail: `${model.brand} ${model.model} · ${fmt(args.openingPrice)} ₺` });
    return id;
  },
});
export const adminRestart = mutation({
  args: { previousAuctionId: v.id('auctions'), startsAt: v.number(), durationMinutes: v.number(), openingPrice: v.number(), minimumIncrement: v.number() },
  returns: v.id('auctions'),
  handler: async (ctx, { previousAuctionId, ...settings }) => {
    const admin = await requireAdmin(ctx);
    const previous = await ctx.db.get(previousAuctionId);
    if (!previous || !['unsold', 'cancelled'].includes(previous.status)) throw new Error('Yalnızca sonuçsuz veya iptal edilen araç yeniden planlanabilir.');
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', previous.vehicleGameId)).unique();
    if (!vehicle || vehicle.ownerType !== 'system') throw new Error('Araç artık sistem envanterinde değil.');
    const listing = await ctx.db.query('listings').withIndex('by_vehicle_status', q => q.eq('vehicleGameId', vehicle.gameId).eq('status', 'active')).first();
    if (listing) throw new Error('Bu araç normal ilanda; açık artırmaya alınamaz.');
    const scheduledForVehicle = await ctx.db.query('auctions').withIndex('by_vehicleGameId_status', q => q.eq('vehicleGameId', vehicle.gameId).eq('status', 'scheduled')).first();
    const liveForVehicle = await ctx.db.query('auctions').withIndex('by_vehicleGameId_status', q => q.eq('vehicleGameId', vehicle.gameId).eq('status', 'live')).first();
    if (scheduledForVehicle || liveForVehicle) throw new Error('Araç zaten başka açık artırmada.');
    const id = await createAuction(ctx, { ...settings, source: 'manual', vehicleGameId: vehicle.gameId, photoStorageId: previous.photoStorageId });
    await recordAdminAction(ctx, admin, { action: 'auction_restart', detail: `${vehicle.gameId} · ${fmt(settings.openingPrice)} ₺` });
    return id;
  },
});

export const adminList = query({
  args: {}, returns: v.any(),
  handler: async ctx => {
    await requireAdmin(ctx);
    const rows = await ctx.db.query('auctions').withIndex('by_createdAt').order('desc').take(50);
    return await Promise.all(rows.map(row => auctionView(ctx, row)));
  },
});

export const toggleReminder = mutation({
  args: { auctionId: v.id('auctions') }, returns: v.boolean(),
  handler: async (ctx, { auctionId }) => {
    const player = await requirePlayer(ctx);
    const auction = await ctx.db.get(auctionId);
    if (!auction || auction.status !== 'scheduled' || auction.startsAt <= Date.now()) throw new Error('Hatırlatma yalnızca yaklaşan açık artırmalarda kurulabilir.');
    const existing = await ctx.db.query('auctionReminders').withIndex('by_auction_player', q => q.eq('auctionId', auctionId).eq('playerId', player._id)).unique();
    if (existing) { await ctx.db.delete(existing._id); return false; }
    const now = Date.now();
    await ctx.db.insert('auctionReminders', { auctionId, playerId: player._id, createdAt: now,
      remindedAt: auction.startsAt - now <= 10 * MINUTE ? now : undefined });
    if (auction.startsAt - now <= 10 * MINUTE) {
      const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', auction.vehicleGameId)).unique();
      await notify(ctx, { playerId: player._id, type: 'auction_reminder', title: 'Açık artırma yaklaşıyor',
        message: `${vehicle ? title(vehicle) : 'Araç'} için açık artırma birazdan başlayacak.`,
        vehicleGameId: auction.vehicleGameId, data: { url: `/auction/${auctionId}` }, now });
    }
    return true;
  },
});

export const placeBid = mutation({
  args: { auctionId: v.id('auctions'), amount: v.number() }, returns: v.object({ endsAt: v.number(), currentPrice: v.number() }),
  handler: async (ctx, { auctionId, amount }) => {
    const now = Date.now();
    const bidder = await requirePlayer(ctx);
    assertPlayerCanTrade(bidder);
    await checkRateLimit(ctx, bidder._id, 'auction_bid', 12, MINUTE);
    const auction = await ctx.db.get(auctionId);
    if (!auction || auction.status !== 'live' || now < auction.startsAt || now >= auction.endsAt) throw new Error('Açık artırma şu anda teklif kabul etmiyor.');
    if (auction.lobbyOpensAt !== undefined) {
      const member = auction.sessionId
        ? await ctx.db.query('auctionSessionParticipants').withIndex('by_session_player', q => q.eq('sessionId', auction.sessionId!).eq('playerId', bidder._id)).unique()
        : await ctx.db.query('auctionParticipants').withIndex('by_auction_player', q => q.eq('auctionId', auctionId).eq('playerId', bidder._id)).unique();
      if (!member || member.rulesVersion !== RULES_VERSION) throw new Error('Teklif vermeden önce kuralları onaylayıp katılmalısın.');
    }
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', auction.vehicleGameId)).unique();
    if (!vehicle || vehicle.ownerType !== 'system') throw new Error('Araç artık açık artırmada değil.');
    if (!Number.isSafeInteger(amount) || amount < (auction.highestBidId ? auction.currentPrice + auction.minimumIncrement : auction.openingPrice) || amount > 1_000_000_000_000) throw new Error('Teklif tutarı minimum artışın altında veya geçersiz.');
    await assertGalleryInventorySpace(ctx, bidder);
    const prior = auction.highestBidId ? await ctx.db.get(auction.highestBidId) : null;
    const myPriorAmount = prior?.playerId === bidder._id ? prior.amount : 0;
    const required = amount - myPriorAmount;
    if (availableBalance(bidder) < required) throw new Error('Kullanılabilir bakiye yetersiz.');
    if (prior) {
      await ctx.db.patch(prior._id, { status: 'outbid' });
      if (prior.playerId !== bidder._id) {
        const oldBidder = await ctx.db.get(prior.playerId);
        if (oldBidder && oldBidder.accountStatus !== 'deleted') {
          await patchPlayerWithMetrics(ctx, oldBidder, { balance: oldBidder.balance + prior.amount, blockedBalance: Math.max(0, (oldBidder.blockedBalance ?? 0) - prior.amount) });
          await notify(ctx, { playerId: oldBidder._id, type: 'auction_outbid', title: 'Teklifin geçildi', message: `${title(vehicle)} için yeni teklif verildi. ${fmt(prior.amount)} ₺ bloken çözüldü.`, vehicleGameId: vehicle.gameId, data: { url: `/auction/${auctionId}` }, now });
        }
      }
    }
    await patchPlayerWithMetrics(ctx, bidder, { balance: bidder.balance - required, blockedBalance: (bidder.blockedBalance ?? 0) + required });
    const bidId = await ctx.db.insert('auctionBids', { auctionId, playerId: bidder._id, amount, status: 'active', createdAt: now });
    const endsAt = auction.sessionId
      ? auction.endsAt - now <= 20_000 ? Math.min(auction.maxEndsAt, now + 20_000) : auction.endsAt
      : auction.endsAt - now <= 30_000 ? Math.min(auction.maxEndsAt, now + 2 * MINUTE) : auction.endsAt;
    await ctx.db.patch(auctionId, { highestBidId: bidId, highestBidderId: bidder._id, currentPrice: amount, bidCount: auction.bidCount + 1, endsAt });
    if (endsAt > auction.endsAt) await ctx.scheduler.runAt(endsAt, internal.auctions.processOne, { auctionId });
    return { endsAt, currentPrice: amount };
  },
});

async function refundTop(
  ctx: MutationCtx,
  auction: Doc<'auctions'>,
  now: number,
  notification?: { title: string; message: string },
) {
  if (!auction.highestBidId) return;
  const bid = await ctx.db.get(auction.highestBidId);
  if (!bid || bid.status !== 'active') return;
  const player = await ctx.db.get(bid.playerId);
  // Kalıcı olarak silinmiş bir hesabın sıfırlanan bakiyesini, açık artırma
  // sonradan kapanırken yeniden canlandırma. Silme öncesi/geri alınabilir
  // hesaplarda bloke normal biçimde çözülmeye devam eder.
  if (player && player.accountStatus !== 'deleted') {
    await patchPlayerWithMetrics(ctx, player, { balance: player.balance + bid.amount, blockedBalance: Math.max(0, (player.blockedBalance ?? 0) - bid.amount) });
    await notify(ctx, {
      playerId: player._id,
      type: 'auction_refund',
      title: notification?.title ?? 'Açık artırma iptal edildi',
      message: notification?.message ?? `${fmt(bid.amount)} ₺ bloken kaldırıldı.`,
      data: { url: `/auction/${auction._id}` },
      now,
    });
  }
  await ctx.db.patch(bid._id, { status: 'refunded' });
}

export const adminCancel = mutation({
  args: { auctionId: v.id('auctions') }, returns: v.null(),
  handler: async (ctx, { auctionId }) => {
    const admin = await requireAdmin(ctx);
    const row = await ctx.db.get(auctionId);
    if (!row || !['scheduled', 'live'].includes(row.status)) throw new Error('Yalnızca açık veya planlı açık artırma iptal edilebilir.');
    if (row.sessionId) throw new Error('Bu araç oturuma bağlı; oturumu iptal etmelisin.');
    const now = Date.now();
    await refundTop(ctx, row, now);
    await ctx.db.patch(row._id, { status: 'cancelled', closedAt: now });
    const jobId = await ctx.db.insert('auctionBroadcastJobs', { auctionId, kind: 'cancellation', done: false, processed: 0, updatedAt: now });
    await ctx.scheduler.runAfter(0, internal.auctions.broadcastPage, { jobId });
    await recordAdminAction(ctx, admin, { action: 'auction_cancel', detail: row.vehicleGameId });
    return null;
  },
});

export const adminCancelSession = mutation({
  args: { sessionId: v.id('auctionSessions') }, returns: v.null(),
  handler: async (ctx, { sessionId }) => {
    const admin = await requireAdmin(ctx);
    const session = await ctx.db.get(sessionId);
    if (!session || !['scheduled', 'live'].includes(session.status)) throw new Error('Oturum artık iptal edilemez.');
    const now = Date.now();
    for (const id of session.auctionIds) {
      const row = await ctx.db.get(id);
      if (!row || !['scheduled', 'live'].includes(row.status)) continue;
      await refundTop(ctx, row, now);
      await ctx.db.patch(id, { status: 'cancelled', closedAt: now });
    }
    await ctx.db.patch(sessionId, { status: 'cancelled' });
    if (session.announcedAt) {
      const jobId = await ctx.db.insert('auctionSessionBroadcastJobs', { sessionId, kind: 'cancellation', done: false, processed: 0, updatedAt: now });
      await ctx.scheduler.runAfter(0, internal.auctions.sessionBroadcastPage, { jobId });
    }
    await recordAdminAction(ctx, admin, { action: 'auction_session_cancel', detail: session.dayKey });
    return null;
  },
});

async function advanceSession(ctx: MutationCtx, row: Doc<'auctions'>, now: number) {
  if (!row.sessionId || row.sessionSlot === undefined) return;
  const session = await ctx.db.get(row.sessionId);
  if (!session || session.status === 'cancelled') return;
  if (row.sessionSlot === 2) {
    await ctx.db.patch(session._id, { status: 'finished' });
    return;
  }
  const nextId = session.auctionIds[row.sessionSlot + 1];
  const next = nextId ? await ctx.db.get(nextId) : null;
  if (!next || next.status !== 'scheduled') return;
  const startsAt = now + SESSION_BREAK_MINUTES * MINUTE;
  const endsAt = startsAt + SESSION_LOT_MINUTES * MINUTE;
  await ctx.db.patch(next._id, { startsAt, endsAt, maxEndsAt: endsAt + 2 * MINUTE });
  await ctx.scheduler.runAt(startsAt, internal.auctions.processOne, { auctionId: next._id });
  await ctx.scheduler.runAt(endsAt, internal.auctions.processOne, { auctionId: next._id });
}

async function processAuction(ctx: MutationCtx, auctionId: Id<'auctions'>) {
  const row = await ctx.db.get(auctionId);
  if (!row || !['scheduled', 'live'].includes(row.status)) return;
  const now = Date.now();
  if (row.status === 'scheduled') {
    if (now < row.startsAt) return;
    if (row.sessionId && row.sessionSlot !== undefined) {
      const session = await ctx.db.get(row.sessionId);
      if (!session || session.status === 'cancelled' || !session.announcedAt) return;
      if (row.sessionSlot > 0) {
        const prior = await ctx.db.get(session.auctionIds[row.sessionSlot - 1]);
        if (!prior || ['scheduled', 'live'].includes(prior.status) || now < prior.closedAt! + SESSION_BREAK_MINUTES * MINUTE) return;
      }
      if (row.sessionSlot === 0) await ctx.db.patch(session._id, { status: 'live' });
    }
    await ctx.db.patch(row._id, { status: 'live' });
    if (row.lobbyOpensAt !== undefined) await ctx.scheduler.runAfter(0, internal.auctions.startNoticePage, { auctionId, cursor: undefined });
    if (now < row.endsAt) return;
  }
  if (now < row.endsAt) return;
  const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', row.vehicleGameId)).unique();
  if (!vehicle || vehicle.ownerType !== 'system') { await refundTop(ctx, row, now); await ctx.db.patch(row._id, { status: 'cancelled', closedAt: now }); await advanceSession(ctx, row, now); return; }
  const bid = row.highestBidId ? await ctx.db.get(row.highestBidId) : null;
  const winner = bid ? await ctx.db.get(bid.playerId) : null;
  if (!bid || !winner || !playerCanTrade(winner, now)) {
    if (bid) await refundTop(ctx, row, now);
    await ctx.db.patch(row._id, { status: 'unsold', closedAt: now });
    await advanceSession(ctx, row, now);
    return;
  }
  // Teklif anında yer olması teslimat anında da yer olacağını garanti etmez.
  // Kazanan aradaki sürede garajını doldurduysa araç sistemde kalır ve bloke
  // edilen tutar aynı mutation içinde eksiksiz iade edilir.
  const capacity = await galleryInventoryCapacity(ctx, winner);
  if (capacity.full) {
    await refundTop(ctx, row, now, {
      title: 'Açık artırma teslimatı yapılamadı',
      message: `${title(vehicle)} için garajında yer kalmadığından ${fmt(bid.amount)} ₺ bloken kaldırıldı.`,
    });
    await ctx.db.patch(row._id, { status: 'unsold', closedAt: now });
    await advanceSession(ctx, row, now);
    return;
  }
  // Tek mutation: bloke tüketimi, araç devri, işlem ve kutlama kaydı birlikte tamamlanır.
  const xp = await applyXpAndPatch(ctx, winner,
    [{ reason: 'purchase', label: 'Açık artırma alımı', amount: xpRewards.purchase + marketValueXpBonus(vehicle.marketValue) }],
    result => ({ blockedBalance: Math.max(0, (winner.blockedBalance ?? 0) - bid.amount),
      balance: winner.balance + levelUpBonus(winner.level, result.level),
      purchaseCount: winner.purchaseCount + 1, totalTradeVolume: winner.totalTradeVolume + bid.amount,
      unlockedAvatarStyles: mergeAvatarUnlocks(result.unlockedAvatarStyles, vehicle.rarity !== 'standard' ? ['collector', `vehicle:${vehicle.gameId}`] : []),
    }));
  await recordWeeklyActivity(ctx, winner, { buys: 1, volume: bid.amount, xp: xp.xp - winner.xp, trades: 1 });
  await notifyLevelUp(ctx, winner._id, xp.level, levelUpBonus(winner.level, xp.level), now);
  await transferVehicle(ctx, vehicle, winner, bid.amount, now, row.photoStorageId);
  const transactionId = await insertTransactionWithMetrics(ctx, {
    listingGameId: `auction-${row._id}`, vehicleGameId: vehicle.gameId,
    buyerType: 'player', buyerId: winner._id, buyerName: publicBuyerName(winner, vehicle.gameId),
    sellerType: 'system', sellerId: 'system-market', sellerName: 'Sistem Pazarı',
    price: bid.amount, source: 'auction', vehicleTitle: title(vehicle), vehicleBrand: vehicle.brand,
    vehiclePhotoStorageId: row.photoStorageId ?? vehicle.showcasePhotoStorageId ?? vehicle.acquisitionPhotoStorageId,
    completedAt: now,
  });
  await ctx.db.patch(bid._id, { status: 'won' });
  await ctx.db.patch(row._id, { status: 'settled', transactionId, closedAt: now });
  await advanceSession(ctx, row, now);
  await notify(ctx, { playerId: winner._id, type: 'auction_won', title: 'Açık artırmayı kazandın!', message: `${title(vehicle)} ${fmt(bid.amount)} ₺ bedelle garajına geldi.`, vehicleGameId: vehicle.gameId, data: { url: `/auction/${row._id}` }, now });
  await checkAchievements(ctx, winner._id);
}

export const processOne = internalMutation({
  args: { auctionId: v.id('auctions') }, returns: v.null(),
  handler: async (ctx, { auctionId }) => { await processAuction(ctx, auctionId); return null; },
});

export const startNoticePage = internalMutation({
  args: { auctionId: v.id('auctions'), cursor: v.optional(v.string()) }, returns: v.null(),
  handler: async (ctx, { auctionId, cursor }) => {
    const row = await ctx.db.get(auctionId);
    if (!row || row.status !== 'live') return null;
    if (row.sessionId && row.sessionSlot !== 0) return null;
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', row.vehicleGameId)).unique();
    const page = row.sessionId
      ? await ctx.db.query('auctionSessionParticipants').withIndex('by_session_player', q => q.eq('sessionId', row.sessionId!)).paginate({ cursor: cursor ?? null, numItems: 20 })
      : await ctx.db.query('auctionParticipants').withIndex('by_auction_joinedAt', q => q.eq('auctionId', auctionId)).paginate({ cursor: cursor ?? null, numItems: 20 });
    for (const member of page.page) await notify(ctx, { playerId: member.playerId, type: 'auction_started', title: 'Teklifler başladı', message: row.sessionId ? 'Üç araçlık açık artırma oturumu başladı.' : `${vehicle ? title(vehicle) : 'Araç'} açık artırmasında artık teklif verebilirsin.`, vehicleGameId: row.vehicleGameId, data: { url: row.sessionId ? `/auction-session/${row.sessionId}` : `/auction/${auctionId}` } });
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.auctions.startNoticePage, { auctionId, cursor: page.continueCursor });
    return null;
  },
});
export const tick = internalMutation({
  args: {}, returns: v.null(),
  handler: async ctx => {
    const now = Date.now();
    const dueStarts = await ctx.db.query('auctions').withIndex('by_status_startsAt', q => q.eq('status', 'scheduled').lte('startsAt', now)).take(5);
    const dueEnds = await ctx.db.query('auctions').withIndex('by_status_endsAt', q => q.eq('status', 'live').lte('endsAt', now)).take(5);
    for (const row of [...dueStarts, ...dueEnds]) await processAuction(ctx, row._id);
    const dueReveals = await ctx.db.query('auctionSessions').withIndex('by_status_revealAt', q => q.eq('status', 'scheduled').lte('revealAt', now)).take(5);
    for (const session of dueReveals) if (!session.announcedAt) await revealSessionInMutation(ctx, session._id);
    return null;
  },
});

async function revealSessionInMutation(ctx: MutationCtx, sessionId: Id<'auctionSessions'>) {
  const session = await ctx.db.get(sessionId);
  const now = Date.now();
  if (!session || session.status !== 'scheduled' || session.announcedAt || now < session.revealAt) return;
  await ctx.db.patch(sessionId, { announcedAt: now });
  const jobId = await ctx.db.insert('auctionSessionBroadcastJobs', { sessionId, kind: 'announcement', done: false, processed: 0, updatedAt: now });
  await ctx.scheduler.runAfter(0, internal.auctions.sessionBroadcastPage, { jobId });
}

export const revealSession = internalMutation({
  args: { sessionId: v.id('auctionSessions') }, returns: v.null(),
  handler: async (ctx, { sessionId }) => { await revealSessionInMutation(ctx, sessionId); return null; },
});

export const sessionBroadcastPage = internalMutation({
  args: { jobId: v.id('auctionSessionBroadcastJobs') }, returns: v.null(),
  handler: async (ctx, { jobId }) => {
    const job = await ctx.db.get(jobId);
    if (!job || job.done) return null;
    const session = await ctx.db.get(job.sessionId);
    if (!session || (job.kind === 'announcement' && session.status === 'cancelled')) {
      await ctx.db.patch(jobId, { done: true, updatedAt: Date.now() });
      return null;
    }
    const page = await ctx.db.query('players').paginate({ cursor: job.cursor ?? null, numItems: 20 });
    for (const player of page.page) {
      if (!playerCanTrade(player)) continue;
      await notify(ctx, { playerId: player._id, type: job.kind === 'announcement' ? 'auction_announcement' : 'auction_cancelled',
        title: job.kind === 'announcement' ? 'Bu akşam 3 araç açık artırmada' : 'Açık artırma oturumu iptal edildi',
        message: job.kind === 'announcement' ? 'Araçlar açıklandı. Teklifler 20.00’de başlıyor.' : 'Oturumdaki açık artırmalar iptal edildi.',
        data: { url: `/auction-session/${session._id}` } });
    }
    await ctx.db.patch(jobId, { cursor: page.isDone ? undefined : page.continueCursor, done: page.isDone, processed: job.processed + page.page.length, updatedAt: Date.now() });
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.auctions.sessionBroadcastPage, { jobId });
    return null;
  },
});

export const sessionReminderPage = internalMutation({
  args: { sessionId: v.id('auctionSessions'), cursor: v.optional(v.string()) }, returns: v.null(),
  handler: async (ctx, { sessionId, cursor }) => {
    const session = await ctx.db.get(sessionId);
    if (!session || session.status !== 'scheduled' || Date.now() >= session.startsAt) return null;
    const page = await ctx.db.query('auctionSessionReminders').withIndex('by_session', q => q.eq('sessionId', sessionId)).paginate({ cursor: cursor ?? null, numItems: 20 });
    for (const reminder of page.page) {
      if (reminder.remindedAt) continue;
      await ctx.db.patch(reminder._id, { remindedAt: Date.now() });
      await notify(ctx, { playerId: reminder.playerId, type: 'auction_reminder', title: 'Açık artırma 10 dakika sonra', message: 'Üç araçlık oturum 20.00’de başlayacak.', data: { url: `/auction-session/${sessionId}` } });
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.auctions.sessionReminderPage, { sessionId, cursor: page.continueCursor });
    return null;
  },
});

// Bir sayfa ve cursor aynı transaction'da ilerler; tekrarlanan çağrı çift bildirim üretmez.
export const broadcastPage = internalMutation({
  args: { jobId: v.id('auctionBroadcastJobs') }, returns: v.null(),
  handler: async (ctx, { jobId }) => {
    const job = await ctx.db.get(jobId);
    if (!job || job.done) return null;
    const auction = await ctx.db.get(job.auctionId);
    if (!auction || (job.kind === 'announcement' && auction.status === 'cancelled')) { await ctx.db.patch(jobId, { done: true, updatedAt: Date.now() }); return null; }
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', auction.vehicleGameId)).unique();
    if (!vehicle) { await ctx.db.patch(jobId, { done: true, updatedAt: Date.now() }); return null; }
    const page = await ctx.db.query('players').paginate({ cursor: job.cursor ?? null, numItems: 20 });
    const when = new Date(auction.startsAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    for (const player of page.page) {
      if (!playerCanTrade(player)) continue;
      await notify(ctx, { playerId: player._id, type: job.kind === 'cancellation' ? 'auction_cancelled' : 'auction_announcement',
        title: job.kind === 'cancellation' ? 'Açık artırma iptal edildi' : auction.startsAt <= Date.now() ? 'Açık artırma başladı' : 'Yeni açık artırma planlandı',
        message: job.kind === 'cancellation' ? `${title(vehicle)} açık artırması iptal edildi.` : `${title(vehicle)} · ${when} · Açılış ${fmt(auction.openingPrice)} ₺.`,
        vehicleGameId: vehicle.gameId, data: { url: `/auction/${auction._id}` } });
    }
    await ctx.db.patch(jobId, { cursor: page.isDone ? undefined : page.continueCursor, done: page.isDone,
      processed: job.processed + page.page.length, updatedAt: Date.now() });
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.auctions.broadcastPage, { jobId });
    return null;
  },
});
export const reminderPage = internalMutation({
  args: { auctionId: v.id('auctions'), cursor: v.optional(v.string()) }, returns: v.null(),
  handler: async (ctx, { auctionId, cursor }) => {
    const auction = await ctx.db.get(auctionId);
    if (!auction || auction.status !== 'scheduled' || Date.now() >= auction.startsAt) return null;
    const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', auction.vehicleGameId)).unique();
    if (!vehicle) return null;
    const page = await ctx.db.query('auctionReminders').withIndex('by_auction', q => q.eq('auctionId', auctionId)).paginate({ cursor: cursor ?? null, numItems: 20 });
    for (const reminder of page.page) {
      if (reminder.remindedAt) continue;
      await ctx.db.patch(reminder._id, { remindedAt: Date.now() });
      await notify(ctx, { playerId: reminder.playerId, type: 'auction_reminder',
        title: 'Açık artırma birazdan başlıyor', message: `${title(vehicle)} için açık artırma yaklaşıyor.`,
        vehicleGameId: vehicle.gameId, data: { url: `/auction/${auctionId}` } });
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.auctions.reminderPage, { auctionId, cursor: page.continueCursor });
    return null;
  },
});
export const recoverBroadcast = internalMutation({
  args: {}, returns: v.null(),
  handler: async ctx => {
    const stale = await ctx.db.query('auctionBroadcastJobs').withIndex('by_done_updatedAt', q => q.eq('done', false).lt('updatedAt', Date.now() - 3 * MINUTE)).take(5);
    for (const job of stale) await ctx.scheduler.runAfter(0, internal.auctions.broadcastPage, { jobId: job._id });
    const staleSessions = await ctx.db.query('auctionSessionBroadcastJobs').withIndex('by_done_updatedAt', q => q.eq('done', false).lt('updatedAt', Date.now() - 3 * MINUTE)).take(5);
    for (const job of staleSessions) await ctx.scheduler.runAfter(0, internal.auctions.sessionBroadcastPage, { jobId: job._id });
    return null;
  },
});
