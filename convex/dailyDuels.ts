import { internalMutation, mutation } from './functions';
import { v } from 'convex/values';
import { recordBattlePassActivity } from './lib/battlePass';
import { BP_ACTIVITY_XP } from '../shared/battlePass';
import { makeFunctionReference, paginationOptsValidator, paginationResultValidator } from 'convex/server';
import { dailyDuelFeedOrder } from '../shared/dailyDuels';

import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';
import { query } from './_generated/server';
import { assertPlayersCanInteract, arePlayersBlocked } from './lib/blocks';
import { levelUpBonus } from './lib/leveling';
import { resolveVehiclePhotos } from './lib/mappers';
import { notify } from './lib/notify';
import { applyXpAndPatch } from './lib/playerXp';
import { assertPlayerCanTrade, currentPlayer, playerCanTrade, requirePlayer } from './lib/players';
import { checkRateLimit } from './lib/rateLimit';
import { notifyLevelUp } from './lib/trade';
import { eligibleDuelVehicle as isEligibleDuelVehicle, prepareDuelGarage, randomDuelVehicle } from './lib/duelGarage';
import { isAdminRole } from '../shared/roles';
import { scheduledDelayMs } from './lib/scheduleSpreading';
import {
  DAILY_DUEL_MIN_LEVEL,
  DAILY_DUEL_MIN_VOTES,
  DAILY_DUEL_REWARDED_VOTE_LIMIT,
  DAILY_DUEL_REWARDS,
  DAILY_DUEL_VOTE_CASH,
  DAILY_DUEL_VOTE_XP,
  dailyDuelSchedule,
  dailyDuelWindow,
} from '../shared/dailyDuels';

const DAY_MS = 24 * 60 * 60 * 1_000;
const vehicleSnapshotValidator = v.object({
  gameId: v.string(), brand: v.string(), model: v.string(), trim: v.string(),
  year: v.number(), mileage: v.number(), marketValue: v.number(), category: v.string(),
});
const selectableVehicleValidator = vehicleSnapshotValidator.extend({ photoUrls: v.array(v.string()) });
const phaseValidator = v.union(v.literal('selection'), v.literal('locked'), v.literal('voting'), v.literal('closed'));

type VehicleSnapshot = {
  gameId: string; brand: string; model: string; trim: string;
  year: number; mileage: number; marketValue: number; category: string;
};

function limitedVotesUsed(totalVoteCount: number | undefined) {
  return Math.min(DAILY_DUEL_REWARDED_VOTE_LIMIT, totalVoteCount ?? 0);
}

function snapshot(vehicle: Doc<'vehicles'>): VehicleSnapshot {
  return {
    gameId: vehicle.gameId,
    brand: vehicle.brand,
    model: vehicle.model,
    trim: vehicle.trim,
    year: vehicle.year,
    mileage: vehicle.mileage,
    marketValue: vehicle.marketValue,
    category: vehicle.category ?? vehicle.bodyType ?? 'vehicle',
  };
}

function pairKey(first: Id<'players'>, second: Id<'players'>) {
  return [String(first), String(second)].sort().join(':');
}

function normalizedBrand(brand: string) {
  return brand.trim().normalize('NFKC').toLocaleLowerCase('tr-TR');
}

const autoEntryRef = makeFunctionReference<'mutation', { playerId: Id<'players'> }, null>('dailyDuels:ensureAutomaticEntry');
const autoSweepRef = makeFunctionReference<'mutation', { cursor?: string; dayKey?: string }, null>('dailyDuels:prepareAutomaticEntries');

async function automaticEntry(ctx: MutationCtx, player: Doc<'players'>) {
  const now = Date.now();
  if (!playerCanTrade(player, now) || player.level < DAILY_DUEL_MIN_LEVEL) return { eligible: false, reason: `Seviye ${DAILY_DUEL_MIN_LEVEL} ve aktif hesap gerekli.` };
  let profile = await ctx.db.query('dailyDuelProfiles').withIndex('by_player', q => q.eq('playerId', player._id)).unique();
  if (profile && !profile.enabled) return { eligible: false, reason: 'Otomatik katılım kapalı.' };
  if (!profile) {
    const id = await ctx.db.insert('dailyDuelProfiles', { playerId: player._id, enabled: true, nextMatchPriority: 0, updatedAt: now });
    profile = (await ctx.db.get(id))!;
  }
  const { dayKey, phase } = dailyDuelSchedule(now);
  const existing = await ctx.db.query('dailyDuelEntries').withIndex('by_day_player', q => q.eq('dayKey', dayKey).eq('playerId', player._id)).unique();
  if (existing) return { eligible: true, dayKey, status: existing.status, matchId: existing.matchId };
  if (phase === 'closed') return { eligible: true, dayKey, reason: 'Yeni günlük katılım 22.05’te otomatik hazırlanacak.' };
  if (!await prepareDuelGarage(ctx, player._id)) {
    await ctx.scheduler.runAfter(0, autoEntryRef, { playerId: player._id });
    return { eligible: true, dayKey, reason: 'Garajın hazırlanıyor.' };
  }
  const previous = await ctx.db.query('dailyDuelEntries').withIndex('by_player_day', q => q.eq('playerId', player._id).lt('dayKey', dayKey)).order('desc').first();
  const vehicle = await randomDuelVehicle(ctx, player._id, previous?.vehicleGameId);
  if (!vehicle) return { eligible: false, dayKey, reason: 'Uygun aracın yok; oy vererek ödül kazanabilirsin.' };
  await ctx.db.insert('dailyDuelEntries', {
    dayKey, playerId: player._id, vehicleGameId: vehicle.gameId,
    category: vehicle.category ?? vehicle.bodyType ?? 'vehicle', marketValue: vehicle.marketValue,
    playerLevel: player.level, priority: profile.nextMatchPriority, status: 'waiting', createdAt: now,
  });
  return { eligible: true, dayKey, status: 'waiting' as const };
}

export const ensureAutomaticEntry = internalMutation({
  args: { playerId: v.id('players') }, returns: v.null(),
  handler: async (ctx, { playerId }) => {
    const player = await ctx.db.get(playerId);
    // A deleted profile/account must never be recreated by a stale scheduled job.
    const profile = await ctx.db.query('dailyDuelProfiles').withIndex('by_player', q => q.eq('playerId', playerId)).unique();
    if (player && profile?.enabled && playerCanTrade(player, Date.now()) && player.level >= DAILY_DUEL_MIN_LEVEL) {
      if (!await prepareDuelGarage(ctx, playerId)) await ctx.scheduler.runAfter(0, autoEntryRef, { playerId });
      else await automaticEntry(ctx, player);
    }
    return null;
  },
});

// Daily enrollment also works while the phone is closed. Each worker handles
// one owner; sweep pages schedule at most 20 independent workers.
export const prepareAutomaticEntries = internalMutation({
  args: { cursor: v.optional(v.string()), dayKey: v.optional(v.string()) }, returns: v.null(),
  handler: async (ctx, args) => {
    const dayKey = dailyDuelSchedule(Date.now()).dayKey;
    if (args.dayKey && args.dayKey !== dayKey) return null;
    const page = await ctx.db.query('dailyDuelProfiles').withIndex('by_enabled', q => q.eq('enabled', true))
      .paginate({ cursor: args.cursor ?? null, numItems: 20, maximumRowsRead: 20 });
    for (const profile of page.page) await ctx.scheduler.runAfter(0, autoEntryRef, { playerId: profile.playerId });
    if (!page.isDone) await ctx.scheduler.runAfter(0, autoSweepRef, { cursor: page.continueCursor, dayKey });
    return null;
  },
});

async function currentEntryVehicle(ctx: MutationCtx, entry: Doc<'dailyDuelEntries'>) {
  const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', entry.vehicleGameId)).unique();
  if (isEligibleDuelVehicle(vehicle, entry.playerId)) return vehicle;
  // One automatic replacement, never a client-controlled reroll.
  if (entry.automaticReplacementUsed) return null;
  const garage = await ctx.db.query('dailyDuelGarageState').withIndex('by_player', q => q.eq('playerId', entry.playerId)).unique();
  if (!garage?.ready) {
    const profile = await ctx.db.query('dailyDuelProfiles').withIndex('by_player', q => q.eq('playerId', entry.playerId)).unique();
    const player = await ctx.db.get(entry.playerId);
    if (!profile?.enabled || !player || !playerCanTrade(player, Date.now()) || player.level < DAILY_DUEL_MIN_LEVEL) return null;
    // Keep migration work out of the 30-candidate matching transaction.
    await ctx.scheduler.runAfter(0, autoEntryRef, { playerId: entry.playerId });
    return undefined;
  }
  const replacement = await randomDuelVehicle(ctx, entry.playerId, entry.vehicleGameId);
  if (replacement) await ctx.db.patch(entry._id, {
    vehicleGameId: replacement.gameId, category: replacement.category ?? replacement.bodyType ?? 'vehicle',
    marketValue: replacement.marketValue, automaticReplacementUsed: true, matchingCursor: undefined,
  });
  return replacement;
}

async function tryPair(ctx: MutationCtx, entry: Doc<'dailyDuelEntries'>, now: number): Promise<'matched' | 'pending' | 'exhausted' | 'skipped'> {
  const latestEntry = await ctx.db.get(entry._id);
  if (!latestEntry || latestEntry.status !== 'waiting') return 'skipped';
  entry = latestEntry;
  const profile = await ctx.db.query('dailyDuelProfiles').withIndex('by_player', q => q.eq('playerId', entry.playerId)).unique();
  if (profile && !profile.enabled) return 'exhausted';
  const participant = await ctx.db.get(entry.playerId);
  if (!participant || !playerCanTrade(participant, now)) return 'exhausted';
  const entryVehicle = await currentEntryVehicle(ctx, entry);
  if (entryVehicle === undefined) return 'pending';
  if (!entryVehicle) return 'exhausted';
  if (entry.vehicleGameId !== entryVehicle.gameId) entry = { ...entry, vehicleGameId: entryVehicle.gameId, matchingCursor: undefined };
  const entryBrand = normalizedBrand(entryVehicle.brand);
  // Scan an immutable index so other matches changing status cannot shift
  // candidates across our cursor. Persist progress for cron recovery/retries.
  const page = await ctx.db.query('dailyDuelEntries')
    .withIndex('by_day_createdAt', (q) => q.eq('dayKey', entry.dayKey))
    .paginate({ cursor: entry.matchingCursor ?? null, numItems: 30, maximumRowsRead: 30 });
  const candidates = page.page;
  const cutoffKey = dailyDuelWindow(now - 7 * DAY_MS).dayKey;
  let preparingCandidate = false;
  const scored: { entry: Doc<'dailyDuelEntries'>; vehicle: Doc<'vehicles'>; score: number }[] = [];
  for (const candidate of candidates) {
    if (candidate.status !== 'waiting') continue;
    if (candidate._id === entry._id || candidate.playerId === entry.playerId) continue;
    const candidateProfile = await ctx.db.query('dailyDuelProfiles').withIndex('by_player', q => q.eq('playerId', candidate.playerId)).unique();
    if (candidateProfile && !candidateProfile.enabled) continue;
    const candidateVehicle = await currentEntryVehicle(ctx, candidate);
    if (candidateVehicle === undefined) preparingCandidate = true;
    if (!candidateVehicle || normalizedBrand(candidateVehicle.brand) === entryBrand) continue;
    // Reject by current vehicle first: same-brand/invalid vehicles do not need
    // player hydration, either block-index lookup or recent-match history.
    const opponent = await ctx.db.get(candidate.playerId);
    if (!opponent || !playerCanTrade(opponent, now) || await arePlayersBlocked(ctx, entry.playerId, candidate.playerId)) continue;
    const previous = await ctx.db.query('dailyDuelMatches')
      .withIndex('by_pair_day', (q) => q.eq('pairKey', pairKey(entry.playerId, candidate.playerId)))
      .order('desc').first();
    if (previous && previous.dayKey >= cutoffKey) continue;
    const valueRatio = Math.max(entryVehicle.marketValue, candidateVehicle.marketValue) / Math.max(1, Math.min(entryVehicle.marketValue, candidateVehicle.marketValue));
    const categoryPenalty = (entryVehicle.category ?? entryVehicle.bodyType) === (candidateVehicle.category ?? candidateVehicle.bodyType) ? 0 : 3;
    const levelPenalty = Math.abs(entry.playerLevel - candidate.playerLevel) / 10;
    scored.push({ entry: candidate, vehicle: candidateVehicle, score: valueRatio + categoryPenalty + levelPenalty - candidate.priority * 0.05 });
  }
  scored.sort((a, b) => a.score - b.score || a.entry.createdAt - b.entry.createdAt);
  const selectedOpponent = scored[0];
  if (!selectedOpponent) {
    if (preparingCandidate) return 'pending';
    if (page.isDone) return 'exhausted';
    await ctx.db.patch(entry._id, { matchingCursor: page.continueCursor });
    return 'pending';
  }
  const opponentEntry = selectedOpponent.entry;
  const vehicleA = entryVehicle;
  const vehicleB = selectedOpponent.vehicle;
  const { closesAt } = dailyDuelSchedule(now);
  const matchId = await ctx.db.insert('dailyDuelMatches', {
    dayKey: entry.dayKey,
    pairKey: pairKey(entry.playerId, opponentEntry.playerId),
    playerAId: entry.playerId,
    playerBId: opponentEntry.playerId,
    vehicleA: snapshot(vehicleA),
    vehicleB: snapshot(vehicleB),
    voteCountA: 0,
    voteCountB: 0,
    status: 'open',
    closesAt,
    createdAt: now,
  });
  await Promise.all([
    ctx.db.patch(entry._id, { status: 'matched', matchId, matchingCursor: undefined }),
    ctx.db.patch(opponentEntry._id, { status: 'matched', matchId, matchingCursor: undefined }),
  ]);
  const [profileA, profileB] = await Promise.all([
    ctx.db.query('dailyDuelProfiles').withIndex('by_player', (q) => q.eq('playerId', entry.playerId)).unique(),
    ctx.db.query('dailyDuelProfiles').withIndex('by_player', (q) => q.eq('playerId', opponentEntry.playerId)).unique(),
  ]);
  if (profileA?.nextMatchPriority) await ctx.db.patch(profileA._id, { nextMatchPriority: 0, updatedAt: now });
  if (profileB?.nextMatchPriority) await ctx.db.patch(profileB._id, { nextMatchPriority: 0, updatedAt: now });
  await ctx.scheduler.runAt(closesAt + scheduledDelayMs(String(matchId), 30_000), internal.dailyDuels.finalizeMatch, { matchId });
  await Promise.all([
    notify(ctx, {
      playerId: entry.playerId,
      type: 'daily_duel_matched',
      title: 'Düello eşleşmen hazır',
      message: `${vehicleA.brand} ${vehicleA.model} rakibini buldu. Oylama başladı.`,
      vehicleGameId: vehicleA.gameId,
      data: { url: '/daily-duel', matchId: String(matchId) },
      now,
    }),
    notify(ctx, {
      playerId: opponentEntry.playerId,
      type: 'daily_duel_matched',
      title: 'Düello eşleşmen hazır',
      message: `${vehicleB.brand} ${vehicleB.model} rakibini buldu. Oylama başladı.`,
      vehicleGameId: vehicleB.gameId,
      data: { url: '/daily-duel', matchId: String(matchId) },
      now,
    }),
  ]);
  return 'matched';
}

export const ensureDailyEntry = mutation({
  args: {},
  returns: v.object({
    eligible: v.boolean(),
    reason: v.optional(v.string()),
    dayKey: v.optional(v.string()),
    status: v.optional(v.union(v.literal('waiting'), v.literal('matched'), v.literal('bye'))),
    matchId: v.optional(v.id('dailyDuelMatches')),
  }),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    assertPlayerCanTrade(player);
    return automaticEntry(ctx, player);
  },
});

// Compatibility endpoint: old mobile versions may still send a preferred car.
// Ignore that preference so no client can reroll or force a vehicle.
export const setVehicle = mutation({
  args: { vehicleGameId: v.string() }, returns: v.null(),
  handler: async (ctx) => {
    const player = await requirePlayer(ctx);
    assertPlayerCanTrade(player);
    await automaticEntry(ctx, player);
    return null;
  },
});

export const setParticipation = mutation({
  args: { enabled: v.boolean() }, returns: v.null(),
  handler: async (ctx, { enabled }) => {
    const player = await requirePlayer(ctx);
    assertPlayerCanTrade(player);
    if (player.level < DAILY_DUEL_MIN_LEVEL) throw new Error(`Seviye ${DAILY_DUEL_MIN_LEVEL} gerekli.`);
    const profile = await ctx.db.query('dailyDuelProfiles').withIndex('by_player', q => q.eq('playerId', player._id)).unique();
    if (profile) await ctx.db.patch(profile._id, { enabled, updatedAt: Date.now() });
    else await ctx.db.insert('dailyDuelProfiles', { playerId: player._id, enabled, nextMatchPriority: 0, updatedAt: Date.now() });
    if (enabled) await automaticEntry(ctx, player);
    return null;
  },
});

const matchClientValidator = v.object({
  id: v.id('dailyDuelMatches'),
  dayKey: v.string(),
  vehicleA: vehicleSnapshotValidator,
  vehicleB: vehicleSnapshotValidator,
  voteCountA: v.optional(v.number()),
  voteCountB: v.optional(v.number()),
  status: v.union(v.literal('open'), v.literal('finalized')),
  closesAt: v.number(),
  myChoice: v.optional(v.union(v.literal('a'), v.literal('b'))),
  ownSide: v.optional(v.union(v.literal('a'), v.literal('b'))),
  outcome: v.optional(v.union(v.literal('won'), v.literal('lost'), v.literal('tie'), v.literal('participation'))),
});

// Empty filtered pages still carry the original continuation cursor. Clients
// must offer load-more even when every row in a page has already been voted on.
export const feedPaged = query({
  args: { now: v.number(), mode: v.union(v.literal('unvoted'), v.literal('voted')), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(matchClientValidator),
  handler: async (ctx, args) => {
    const player = await requirePlayer(ctx);
    if (!playerCanTrade(player, args.now)) throw new Error('Bu hesap kapalı.');
    if (player.level < DAILY_DUEL_MIN_LEVEL) throw new Error(`Seviye ${DAILY_DUEL_MIN_LEVEL} gerekli.`);
    // Selection switches to tomorrow at 22:05; voted results remain on
    // today's calendar day until midnight.
    const dayKey = new Date(args.now + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const result = await ctx.db.query('dailyDuelMatches')
      .withIndex('by_day_createdAt', q => q.eq('dayKey', dayKey))
      .order(dailyDuelFeedOrder(String(player._id), dayKey))
      .paginate(args.paginationOpts);
    const page = [];
    for (const match of result.page) {
      if (match.playerAId === player._id || match.playerBId === player._id) continue;
      if (await arePlayersBlocked(ctx, player._id, match.playerAId) || await arePlayersBlocked(ctx, player._id, match.playerBId)) continue;
      const vote = await ctx.db.query('dailyDuelVotes')
        .withIndex('by_match_voter', q => q.eq('matchId', match._id).eq('voterId', player._id)).unique();
      if (args.mode === 'unvoted' ? Boolean(vote) || match.status !== 'open' || match.closesAt <= args.now : !vote) continue;
      const swap = (String(match._id).charCodeAt(0) + String(player._id).charCodeAt(0)) % 2 === 1;
      const myChoice = vote ? (swap ? (vote.choice === 'a' ? 'b' as const : 'a' as const) : vote.choice) : undefined;
      page.push({ id: match._id, dayKey: match.dayKey,
        vehicleA: swap ? match.vehicleB : match.vehicleA, vehicleB: swap ? match.vehicleA : match.vehicleB,
        voteCountA: swap ? match.voteCountB : match.voteCountA, voteCountB: swap ? match.voteCountA : match.voteCountB,
        status: match.status, closesAt: match.closesAt, ...(myChoice ? { myChoice } : {}),
      });
    }
    return { ...result, page };
  },
});

export const shortcut = query({
  args: { now: v.number() },
  returns: v.object({ paidVotesRemaining: v.number(), hasMatch: v.boolean(), hasVoteableMatch: v.boolean() }),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    if (!player || player.level < DAILY_DUEL_MIN_LEVEL) return { paidVotesRemaining: 0, hasMatch: false, hasVoteableMatch: false };
    const { dayKey, phase } = dailyDuelSchedule(args.now);
    const [progress, entry] = await Promise.all([
      ctx.db.query('dailyDuelVoteProgress').withIndex('by_day_player', (q) => q.eq('dayKey', dayKey).eq('playerId', player._id)).unique(),
      ctx.db.query('dailyDuelEntries').withIndex('by_day_player', (q) => q.eq('dayKey', dayKey).eq('playerId', player._id)).unique(),
    ]);
    const paidVotesRemaining = DAILY_DUEL_REWARDED_VOTE_LIMIT - limitedVotesUsed(progress?.totalVoteCount);
    let hasVoteableMatch = false;
    if (phase === 'voting' && paidVotesRemaining > 0) {
      // The duel screen shows at most 60 matches; use the same bounded set for its reminder.
      const matches = await ctx.db.query('dailyDuelMatches')
        .withIndex('by_day_status', q => q.eq('dayKey', dayKey).eq('status', 'open'))
        .take(60);
      for (const match of matches) {
        if (match.closesAt <= args.now || match.playerAId === player._id || match.playerBId === player._id) continue;
        if (await arePlayersBlocked(ctx, player._id, match.playerAId) || await arePlayersBlocked(ctx, player._id, match.playerBId)) continue;
        const vote = await ctx.db.query('dailyDuelVotes')
          .withIndex('by_match_voter', q => q.eq('matchId', match._id).eq('voterId', player._id)).unique();
        if (!vote) { hasVoteableMatch = true; break; }
      }
    }
    return {
      paidVotesRemaining,
      hasMatch: entry?.status === 'matched',
      hasVoteableMatch,
    };
  },
});

export const dashboard = query({
  args: { now: v.number(), includeFeed: v.optional(v.boolean()) },
  returns: v.object({
    unlocked: v.boolean(),
    automaticParticipation: v.boolean(),
    garageReady: v.boolean(),
    dayKey: v.string(),
    phase: phaseValidator,
    selectionOpensAt: v.number(),
    selectionClosesAt: v.number(),
    matchesAt: v.number(),
    closesAt: v.number(),
    paidVotesUsed: v.number(),
    paidVotesRemaining: v.number(),
    totalVotesToday: v.number(),
    selectedVehicleGameId: v.optional(v.string()),
    vehicles: v.array(selectableVehicleValidator),
    ownMatch: v.optional(matchClientValidator),
    waiting: v.boolean(),
    feed: v.array(matchClientValidator),
    history: v.array(matchClientValidator),
  }),
  handler: async (ctx, args) => {
    const player = await currentPlayer(ctx);
    const schedule = dailyDuelSchedule(args.now);
    const { dayKey, phase, selectionOpensAt, selectionClosesAt, matchesAt, closesAt } = schedule;
    if (!player || player.level < DAILY_DUEL_MIN_LEVEL) {
      return { unlocked: false, automaticParticipation: false, garageReady: false, dayKey, phase, selectionOpensAt, selectionClosesAt, matchesAt, closesAt, paidVotesUsed: 0, paidVotesRemaining: DAILY_DUEL_REWARDED_VOTE_LIMIT, totalVotesToday: 0, vehicles: [], waiting: false, feed: [], history: [] };
    }
    const [profile, garageState, entry, progress] = await Promise.all([
      ctx.db.query('dailyDuelProfiles').withIndex('by_player', q => q.eq('playerId', player._id)).unique(),
      ctx.db.query('dailyDuelGarageState').withIndex('by_player', q => q.eq('playerId', player._id)).unique(),
      ctx.db.query('dailyDuelEntries').withIndex('by_day_player', (q) => q.eq('dayKey', dayKey).eq('playerId', player._id)).unique(),
      ctx.db.query('dailyDuelVoteProgress').withIndex('by_day_player', (q) => q.eq('dayKey', dayKey).eq('playerId', player._id)).unique(),
    ]);
    const ownMatch = entry?.matchId ? await ctx.db.get(entry.matchId) : null;
    const vehicle = entry ? await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', entry.vehicleGameId)).unique() : null;
    const photos = vehicle ? await resolveVehiclePhotos(ctx, [vehicle]) : new Map<string, string[]>();
    const matchVehicle = ownMatch ? (ownMatch.playerAId === player._id ? ownMatch.vehicleA : ownMatch.vehicleB) : null;
    const shown = matchVehicle ?? (isEligibleDuelVehicle(vehicle, player._id) ? snapshot(vehicle) : null);
    const owned = shown ? [{ ...shown, photoUrls: photos.get(shown.gameId) ?? [] }] : [];
    const open = args.includeFeed === false ? [] : await ctx.db.query('dailyDuelMatches').withIndex('by_day_status', (q) => q.eq('dayKey', dayKey).eq('status', 'open')).take(60);
    const feed = [];
    for (const match of open) {
      if (match.playerAId === player._id || match.playerBId === player._id) continue;
      if (await arePlayersBlocked(ctx, player._id, match.playerAId) || await arePlayersBlocked(ctx, player._id, match.playerBId)) continue;
      const vote = await ctx.db.query('dailyDuelVotes').withIndex('by_match_voter', (q) => q.eq('matchId', match._id).eq('voterId', player._id)).unique();
      const swap = (String(match._id).charCodeAt(0) + String(player._id).charCodeAt(0)) % 2 === 1;
      const myChoice = vote ? (swap ? (vote.choice === 'a' ? 'b' as const : 'a' as const) : vote.choice) : undefined;
      feed.push({
        id: match._id,
        dayKey: match.dayKey,
        vehicleA: swap ? match.vehicleB : match.vehicleA,
        vehicleB: swap ? match.vehicleA : match.vehicleB,
        voteCountA: swap ? match.voteCountB : match.voteCountA,
        voteCountB: swap ? match.voteCountA : match.voteCountB,
        status: match.status,
        closesAt: match.closesAt,
        ...(myChoice ? { myChoice } : {}),
      });

    }
    const [asA, asB] = await Promise.all([
      ctx.db.query('dailyDuelMatches').withIndex('by_playerA_day', (q) => q.eq('playerAId', player._id)).order('desc').take(10),
      ctx.db.query('dailyDuelMatches').withIndex('by_playerB_day', (q) => q.eq('playerBId', player._id)).order('desc').take(10),
    ]);
    const history = [...asA, ...asB].filter((match) => match.status === 'finalized').sort((a, b) => b.finalizedAt! - a.finalizedAt!).slice(0, 10).map((match) => {
      const ownSide = match.playerAId === player._id ? 'a' as const : 'b' as const;
      const outcome = !match.minimumVoteMet ? 'participation' as const : !match.winnerPlayerId ? 'tie' as const : match.winnerPlayerId === player._id ? 'won' as const : 'lost' as const;
      return { id: match._id, dayKey: match.dayKey, vehicleA: match.vehicleA, vehicleB: match.vehicleB, voteCountA: match.voteCountA, voteCountB: match.voteCountB, status: match.status, closesAt: match.closesAt, ownSide, outcome };
    });
    const own = ownMatch ? { id: ownMatch._id, dayKey: ownMatch.dayKey, vehicleA: ownMatch.vehicleA, vehicleB: ownMatch.vehicleB, voteCountA: ownMatch.voteCountA, voteCountB: ownMatch.voteCountB, status: ownMatch.status, closesAt: ownMatch.closesAt, ownSide: ownMatch.playerAId === player._id ? 'a' as const : 'b' as const } : undefined;
    const used = limitedVotesUsed(progress?.totalVoteCount);
    return { unlocked: true, automaticParticipation: profile?.enabled ?? true, garageReady: garageState?.ready ?? false, dayKey, phase, selectionOpensAt, selectionClosesAt, matchesAt, closesAt, paidVotesUsed: used, paidVotesRemaining: DAILY_DUEL_REWARDED_VOTE_LIMIT - used, totalVotesToday: progress?.totalVoteCount ?? 0, selectedVehicleGameId: entry?.vehicleGameId, vehicles: owned, ownMatch: own, waiting: entry?.status === 'waiting', feed: feed.sort((a, b) => Number(Boolean(a.myChoice)) - Number(Boolean(b.myChoice))).slice(0, 20), history };
  },
});

export const vote = mutation({
  args: { matchId: v.id('dailyDuelMatches'), displayedChoice: v.union(v.literal('a'), v.literal('b')) },
  returns: v.object({
    rewarded: v.boolean(),
    rewardStatus: v.union(v.literal('awarded'), v.literal('admin'), v.literal('limit')),
    paidVotesRemaining: v.number(),
  }),
  handler: async (ctx, args) => {
    const voter = await requirePlayer(ctx);
    assertPlayerCanTrade(voter);
    if (voter.level < DAILY_DUEL_MIN_LEVEL) throw new Error(`Oy vermek için Seviye ${DAILY_DUEL_MIN_LEVEL} gerekli.`);
    await checkRateLimit(ctx, voter._id, 'daily-duel-vote', 30, 60_000);
    const match = await ctx.db.get(args.matchId);
    if (!match || match.status !== 'open' || match.closesAt <= Date.now()) throw new Error('Bu düellonun oylaması kapandı.');
    if (match.playerAId === voter._id || match.playerBId === voter._id) throw new Error('Kendi düellona oy veremezsin.');
    await Promise.all([assertPlayersCanInteract(ctx, voter._id, match.playerAId), assertPlayersCanInteract(ctx, voter._id, match.playerBId)]);
    const existing = await ctx.db.query('dailyDuelVotes').withIndex('by_match_voter', (q) => q.eq('matchId', match._id).eq('voterId', voter._id)).unique();
    if (existing) throw new Error('Bu eşleşmeye daha önce oy verdin.');
    const swap = (String(match._id).charCodeAt(0) + String(voter._id).charCodeAt(0)) % 2 === 1;
    const choice = swap ? (args.displayedChoice === 'a' ? 'b' : 'a') : args.displayedChoice;
    const progress = await ctx.db.query('dailyDuelVoteProgress').withIndex('by_day_player', (q) => q.eq('dayKey', match.dayKey).eq('playerId', voter._id)).unique();
    const admin = isAdminRole(voter.role);
    const withinRewardLimit = (progress?.totalVoteCount ?? 0) < DAILY_DUEL_REWARDED_VOTE_LIMIT;
    const rewarded = !admin && withinRewardLimit;
    await ctx.db.insert('dailyDuelVotes', { dayKey: match.dayKey, matchId: match._id, voterId: voter._id, choice, rewarded, createdAt: Date.now() });
    await ctx.db.patch(match._id, choice === 'a' ? { voteCountA: match.voteCountA + 1 } : { voteCountB: match.voteCountB + 1 });
    const rewardedVoteCount = (progress?.rewardedVoteCount ?? 0) + (rewarded ? 1 : 0);
    if (progress) await ctx.db.patch(progress._id, { rewardedVoteCount, totalVoteCount: progress.totalVoteCount + 1, updatedAt: Date.now() });
    else await ctx.db.insert('dailyDuelVoteProgress', { dayKey: match.dayKey, playerId: voter._id, rewardedVoteCount, totalVoteCount: 1, updatedAt: Date.now() });
    if (rewarded) {
      await recordBattlePassActivity(ctx, voter._id, 'duel', match.dayKey, BP_ACTIVITY_XP.dailyDuel);
      const xp = await applyXpAndPatch(ctx, voter, [{ reason: 'achievement', label: 'Günlük düello oyu', amount: DAILY_DUEL_VOTE_XP }], (result) => ({ balance: voter.balance + DAILY_DUEL_VOTE_CASH + levelUpBonus(voter.level, result.level) }));
      await notifyLevelUp(ctx, voter._id, xp.level, levelUpBonus(voter.level, xp.level));
    }
    const totalVoteCount = (progress?.totalVoteCount ?? 0) + 1;
    const rewardStatus: 'awarded' | 'admin' | 'limit' = rewarded ? 'awarded' : admin ? 'admin' : 'limit';
    return {
      rewarded,
      rewardStatus,
      paidVotesRemaining: DAILY_DUEL_REWARDED_VOTE_LIMIT - limitedVotesUsed(totalVoteCount),
    };
  },
});

async function giveBye(ctx: MutationCtx, entry: Doc<'dailyDuelEntries'>, now: number) {
  const latest = await ctx.db.get(entry._id);
  if (!latest || latest.status !== 'waiting') return false;
  await ctx.db.patch(entry._id, { status: 'bye', matchingCursor: undefined });
  const [player, profile] = await Promise.all([
    ctx.db.get(entry.playerId),
    ctx.db.query('dailyDuelProfiles').withIndex('by_player', (q) => q.eq('playerId', entry.playerId)).unique(),
  ]);
  if (!player || !playerCanTrade(player, now) || profile?.enabled === false) return true;
  const vehicle = await ctx.db.query('vehicles').withIndex('by_gameId', q => q.eq('gameId', latest.vehicleGameId)).unique();
  if (!isEligibleDuelVehicle(vehicle, entry.playerId)) return true;
  if (profile) await ctx.db.patch(profile._id, { nextMatchPriority: profile.nextMatchPriority + 1, updatedAt: now });
  if (player) {
    await award(ctx, player, DAILY_DUEL_REWARDS.participation, 'Düello eşleşme bekleme ödülü', now);
    await notify(ctx, {
      playerId: player._id,
      type: 'daily_duel_bye',
      title: 'Rakip bulunamadı',
      message: 'Katılım ödülün verildi; yarın eşleşmede önceliklisin.',
      data: { url: '/daily-duel' },
      now,
    });
  }
  return true;
}

export const matchDailyEntries = internalMutation({
  args: {},
  returns: v.object({ processed: v.number(), matched: v.number(), isDone: v.boolean() }),
  handler: async (ctx) => {
    const now = Date.now();
    const schedule = dailyDuelSchedule(now);
    if (now < schedule.matchesAt || schedule.phase !== 'voting') return { processed: 0, matched: 0, isDone: true };
    const entries = await ctx.db.query('dailyDuelEntries')
      .withIndex('by_day_status', (q) => q.eq('dayKey', schedule.dayKey).eq('status', 'waiting'))
      .order('asc')
      .take(1);
    let matched = 0;
    let processed = 0;
    for (const entry of entries) {
      const result = await tryPair(ctx, entry, now);
      processed += 1;
      if (result === 'pending') break;
      if (result === 'matched') matched += 1;
      if (result === 'exhausted') await giveBye(ctx, entry, now);
    }
    const remaining = await ctx.db.query('dailyDuelEntries')
      .withIndex('by_day_status', (q) => q.eq('dayKey', schedule.dayKey).eq('status', 'waiting'))
      .first();
    if (remaining) await ctx.scheduler.runAfter(0, internal.dailyDuels.matchDailyEntries, {});
    return { processed, matched, isDone: !remaining };
  },
});

async function award(ctx: MutationCtx, player: Doc<'players'>, reward: { cash: number; xp: number }, label: string, now: number) {
  if (!playerCanTrade(player, now) || isAdminRole(player.role)) return;
  const xp = await applyXpAndPatch(ctx, player, [{ reason: 'achievement', label, amount: reward.xp }], (result) => ({ balance: player.balance + reward.cash + levelUpBonus(player.level, result.level) }));
  await notifyLevelUp(ctx, player._id, xp.level, levelUpBonus(player.level, xp.level), now);
}

async function settleMatch(ctx: MutationCtx, match: Doc<'dailyDuelMatches'>, now: number) {
  if (match.status === 'finalized') return false;
  const [a, b] = await Promise.all([ctx.db.get(match.playerAId), ctx.db.get(match.playerBId)]);
  const total = match.voteCountA + match.voteCountB;
  const minimumVoteMet = total >= DAILY_DUEL_MIN_VOTES;
  const winnerPlayerId = minimumVoteMet && match.voteCountA !== match.voteCountB
    ? (match.voteCountA > match.voteCountB ? match.playerAId : match.playerBId)
    : undefined;
  // Settle each participant independently. A closed or missing account must
  // not receive rewards or suppress the active opponent's earned result.
  for (const player of [a, b]) {
    if (!player || !playerCanTrade(player, now)) continue;
    const reward = !minimumVoteMet ? DAILY_DUEL_REWARDS.participation
      : !winnerPlayerId ? DAILY_DUEL_REWARDS.tie
        : player._id === winnerPlayerId ? DAILY_DUEL_REWARDS.winner : DAILY_DUEL_REWARDS.loser;
    const label = !minimumVoteMet ? 'Günlük düello katılımı'
      : !winnerPlayerId ? 'Günlük düello beraberliği'
        : player._id === winnerPlayerId ? 'Günlük düello galibiyeti' : 'Günlük düello sonucu';
    await award(ctx, player, reward, label, now);
    const ownVotes = player._id === match.playerAId ? match.voteCountA : match.voteCountB;
    const otherVotes = player._id === match.playerAId ? match.voteCountB : match.voteCountA;
    const result = !minimumVoteMet ? 'Katılım ödülü' : ownVotes === otherVotes ? 'Beraberlik' : ownVotes > otherVotes ? 'Kazandın' : 'Rakibin kazandı';
    const rewardMessage = isAdminRole(player.role)
      ? 'Admin hesaplarına düello ödülü verilmez.'
      : `+${reward.cash.toLocaleString('tr-TR')} ₺ ve +${reward.xp} XP kazandın.`;
    await notify(ctx, { playerId: player._id, type: 'daily_duel_result', title: `Günlük düello: ${result}`, message: `${ownVotes}-${otherVotes} oyla tamamlandı. ${rewardMessage}`, data: { url: '/daily-duel' }, now });
  }
  await ctx.db.patch(match._id, { status: 'finalized', finalizedAt: now, winnerPlayerId, minimumVoteMet });
  return true;
}

export const finalizeMatch = internalMutation({
  args: { matchId: v.id('dailyDuelMatches') },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const match = await ctx.db.get(args.matchId);
    if (!match || match.status === 'finalized' || match.closesAt > Date.now()) return false;
    return settleMatch(ctx, match, Date.now());
  },
});

export const finalizeDue = internalMutation({
  args: {},
  returns: v.object({ processed: v.number() }),
  handler: async (ctx) => {
    const now = Date.now();
    const due = await ctx.db.query('dailyDuelMatches')
      // Give each match's own scheduled job time to finish before the cron fallback.
      .withIndex('by_status_closesAt', (q) => q.eq('status', 'open').lte('closesAt', now - 60_000))
      .take(50);
    let processed = 0;
    for (const match of due) if (await settleMatch(ctx, match, now)) processed += 1;
    const previousDay = dailyDuelWindow(now - DAY_MS).dayKey;
    const waiting = await ctx.db.query('dailyDuelEntries')
      .withIndex('by_day_status', (q) => q.eq('dayKey', previousDay).eq('status', 'waiting'))
      .take(50);
    for (const entry of waiting) {
      if (await giveBye(ctx, entry, now)) processed += 1;
    }
    return { processed };
  },
});
