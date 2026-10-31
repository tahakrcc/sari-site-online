import type { Infer } from 'convex/values';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { requirePlayer, playerCanTrade } from './players';
import { consumeCampaignEncounter } from './brokerageCampaignCounters';
import { enqueueBrokerageFound } from './brokerageNotifications';
import { brokerageSessionView, brokerageSettings, brokerageSkills, brokerageTruth } from './brokerageValidators';

export type BrokerageSkills = Infer<typeof brokerageSkills>;
export type BrokerageSettings = Infer<typeof brokerageSettings>;
type Session = Doc<'brokerageSessions'>;
type Status = Session['status'];

export const INITIAL_BROKERAGE_SKILLS: BrokerageSkills = {
  bargaining: 1, persuasion: 1, peopleReading: 1,
  vehicleKnowledge: 1, marketKnowledge: 1, connections: 1,
};
export const DEFAULT_BROKERAGE_SETTINGS: BrokerageSettings = {
  searchMinMs: 30_000, searchMaxMs: 90_000, cooldownMs: 60_000,
  opportunityMs: 3_600_000, conversationMs: 600_000, maxTurns: 8,
  connectionsReductionPerLevel: 0.03,
  skillUpgradeCosts: [10_000, 20_000, 35_000, 55_000, 80_000, 110_000, 150_000, 200_000, 260_000],
  dailyBuyLimit: 3, dailySellLimit: 3, saleEnabled: false,
};

function integer(value: number, min: number, max = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error('BROKERAGE_INVALID_NUMBER');
}

export function validateBrokerageSkills(skills: BrokerageSkills) {
  for (const value of Object.values(skills)) integer(value, 1, 10);
}

export function validateBrokerageSettings(settings: BrokerageSettings) {
  for (const value of [settings.searchMinMs, settings.searchMaxMs, settings.opportunityMs, settings.conversationMs]) integer(value, 1);
  integer(settings.cooldownMs, 0);
  integer(settings.maxTurns, 1, 8);
  if (settings.searchMinMs > settings.searchMaxMs
    || !Number.isFinite(settings.connectionsReductionPerLevel)
    || settings.connectionsReductionPerLevel < 0 || settings.connectionsReductionPerLevel > 0.03
    || settings.skillUpgradeCosts.length !== 9) throw new Error('BROKERAGE_INVALID_SETTINGS');
  for (const cost of settings.skillUpgradeCosts) integer(cost, 1);
  if (settings.dailyBuyLimit !== undefined) integer(settings.dailyBuyLimit, 0, 100);
  if (settings.dailySellLimit !== undefined) integer(settings.dailySellLimit, 0, 100);
  if (settings.saleTravelMinMs !== undefined) integer(settings.saleTravelMinMs, 1, 86_400_000);
  if (settings.saleTravelMaxMs !== undefined) integer(settings.saleTravelMaxMs, 1, 86_400_000);
  if ((settings.saleTravelMinMs ?? settings.searchMinMs) > (settings.saleTravelMaxMs ?? settings.searchMaxMs))
    throw new Error('BROKERAGE_INVALID_SETTINGS');
  if (settings.saleStockMinHours !== undefined) integer(settings.saleStockMinHours, 1, 720);
  if (settings.saleStockMaxHours !== undefined) integer(settings.saleStockMaxHours, 1, 720);
  if ((settings.saleStockMinHours ?? 6) > (settings.saleStockMaxHours ?? 24))
    throw new Error('BROKERAGE_INVALID_SETTINGS');
  if (settings.saleStockDailyLimit !== undefined) integer(settings.saleStockDailyLimit, 0, 100);
  if (settings.saleStockListingPercent !== undefined) integer(settings.saleStockListingPercent, 80, 150);
  if (settings.saleBuyerBudgetPercents) {
    for (const percent of Object.values(settings.saleBuyerBudgetPercents)) integer(percent, 50, 120);
  }
  if (settings.saleBuyerWeights) {
    for (const weight of Object.values(settings.saleBuyerWeights)) integer(weight, 0, 100);
  }
  if (settings.saleInspectionPremiumPercent !== undefined) integer(settings.saleInspectionPremiumPercent, 100, 200);
  if (settings.saleInspectionLowTrustThreshold !== undefined) integer(settings.saleInspectionLowTrustThreshold, 0, 100);
  if (settings.saleInspectionAppealTrust) {
    for (const threshold of Object.values(settings.saleInspectionAppealTrust)) integer(threshold, 0, 100);
  }
  if (settings.saleBuyerOpeningLines) {
    for (const line of Object.values(settings.saleBuyerOpeningLines)) {
      if (line.trim().length < 8 || line.length > 200) throw new Error('BROKERAGE_INVALID_SETTINGS');
    }
  }
  if (settings.saleBuyerResponseLines) {
    for (const npc of Object.values(settings.saleBuyerResponseLines)) {
      for (const line of Object.values(npc)) {
        if (line.trim().length < 8 || line.length > 200) throw new Error('BROKERAGE_INVALID_SETTINGS');
      }
    }
  }
  if (settings.saleTopicQuestions) {
    for (const pair of Object.values(settings.saleTopicQuestions)) {
      if (pair.length !== 2 || pair.some(line => line.trim().length < 8 || line.length > 200))
        throw new Error('BROKERAGE_INVALID_SETTINGS');
    }
  }
  if (settings.saleSpecialResponseLines) {
    for (const line of Object.values(settings.saleSpecialResponseLines)) {
      if (line.trim().length < 8 || line.length > 200) throw new Error('BROKERAGE_INVALID_SETTINGS');
    }
  }
}

export function brokerageSearchDuration(baseMs: number, connections: number, pool: Session['pool'], settings: BrokerageSettings) {
  validateBrokerageSettings(settings);
  integer(baseMs, settings.searchMinMs, settings.searchMaxMs);
  integer(connections, 1, 10);
  return Math.round(baseMs * (pool === 'normal' ? 1 - settings.connectionsReductionPerLevel * (connections - 1) : 1));
}

export function isBrokerageTerminal(status: Status) {
  return !(['searching', 'found', 'negotiating', 'agreed'] as Status[]).includes(status);
}

export function brokerageDeadline(session: Session) {
  return Math.min(session.opportunityExpiresAt, session.conversationExpiresAt ?? session.opportunityExpiresAt);
}

export function assertBrokerageRevision(session: Session, expectedRevision: number) {
  integer(expectedRevision, 0);
  if (expectedRevision !== session.revision) throw new Error('BROKERAGE_STALE_REVISION');
}

export function assertBrokerageTurn(session: Session, expectedRevision: number, now: number) {
  assertBrokerageRevision(session, expectedRevision);
  integer(now, 0);
  if (now >= brokerageDeadline(session)) throw new Error('BROKERAGE_EXPIRED');
  if (session.status !== 'negotiating') throw new Error('BROKERAGE_NOT_NEGOTIATING');
  if (session.inspectionStatus === 'pending') throw new Error('BROKERAGE_INSPECTION_PENDING');
  integer(session.turn, 0, session.settingsSnapshot.maxTurns - 1);
}

// Only trusted server code may call these helpers. No generic public transition API.
// Financial completion stays reserved until the atomic settlement implementation.
export type BrokerageCommand =
  | { kind: 'found' }
  | { kind: 'begin'; skills: BrokerageSkills }
  | { kind: 'cancel' }
  | { kind: 'seller_left' }
  | { kind: 'expire' }
  | { kind: 'technical_error' }
  | { kind: 'admin_cancelled' };

export function nextBrokerageState(session: Session, command: BrokerageCommand, now: number) {
  integer(now, 0);
  integer(session.revision, 0, Number.MAX_SAFE_INTEGER - 1);
  if (now < session.updatedAt) throw new Error('BROKERAGE_CLOCK_REVERSED');
  if (isBrokerageTerminal(session.status)) throw new Error('BROKERAGE_TERMINAL');
  const deadline = brokerageDeadline(session);
  if (command.kind === 'expire') {
    if (now < deadline) throw new Error('BROKERAGE_NOT_EXPIRED');
  } else if (now >= deadline) {
    throw new Error('BROKERAGE_EXPIRED');
  }
  let status: Status;
  let conversation: Partial<Session> = {};
  switch (command.kind) {
    case 'found':
      if (session.status !== 'searching' || now < session.searchReadyAt) throw new Error('BROKERAGE_SEARCH_NOT_READY');
      status = 'found';
      conversation = { foundAt: now };
      break;
    case 'begin':
      if (session.status !== 'found') throw new Error('BROKERAGE_NOT_FOUND');
      validateBrokerageSkills(command.skills);
      status = 'negotiating';
      conversation = {
        conversationSkills: { ...command.skills }, conversationStartedAt: now,
        conversationExpiresAt: Math.min(session.opportunityExpiresAt, now + session.settingsSnapshot.conversationMs),
      };
      integer(conversation.conversationExpiresAt!, 0);
      break;
    case 'seller_left':
      if (session.status !== 'negotiating') throw new Error('BROKERAGE_NOT_NEGOTIATING');
      status = 'seller_left';
      break;
    case 'cancel': status = 'cancelled'; break;
    case 'expire': status = 'expired'; break;
    case 'technical_error':
      if (session.status !== 'searching') throw new Error('BROKERAGE_NOT_SEARCHING');
      status = 'technical_error';
      break;
    case 'admin_cancelled': status = 'admin_cancelled'; break;
    default: throw new Error('BROKERAGE_RESERVED_TRANSITION');
  }
  return {
    ...conversation, status, revision: session.revision + 1, updatedAt: now,
    ...(isBrokerageTerminal(status) ? { closedAt: now, offerEnabled: false } : {}),
  };
}

export async function requireBrokeragePlayer(ctx: QueryCtx | MutationCtx) {
  const player = await requirePlayer(ctx);
  if (player.accountStatus === 'deletion_pending') throw new Error('ACCOUNT_CLOSED');
  return player;
}

export async function requireOwnedBrokerageSession(ctx: QueryCtx | MutationCtx, sessionId: Id<'brokerageSessions'>) {
  const player = await requireBrokeragePlayer(ctx);
  const session = await ctx.db.get(sessionId);
  if (!session || session.playerId !== player._id) throw new Error('BROKERAGE_SESSION_UNAVAILABLE');
  return session;
}

export function publicBrokerageSession(session: Session): Infer<typeof brokerageSessionView> {
  const revealed = session.foundAt !== undefined;
  return {
    sessionId: session._id, status: session.status, revision: session.revision,
    searchStartedAt: session.createdAt,
    searchReadyAt: session.searchReadyAt, opportunityExpiresAt: session.opportunityExpiresAt,
    conversationExpiresAt: session.conversationExpiresAt ?? null,
    turn: session.turn, maxTurns: session.settingsSnapshot.maxTurns, inspectionStatus: session.inspectionStatus,
    offerEnabled: session.status === 'negotiating' && session.offerEnabled,
    acceptedPrice: revealed ? session.acceptedPrice ?? null : null,
    seller: revealed ? { name: session.sellerName, location: session.locationName, visualKey: session.sellerVisualKey ?? null } : null,
    claim: revealed ? {
      brand: session.claim.brand, model: session.claim.model, year: session.claim.year,
      mileage: session.claim.mileage, fuel: session.claim.fuel,
      transmission: session.claim.transmission, askingPrice: session.claim.askingPrice,
    } : null, speech: revealed ? session.speech ?? null : null,
    model3d: revealed ? session.model3d ?? null : null, preferences: session.preferences ?? null,
    ...(revealed && session.conversation ? { conversation: { ...session.conversation,
      choices: session.status === 'negotiating' ? session.conversation.choices : [] } } : {}),
    ...(revealed && session.marketEstimate ? { marketEstimate: session.marketEstimate } : {}),
    ...(session.pool === 'special' ? { special: { name: session.campaignName ?? 'Özel fırsat', disclaimer: 'Özel fırsat temiz araç veya kâr garantisi değildir.' } } : {}),
  };
}

// Call inside the same transaction that creates the fixed session/secret records.
// No player input may supply the prepared session or its hidden truth.
export async function attachBrokerageSession(ctx: MutationCtx, sessionId: Id<'brokerageSessions'>, now: number) {
  integer(now, 0);
  const session = await ctx.db.get(sessionId);
  if (!session || session.status !== 'searching' || session.revision !== 0) throw new Error('BROKERAGE_INVALID_SESSION');
  const player = await ctx.db.get(session.playerId);
  if (!player || !playerCanTrade(player, now)) throw new Error('BROKERAGE_PLAYER_UNAVAILABLE');
  const settingsVersion = await ctx.db.get(session.settingsVersionId);
  const contentVersion = await ctx.db.get(session.contentVersionId);
  if (settingsVersion?.status !== 'published' || contentVersion?.status !== 'published'
    || settingsVersion.publishedAt === undefined || contentVersion.publishedAt === undefined) throw new Error('BROKERAGE_UNPUBLISHED_VERSION');
  validateBrokerageSettings(session.settingsSnapshot);
  integer(session.searchConnectionsLevel, 1, 10);
  for (const value of [session.createdAt, session.updatedAt, session.searchReadyAt, session.opportunityExpiresAt]) integer(value, 0);
  const searchDuration = session.searchReadyAt - session.createdAt;
  if (session.createdAt > now || session.updatedAt > now || session.updatedAt < session.createdAt
    || searchDuration < brokerageSearchDuration(session.settingsSnapshot.searchMinMs, session.searchConnectionsLevel, session.pool, session.settingsSnapshot)
    || searchDuration > brokerageSearchDuration(session.settingsSnapshot.searchMaxMs, session.searchConnectionsLevel, session.pool, session.settingsSnapshot)
    || session.opportunityExpiresAt !== session.searchReadyAt + session.settingsSnapshot.opportunityMs
    || now >= session.opportunityExpiresAt || session.turn !== 0 || session.offerEnabled
    || session.conversationSkills || session.conversationStartedAt !== undefined
    || session.conversationExpiresAt !== undefined || session.acceptedPrice !== undefined
    || session.foundAt !== undefined || session.closedAt !== undefined || session.inspectionStatus !== 'idle') throw new Error('BROKERAGE_INVALID_SESSION');
  if (settingsFingerprint(session.settingsSnapshot) !== settingsFingerprint(settingsVersion.settings)
    || session.sellerName !== contentVersion.npcName || session.locationName !== contentVersion.locationName) throw new Error('BROKERAGE_SNAPSHOT_MISMATCH');
  const secret = await ctx.db.query('brokerageSessionSecrets').withIndex('by_sessionId', q => q.eq('sessionId', sessionId)).unique();
  if (!secret || secret.playerId !== session.playerId) throw new Error('BROKERAGE_MISSING_TRUTH');
  validateBrokerageTruth(secret, session);
  const state = await ctx.db.query('brokeragePlayers').withIndex('by_playerId', q => q.eq('playerId', session.playerId)).unique();
  if (state?.activeSessionId === sessionId) return;
  if (state && state.cooldownUntil > now) throw new Error('BROKERAGE_COOLDOWN');
  if (state?.activeSessionId) throw new Error('BROKERAGE_ACTIVE_SESSION');
  if (session.searchConnectionsLevel !== (state?.skills.connections ?? 1)) throw new Error('BROKERAGE_SKILL_SNAPSHOT_MISMATCH');
  // Also detect orphaned sessions rather than silently allowing a second one.
  for (const status of ['searching', 'found', 'negotiating', 'agreed'] as const) {
    const active = await ctx.db.query('brokerageSessions').withIndex('by_playerId_and_status', q => q.eq('playerId', session.playerId).eq('status', status)).take(2);
    if (active.some(row => row._id !== sessionId)) throw new Error('BROKERAGE_ACTIVE_SESSION');
  }
  if (state) await ctx.db.patch(state._id, { activeSessionId: sessionId, revision: state.revision + 1, updatedAt: now });
  else await ctx.db.insert('brokeragePlayers', { playerId: session.playerId, skills: { ...INITIAL_BROKERAGE_SKILLS }, revision: 0, activeSessionId: sessionId, cooldownUntil: 0, updatedAt: now });
}

// Server-only transactional infrastructure. Business commands in later steps must
// perform their own permission checks before calling this (especially admin_cancelled).
export async function commitBrokerageTransition(ctx: MutationCtx, args: {
  sessionId: Id<'brokerageSessions'>; expectedRevision: number; requestId: string;
  command: BrokerageCommand; now: number;
}) {
  // Internal callers may namespace a public 128-character request identifier.
  if (!/^[A-Za-z0-9_-]{8,160}$/.test(args.requestId)) throw new Error('BROKERAGE_INVALID_REQUEST_ID');
  const session = await ctx.db.get(args.sessionId);
  if (!session) throw new Error('BROKERAGE_SESSION_UNAVAILABLE');
  // Fixed property order avoids accepting a reused key with another payload.
  const skills = args.command.kind === 'begin' ? args.command.skills : null;
  const fingerprint = JSON.stringify([args.expectedRevision, args.command.kind,
    skills ? [skills.bargaining, skills.persuasion, skills.peopleReading, skills.vehicleKnowledge, skills.marketKnowledge, skills.connections] : null]);
  const receipt = await ctx.db.query('brokerageSessionEvents').withIndex('by_sessionId_and_requestId', q => q.eq('sessionId', args.sessionId).eq('requestId', args.requestId)).unique();
  if (receipt) {
    if (receipt.payloadFingerprint !== fingerprint) throw new Error('BROKERAGE_REQUEST_CONFLICT');
    return { revision: receipt.toRevision, status: receipt.resultingStatus, replayed: true };
  }
  assertBrokerageRevision(session, args.expectedRevision);
  if (isBrokerageTerminal(session.status)) throw new Error('BROKERAGE_TERMINAL');
  const state = await ctx.db.query('brokeragePlayers').withIndex('by_playerId', q => q.eq('playerId', session.playerId)).unique();
  if (!state || state.activeSessionId !== session._id) throw new Error('BROKERAGE_ACTIVE_POINTER_MISMATCH');
  if (args.command.kind === 'begin' || args.command.kind === 'cancel') {
    const player = await ctx.db.get(session.playerId);
    if (!player || !playerCanTrade(player, args.now)) throw new Error('BROKERAGE_PLAYER_UNAVAILABLE');
  }
  if (skills && Object.keys(INITIAL_BROKERAGE_SKILLS).some(key => skills[key as keyof BrokerageSkills] !== state.skills[key as keyof BrokerageSkills])) throw new Error('BROKERAGE_SKILL_SNAPSHOT_MISMATCH');
  const patch = nextBrokerageState(session, args.command, args.now);
  if (patch.status === 'found') await consumeCampaignEncounter(ctx, session, args.now);
  await ctx.db.patch(session._id, patch);
  if (patch.status === 'found') await enqueueBrokerageFound(ctx, session._id, session.playerId, args.now);
  if (isBrokerageTerminal(patch.status)) {
    const cooldownUntil = patch.status === 'technical_error' || patch.status === 'admin_cancelled'
      ? state.cooldownUntil : args.now + session.settingsSnapshot.cooldownMs;
    integer(cooldownUntil, 0);
    await ctx.db.patch(state._id, {
      activeSessionId: undefined, lastSessionId: session._id, revision: state.revision + 1, updatedAt: args.now,
      cooldownUntil,
    });
  }
  await ctx.db.insert('brokerageSessionEvents', {
    sessionId: session._id, playerId: session.playerId, requestId: args.requestId,
    action: args.command.kind, payloadFingerprint: fingerprint,
    fromRevision: session.revision, toRevision: patch.revision, resultingStatus: patch.status, createdAt: args.now,
  });
  return { revision: patch.revision, status: patch.status, replayed: false };
}

function settingsFingerprint(settings: BrokerageSettings) {
  return JSON.stringify([settings.searchMinMs, settings.searchMaxMs, settings.cooldownMs,
    settings.opportunityMs, settings.conversationMs, settings.maxTurns,
    settings.connectionsReductionPerLevel, settings.skillUpgradeCosts,
    settings.dailyBuyLimit ?? 3, settings.dailySellLimit ?? 3, settings.saleEnabled ?? false,
    settings.saleTravelMinMs ?? settings.searchMinMs, settings.saleTravelMaxMs ?? settings.searchMaxMs,
    settings.saleStockMinHours ?? 6, settings.saleStockMaxHours ?? 24,
    settings.saleStockEnabled ?? true, settings.saleStockDailyLimit ?? 20,
    settings.saleBuyerBudgetPercents ?? null, settings.saleBuyerWeights ?? null]);
}

export function validateBrokerageTruth(secret: Infer<typeof brokerageTruth> & { fixedAt: number }, session: Pick<Session, 'claim' | 'createdAt'>) {
  for (const value of [secret.floorPrice, secret.referenceValue, session.claim.askingPrice]) integer(value, 1);
  for (const value of [secret.trueMileage, secret.repairCost, secret.fixedAt, session.claim.mileage]) integer(value, 0);
  for (const value of [secret.honesty, secret.patience, secret.enginePercent, secret.transmissionPercent, secret.bodyPercent]) integer(value, 0, 100);
  const damageOrder = ['none', 'light', 'medium', 'heavy', 'total_loss'];
  if (secret.floorPrice > session.claim.askingPrice || secret.fixedAt > session.createdAt
    || damageOrder.indexOf(secret.currentDamageClass) > damageOrder.indexOf(secret.worstHistoricalDamageClass)
    || (secret.currentDamageClass === 'none') !== (secret.damagedParts.length === 0)
    || (secret.currentDamageClass === 'none' ? secret.repairCost !== 0 : secret.repairCost <= 0)
    || secret.hasTotalLossHistory !== (secret.worstHistoricalDamageClass === 'total_loss')) throw new Error('BROKERAGE_INVALID_TRUTH');
  for (const parts of [secret.paintedParts, secret.replacedParts, secret.damagedParts]) {
    if (parts.length > 64 || parts.some(part => part.length < 1 || part.length > 80)) throw new Error('BROKERAGE_INVALID_TRUTH');
  }
  if (secret.recordedHistory && (damageOrder.indexOf(secret.recordedHistory.worstDamageClass) > damageOrder.indexOf(secret.worstHistoricalDamageClass)
    || secret.recordedHistory.hasTotalLossHistory !== (secret.recordedHistory.worstDamageClass === 'total_loss'))) throw new Error('BROKERAGE_INVALID_RECORDED_HISTORY');
  if (secret.visibleDamagedParts && (secret.visibleDamagedParts.length > 64 || new Set(secret.visibleDamagedParts).size !== secret.visibleDamagedParts.length
    || secret.visibleDamagedParts.some(part => !secret.damagedParts.includes(part)))) throw new Error('BROKERAGE_INVALID_VISIBLE_DAMAGE');
  if ((secret.drivability === 'drivable' && (secret.structuralCondition === 'damaged' || secret.airbagCondition === 'faulty' || secret.currentDamageClass === 'total_loss'))
    || (secret.drivability === 'scrap' && secret.currentDamageClass !== 'total_loss')) throw new Error('BROKERAGE_INVALID_DRIVABILITY');
}

// Step 4 admin writes must use this before editing/deleting a version. Published
// and archived content is immutable, including versions with no current sessions.
export async function assertBrokerageVersionEditable(ctx: MutationCtx, versionId: Id<'brokerageSettingsVersions'> | Id<'brokerageContentVersions'>) {
  const version = await ctx.db.get(versionId);
  if (!version || version.status !== 'draft') throw new Error('BROKERAGE_VERSION_IMMUTABLE');
  const references = 'settings' in version
    ? await ctx.db.query('brokerageSessions').withIndex('by_settingsVersionId', q => q.eq('settingsVersionId', versionId as Id<'brokerageSettingsVersions'>)).take(1)
    : await ctx.db.query('brokerageSessions').withIndex('by_contentVersionId', q => q.eq('contentVersionId', versionId as Id<'brokerageContentVersions'>)).take(1);
  if (references.length) throw new Error('BROKERAGE_VERSION_IN_USE');
}
