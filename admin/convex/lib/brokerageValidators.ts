import { v } from 'convex/values';

export const brokerageSkills = v.object({
  bargaining: v.number(), persuasion: v.number(), peopleReading: v.number(),
  vehicleKnowledge: v.number(), marketKnowledge: v.number(), connections: v.number(),
});
export const brokerageVisualKey = v.union(v.literal('emre'), v.literal('kemal'), v.literal('murat'), v.literal('selim'), v.literal('hasan'), v.literal('orhan'));
export const brokerageInspectionKind = v.union(v.literal('visual'), v.literal('records'), v.literal('comprehensive'));
const saleBuyerResponseLines = v.object({ repeated: v.string(), angry: v.string(),
  clear: v.string(), vague: v.string(), uncertain: v.string() });
const saleTopicQuestionPair = v.array(v.string());

export const brokerageStatus = v.union(
  v.literal('searching'), v.literal('found'), v.literal('negotiating'),
  v.literal('agreed'), v.literal('purchased'), v.literal('cancelled'),
  v.literal('seller_left'), v.literal('expired'), v.literal('technical_error'),
  v.literal('admin_cancelled'),
);

export const brokerageSettings = v.object({
  searchMinMs: v.number(), searchMaxMs: v.number(), cooldownMs: v.number(),
  opportunityMs: v.number(), conversationMs: v.number(), maxTurns: v.number(),
  connectionsReductionPerLevel: v.number(), skillUpgradeCosts: v.array(v.number()),
  // Optional for published versions created before NPC vehicle sales existed.
  dailyBuyLimit: v.optional(v.number()), dailySellLimit: v.optional(v.number()),
  saleEnabled: v.optional(v.boolean()),
  saleTravelMinMs: v.optional(v.number()), saleTravelMaxMs: v.optional(v.number()),
  saleStockMinHours: v.optional(v.number()), saleStockMaxHours: v.optional(v.number()),
  saleStockEnabled: v.optional(v.boolean()), saleStockDailyLimit: v.optional(v.number()),
  saleStockMaxDamageClass: v.optional(v.union(v.literal('none'), v.literal('light'), v.literal('medium'))),
  saleStockListingPercent: v.optional(v.number()),
  saleBuyerBudgetPercents: v.optional(v.object({ emre: v.number(), kemal: v.number(),
    murat: v.number(), selim: v.number(), hasan: v.number(), orhan: v.number() })),
  saleBuyerWeights: v.optional(v.object({ emre: v.number(), kemal: v.number(),
    murat: v.number(), selim: v.number(), hasan: v.number(), orhan: v.number() })),
  saleInspectionPremiumPercent: v.optional(v.number()),
  saleInspectionLowTrustThreshold: v.optional(v.number()),
  saleInspectionMethods: v.optional(v.object({ emre: brokerageInspectionKind,
    kemal: brokerageInspectionKind, murat: brokerageInspectionKind,
    selim: brokerageInspectionKind, hasan: brokerageInspectionKind, orhan: brokerageInspectionKind })),
  saleInspectionAppealTrust: v.optional(v.object({ emre: v.number(), kemal: v.number(),
    murat: v.number(), selim: v.number(), hasan: v.number(), orhan: v.number() })),
  saleBuyerOpeningLines: v.optional(v.object({ emre: v.string(), kemal: v.string(),
    murat: v.string(), selim: v.string(), hasan: v.string(), orhan: v.string() })),
  saleBuyerResponseLines: v.optional(v.object({ emre: saleBuyerResponseLines,
    kemal: saleBuyerResponseLines, murat: saleBuyerResponseLines,
    selim: saleBuyerResponseLines, hasan: saleBuyerResponseLines,
    orhan: saleBuyerResponseLines })),
  saleTopicQuestions: v.optional(v.object({ opening: saleTopicQuestionPair,
    mileage: saleTopicQuestionPair, body: saleTopicQuestionPair,
    damage: saleTopicQuestionPair, mechanical: saleTopicQuestionPair,
    evidence: saleTopicQuestionPair })),
  saleSpecialResponseLines: v.optional(v.object({ buyerLeaves: v.string(),
    misleading: v.string(), newEvidence: v.string() })),
});

export const brokerageVersionStatus = v.union(v.literal('draft'), v.literal('published'), v.literal('archived'));
export const brokerageDamageClass = v.union(v.literal('none'), v.literal('light'), v.literal('medium'), v.literal('heavy'), v.literal('total_loss'));
export const permanentVehicleHistory = v.object({ worstDamageClass: brokerageDamageClass, hasTotalLossHistory: v.boolean() });
export const brokerageVehicleType = v.union(v.literal('car'), v.literal('suv'));
export const brokerageConditionPreference = v.union(v.literal('normal'), v.literal('needs_work'));
export const brokeragePreferences = v.object({
  budgetMin: v.number(), budgetMax: v.number(),
  vehicleType: v.union(v.literal('any'), brokerageVehicleType),
  condition: v.union(v.literal('mixed'), brokerageConditionPreference),
});
export const brokerageTruth = v.object({
  floorPrice: v.number(), referenceValue: v.number(), honesty: v.number(), patience: v.number(),
  trueMileage: v.number(), currentDamageClass: brokerageDamageClass,
  worstHistoricalDamageClass: brokerageDamageClass, hasTotalLossHistory: v.boolean(),
  structuralCondition: v.union(v.literal('intact'), v.literal('repaired'), v.literal('damaged')),
  airbagCondition: v.union(v.literal('intact'), v.literal('replaced'), v.literal('faulty')),
  enginePercent: v.number(), transmissionPercent: v.number(), bodyPercent: v.number(),
  paintedParts: v.array(v.string()), replacedParts: v.array(v.string()), damagedParts: v.array(v.string()), repairCost: v.number(),
  recordedHistory: v.optional(v.object({ worstDamageClass: brokerageDamageClass, hasTotalLossHistory: v.boolean() })),
  visibleDamagedParts: v.optional(v.array(v.string())),
  drivability: v.optional(v.union(v.literal('drivable'), v.literal('requires_repair'), v.literal('scrap'))),
});

export const brokerageInspectionReport = v.object({
  scope: brokerageInspectionKind, source: v.string(), disclaimer: v.string(),
  currentDamageClass: v.union(brokerageDamageClass, v.null()),
  worstHistoricalDamageClass: v.union(brokerageDamageClass, v.null()), hasTotalLossHistory: v.union(v.boolean(), v.null()),
  structuralCondition: v.union(v.literal('intact'), v.literal('repaired'), v.literal('damaged'), v.null()),
  airbagCondition: v.union(v.literal('intact'), v.literal('replaced'), v.literal('faulty'), v.null()),
  trueMileage: v.union(v.number(), v.null()), enginePercent: v.union(v.number(), v.null()),
  transmissionPercent: v.union(v.number(), v.null()), bodyPercent: v.union(v.number(), v.null()),
  paintedParts: v.union(v.array(v.string()), v.null()), replacedParts: v.union(v.array(v.string()), v.null()),
  damagedParts: v.union(v.array(v.string()), v.null()), repairCost: v.union(v.number(), v.null()),
  drivability: v.union(v.literal('drivable'), v.literal('requires_repair'), v.literal('scrap'), v.null()),
});

// This is the seller's claim, never the hidden vehicle condition or valuation.
export const brokerageClaim = v.object({
  brand: v.string(), model: v.string(), year: v.number(), mileage: v.number(),
  fuel: v.string(), transmission: v.string(), askingPrice: v.number(),
});

export const brokerageConversationView = v.object({
  choices: v.array(v.object({ id: v.string(), text: v.string(), enabled: v.boolean(), reason: v.union(v.string(), v.null()) })),
  expression: v.union(v.literal('neutral'), v.literal('pleased'), v.literal('skeptical'), v.literal('angry'), v.literal('deal-ready')),
  hint: v.string(), counterPrice: v.union(v.number(), v.null()),
});
export const brokerageMarketEstimate = v.object({ lower: v.number(), upper: v.number(), uncertaintyPercent: v.number(), disclaimer: v.string() });

export const brokerageSessionView = v.object({
  sessionId: v.id('brokerageSessions'), status: brokerageStatus, revision: v.number(),
  searchStartedAt: v.optional(v.number()),
  searchReadyAt: v.number(), opportunityExpiresAt: v.number(),
  conversationExpiresAt: v.union(v.number(), v.null()),
  turn: v.number(), maxTurns: v.number(), offerEnabled: v.boolean(),
  inspectionStatus: v.union(v.literal('idle'), v.literal('pending')),
  acceptedPrice: v.union(v.number(), v.null()),
  seller: v.union(v.null(), v.object({ name: v.string(), location: v.string(), visualKey: v.union(brokerageVisualKey, v.null()) })),
  claim: v.union(v.null(), brokerageClaim),
  speech: v.union(v.null(), v.string()),
  model3d: v.union(v.null(), v.string()), preferences: v.union(v.null(), brokeragePreferences),
  conversation: v.optional(brokerageConversationView),
  marketEstimate: v.optional(brokerageMarketEstimate),
  special: v.optional(v.object({ name: v.string(), disclaimer: v.string() })),
});

export const brokerageCurrentView = v.object({
  specialWindow: v.optional(v.object({ name: v.string(), startsAt: v.number(), endsAt: v.number(), disclaimer: v.string() })),
  enabled: v.boolean(), pauseNewSearches: v.boolean(), cooldownUntil: v.number(), skills: brokerageSkills,
  activeSession: v.union(v.null(), brokerageSessionView), lastSession: v.union(v.null(), brokerageSessionView),
  availablePreferences: v.object({ vehicleTypes: v.array(brokerageVehicleType), conditions: v.array(brokerageConditionPreference) }),
});
export const brokerageStartResult = v.union(
  v.object({ ok: v.literal(true), session: brokerageSessionView, serverNow: v.number(), replayed: v.boolean() }),
  v.object({ ok: v.literal(false), reason: v.union(v.literal('disabled'), v.literal('maintenance'), v.literal('no_pool'),
    v.literal('cooldown'), v.literal('daily_limit'), v.literal('invalid_preferences'), v.literal('rate_limited'), v.literal('request_conflict'), v.literal('configuration_error')),
    retryAt: v.union(v.number(), v.null()), serverNow: v.number() }),
);
