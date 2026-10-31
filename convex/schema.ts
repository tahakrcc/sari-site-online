import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';
import { quizQuestion, quizAnswer } from './lib/carQuizValidators';
import { tkOfferVehicle } from './lib/tkOfferSchema';
import { authTables } from '@convex-dev/auth/server';
import { brokerageClaim, brokerageConversationView, brokerageConditionPreference, brokerageInspectionKind, brokerageInspectionReport, brokerageMarketEstimate, brokeragePreferences, brokerageSettings, brokerageSkills, brokerageStatus, brokerageTruth, brokerageVehicleType, brokerageVersionStatus } from './lib/brokerageValidators';
import { brokerageContent, brokerageSkillKey } from './lib/brokerageContent';
import { permanentVehicleHistory, brokerageDamageClass, brokerageVisualKey } from './lib/brokerageValidators';
import { brokeragePricingProfile } from './lib/brokeragePricing';
import { brokerageSaleClaim } from './lib/brokerageSaleClaims';

// Paylaşılan alt-şemalar --------------------------------------------------
const ownershipRecord = v.object({
  id: v.string(),
  ownerType: v.union(v.literal('player'), v.literal('system')),
  ownerId: v.string(),
  ownerName: v.string(),
  acquiredAt: v.number(),
  acquiredPrice: v.number(),
  releasedAt: v.optional(v.number()),
});

const specification = v.object({
  group: v.string(),
  label: v.string(),
  value: v.string(),
});

const offerEvent = v.object({
  id: v.string(),
  type: v.union(
    v.literal('offer'),
    v.literal('counter'),
    v.literal('buyer_counter'),
    v.literal('counter_withdrawn'),
    v.literal('accepted'),
    v.literal('rejected'),
    v.literal('funds_required'),
    v.literal('buyer_ready'),
    v.literal('cancelled'),
    v.literal('expired'),
  ),
  actorName: v.string(),
  amount: v.optional(v.number()),
  createdAt: v.number(),
});

const achievement = v.object({
  id: v.string(),
  title: v.string(),
  description: v.string(),
  unlockedAt: v.optional(v.string()),
});

const bpChestEntry = v.object({
  catalogId: v.id('vehicleCatalog'), weight: v.number(),
  template: v.object({ minYear: v.number(), maxYear: v.number(),
    minMileage: v.number(), maxMileage: v.number(),
    minCondition: v.number(), maxCondition: v.number() }),
  snapshot: v.object({
    brand: v.string(), model: v.string(), category: v.string(), bodyType: v.string(),
    defaultFuel: v.string(), defaultTransmission: v.string(), model3d: v.string(),
    photoStorageId: v.id('_storage'), baseMarketValue: v.number(),
    yearsData: v.optional(v.array(v.object({ year: v.number(), marketValue: v.number() }))),
  }),
});

export default defineSchema({
  // Convex Auth tabloları (users, authAccounts, authSessions, ...)
  ...authTables,

  // Simsarlık foundation only: no search/purchase writers are exposed yet.
  brokerageSettingsVersions: defineTable({
    version: v.number(), status: brokerageVersionStatus, settings: brokerageSettings,
    revision: v.optional(v.number()), updatedAt: v.optional(v.number()), updatedBy: v.optional(v.id('players')),
    createdAt: v.number(), createdBy: v.id('players'), publishedAt: v.optional(v.number()),
  }).index('by_version', ['version']).index('by_status_and_version', ['status', 'version']).index('by_createdAt', ['createdAt']),

  brokerageContentVersions: defineTable({
    key: v.string(), version: v.number(), status: brokerageVersionStatus,
    npcName: v.string(), locationName: v.string(),
    sceneStorageId: v.optional(v.id('_storage')),
    content: v.optional(brokerageContent),
    revision: v.optional(v.number()), updatedAt: v.optional(v.number()), updatedBy: v.optional(v.id('players')),
    createdAt: v.number(), createdBy: v.id('players'), publishedAt: v.optional(v.number()),
  }).index('by_key_and_version', ['key', 'version'])
    .index('by_status_and_key', ['status', 'key']).index('by_createdAt', ['createdAt']),

  brokerageVersionAudits: defineTable({
    versionId: v.union(v.id('brokerageSettingsVersions'), v.id('brokerageContentVersions')),
    actorId: v.id('players'), action: v.union(v.literal('create'), v.literal('clone'), v.literal('update'), v.literal('publish')),
    fromRevision: v.optional(v.number()), toRevision: v.number(), createdAt: v.number(),
    previousStatus: v.optional(brokerageVersionStatus), nextStatus: brokerageVersionStatus,
    sourceVersionId: v.optional(v.union(v.id('brokerageSettingsVersions'), v.id('brokerageContentVersions'))),
    settingsBefore: v.optional(brokerageSettings), settingsAfter: v.optional(brokerageSettings),
    contentBefore: v.optional(brokerageContent), contentAfter: v.optional(brokerageContent),
  }).index('by_versionId_and_createdAt', ['versionId', 'createdAt']),

  brokeragePlayers: defineTable({
    playerId: v.id('players'), skills: brokerageSkills, revision: v.number(),
    activeSessionId: v.optional(v.id('brokerageSessions')),
    activeSaleSessionId: v.optional(v.id('brokerageSaleSessions')),
    lastSessionId: v.optional(v.id('brokerageSessions')),
    cooldownUntil: v.number(), updatedAt: v.number(),
  }).index('by_playerId', ['playerId']),

  // Sale sessions are separate from legacy purchase sessions so released clients
  // never receive a new shape through the existing purchase-only endpoint.
  brokerageSaleSessions: defineTable({
    playerId: v.id('players'), vehicleGameId: v.string(),
    status: v.union(v.literal('traveling'), v.literal('ready'), v.literal('negotiating'),
      v.literal('agreed'), v.literal('sold'), v.literal('cancelled'), v.literal('buyer_left'),
      v.literal('expired'), v.literal('technical_error')),
    revision: v.number(), requestId: v.string(), settingsVersionId: v.id('brokerageSettingsVersions'),
    npcName: v.string(), npcVisualKey: brokerageVisualKey, locationName: v.string(),
    vehicleSnapshot: v.object({ brand: v.string(), model: v.string(), trim: v.string(),
      year: v.number(), mileage: v.number(), marketValue: v.number(), acquisitionPrice: v.union(v.number(), v.null()),
      damageClass: v.union(brokerageDamageClass, v.null()),
      paintedParts: v.array(v.string()), replacedParts: v.array(v.string()), damagedParts: v.array(v.string()),
      structuralCondition: v.union(v.literal('intact'), v.literal('repaired'), v.literal('damaged'), v.null()),
      airbagStatus: v.union(v.string(), v.null()), enginePercent: v.union(v.number(), v.null()),
      transmissionPercent: v.union(v.number(), v.null()), drivability: v.union(v.literal('drivable'),
        v.literal('requires_repair'), v.literal('scrap'), v.null()),
      conditionKnown: v.optional(v.boolean()) }),
    askingPrice: v.number(), acceptedPrice: v.optional(v.number()),
    closeRequestId: v.optional(v.string()),
    createdAt: v.number(), updatedAt: v.number(), travelReadyAt: v.number(),
    conversationExpiresAt: v.number(), closedAt: v.optional(v.number()),
    reservedDailyRight: v.boolean(),
  }).index('by_playerId_and_createdAt', ['playerId', 'createdAt'])
    .index('by_vehicleGameId', ['vehicleGameId'])
    .index('by_playerId_and_requestId', ['playerId', 'requestId'])
    .index('by_createdAt', ['createdAt']),

  brokerageSaleDeclarations: defineTable({
    playerId: v.id('players'), sessionId: v.id('brokerageSaleSessions'),
    requestId: v.string(), claimRevision: v.number(), claim: brokerageSaleClaim,
    assessmentOverall: v.union(v.literal('truthful'), v.literal('incomplete'),
      v.literal('misleading'), v.literal('unverifiable')),
    misleadingFields: v.array(v.string()), incompleteFields: v.array(v.string()),
    unverifiableFields: v.array(v.string()), createdAt: v.number(),
  }).index('by_sessionId_and_claimRevision', ['sessionId', 'claimRevision'])
    .index('by_sessionId_and_requestId', ['sessionId', 'requestId']),

  brokerageSaleTurns: defineTable({
    playerId: v.id('players'), sessionId: v.id('brokerageSaleSessions'),
    requestId: v.string(), turn: v.number(), sessionRevision: v.number(),
    topic: v.union(v.literal('opening'), v.literal('mileage'), v.literal('body'),
      v.literal('damage'), v.literal('mechanical'), v.literal('evidence')),
    reply: v.union(v.literal('honest'), v.literal('selective'), v.literal('deny'), v.literal('show_record')),
    claimRevision: v.number(), playerText: v.string(), buyerText: v.string(),
    expression: v.union(v.literal('neutral'), v.literal('pleased'), v.literal('skeptical'),
      v.literal('angry'), v.literal('deal-ready')),
    trust: v.number(), patience: v.number(), buyerLeaves: v.boolean(), createdAt: v.number(),
  }).index('by_sessionId_and_turn', ['sessionId', 'turn'])
    .index('by_sessionId_and_requestId', ['sessionId', 'requestId']),

  brokerageSaleOffers: defineTable({
    playerId: v.id('players'), sessionId: v.id('brokerageSaleSessions'), requestId: v.string(),
    round: v.number(), action: v.union(v.literal('open'), v.literal('counter'), v.literal('accept')),
    sellerPrice: v.optional(v.number()), buyerPrice: v.number(), ceiling: v.number(),
    patience: v.number(), outcome: v.union(v.literal('open'), v.literal('countered'),
      v.literal('agreed'), v.literal('buyer_left')), buyerText: v.string(), createdAt: v.number(),
  }).index('by_sessionId_and_round', ['sessionId', 'round'])
    .index('by_sessionId_and_requestId', ['sessionId', 'requestId']),

  brokerageSaleInspections: defineTable({
    playerId: v.id('players'), sessionId: v.id('brokerageSaleSessions'),
    kind: v.union(v.literal('visual'), v.literal('records'), v.literal('comprehensive')),
    status: v.union(v.literal('requested'), v.literal('completed'), v.literal('waived'), v.literal('declined')),
    requestedAt: v.number(), decisionRequestId: v.optional(v.string()),
    decisionChoice: v.optional(v.union(v.literal('accept'), v.literal('decline'), v.literal('persuade'))),
    appealTried: v.boolean(), decidedAt: v.optional(v.number()),
    observed: v.array(v.string()), contradictions: v.array(v.string()), unresolved: v.array(v.string()),
    fee: v.number(),
  }).index('by_sessionId', ['sessionId']),

  brokerageSaleSelfReports: defineTable({
    playerId: v.id('players'), sessionId: v.id('brokerageSaleSessions'),
    requestId: v.string(), payloadFingerprint: v.string(),
    claimRevision: v.number(), fee: v.number(),
    observed: v.array(v.string()), contradictions: v.array(v.string()),
    unresolved: v.array(v.string()), createdAt: v.number(),
  }).index('by_sessionId', ['sessionId']),

  brokerageSaleLocks: defineTable({
    vehicleGameId: v.string(), sessionId: v.id('brokerageSaleSessions'),
    active: v.boolean(), expiresAt: v.number(), updatedAt: v.number(),
  }).index('by_vehicleGameId', ['vehicleGameId']),

  brokerageDailyUsage: defineTable({
    playerId: v.id('players'), day: v.string(), buyCompleted: v.number(), sellCompleted: v.number(),
    updatedAt: v.number(),
  }).index('by_playerId_and_day', ['playerId', 'day']),

  brokerageSaleReceipts: defineTable({
    playerId: v.id('players'), sessionId: v.id('brokerageSaleSessions'),
    requestId: v.string(), payloadFingerprint: v.string(), vehicleGameId: v.string(),
    transactionId: v.id('transactions'), price: v.number(), fee: v.number(), proceeds: v.number(),
    day: v.string(), createdAt: v.number(),
  }).index('by_sessionId', ['sessionId'])
    .index('by_playerId_and_requestId', ['playerId', 'requestId']),

  brokerageSystemStock: defineTable({
    vehicleGameId: v.string(), saleSessionId: v.id('brokerageSaleSessions'),
    saleReceiptId: v.id('brokerageSaleReceipts'),
    status: v.union(v.literal('pending'), v.literal('blocked'), v.literal('listed'), v.literal('scrapped')),
    eligibleAt: v.number(), createdAt: v.number(), updatedAt: v.number(),
    listingGameId: v.optional(v.string()), listedDay: v.optional(v.string()),
  }).index('by_vehicleGameId', ['vehicleGameId'])
    .index('by_status_and_eligibleAt', ['status', 'eligibleAt'])
    .index('by_listedDay', ['listedDay']),

  brokerageSkillUpgrades: defineTable({
    playerId: v.id('players'), requestId: v.string(), payloadFingerprint: v.string(), skill: brokerageSkillKey,
    fromLevel: v.number(), toLevel: v.number(), cost: v.number(), settingsVersionId: v.id('brokerageSettingsVersions'),
    fromRevision: v.number(), toRevision: v.number(), balanceAfter: v.number(), createdAt: v.number(),
  }).index('by_playerId_and_requestId', ['playerId', 'requestId']).index('by_playerId_and_createdAt', ['playerId', 'createdAt']),

  brokerageNotificationOutbox: defineTable({ sessionId: v.id('brokerageSessions'), playerId: v.id('players'),
    status: v.union(v.literal('pending'), v.literal('sent'), v.literal('skipped')), createdAt: v.number(), deliveredAt: v.optional(v.number()),
  }).index('by_sessionId', ['sessionId']),

  brokerageCampaigns: defineTable({
    name: v.string(), status: v.union(v.literal('draft'), v.literal('published'), v.literal('disabled')),
    revision: v.number(), startsAt: v.number(), endsAt: v.number(), priority: v.number(),
    candidateIds: v.array(v.id('brokerageCandidates')), createdBy: v.id('players'), createdAt: v.number(), updatedAt: v.number(),
    startedCount: v.number(), foundCount: v.number(), purchasedCount: v.number(),
    clockTickAt: v.optional(v.number()),
  }).index('by_status', ['status']).index('by_createdAt', ['createdAt']),
  brokerageCampaignControl: defineTable({ key: v.literal('current'), campaignIds: v.array(v.id('brokerageCampaigns')) }).index('by_key', ['key']),
  brokerageCampaignAudits: defineTable({ campaignId: v.id('brokerageCampaigns'), actorId: v.id('players'),
    action: v.string(), before: v.optional(v.string()), after: v.string(), createdAt: v.number(),
  }).index('by_campaignId_and_createdAt', ['campaignId', 'createdAt']),
  brokerageCampaignClaims: defineTable({ campaignId: v.id('brokerageCampaigns'), playerId: v.id('players'),
    sessionId: v.id('brokerageSessions'), consumedAt: v.number(),
  }).index('by_campaignId_and_playerId', ['campaignId', 'playerId']).index('by_campaignId_and_consumedAt', ['campaignId', 'consumedAt']),

  brokeragePurchases: defineTable({
    playerId: v.id('players'), sessionId: v.id('brokerageSessions'), requestId: v.string(), payloadFingerprint: v.string(),
    vehicleGameId: v.string(), transactionId: v.id('transactions'), price: v.number(), inspectionFees: v.number(),
    repairCosts: v.number(), createdAt: v.number(), saleTransactionId: v.optional(v.id('transactions')),
    saleFees: v.optional(v.number()), proceeds: v.optional(v.number()), netProfit: v.optional(v.number()),
  }).index('by_sessionId', ['sessionId']).index('by_playerId_and_requestId', ['playerId', 'requestId'])
    .index('by_vehicleGameId', ['vehicleGameId']).index('by_playerId_and_createdAt', ['playerId', 'createdAt']),

  brokerageSessions: defineTable({
    playerId: v.id('players'), status: brokerageStatus, revision: v.number(),
    settingsVersionId: v.id('brokerageSettingsVersions'),
    contentVersionId: v.id('brokerageContentVersions'),
    settingsSnapshot: brokerageSettings,
    preferences: v.optional(brokeragePreferences), candidateId: v.optional(v.id('brokerageCandidates')),
    catalogId: v.optional(v.id('vehicleCatalog')), model3d: v.optional(v.string()),
    vehicleMetadata: v.optional(v.object({ category: v.string(), bodyType: v.string() })),
    pool: v.union(v.literal('normal'), v.literal('special')),
    campaignId: v.optional(v.id('brokerageCampaigns')), campaignName: v.optional(v.string()),
    searchConnectionsLevel: v.number(),
    conversationSkills: v.optional(brokerageSkills),
    createdAt: v.number(), updatedAt: v.number(), searchReadyAt: v.number(),
    opportunityExpiresAt: v.number(), conversationStartedAt: v.optional(v.number()),
    foundAt: v.optional(v.number()),
    conversationExpiresAt: v.optional(v.number()), closedAt: v.optional(v.number()),
    inspectionStatus: v.union(v.literal('idle'), v.literal('pending')),
    turn: v.number(), offerEnabled: v.boolean(), acceptedPrice: v.optional(v.number()),
    purchasedVehicleGameId: v.optional(v.string()),
    sellerName: v.string(), locationName: v.string(), claim: brokerageClaim,
    sellerVisualKey: v.optional(brokerageVisualKey),
    pricingProfile: v.optional(v.literal('checked_margin_v1')),
    speech: v.optional(v.string()),
    dialogueNodeId: v.optional(v.string()), conversation: v.optional(brokerageConversationView),
    marketEstimate: v.optional(brokerageMarketEstimate),
    learnedFacts: v.optional(v.array(v.union(v.literal('history_report'), v.literal('inspection_report')))),
  }).index('by_playerId_and_createdAt', ['playerId', 'createdAt'])
    .index('by_createdAt', ['createdAt'])
    .index('by_playerId_and_status', ['playerId', 'status'])
    .index('by_status_and_opportunityExpiresAt', ['status', 'opportunityExpiresAt'])
    .index('by_settingsVersionId', ['settingsVersionId'])
    .index('by_contentVersionId', ['contentVersionId']),

  brokerageSessionSecrets: defineTable({
    sessionId: v.id('brokerageSessions'), playerId: v.id('players'),
    ...brokerageTruth.fields, fixedAt: v.number(),
    negotiation: v.optional(v.object({ trust: v.number(), patience: v.number(), concession: v.number(),
      tactics: v.array(v.string()), lastOffer: v.optional(v.number()) })),
    inspectionAppeal: v.optional(v.object({ approved: v.boolean(), skill: v.number(), at: v.number() })),
  }).index('by_sessionId', ['sessionId']).index('by_playerId', ['playerId']),

  brokerageInspections: defineTable({
    sessionId: v.id('brokerageSessions'), playerId: v.id('players'), kind: brokerageInspectionKind,
    status: v.union(v.literal('pending'), v.literal('completed'), v.literal('cancelled')),
    attempt: v.number(), fee: v.number(), chargedFee: v.number(), createdAt: v.number(), readyAt: v.number(),
    completedAt: v.optional(v.number()), failure: v.optional(v.string()), report: v.optional(brokerageInspectionReport),
  }).index('by_sessionId_and_kind', ['sessionId', 'kind']).index('by_playerId', ['playerId']),

  brokerageSearchControl: defineTable({
    key: v.literal('current'), revision: v.number(), enabled: v.boolean(), pauseNewSearches: v.boolean(),
    settingsVersionId: v.id('brokerageSettingsVersions'), candidateIds: v.array(v.id('brokerageCandidates')),
    updatedAt: v.number(), updatedBy: v.id('players'),
  }).index('by_key', ['key']),

  // Immutable reviewed templates; never read directly by a player endpoint.
  brokerageCandidates: defineTable({
    contentVersionId: v.id('brokerageContentVersions'), catalogId: v.id('vehicleCatalog'), model3d: v.string(),
    vehicleType: brokerageVehicleType, condition: brokerageConditionPreference, claim: brokerageClaim,
    truth: brokerageTruth, weight: v.number(), createdAt: v.number(), createdBy: v.id('players'),
    pricing: v.optional(brokeragePricingProfile),
  }).index('by_createdAt', ['createdAt']),

  brokerageStartRequests: defineTable({
    playerId: v.id('players'), requestId: v.string(), preferenceFingerprint: v.string(),
    sessionId: v.id('brokerageSessions'), createdAt: v.number(),
  }).index('by_playerId_and_requestId', ['playerId', 'requestId']).index('by_playerId', ['playerId']),

  brokerageSessionEvents: defineTable({
    sessionId: v.id('brokerageSessions'), playerId: v.id('players'), requestId: v.string(),
    action: v.string(), payloadFingerprint: v.string(), fromRevision: v.number(),
    toRevision: v.number(), resultingStatus: brokerageStatus, createdAt: v.number(),
    playerText: v.optional(v.string()), sellerText: v.optional(v.string()), amount: v.optional(v.number()),
  }).index('by_sessionId_and_requestId', ['sessionId', 'requestId'])
    .index('by_sessionId_and_toRevision', ['sessionId', 'toRevision'])
    .index('by_sessionId_and_action_and_toRevision', ['sessionId', 'action', 'toRevision'])
    .index('by_playerId', ['playerId']),

  mobileReleasePolicy: defineTable({
    key: v.literal('current'),
    minIosVersion: v.string(),
    minAndroidVersion: v.string(),
    updatedAt: v.number(),
    updatedBy: v.id('players'),
  }).index('by_key', ['key']),

  // Oyuncu profili — sunucu otoritesi. Bakiye/istatistik burada tutulur.
  players: defineTable({
    userId: v.id('users'),
    role: v.union(v.literal('player'), v.literal('admin'), v.literal('owner')),
    displayName: v.string(),
    username: v.string(),
    directorySearchText: v.optional(v.string()),
    gallerySearchText: v.optional(v.string()),
    directoryCounted: v.optional(v.boolean()),
    deletionRequestedAt: v.optional(v.number()),
    deletionDeadlineAt: v.optional(v.number()),
    accountStatus: v.optional(v.union(v.literal('active'), v.literal('deletion_pending'), v.literal('deleted'))),
    accountLifecycleToken: v.optional(v.string()),
    bannedUntil: v.optional(v.number()),
    banReason: v.optional(v.string()),
    banPermanent: v.optional(v.boolean()),
    // Ban/ban kaldırma işlerinin en son yönetim kararına ait olup olmadığını
    // atomik olarak denetleyen tekil işlem anahtarı.
    moderationOperationToken: v.optional(v.string()),
    avatarInitials: v.string(),
    avatarStyle: v.optional(v.string()),
    unlockedAvatarStyles: v.optional(v.array(v.string())),
    city: v.string(),
    balance: v.number(),
    unlimitedMoney: v.optional(v.boolean()),
    unlimitedGarage: v.optional(v.boolean()),
    unlimitedPromotions: v.optional(v.boolean()),
    // Aktif alım talepleri ve açık artırma teklifleri için ayrılmış tutar;
    // balance yalnızca harcanabilir bakiyedir.
    blockedBalance: v.optional(v.number()),
    xp: v.number(),
    level: v.number(),
    levelTitle: v.string(),
    reputationRating: v.number(),
    reputationReviewCount: v.number(),
    purchaseCount: v.number(),
    saleCount: v.number(),
    successfulSaleCount: v.number(),
    totalTradeVolume: v.number(),
    totalProfit: v.number(),
    followerCount: v.number(),
    followingPlayerIds: v.array(v.id('players')),
    achievements: v.array(achievement),
    profileFrame: v.string(),
    unlockedProfileFrames: v.array(v.string()),
    // Profilde gösterilen takılı rozet (data/badges.ts id'si). Boşsa rozet gösterilmez.
    equippedBadgeId: v.optional(v.string()),
    temporaryBadgeId: v.optional(v.string()),
    temporaryBadgeExpiresAt: v.optional(v.number()),
    showcaseVehicleIds: v.array(v.string()),
    // Parayla satın alınan ek vitrin slotu (taban limitin üstüne eklenir).
    extraShowcaseSlots: v.optional(v.number()),
    locale: v.optional(v.union(v.literal('tr'), v.literal('en'))),
    // Expo push bildirim token'ları (cihaz başına bir tane; çok cihaz desteklenir).
    pushTokens: v.optional(v.array(v.string())),
    tutorialVersion: v.optional(v.number()),
    tutorialCompletedSteps: v.optional(v.array(v.string())),
    // Hesap bazlı, tek sefer gösterilen seviye özellik açılışları.
    acknowledgedFeatureUnlocks: v.optional(v.array(v.string())),
    // Apple appAccountToken / Google obfuscatedAccountId için anonim, sabit UUID.
    iapAccountToken: v.optional(v.string()),
    leaderboardLeague: v.optional(v.union(v.literal('bronze'), v.literal('silver'), v.literal('gold'), v.literal('platinum'), v.literal('legend'))),
    // Eski lig gelirinden kalan kayıtlarla şema uyumu için tutulur; artık okunmaz/yazılmaz.
    galleryIncomeLastClaimedAt: v.optional(v.number()),
    gallery: v.optional(
      v.object({
        id: v.string(),
        name: v.string(),
        slug: v.string(),
        description: v.string(),
        foundedAt: v.number(),
        // Optional for existing galleries; migration captures old capacity/upkeep rights.
        progressionVersion: v.optional(v.number()),
        successfulSalesBaseline: v.optional(v.number()),
        progressionConsignmentSales: v.optional(v.number()),
        earnedTierFloor: v.optional(v.union(v.literal(1), v.literal(2), v.literal(3))),
        legacyInventoryFloor: v.optional(v.number()),
        weeklyUpkeepAmount: v.optional(v.number()),
        theme: v.string(),
        plateText: v.optional(v.string()),
        logoText: v.optional(v.string()),
        announcement: v.optional(v.string()),
        announcementUpdatedAt: v.optional(v.number()),
        ownedCustomizationIds: v.optional(v.array(v.string())),
        equippedCustomizationIds: v.optional(v.array(v.string())),
        // Physical building state; omitted on legacy galleries (one floor, no garage).
        floorCount: v.optional(v.union(v.literal(1), v.literal(2), v.literal(3))),
        garageOwned: v.optional(v.boolean()),
        garageVehicleId: v.optional(v.string()),
        // Parayla satın alınan ek envanter slotu (tier tabanının üstüne eklenir).
        extraInventorySlots: v.optional(v.number()),
        upgradeLevels: v.optional(v.object({ inventory: v.number(), listings: v.number(), consignment: v.number() })),
        // Parayla satın alınan ek aktif konsinye slotu.
        extraConsignmentSlots: v.optional(v.number()),
      }),
    ),
    garageContestAwards: v.optional(
      v.array(v.object({ weekKey: v.string(), rank: v.number(), title: v.string(), expiresAt: v.number() })),
    ),
    xpEvents: v.optional(
      v.array(v.object({ id: v.string(), reason: v.string(), label: v.string(), amount: v.number(), createdAt: v.number() })),
    ),
    createdAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_username', ['username'])
    .index('by_city', ['city'])
    .index('by_gallery_id', ['gallery.id'])
    .index('by_city_and_gallery_id', ['city', 'gallery.id'])
    .searchIndex('search_directory', { searchField: 'directorySearchText' })
    .searchIndex('search_galleries', { searchField: 'gallerySearchText' })
    .index('by_role', ['role'])
    .index('by_deletionDeadlineAt', ['deletionDeadlineAt'])
    .index('by_temporaryBadgeExpiresAt', ['temporaryBadgeExpiresAt'])
    // Admin panosu en zenginleri tam tarama yapmadan doğrudan okur.
    .index('by_balance', ['balance'])
    // Yeni oyuncular zaman aralığıyla okunur (admin panosu "bugün" sayacı yedeği).
    .index('by_createdAt', ['createdAt']),

  // Mobil uygulamada üretilen kısa ömürlü yönetici paneli giriş kodları.
  // Düz kod saklanmaz; yalnızca sunucu anahtarıyla oluşturulan özet tutulur.
  adminAccessCodes: defineTable({
    playerId: v.id('players'),
    codeHash: v.string(),
    expiresAt: v.number(),
    usedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index('by_player', ['playerId'])
    .index('by_hash', ['codeHash'])
    .index('by_expiresAt', ['expiresAt']),

  // Başarılı kod doğrulaması web auth oturumuna 30 dakikalık yetki verir.
  adminWebSessions: defineTable({
    playerId: v.id('players'),
    authSessionId: v.id('authSessions'),
    verifiedAt: v.number(),
    verifiedUntil: v.number(),
    // Yeni oturumlar süre sonunda scheduler tarafından pasifleştirilir. Alanlar
    // geçiş sırasında mevcut kayıtların şemayı bozmaması için optional kalır.
    active: v.optional(v.boolean()),
    expiredAt: v.optional(v.number()),
  })
    .index('by_player', ['playerId'])
    .index('by_session', ['authSessionId'])
    .index('by_verifiedUntil', ['verifiedUntil']),

  // Ayrı web kimlik bilgileriyle açılan oturumları normal mobil oturumlardan
  // ayırır. Böylece web oturumu mobilde gösterilen ikinci doğrulama kodunu
  // kendi başına üretemez.
  adminPortalAuthSessions: defineTable({
    userId: v.id('users'),
    authSessionId: v.id('authSessions'),
    expiresAt: v.number(),
    createdAt: v.number(),
    active: v.optional(v.boolean()),
    expiredAt: v.optional(v.number()),
  })
    .index('by_session', ['authSessionId'])
    .index('by_user', ['userId'])
    .index('by_expiresAt', ['expiresAt']),

  // Yönetici hesabında 5 yanlış denemeden sonra bir dakikalık kilit.
  adminAccessAttempts: defineTable({
    key: v.string(),
    playerId: v.id('players'),
    authSessionId: v.id('authSessions'),
    count: v.number(),
    lockedUntil: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index('by_key', ['key'])
    .index('by_player', ['playerId'])
    .index('by_session', ['authSessionId'])
    .index('by_updatedAt', ['updatedAt']),

  // Web panelindeki başarılı kullanıcı adı/şifre girişlerinin güvenlik kaydı.
  // Konum, istemci IP'sinden çıkarılan yaklaşık şehir/bölge/ülke bilgisidir.
  adminLoginEvents: defineTable({
    playerId: v.id('players'),
    authSessionId: v.id('authSessions'),
    ip: v.string(),
    city: v.optional(v.string()),
    region: v.optional(v.string()),
    country: v.optional(v.string()),
    userAgent: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index('by_created', ['createdAt'])
    .index('by_player', ['playerId'])
    .index('by_session', ['authSessionId']),

  // Vercel'in imzaladığı gerçek IP/konum cevabını belirli bir yönetici
  // oturumuna bağlayan kısa ömürlü, tek kullanımlık meydan okuma.
  adminLoginContextChallenges: defineTable({
    playerId: v.id('players'),
    authSessionId: v.id('authSessions'),
    challenge: v.string(),
    expiresAt: v.number(),
    usedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index('by_player', ['playerId'])
    .index('by_session', ['authSessionId'])
    .index('by_challenge', ['challenge'])
    .index('by_expiresAt', ['expiresAt']),

  accountDeletionJobs: defineTable({
    userId: v.id('users'),
    playerId: v.optional(v.id('players')),
    moderationJobId: v.optional(v.id('playerModerationJobs')),
    status: v.union(v.literal('queued'), v.literal('running'), v.literal('completed'), v.literal('failed')),
    phase: v.optional(v.string()),
    cursor: v.optional(v.string()),
    // Auth tablolarında indeksi olmayan verifier taraması sürerken hangi
    // oturumun işlendiğini partiler arasında korur.
    authSessionId: v.optional(v.id('authSessions')),
    createdAt: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
    tombstoneId: v.optional(v.string()),
    retryCount: v.optional(v.number()),
    lastError: v.optional(v.string()),
  })
    .index('by_user', ['userId'])
    .index('by_status', ['status']),

  // Yönetici ban/ban kaldırma işlemlerinin ilan yan etkileri ana komutu
  // bloke etmez. Sabit satıcı indeksi cursor ile taranır ve yarım kalan
  // işler cron tarafından yeniden başlatılabilir.
  playerModerationJobs: defineTable({
    playerId: v.id('players'),
    kind: v.union(v.literal('ban'), v.literal('restore'), v.literal('delete')),
    operationToken: v.string(),
    status: v.union(
      v.literal('queued'),
      v.literal('running'),
      v.literal('completed'),
      v.literal('cancelled'),
      v.literal('failed'),
    ),
    cursor: v.optional(v.string()),
    phase: v.optional(v.union(
      v.literal('sellerListings'),
      v.literal('consignedListings'),
      v.literal('buyerOffers'),
      v.literal('sellerOffers'),
      v.literal('proposerTrades'),
      v.literal('recipientTrades'),
    )),
    processed: v.number(),
    affected: v.number(),
    retryCount: v.number(),
    lastError: v.optional(v.string()),
    bannedAt: v.optional(v.number()),
    bannedUntil: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index('by_playerId_and_status', ['playerId', 'status'])
    .index('by_status_and_updatedAt', ['status', 'updatedAt']),

  accountLifecycleEvents: defineTable({
    playerId: v.id('players'),
    action: v.union(v.literal('deletion_requested'), v.literal('restored'), v.literal('permanently_deleted')),
    occurredAt: v.number(),
    deadlineAt: v.optional(v.number()),
  }).index('by_player', ['playerId']),

  accountDeletionTombstones: defineTable({
    tombstoneId: v.string(),
    deletedAt: v.number(),
    transactionsPreserved: v.boolean(),
    messagesAnonymized: v.boolean(),
    vehiclesArchived: v.boolean(),
  }).index('by_tombstoneId', ['tombstoneId']),

  playerBlocks: defineTable({
    blockerId: v.id('players'),
    blockedId: v.id('players'),
    createdAt: v.number(),
  })
    .index('by_blocker', ['blockerId'])
    .index('by_blocker_createdAt', ['blockerId', 'createdAt'])
    .index('by_blocked', ['blockedId'])
    .index('by_pair', ['blockerId', 'blockedId']),

  playerFollows: defineTable({
    followerId: v.id('players'),
    followedId: v.id('players'),
    createdAt: v.number(),
  })
    .index('by_follower', ['followerId'])
    .index('by_followed', ['followedId'])
    .index('by_pair', ['followerId', 'followedId']),

  // Yasal metinlerin sürümlü sunulma/onay kayıtları. Örnek metinler yayından önce hukuk kontrolünden geçmelidir.
  legalAcceptances: defineTable({
    userId: v.id('users'),
    playerId: v.optional(v.id('players')),
    documentType: v.union(v.literal('terms'), v.literal('privacy_notice')),
    documentVersion: v.string(),
    locale: v.union(v.literal('tr'), v.literal('en')),
    action: v.union(v.literal('accepted'), v.literal('acknowledged')),
    occurredAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_player', ['playerId']),

  // Araçlar — currentOwner gerçek bir oyuncu (players._id) veya 'system-market'.
  vehicles: defineTable({
    gameId: v.string(), // SSO-XXXX-XXXX
    brand: v.string(),
    model: v.string(),
    wantedMatchKey: v.optional(v.string()),
    trim: v.string(),
    year: v.number(),
    mileage: v.number(),
    // Sürüş kilometresi piyasa değerini hesaplarken eski araçları geriye dönük
    // yeniden fiyatlamamak için kullanılan sabit başlangıç noktası.
    valuationReferenceMileage: v.optional(v.number()),
    valuationReferenceValue: v.optional(v.number()),
    color: v.string(),
    colorName: v.string(),
    fuel: v.string(),
    transmission: v.string(),
    marketValue: v.number(),
    lastSalePrice: v.number(),
    rarity: v.string(),
    serialNumber: v.optional(v.string()),
    specialName: v.optional(v.string()),
    collectionKey: v.optional(v.string()),
    collectibleOnly: v.optional(v.boolean()),
    // Admin tarafından jeton mağazasına ayrılan fiziksel koleksiyon aracı.
    tkTokenPrice: v.optional(v.number()),
    tkRequiredSeals: v.optional(v.number()),
    tkTokenListed: v.optional(v.boolean()),
    tkTokenPurchasedAt: v.optional(v.number()),
    editionNumber: v.optional(v.number()),
    editionSize: v.optional(v.number()),
    category: v.optional(v.string()),
    categoryLabel: v.optional(v.string()),
    bodyType: v.optional(v.string()),
    model3d: v.optional(v.string()),
    usageLabel: v.optional(v.string()),
    description: v.optional(v.string()),
    mediaCount: v.optional(v.number()),
    // Sahibinin vitrin (showcase) için stüdyoda çektiği araca özel poz fotoğrafı.
    // Opsiyonel: yoksa katalog stok fotosu / nötr yer tutucu gösterilir.
    showcasePhotoStorageId: v.optional(v.id('_storage')),
    // Araç el değiştirirken ilanın ilk fotoğrafından alınan kalıcı kapak.
    // Yeni sahip stüdyoda fotoğraf çekerse showcase fotoğrafı bunun önüne geçer.
    acquisitionPhotoStorageId: v.optional(v.id('_storage')),
    exchange: v.optional(v.boolean()), // Eski araç kayıtlarıyla uyumluluk; yeni takaslar tradeOffers tablosundadır.
    specifications: v.optional(v.array(specification)),
    ownerType: v.union(v.literal('player'), v.literal('system')),
    ownerId: v.string(),
    ownerName: v.string(),
    deletionArchiveState: v.optional(v.union(v.literal('grace'), v.literal('pool'), v.literal('admin_removed'))),
    deletionArchivedAt: v.optional(v.number()),
    deletionDeadlineAt: v.optional(v.number()),
    deletionTombstoneId: v.optional(v.string()),
    eligibleForReplenishment: v.optional(v.boolean()),
    adminArchiveReason: v.optional(v.string()),
    adminArchivedBy: v.optional(v.id('players')),
    adminArchivedAt: v.optional(v.number()),
    // Aktif sahiplik sayacı backfill'inin bu aracı işlediğini gösterir.
    // Opsiyonel tutulur; mevcut kayıtlar kesintisiz biçimde taşınır.
    ownershipSummaryVersion: v.optional(v.number()),
    // Galeri kapasitesinde aktif ilandaki araçların sayılmaması için tutulan
    // aktif-ilan sayacının bu aracı işlediğini gösterir.
    garageCapacityVersion: v.optional(v.number()),
    // Sahiplik olay tablosu ve O(1) uygunluk ozeti canlı gecis boyunca
    // opsiyoneldir. Backfill tamamlanan satirlar version=1 ile isaretlenir.
    ownershipEventsVersion: v.optional(v.number()),
    availabilityVersion: v.optional(v.number()),
    availability: v.optional(v.object({
      activeListingGameId: v.optional(v.string()),
      activeGalleryDealId: v.optional(v.id('galleryDeals')),
      activeGalleryName: v.optional(v.string()),
      activeGalleryStatus: v.optional(v.union(v.literal('pending'), v.literal('countered'))),
      activeGalleryMode: v.optional(v.union(v.literal('outright'), v.literal('consignment'))),
      activeGalleryPrice: v.optional(v.number()),
      activeGalleryCommissionRate: v.optional(v.number()),
      activeGalleryCancellationFee: v.optional(v.number()),
      activeTradeOfferId: v.optional(v.id('tradeOffers')),
      activeTradeExpiresAt: v.optional(v.number()),
      hasUnrepairedDamage: v.boolean(),
      partsOnly: v.boolean(),
      hasScrapHistory: v.boolean(),
      updatedAt: v.number(),
    })),
    ownershipHistory: v.array(ownershipRecord),
    // Garaj araması sayfalamadan ÖNCE sunucuda uygulanır; marka/model/trim/yıl
    // araç ömrü boyunca sabit olduğundan yalnız oluşturmada yazılır.
    searchText: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index('by_gameId', ['gameId'])
    .index('by_owner', ['ownerId'])
    .index('by_owner_deletionArchiveState', ['ownerId', 'deletionArchiveState'])
    .index('by_owner_brand_model', ['ownerId', 'deletionArchiveState', 'brand', 'model'])
    .index('by_owner_wantedMatchKey', ['ownerId', 'deletionArchiveState', 'wantedMatchKey'])
    .index('by_owner_marketValue', ['ownerId', 'deletionArchiveState', 'marketValue'])
    .index('by_owner_rarity', ['ownerId', 'rarity'])
    .index('by_ownerType', ['ownerType'])
    .index('by_ownerType_and_deletionArchiveState_and_marketValue', { fields: ['ownerType', 'deletionArchiveState', 'marketValue'] })
    .searchIndex('search_market', { searchField: 'searchText', filterFields: ['ownerType', 'deletionArchiveState'] })
    .index('by_model3d', ['model3d'])
    .index('by_showcasePhotoStorageId', ['showcasePhotoStorageId'])
    .index('by_acquisitionPhotoStorageId', ['acquisitionPhotoStorageId'])
    .index('by_collectionKey', ['collectionKey'])
    .index('by_tkTokenListed', ['tkTokenListed'])
    .index('by_tkTokenListed_price', ['tkTokenListed', 'tkTokenPrice'])
    // Koleksiyon ekranı nadir araçları tam tablo taraması yapmadan okur.
    .index('by_rarity', ['rarity'])
    .index('by_rarity_deletionArchiveState', ['rarity', 'deletionArchiveState'])
    .index('by_pool_eligible_brand_model_year', [
      'deletionArchiveState', 'eligibleForReplenishment', 'brand', 'model', 'year',
    ])
    // Garaj araması: sahip + arşiv durumuna göre süzülüp metinle sayfalanır.
    .searchIndex('search_owner', {
      searchField: 'searchText',
      filterFields: ['ownerId', 'deletionArchiveState'],
    }),

  // Tam sahiplik gecmisi araç belgesindeki sinirli uyumluluk dizisi yerine
  // burada tutulur. eventKey retry/backfill islemlerini idempotent yapar.
  vehicleOwnershipEvents: defineTable({
    eventKey: v.string(),
    vehicleGameId: v.string(),
    ownerType: v.union(v.literal('player'), v.literal('system')),
    ownerId: v.string(),
    playerId: v.optional(v.id('players')),
    ownerName: v.string(),
    acquiredAt: v.number(),
    acquiredPrice: v.number(),
    releasedAt: v.optional(v.number()),
    source: v.union(
      v.literal('initial'),
      v.literal('sale'),
      v.literal('trade'),
      v.literal('scrap'),
      v.literal('admin'),
      v.literal('account'),
      v.literal('system_replenishment'),
      v.literal('quick_sale'),
      v.literal('migration'),
    ),
    createdAt: v.number(),
  })
    .index('by_eventKey', ['eventKey'])
    .index('by_vehicleGameId_and_acquiredAt', ['vehicleGameId', 'acquiredAt'])
    .index('by_vehicleGameId_and_ownerId_and_acquiredAt', ['vehicleGameId', 'ownerId', 'acquiredAt'])
    .index('by_vehicleGameId_and_releasedAt', ['vehicleGameId', 'releasedAt'])
    .index('by_ownerId_and_acquiredAt', ['ownerId', 'acquiredAt']),

  vehicleAlbumEntries: defineTable({
    playerId: v.id('players'),
    volumeId: v.union(v.literal('road-v1'), v.literal('road-expansion'), v.literal('road-v2')),
    modelKey: v.string(),
    vehicleGameId: v.string(),
    acquiredAt: v.number(),
    state: v.union(v.literal('pending'), v.literal('completed')),
    completedAt: v.optional(v.number()),
    photoStorageId: v.optional(v.id('_storage')),
  })
    .index('by_playerId_and_volumeId_and_modelKey', ['playerId', 'volumeId', 'modelKey'])
    .index('by_volumeId_and_modelKey', ['volumeId', 'modelKey'])
    .index('by_playerId_and_volumeId_and_state', ['playerId', 'volumeId', 'state'])
    .index('by_playerId_and_volumeId', ['playerId', 'volumeId']),

  vehicleLifecycleBackfillJobs: defineTable({
    key: v.string(),
    status: v.union(v.literal('queued'), v.literal('running'), v.literal('completed'), v.literal('failed')),
    cursor: v.optional(v.string()),
    processedVehicles: v.number(),
    insertedEvents: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
  }).index('by_key', ['key']),

  // Auth/cold-start sırasında tüm araç sayfalarını indirmeden okunabilen,
  // araç sahipliği yazılarıyla aynı transaction'da tutulan oyuncu özeti.
  vehicleOwnershipSummaries: defineTable({
    playerId: v.id('players'),
    activeOwnedCount: v.number(),
    // Aktif sahiplik içindeki satış ilanı araçları. Opsiyonel alan canlı
    // geçiş tamamlanana kadar eski özet belgelerini geçerli tutar.
    activeListedCount: v.optional(v.number()),
    updatedAt: v.number(),
  }).index('by_playerId', ['playerId']),

  // İlanlar — status 'active' iken piyasada görünür.
  emergencySettings: defineTable({
    key: v.literal('default'),
    enabled: v.boolean(), minIntervalMinutes: v.number(), maxIntervalMinutes: v.number(),
    dailyMaximum: v.number(), minDiscountPercent: v.number(), maxDiscountPercent: v.number(),
    declarationAccuracyPercent: v.number(), minValue: v.number(), maxValue: v.number(),
    brand: v.string(), category: v.string(), durationMinutes: v.number(), notifyPlayers: v.boolean(),
    // Boş/eksik saatler tüm gün anlamına gelir; eski ayarlar böyle çalışmaya devam eder.
    startTime: v.optional(v.string()), endTime: v.optional(v.string()),
    modelId: v.optional(v.id('vehicleCatalog')),
    nextRunAt: v.number(), dayKey: v.string(), generatedToday: v.number(),
    lastResult: v.optional(v.string()),
  }).index('by_key', ['key']),

  emergencyNegotiations: defineTable({
    listingGameId: v.string(), buyerId: v.id('players'),
    requestedDiscountPercent: v.number(), accepted: v.boolean(),
    price: v.number(), createdAt: v.number(),
    status: v.optional(v.union(v.literal('pending'), v.literal('accepted'), v.literal('rejected'), v.literal('unavailable'))),
    resolvesAt: v.optional(v.number()), resolvedAt: v.optional(v.number()),
  }).index('by_listing_buyer', ['listingGameId', 'buyerId']),

  playerJourney: defineTable({
    playerId: v.id('players'), firstPurchaseAt: v.number(), firstPurchaseDay: v.string(),
    firstListingAt: v.optional(v.number()), nextDayReturnAt: v.optional(v.number()),
  }).index('by_player', ['playerId']),
  journeyDaily: defineTable({
    day: v.string(), firstPurchases: v.number(), firstListings: v.number(), nextDayReturns: v.number(),
  }).index('by_day', ['day']),

  listings: defineTable({
    kind: v.optional(v.literal('emergency')),
    emergencyState: v.optional(v.union(v.literal('scheduled'), v.literal('active'), v.literal('expired'), v.literal('sold'))),
    emergencyStartsAt: v.optional(v.number()),
    emergencyEndsAt: v.optional(v.number()),

    gameId: v.string(),
    vehicleGameId: v.string(),
    title: v.optional(v.string()),
    brand: v.string(),
    model: v.string(),
    trim: v.string(),
    year: v.number(),
    mileage: v.number(),
    price: v.number(),
    location: v.string(),
    sellerType: v.union(v.literal('player'), v.literal('system')),
    sellerId: v.string(),
    sellerName: v.string(),
    sellerRating: v.number(),
    status: v.union(v.literal('active'), v.literal('closed')),
    suspendedByBanAt: v.optional(v.number()),
    suspendedByBanUntil: v.optional(v.number()),
    featured: v.optional(v.boolean()),
    featuredUntil: v.optional(v.number()),
    fuel: v.string(),
    transmission: v.string(),
    color: v.string(),
    category: v.optional(v.string()),
    conditionCategory: v.optional(v.string()),
    categoryLabel: v.optional(v.string()),
    bodyType: v.optional(v.string()),
    model3d: v.optional(v.string()),
    usageLabel: v.optional(v.string()),
    description: v.optional(v.string()),
    rarity: v.optional(v.string()),
    specialName: v.optional(v.string()),
    serialNumber: v.optional(v.string()),
    mediaCount: v.optional(v.number()),
    exchange: v.optional(v.boolean()), // Eski kayıt uyumluluğu; yeni ilanlara yazılmaz.
    specifications: v.optional(v.array(specification)),
    mediaStorageIds: v.optional(v.array(v.id('_storage'))),
    sellerDeclaration: v.optional(
      v.object({
        bodyParts: v.record(v.string(), v.string()),
        damageRecordClaim: v.number(),
        damageRecordKnown: v.optional(v.boolean()),
        airbagClaim: v.string(),
        description: v.string(),
      }),
    ),
    // Konsinye (galeri aracılığıyla satış): araç asıl sahipte kalır, galeri adına listelenir.
    consignedById: v.optional(v.id('players')), // asıl sahip
    listedByGalleryId: v.optional(v.id('players')), // aracı listeleyen galeri
    commissionRate: v.optional(v.number()), // 0-1 arası galeri komisyonu
    // Sahibin anlaşmada veya açık ilan düzenleme onayında kabul ettiği en düşük satış tutarı.
    // Eski ilanlar için opsiyonel; satış sırasında onay kayıtlarından doğrulanır.
    consignmentMinimumSalePrice: v.optional(v.number()),
    // Galeri, aracın ekspertiz raporunu alıcılara ücretsiz açtıysa true.
    inspectionShared: v.optional(v.boolean()),
    // Galeri sahibi "galerisiz" yayınladıysa true — ilan galeri markası taşımaz.
    hideGallery: v.optional(v.boolean()),
    // Satıcının galeri bilgisi ilana denormalize edilir: liste sorguları böylece
    // satıcının `players` belgesini hiç okumaz. Oyuncu belgesi her işlemde
    // yazıldığı için, okunsaydı tek bir bakiye değişimi bütün pazar akışını
    // tüm istemcilerde yeniden çalıştırırdı. `syncListingGalleryFields` tazeler.
    galleryName: v.optional(v.string()),
    galleryPlateText: v.optional(v.string()),
    galleryTier: v.optional(v.number()),
    // Oyuncu ilanlarının aktif sayaç tablosuna işlendiğini gösterir. Eski
    // kayıtlar idempotent migration ile doldurulur; yeni kayıtlar ilk anda true.
    sellerStatsCounted: v.optional(v.boolean()),
    sellerBrandStatsCounted: v.optional(v.boolean()),
    postedAtLabel: v.string(),
    publishedAt: v.number(),
    searchTokens: v.optional(v.string()),
  })
    .index('by_kind_and_status', ['kind', 'status'])
    .index('by_kind_status_emergencyEndsAt', ['kind', 'status', 'emergencyEndsAt'])
    .index('by_kind_publishedAt', ['kind', 'publishedAt'])
    .searchIndex('search_all', { searchField: 'searchTokens', filterFields: ['status'] })
    .searchIndex('search_location', { searchField: 'location', filterFields: ['status'] })
    .index('by_gameId', ['gameId'])
    .index('by_model3d', ['model3d'])
    .index('by_vehicle', ['vehicleGameId'])
    .index('by_vehicle_status', ['vehicleGameId', 'status'])
    .index('by_status', ['status'])
    .index('by_status_and_publishedAt', ['status', 'publishedAt'])
    .index('by_status_sellerType_publishedAt', ['status', 'sellerType', 'publishedAt'])
    .index('by_status_featuredUntil', ['status', 'featuredUntil'])
    .index('by_status_featured_featuredUntil', ['status', 'featured', 'featuredUntil'])
    .index('by_status_price', ['status', 'price'])
    .index('by_status_sellerType_price', ['status', 'sellerType', 'price'])
    .index('by_status_sellerType_category_price', ['status', 'sellerType', 'category', 'price'])
    .index('by_status_category', ['status', 'category'])
    .index('by_status_and_category_and_price', ['status', 'category', 'price'])
    .index('by_status_and_category_and_publishedAt', ['status', 'category', 'publishedAt'])
    .index('by_status_and_brand_and_price', ['status', 'brand', 'price'])
    .index('by_status_and_brand_and_publishedAt', ['status', 'brand', 'publishedAt'])
    .index('by_status_and_model_and_price', ['status', 'model', 'price'])
    .index('by_status_and_model_and_publishedAt', ['status', 'model', 'publishedAt'])
    .index('by_status_and_category_and_brand_and_price', ['status', 'category', 'brand', 'price'])
    .index('by_status_and_category_and_brand_and_publishedAt', ['status', 'category', 'brand', 'publishedAt'])
    .index('by_status_and_category_and_model_and_price', ['status', 'category', 'model', 'price'])
    .index('by_status_and_category_and_model_and_publishedAt', ['status', 'category', 'model', 'publishedAt'])
    .index('by_status_and_brand_and_model_and_price', ['status', 'brand', 'model', 'price'])
    .index('by_status_and_brand_and_model_and_publishedAt', ['status', 'brand', 'model', 'publishedAt'])
    .index('by_status_and_category_and_brand_and_model_and_price', ['status', 'category', 'brand', 'model', 'price'])
    .index('by_status_and_category_and_brand_and_model_and_publishedAt', ['status', 'category', 'brand', 'model', 'publishedAt'])
    .index('by_status_and_location_and_price', ['status', 'location', 'price'])
    .index('by_status_and_location_and_publishedAt', ['status', 'location', 'publishedAt'])
    .index('by_seller', ['sellerId'])
    .index('by_seller_status', ['sellerId', 'status'])
    .index('by_sellerType_publishedAt', ['sellerType', 'publishedAt'])
    .index('by_sellerId_and_status_and_brand', ['sellerId', 'status', 'brand'])
    .index('by_consignor', ['consignedById'])
    .index('by_consignor_status', ['consignedById', 'status']),

  // Oyuncu başına aktif ilan sayıları. Liste sayfalamasından bağımsız olduğu için
  // 100+ ilanda ücret ve galeri kapasitesi hesabı eksilmez.
  listingSellerStats: defineTable({
    sellerId: v.id('players'),
    activePersonalCount: v.number(),
    activeGalleryCount: v.number(),
    activeConsignmentCount: v.number(),
    updatedAt: v.number(),
  }).index('by_seller', ['sellerId']),

  listingSellerStatsState: defineTable({
    key: v.literal('global'),
    ready: v.boolean(),
    updatedAt: v.number(),
  }).index('by_key', ['key']),

  listingSellerBrandStats: defineTable({
    sellerId: v.string(),
    brand: v.string(),
    activeCount: v.number(),
    rareCount: v.number(),
    consignmentCount: v.number(),
  }).index('by_seller_brand', ['sellerId', 'brand'])
    .index('by_seller', ['sellerId']),

  listingSellerBrandStatsState: defineTable({
    key: v.literal('global'),
    ready: v.boolean(),
    completedAt: v.optional(v.number()),
  }).index('by_key', ['key']),

  // Galeri keşfi/profili için önceden hesaplanmış küçük metrik belgesi. İlan,
  // anlaşma ve satış mutation'ları bu satırı aynı transaction içinde günceller.
  galleryStats: defineTable({
    galleryOwnerId: v.id('players'),
    activeListingCount: v.number(),
    inspectionSharedActiveListingCount: v.number(),
    acceptedDealCount: v.number(),
    rejectedDealCount: v.number(),
    cancelledDealCount: v.number(),
    expiredDealCount: v.number(),
    totalSalesCount: v.number(),
    totalRevenue: v.number(),
    totalCommission: v.number(),
    lastSaleAt: v.optional(v.number()),
    updatedAt: v.number(),
    backfilledAt: v.optional(v.number()),
  })
    .index('by_galleryOwnerId', ['galleryOwnerId'])
    .index('by_totalSalesCount', ['totalSalesCount']),

  // Galerinin konsinye ilanlarda önerdiği değişiklikler araç sahibinin onayına
  // gider. Fiyat dışı bekleyen istekler süresi dolunca otomatik onaylanabilir;
  // fiyat değişikliği açık sahip onayı olmadan uygulanmaz.
  listingEditRequests: defineTable({
    listingGameId: v.string(),
    vehicleGameId: v.string(),
    requesterId: v.id('players'),
    ownerId: v.id('players'),
    proposed: v.object({
      title: v.string(),
      price: v.number(),
      location: v.string(),
      description: v.string(),
      inspectionShared: v.boolean(),
    }),
    original: v.object({
      title: v.string(),
      price: v.number(),
      location: v.string(),
      description: v.string(),
      inspectionShared: v.boolean(),
    }),
    status: v.union(
      v.literal('pending'),
      v.literal('approved'),
      v.literal('auto_approved'),
      v.literal('rejected'),
      v.literal('cancelled'),
    ),
    expiresAt: v.number(),
    createdAt: v.number(),
    resolvedAt: v.optional(v.number()),
  })
    .index('by_listingGameId_and_status', ['listingGameId', 'status'])
    .index('by_ownerId_and_status', ['ownerId', 'status'])
    .index('by_requesterId_and_status', ['requesterId', 'status'])
    .index('by_status_and_expiresAt', ['status', 'expiresAt']),

  // İlan fotoğrafı yüklemelerini kullanıcıya bağlayan kısa ömürlü, tek kullanımlık kayıtlar.
  listingUploadIntents: defineTable({
    playerId: v.id('players'),
    token: v.string(),
    expiresAt: v.number(),
    uploadBoundRequired: v.optional(v.boolean()),
    uploadedContentType: v.optional(v.string()),
    uploadingAt: v.optional(v.number()),
    storageId: v.optional(v.id('_storage')),
    processingAt: v.optional(v.number()),
    usedAt: v.optional(v.number()),
  })
    .index('by_token', ['token'])
    .index('by_storageId', ['storageId'])
    .index('by_player', ['playerId'])
    .index('by_expiresAt', ['expiresAt'])
    .index('by_player_and_usedAt_and_expiresAt', ['playerId', 'usedAt', 'expiresAt']),

  listingUploadUsage: defineTable({
    playerId: v.id('players'),
    hourBucket: v.number(),
    count: v.number(),
  })
    .index('by_player_hour', ['playerId', 'hourBucket'])
    .index('by_hourBucket', ['hourBucket']),

  listingMediaUploads: defineTable({
    playerId: v.id('players'),
    storageId: v.id('_storage'),
    contentType: v.string(),
    size: v.number(),
    createdAt: v.number(),
    claimedAt: v.optional(v.number()),
    claimedRequestId: v.optional(v.string()),
    claimedListingGameId: v.optional(v.string()),
    cleanupAt: v.optional(v.number()),
  })
    .index('by_storage', ['storageId'])
    .index('by_player', ['playerId'])
    .index('by_cleanupAt', ['cleanupAt']),

  // Admin dosyalarını doğrulanmış yönetici oturumuna, hedefe ve akış türüne bağlar. Storage kimliği
  // yalnız sunucu doğrulamasından sonra ilgili katalog/ilan/model mutation'ında tüketilir.
  adminUploadIntents: defineTable({
    adminId: v.id('players'),
    authSessionId: v.id('authSessions'),
    token: v.string(),
    uploadBoundRequired: v.optional(v.boolean()),
    uploadedContentType: v.optional(v.string()),
    uploadingAt: v.optional(v.number()),
    purpose: v.union(v.literal('catalog_photo'), v.literal('system_listing_photo'), v.literal('vehicle_model'), v.literal('tk_chest_artwork'), v.literal('brokerage_scene')),
    targetKey: v.string(),
    expiresAt: v.number(),
    storageId: v.optional(v.id('_storage')),
    processingAt: v.optional(v.number()),
    verifiedAt: v.optional(v.number()),
    consumedAt: v.optional(v.number()),
    contentType: v.optional(v.string()),
    size: v.optional(v.number()),
    width: v.optional(v.number()),
    height: v.optional(v.number()),
  })
    .index('by_token', ['token'])
    .index('by_expiresAt', ['expiresAt'])
    .index('by_adminId_and_expiresAt', ['adminId', 'expiresAt'])
    .index('by_storageId', ['storageId']),

  adminUploadUsage: defineTable({
    adminId: v.id('players'),
    hourBucket: v.number(),
    count: v.number(),
  })
    .index('by_admin_hour', ['adminId', 'hourBucket'])
    .index('by_hourBucket', ['hourBucket']),

  uploadCleanupQueue: defineTable({
    storageId: v.id('_storage'),
    createdAt: v.number(),
  })
    .index('by_storageId', ['storageId'])
    .index('by_createdAt', ['createdAt']),

  storePurchases: defineTable({
    playerId: v.id('players'),
    platform: v.union(v.literal('ios'), v.literal('android')),
    productId: v.string(),
    externalTransactionId: v.string(),
    tokenFingerprint: v.string(),
    environment: v.optional(v.string()),
    coins: v.number(),
    bonusPromotionCount: v.number(),
    status: v.union(v.literal('granted'), v.literal('refunded')),
    verifiedAt: v.number(),
    refundedAt: v.optional(v.number()),
    serverFinalizationStatus: v.optional(v.union(v.literal('not_required'), v.literal('pending'), v.literal('completed'), v.literal('failed'))),
    serverFinalizationAttempts: v.optional(v.number()),
    serverFinalizedAt: v.optional(v.number()),
    serverFinalizationError: v.optional(v.string()),
  })
    .index('by_external_transaction', ['externalTransactionId'])
    .index('by_verifiedAt', ['verifiedAt'])
    .index('by_player_and_verifiedAt', ['playerId', 'verifiedAt'])
    .index('by_token_fingerprint', ['tokenFingerprint'])
    .index('by_serverFinalizationStatus', ['serverFinalizationStatus']),

  // Internal-only retry material. Never returned from public/admin queries.
  storeFinalizationJobs: defineTable({
    externalTransactionId: v.string(),
    purchaseToken: v.string(),
    attempts: v.number(),
    nextAttemptAt: v.number(),
    expiresAt: v.number(),
  })
    .index('by_externalTransactionId', ['externalTransactionId'])
    .index('by_nextAttemptAt', ['nextAttemptAt']),

  operationalEvents: defineTable({
    fingerprint: v.string(),
    playerId: v.id('players'),
    source: v.union(v.literal('render'), v.literal('unhandled'), v.literal('rejection'), v.literal('background')),
    severity: v.union(v.literal('error'), v.literal('fatal')),
    context: v.string(),
    message: v.string(),
    // Hata sınıfı (ör. TypeError, ConvexError alt sınıfı) — triyaj için ayrı alan.
    errorName: v.optional(v.string()),
    stack: v.optional(v.string()),
    breadcrumbs: v.optional(v.array(v.string())),
    platform: v.optional(v.union(v.literal('ios'), v.literal('android'), v.literal('web'), v.literal('unknown'))),
    appVersion: v.optional(v.string()),
    status: v.union(v.literal('open'), v.literal('acknowledged'), v.literal('resolved')),
    occurrences: v.number(),
    firstSeenAt: v.number(),
    lastSeenAt: v.number(),
    expiresAt: v.number(),
    acknowledgedAt: v.optional(v.number()),
    acknowledgedBy: v.optional(v.id('players')),
    resolutionNote: v.optional(v.string()),
  })
    .index('by_fingerprint_and_lastSeenAt', ['fingerprint', 'lastSeenAt'])
    .index('by_status_and_lastSeenAt', ['status', 'lastSeenAt'])
    .index('by_expiresAt', ['expiresAt']),

  storeServerEvents: defineTable({
    provider: v.union(v.literal('apple'), v.literal('google')),
    eventId: v.string(),
    eventType: v.string(),
    externalTransactionId: v.optional(v.string()),
    outcome: v.union(v.literal('processed'), v.literal('ignored'), v.literal('failed'), v.literal('recorded')),
    errorCode: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index('by_provider_event', ['provider', 'eventId'])
    .index('by_provider_and_externalTransactionId_and_eventType', ['provider', 'externalTransactionId', 'eventType'])
    .index('by_external_transaction', ['externalTransactionId']),

  pushDeliveries: defineTable({
    ticketId: v.optional(v.string()),
    playerId: v.id('players'),
    token: v.string(),
    status: v.union(v.literal('ticket_ok'), v.literal('ticket_error'), v.literal('receipt_ok'), v.literal('receipt_error'), v.literal('retry_pending')),
    errorCode: v.optional(v.string()),
    errorMessage: v.optional(v.string()),
    receiptAttempts: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_ticket', ['ticketId'])
    .index('by_status_updatedAt', ['status', 'updatedAt'])
    .index('by_player', ['playerId']),

  pushTokenRegistrations: defineTable({
    token: v.string(),
    playerId: v.id('players'),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_token', ['token'])
    .index('by_player', ['playerId']),

  walletTransactions: defineTable({
    playerId: v.id('players'),
    type: v.union(v.literal('iap_credit'), v.literal('iap_refund')),
    amount: v.number(),
    balanceAfter: v.number(),
    referenceId: v.id('storePurchases'),
    description: v.string(),
    createdAt: v.number(),
  })
    .index('by_player_and_createdAt', ['playerId', 'createdAt'])
    .index('by_reference', ['referenceId']),

  promotionEntitlements: defineTable({
    playerId: v.id('players'),
    source: v.union(v.literal('iap'), v.literal('rewarded_ad'), v.literal('weekly_mission'), v.literal('admin_grant'), v.literal('battle_pass')),
    durationHours: v.number(),
    status: v.union(v.literal('available'), v.literal('used')),
    purchaseId: v.optional(v.id('storePurchases')),
    adRewardId: v.optional(v.id('adRewardTransactions')),
    listingGameId: v.optional(v.string()),
    createdAt: v.number(),
    usedAt: v.optional(v.number()),
    expiresAt: v.optional(v.number()),
    // Önceki iadeler yüzünden ileri tarihli haklar erkene çekilmiş olabilir.
    adjustedExpiresAt: v.optional(v.number()),
    // İade edilmiş IAP hakkı artık ilanın kalan promosyon süresine katkı vermez.
    revokedAt: v.optional(v.number()),
    // Ortak sayaç migration'ı eski hakları bir kez sayar. Yeni kayıtlar aynı
    // transaction'da balance satırını güncelleyip bu alanı true yazar.
    balanceCounted: v.optional(v.boolean()),
  })
    .index('by_player_and_status', ['playerId', 'status'])
    .index('by_player_and_status_and_source', ['playerId', 'status', 'source'])
    .index('by_listingGameId_and_expiresAt', ['listingGameId', 'expiresAt'])
    .index('by_purchase', ['purchaseId'])
    .index('by_ad_reward', ['adRewardId']),

  adRewardIntents: defineTable({
    playerId: v.id('players'),
    listingGameId: v.string(),
    nonce: v.string(),
    dayKey: v.string(),
    expiresAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index('by_nonce', ['nonce'])
    .index('by_player_and_day', ['playerId', 'dayKey'])
    .index('by_player_day_pending', ['playerId', 'dayKey', 'completedAt', 'expiresAt'])
    .index('by_player_listing_pending', ['playerId', 'listingGameId', 'completedAt', 'expiresAt'])
    .index('by_expiresAt', ['expiresAt']),

  adRewardTransactions: defineTable({
    playerId: v.id('players'),
    intentId: v.id('adRewardIntents'),
    providerTransactionId: v.string(),
    dayKey: v.string(),
    verifiedAt: v.number(),
  })
    .index('by_provider_transaction', ['providerTransactionId'])
    .index('by_player_and_day', ['playerId', 'dayKey']),

  // Yöneticinin verdiği ek günlük reklam izleme hakları.
  adRewardAllowances: defineTable({
    playerId: v.id('players'),
    dayKey: v.string(),
    bonusSlots: v.number(),
    updatedAt: v.number(),
  }).index('by_player_and_day', ['playerId', 'dayKey']),

  // Araç ilanı şikâyetleri.
  reports: defineTable({
    listingGameId: v.string(),
    reporterId: v.id('players'),
    reason: v.string(),
    note: v.optional(v.string()),
    status: v.union(v.literal('open'), v.literal('reviewed')),
    // Moderasyon sonucu (şikâyetçiye bildirilir): alınan aksiyon + açıklama.
    resolutionAction: v.optional(v.union(v.literal('removed'), v.literal('warning'), v.literal('no_action'))),
    resolutionNote: v.optional(v.string()),
    resolvedByName: v.optional(v.string()),
    resolvedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index('by_listing', ['listingGameId'])
    .index('by_listing_reporter', ['listingGameId', 'reporterId'])
    .index('by_status', ['status'])
    .index('by_reporter', ['reporterId'])
    .index('by_reporter_createdAt', ['reporterId', 'createdAt']),

  // Bir ilan yönetici tarafından kapatıldığında, o ilana ait şikâyetleri
  // transaction sınırını aşmadan cursor ile sonuçlandıran kalıcı işler.
  listingReportCleanupJobs: defineTable({
    listingGameId: v.string(),
    status: v.union(v.literal('queued'), v.literal('running'), v.literal('completed'), v.literal('failed')),
    cursor: v.optional(v.string()),
    processed: v.number(),
    reviewed: v.number(),
    retryCount: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
  })
    .index('by_listingGameId', ['listingGameId'])
    .index('by_status_and_updatedAt', ['status', 'updatedAt']),

  // Araçların başından geçen olaylar (kaza, bakım, tramer işlenmesi vb.)
  vehicleEvents: defineTable({
    vehicleGameId: v.string(),
    // Kişisel olay akışı araçlar üzerinden sonradan türetilmez. Olay oluştuğu
    // anda ilgili oyuncuya bağlanır; böylece olaylar doğrudan ve doğru sırayla
    // sayfalanabilir. Eski kayıtlar migration tamamlanana kadar optional kalır.
    playerId: v.optional(v.id('players')),
    type: v.union(v.literal('accident'), v.literal('maintenance'), v.literal('milestone'), v.literal('admin_added'), v.literal('admin_removed')),
    title: v.string(),
    description: v.string(),
    damagedParts: v.optional(v.array(v.string())),
    accidentSeverity: v.optional(
      v.union(v.literal('light'), v.literal('medium'), v.literal('heavy'), v.literal('total_loss')),
    ),
    location: v.optional(v.string()), // İl, ilçe, mahalle bilgisi için
    createdAt: v.number(),
  })
    .index('by_vehicle', ['vehicleGameId'])
    .index('by_vehicle_type', ['vehicleGameId', 'type'])
    .index('by_playerId_and_createdAt', ['playerId', 'createdAt']),

  // Bir olay burada yalnızca ilgili oyuncunun kendi akışından gizlenir.
  // Asıl vehicleEvents kaydı, tramer ve araç kondisyonu kalıcı olarak korunur.
  hiddenVehicleEvents: defineTable({
    playerId: v.id('players'),
    eventId: v.id('vehicleEvents'),
    hiddenAt: v.number(),
  })
    .index('by_player', ['playerId'])
    .index('by_player_and_event', ['playerId', 'eventId']),

  // Profil ve galeri gibi kullanıcı tarafından düzenlenebilen içeriklerin şikâyetleri.
  contentReports: defineTable({
    targetType: v.union(v.literal('profile'), v.literal('gallery')),
    targetPlayerId: v.id('players'),
    targetLabel: v.string(),
    reporterId: v.id('players'),
    reason: v.string(),
    note: v.optional(v.string()),
    status: v.union(v.literal('open'), v.literal('reviewed')),
    resolutionAction: v.optional(v.union(v.literal('removed'), v.literal('warning'), v.literal('no_action'))),
    resolutionNote: v.optional(v.string()),
    resolvedByName: v.optional(v.string()),
    resolvedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index('by_status', ['status'])
    .index('by_reporter', ['reporterId'])
    .index('by_reporter_createdAt', ['reporterId', 'createdAt'])
    .index('by_subject', ['targetPlayerId'])
    .index('by_target_reporter', ['targetType', 'targetPlayerId', 'reporterId']),

  // Teklifler
  offers: defineTable({
    listingGameId: v.string(),
    vehicleGameId: v.string(),
    buyerId: v.id('players'),
    buyerName: v.string(),
    sellerType: v.union(v.literal('player'), v.literal('system')),
    sellerId: v.string(),
    sellerName: v.string(),
    askingPrice: v.number(),
    amount: v.number(),
    counterAmount: v.optional(v.number()),
    negotiationRound: v.optional(v.number()),
    status: v.union(
      v.literal('pending'),
      v.literal('countered'),
      v.literal('accepted'),
      v.literal('rejected'),
      v.literal('cancelled'),
      v.literal('expired'),
    ),
    paymentState: v.optional(v.union(v.literal('awaiting_buyer_funds'), v.literal('buyer_ready'))),
    paymentAmount: v.optional(v.number()),
    sellerAcceptedAt: v.optional(v.number()),
    fundsReadyNotificationCount: v.optional(v.number()),
    lastFundsReadyNotifiedAt: v.optional(v.number()),
    expiresAt: v.optional(v.number()),
    events: v.array(offerEvent),
    // Sonuçlanan teklif yalnızca kaldıran oyuncunun İşlem Merkezi'nden gizlenir.
    hiddenForIds: v.optional(v.array(v.string())),
    createdAt: v.number(),
    updatedAt: v.number(),
    summaryCounted: v.optional(v.boolean()),
  })
    .index('by_listing', ['listingGameId'])
    .index('by_listing_buyer', ['listingGameId', 'buyerId'])
    .index('by_listing_status', ['listingGameId', 'status'])
    .index('by_listing_buyer_status', ['listingGameId', 'buyerId', 'status'])
    .index('by_vehicle_status', ['vehicleGameId', 'status'])
    .index('by_buyer', ['buyerId'])
    .index('by_buyer_updatedAt', ['buyerId', 'updatedAt'])
    .index('by_buyer_status_updatedAt', ['buyerId', 'status', 'updatedAt'])
    .index('by_seller', ['sellerId'])
    .index('by_seller_updatedAt', ['sellerId', 'updatedAt'])
    .index('by_seller_status_updatedAt', ['sellerId', 'status', 'updatedAt']),

  // Oyuncular arası araç takası: teklif veren bir araç ve isteğe bağlı nakit sunar.
  tradeOffers: defineTable({
    listingGameId: v.string(),
    targetVehicleGameId: v.string(),
    offeredVehicleGameId: v.string(),
    proposerId: v.id('players'),
    proposerName: v.string(),
    recipientId: v.id('players'),
    recipientName: v.string(),
    targetVehicleTitle: v.string(),
    offeredVehicleTitle: v.string(),
    targetVehicleValue: v.number(),
    offeredVehicleValue: v.number(),
    offeredVehicleScrapHistory: v.boolean(),
    offeredVehiclePhotoStorageId: v.optional(v.id('_storage')),
    targetVehiclePhotoStorageId: v.optional(v.id('_storage')),
    cashAmount: v.number(),
    counterCashAmount: v.optional(v.number()),
    feeEstimate: v.number(),
    status: v.union(
      v.literal('pending'),
      v.literal('countered'),
      v.literal('accepted'),
      v.literal('rejected'),
      v.literal('cancelled'),
      v.literal('expired'),
    ),
    events: v.array(v.object({
      id: v.string(),
      type: v.string(),
      actorName: v.string(),
      cashAmount: v.optional(v.number()),
      createdAt: v.number(),
    })),
    hiddenForIds: v.optional(v.array(v.string())),
    expiresAt: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
    summaryCounted: v.optional(v.boolean()),
  })
    .index('by_listing', ['listingGameId'])
    .index('by_listing_status', ['listingGameId', 'status'])
    .index('by_listing_proposer_status_expiresAt', ['listingGameId', 'proposerId', 'status', 'expiresAt'])
    .index('by_proposer_updatedAt', ['proposerId', 'updatedAt'])
    .index('by_recipient_updatedAt', ['recipientId', 'updatedAt'])
    .index('by_proposer_status', ['proposerId', 'status'])
    .index('by_recipient_status', ['recipientId', 'status'])
    .index('by_offeredVehicle_status', ['offeredVehicleGameId', 'status'])
    .index('by_offeredVehicle_status_expiresAt', ['offeredVehicleGameId', 'status', 'expiresAt'])
    .index('by_targetVehicle_status', ['targetVehicleGameId', 'status'])
    .index('by_status_expiresAt', ['status', 'expiresAt']),

  // Galeri anlaşmaları: oyuncu ↔ galeri arasında araç alım/konsinye pazarlığı.
  // mode 'outright' = galeri aracı satın alır; 'consignment' = galeri adına satılır (komisyon).
  galleryDeals: defineTable({
    vehicleGameId: v.string(),
    galleryOwnerId: v.id('players'),
    galleryName: v.string(),
    sellerId: v.id('players'),
    sellerName: v.string(),
    mode: v.union(v.literal('outright'), v.literal('consignment')),
    initiatedBy: v.union(v.literal('seller'), v.literal('gallery')),
    buyRequestId: v.optional(v.id('buyRequests')),
    // outright: galerinin ödeyeceği fiyat. consignment: önerilen liste fiyatı.
    price: v.number(),
    commissionRate: v.optional(v.number()), // consignment
    counterPrice: v.optional(v.number()),
    counterCommissionRate: v.optional(v.number()),
    // Oyuncunun konsinye talebini iptal ederken galeriye aktarılan komisyon.
    // Eski kayıtlarla uyumluluk için alanlar opsiyoneldir.
    cancellationFeePaid: v.optional(v.number()),
    cancellationFeePaidAt: v.optional(v.number()),
    // Galeri davetleri ve sahibin konsinye teklifleri 24 saat sonra sona erer.
    expiresAt: v.optional(v.number()),
    status: v.union(
      v.literal('pending'),
      v.literal('countered'),
      v.literal('accepted'),
      v.literal('rejected'),
      v.literal('cancelled'),
      v.literal('expired'),
    ),
    events: v.array(
      v.object({
        id: v.string(),
        type: v.string(),
        actorName: v.string(),
        price: v.optional(v.number()),
        commissionRate: v.optional(v.number()),
        createdAt: v.number(),
      }),
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_gallery', ['galleryOwnerId'])
    .index('by_gallery_updatedAt', ['galleryOwnerId', 'updatedAt'])
    .index('by_seller', ['sellerId'])
    .index('by_seller_updatedAt', ['sellerId', 'updatedAt'])
    .index('by_vehicle', ['vehicleGameId'])
    .index('by_vehicle_status', ['vehicleGameId', 'status'])
    .index('by_vehicle_status_initiatedBy', ['vehicleGameId', 'status', 'initiatedBy'])
    .index('by_vehicle_status_mode', ['vehicleGameId', 'status', 'mode'])
    .index('by_buyRequest', ['buyRequestId']),

  galleryDealExpiryBackfill: defineTable({
    key: v.literal('v1'),
    status: v.union(v.literal('running'), v.literal('completed')),
    cursor: v.optional(v.string()),
    processed: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
  }).index('by_key', ['key']),

  // Galeri "aranıyor" ilanları: galeri belirli kriterde araç almak ister.
  buyRequests: defineTable({
    galleryOwnerId: v.id('players'),
    galleryName: v.string(),
    brand: v.optional(v.string()),
    model: v.optional(v.string()),
    minYear: v.optional(v.number()),
    maxYear: v.optional(v.number()),
    maxMileage: v.optional(v.number()),
    maxPrice: v.number(),
    note: v.optional(v.string()),
    status: v.union(v.literal('active'), v.literal('closed')),
    expiresAt: v.number(),
    createdAt: v.number(),
  })
    .index('by_gallery', ['galleryOwnerId'])
    .index('by_gallery_createdAt', ['galleryOwnerId', 'createdAt'])
    .index('by_gallery_status_createdAt', ['galleryOwnerId', 'status', 'createdAt'])
    .index('by_status', ['status'])
    .index('by_status_expiresAt', ['status', 'expiresAt']),

  wantedRequests: defineTable({
    buyerId: v.id('players'),
    buyerName: v.string(),
    brand: v.string(),
    model: v.string(),
    minYear: v.optional(v.number()),
    maxYear: v.optional(v.number()),
    maxMileage: v.optional(v.number()),
    price: v.number(),
    note: v.optional(v.string()),
    status: v.union(v.literal('active'), v.literal('closed'), v.literal('fulfilled')),
    closedReason: v.optional(v.union(v.literal('user_cancelled'), v.literal('expired'))),
    closedAt: v.optional(v.number()),
    vehicleGameId: v.optional(v.string()),
    createdAt: v.number(),
    expiresAt: v.number(),
  }).index('by_status_createdAt', ['status', 'createdAt'])
    .index('by_status_brand_createdAt', ['status', 'brand', 'createdAt'])
    .index('by_status_brand_expiresAt', ['status', 'brand', 'expiresAt'])
    .index('by_buyer_createdAt', ['buyerId', 'createdAt'])
    .index('by_buyer_status_expiresAt', ['buyerId', 'status', 'expiresAt'])
    .index('by_status_expiresAt', ['status', 'expiresAt']),

  wantedOffers: defineTable({
    requestId: v.id('wantedRequests'),
    sellerId: v.id('players'),
    sellerName: v.string(),
    vehicleGameId: v.string(),
    vehicleTitle: v.string(),
    price: v.number(),
    status: v.union(v.literal('pending'), v.literal('accepted'), v.literal('rejected')),
    createdAt: v.number(),
  }).index('by_request_status', ['requestId', 'status'])
    .index('by_seller_createdAt', ['sellerId', 'createdAt']),

  // Tamamlanan işlemler (defter)
  saleCelebrations: defineTable({
    sellerId: v.id('players'),
    transactionId: v.id('transactions'),
    vehicleTitle: v.string(),
    model3d: v.optional(v.string()),
    proceeds: v.number(),
    completedAt: v.number(),
    viewedAt: v.optional(v.number()),
    pending: v.boolean(),
  }).index('by_seller_pending', ['sellerId', 'pending']),

  purchaseCelebrations: defineTable({
    buyerId: v.id('players'),
    transactionId: v.id('transactions'),
    vehicleTitle: v.string(),
    model3d: v.optional(v.string()),
    price: v.number(),
    completedAt: v.number(),
    viewedAt: v.optional(v.number()),
    pending: v.boolean(),
  }).index('by_buyerId_and_pending', ['buyerId', 'pending'])
    .index('by_transactionId_and_buyerId', ['transactionId', 'buyerId']),

  auctions: defineTable({
    vehicleGameId: v.string(),
    sessionId: v.optional(v.id('auctionSessions')),
    sessionSlot: v.optional(v.number()),
    photoStorageId: v.optional(v.id('_storage')),
    source: v.union(v.literal('manual'), v.literal('automatic')),
    status: v.union(v.literal('scheduled'), v.literal('live'), v.literal('settled'), v.literal('unsold'), v.literal('cancelled')),
    lobbyOpensAt: v.optional(v.number()),
    participantCount: v.optional(v.number()),
    startNoticeSentAt: v.optional(v.number()),
    startsAt: v.number(),
    endsAt: v.number(),
    maxEndsAt: v.number(),
    openingPrice: v.number(),
    minimumIncrement: v.number(),
    currentPrice: v.number(),
    bidCount: v.number(),
    highestBidId: v.optional(v.id('auctionBids')),
    highestBidderId: v.optional(v.id('players')),
    transactionId: v.optional(v.id('transactions')),
    createdAt: v.number(),
    closedAt: v.optional(v.number()),
  })
    .index('by_status_startsAt', ['status', 'startsAt'])
    .index('by_status_endsAt', ['status', 'endsAt'])
    .index('by_vehicleGameId', ['vehicleGameId'])
    .index('by_vehicleGameId_status', ['vehicleGameId', 'status'])
    .index('by_session_slot', ['sessionId', 'sessionSlot'])
    .index('by_createdAt', ['createdAt']),
  auctionSessions: defineTable({
    dayKey: v.string(),
    revealAt: v.number(),
    startsAt: v.number(),
    auctionIds: v.array(v.id('auctions')),
    participantCount: v.optional(v.number()),
    status: v.union(v.literal('scheduled'), v.literal('live'), v.literal('finished'), v.literal('cancelled')),
    announcedAt: v.optional(v.number()),
    createdAt: v.number(),
  }).index('by_dayKey', ['dayKey'])
    .index('by_status_startsAt', ['status', 'startsAt'])
    .index('by_status_revealAt', ['status', 'revealAt']),
  auctionSessionParticipants: defineTable({
    sessionId: v.id('auctionSessions'),
    playerId: v.id('players'),
    rulesVersion: v.number(),
    joinedAt: v.number(),
  }).index('by_session_player', ['sessionId', 'playerId']),
  auctionSessionReminders: defineTable({
    sessionId: v.id('auctionSessions'),
    playerId: v.id('players'),
    createdAt: v.number(),
    remindedAt: v.optional(v.number()),
  }).index('by_session_player', ['sessionId', 'playerId'])
    .index('by_session', ['sessionId']),
  auctionSessionBroadcastJobs: defineTable({
    sessionId: v.id('auctionSessions'),
    kind: v.union(v.literal('announcement'), v.literal('cancellation')),
    cursor: v.optional(v.string()),
    done: v.boolean(),
    processed: v.number(),
    updatedAt: v.number(),
  }).index('by_done_updatedAt', ['done', 'updatedAt']),
  auctionBids: defineTable({
    auctionId: v.id('auctions'),
    playerId: v.id('players'),
    amount: v.number(),
    status: v.union(v.literal('active'), v.literal('outbid'), v.literal('won'), v.literal('refunded')),
    createdAt: v.number(),
  }).index('by_auction_createdAt', ['auctionId', 'createdAt'])
    .index('by_auction_player', ['auctionId', 'playerId']),
  auctionParticipants: defineTable({
    auctionId: v.id('auctions'),
    playerId: v.id('players'),
    rulesVersion: v.number(),
    joinedAt: v.number(),
  }).index('by_auction_player', ['auctionId', 'playerId'])
    .index('by_auction_joinedAt', ['auctionId', 'joinedAt']),
  auctionReminders: defineTable({
    auctionId: v.id('auctions'),
    playerId: v.id('players'),
    createdAt: v.number(),
    remindedAt: v.optional(v.number()),
  }).index('by_auction_player', ['auctionId', 'playerId'])
    .index('by_auction', ['auctionId']),
  auctionBroadcastJobs: defineTable({
    auctionId: v.id('auctions'),
    kind: v.union(v.literal('announcement'), v.literal('cancellation')),
    cursor: v.optional(v.string()),
    done: v.boolean(),
    processed: v.number(),
    updatedAt: v.number(),
  }).index('by_done_updatedAt', ['done', 'updatedAt']),
  auctionSettings: defineTable({
    key: v.literal('default'),
    enabled: v.boolean(),
    dailyMaximum: v.number(),
    generatedToday: v.number(),
    dayKey: v.string(),
    nextRunAt: v.number(),
    minIntervalMinutes: v.number(),
    maxIntervalMinutes: v.number(),
    durationMinutes: v.number(),
    minValue: v.number(),
    maxValue: v.number(),
    openingPercent: v.number(),
    minimumIncrement: v.number(),
    lastResult: v.optional(v.string()),
  }).index('by_key', ['key']),

  // Marka piyasası: fiyatlar sistem tarafından kotasyonlanır; oyuncular
  // birbirlerine hisse satmaz, bu nedenle düşük oyuncu sayısında da çalışır.
  brandMarkets: defineTable({
    brand: v.string(),
    price: v.number(),
    previousClose: v.number(),
    dayKey: v.string(),
    totalVolume: v.number(),
    lastCandledVolume: v.number(),
    history: v.array(v.number()),
    lastTickAt: v.number(),
    updatedAt: v.number(),
    formulaVersion: v.optional(v.number()),
    marketSignal: v.optional(v.number()),
    lastSignalAt: v.optional(v.number()),
    dataConfidence: v.optional(v.number()),
    vehicleVolume24h: v.optional(v.number()),
  }).index('by_brand', ['brand']),
  brandMarketRepairArchives: defineTable({
    brand: v.string(),
    originalId: v.id('brandMarkets'),
    originalData: v.any(),
    archivedAt: v.number(),
  }).index('by_originalId', ['originalId']),
  brandMarketCandles: defineTable({
    brand: v.string(),
    at: v.number(),
    price: v.number(),
    volume: v.number(),
    formulaVersion: v.optional(v.number()),
  }).index('by_brand_at', ['brand', 'at']),
  brandMarketActivityBuckets: defineTable({
    brand: v.string(),
    bucketAt: v.number(),
    shard: v.optional(v.number()),
    weightedSales: v.number(),
    grossSales: v.number(),
    priceRatioWeight: v.number(),
    weightedPriceRatioTotal: v.number(),
    listingDurationWeight: v.number(),
    weightedListingDurationHours: v.number(),
  }).index('by_brand_bucketAt', ['brand', 'bucketAt'])
    .index('by_brand_and_bucketAt_and_shard', ['brand', 'bucketAt', 'shard']),
  brandMarketNews: defineTable({
    brand: v.string(),
    title: v.string(),
    summary: v.string(),
    direction: v.union(v.literal('up'), v.literal('down')),
    impactBps: v.number(),
    createdAt: v.number(),
    formulaVersion: v.optional(v.number()),
  }).index('by_brand_createdAt', ['brand', 'createdAt'])
    .index('by_createdAt', ['createdAt']),
  brandPositions: defineTable({
    playerId: v.id('players'),
    brand: v.string(),
    quantity: v.number(),
    costBasis: v.number(),
    updatedAt: v.number(),
  }).index('by_player_brand', ['playerId', 'brand'])
    .index('by_player', ['playerId']),
  brandWatchlists: defineTable({
    playerId: v.id('players'),
    brand: v.string(),
    favorite: v.boolean(),
    alertsEnabled: v.boolean(),
    alertTargetPrice: v.optional(v.number()),
    alertDirection: v.optional(v.union(v.literal('up'), v.literal('down'))),
    alertTriggeredAt: v.optional(v.number()),
    updatedAt: v.number(),
  }).index('by_player_brand', ['playerId', 'brand'])
    .index('by_player', ['playerId'])
    .index('by_brand', ['brand']),
  brandTrades: defineTable({
    playerId: v.id('players'),
    brand: v.string(),
    side: v.union(v.literal('buy'), v.literal('sell')),
    quantity: v.number(),
    unitPrice: v.number(),
    gross: v.number(),
    fee: v.number(),
    net: v.number(),
    createdAt: v.number(),
  }).index('by_player_createdAt', ['playerId', 'createdAt'])
    .index('by_player_brand_createdAt', ['playerId', 'brand', 'createdAt'])
    .index('by_brand_createdAt', ['brand', 'createdAt']),

  transactions: defineTable({
    sellerAccounting: v.optional(v.object({ acquisition: v.number(), saleFees: v.number(), proceeds: v.number(), margin: v.number() })),
    listingGameId: v.string(),
    vehicleGameId: v.string(),
    buyerType: v.union(v.literal('player'), v.literal('system')),
    buyerId: v.string(),
    buyerName: v.string(),
    sellerType: v.union(v.literal('player'), v.literal('system')),
    sellerId: v.string(),
    sellerName: v.string(),
    price: v.number(),
    source: v.union(v.literal('listing'), v.literal('offer'), v.literal('direct'), v.literal('consignment'), v.literal('scrap'), v.literal('quick_sale'), v.literal('trade'), v.literal('admin_grant'), v.literal('auction'), v.literal('brokerage')),
    scrapDisposition: v.optional(v.union(v.literal('resale'), v.literal('parts'))),
    tradeGroupId: v.optional(v.string()),
    exchangedVehicleGameId: v.optional(v.string()),
    exchangedVehicleTitle: v.optional(v.string()),
    exchangedVehiclePhotoStorageId: v.optional(v.id('_storage')),
    tradeCashAmount: v.optional(v.number()),
    // Takastaki nakit farkını ödeyen oyuncu; eski kayıtlarda bulunmayabilir.
    tradeCashPayerId: v.optional(v.string()),
    tradeFee: v.optional(v.number()),
    vehicleTitle: v.optional(v.string()),
    // Galeri panosu araç/ilan belgesini tekrar okumadan marka ve satış süresini
    // hesaplasın diye denormalize edilir (satış anında yazılır, backfill ile taşınır).
    vehicleBrand: v.optional(v.string()),
    referenceMarketValue: v.optional(v.number()),
    marketSignalWeight: v.optional(v.number()),
    listingPublishedAt: v.optional(v.number()),
    vehiclePhotoStorageId: v.optional(v.id('_storage')),
    reviewRequestedAt: v.optional(v.number()),
    reviewPromptDismissedAt: v.optional(v.number()),
    // Konsinye satışta galeri komisyonu (varsa).
    commission: v.optional(v.number()),
    galleryId: v.optional(v.string()),
    completedAt: v.number(),
  })
    .index('by_buyer', ['buyerId'])
    .index('by_buyer_completedAt', ['buyerId', 'completedAt'])
    .index('by_buyer_listing', ['buyerId', 'listingGameId'])
    .index('by_listing_completedAt', ['listingGameId', 'completedAt'])
    .index('by_vehicle_completedAt', ['vehicleGameId', 'completedAt'])
    .index('by_completedAt', ['completedAt'])
    .index('by_seller', ['sellerId'])
    .index('by_seller_completedAt', ['sellerId', 'completedAt'])
    .index('by_gallery', ['galleryId'])
    .index('by_gallery_completedAt', ['galleryId', 'completedAt']),

  // Mesajlaşma — alıcı/satıcı arasında hazır cümlelerle güvenli sohbet.
  messageThreads: defineTable({
    participant1Id: v.string(), // Her zaman alfabetik olarak ilk gelen ID
    participant2Id: v.string(),
    participant1Name: v.string(),
    participant2Name: v.string(),
    // Sohbeti "sil" = yalnızca bu kullanıcının listesinden gizle (yeni mesajda geri döner).
    hiddenForIds: v.optional(v.array(v.string())),
    activeListingGameId: v.optional(v.string()),
    messages: v.array(
      v.object({
        id: v.string(),
        presetId: v.string(),
        text: v.string(),
        senderId: v.string(),
        senderName: v.string(),
        sentAt: v.number(),
        readByIds: v.array(v.string()),
        listingGameId: v.optional(v.string()),
        listingTitle: v.optional(v.string()),
      }),
    ),
    messagesNormalizedAt: v.optional(v.number()),
    participant1UnreadCount: v.optional(v.number()),
    participant2UnreadCount: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
    summaryCounted: v.optional(v.boolean()),
  })
    .index('by_pair', ['participant1Id', 'participant2Id'])
    .index('by_p1_updatedAt', ['participant1Id', 'updatedAt'])
    .index('by_p2_updatedAt', ['participant2Id', 'updatedAt']),

  marketMessages: defineTable({
    threadId: v.id('messageThreads'),
    messageId: v.string(),
    presetId: v.string(),
    text: v.string(),
    senderId: v.string(),
    senderName: v.string(),
    sentAt: v.number(),
    readByIds: v.array(v.string()),
    listingGameId: v.optional(v.string()),
    listingTitle: v.optional(v.string()),
  })
    .index('by_thread_sentAt', ['threadId', 'sentAt'])
    .index('by_thread_messageId', ['threadId', 'messageId'])
    .index('by_thread_listing_sentAt', ['threadId', 'listingGameId', 'sentAt']),

  // Serbest metin yazılabilen destek sistemi
  supportThreads: defineTable({
    playerId: v.id('players'),
    playerName: v.string(),
    adminId: v.optional(v.id('players')), // İlgilenen admin
    status: v.union(v.literal('open'), v.literal('closed')),
    hiddenForPlayerAt: v.optional(v.number()),
    unreadForAdmin: v.optional(v.number()),
    unreadForPlayer: v.optional(v.number()),
    messages: v.array(
      v.object({
        id: v.string(),
        text: v.string(),
        senderRole: v.union(v.literal('player'), v.literal('admin')),
        sentAt: v.number(),
        readByAdmin: v.boolean(),
        readByPlayer: v.boolean(),
      }),
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
    summaryCounted: v.optional(v.boolean()),
  })
    .index('by_player', ['playerId'])
    .index('by_player_status', ['playerId', 'status'])
    .index('by_admin', ['adminId'])
    .index('by_status', ['status'])
    .index('by_updatedAt', ['updatedAt']),

  supportMessages: defineTable({
    threadId: v.id('supportThreads'),
    text: v.string(),
    senderRole: v.union(v.literal('player'), v.literal('admin')),
    sentAt: v.number(),
    readByAdmin: v.boolean(),
    readByPlayer: v.boolean(),
  })
    .index('by_thread', ['threadId'])
    .index('by_thread_sentAt', ['threadId', 'sentAt']),

  // Doğrulanmış ödüllü reklam veya paket hakkıyla yapılan öne çıkarmalar.
  promotions: defineTable({
    playerId: v.id('players'),
    listingGameId: v.string(),
    dayKey: v.string(),
    expiresAt: v.number(),
    createdAt: v.number(),
  })
    .index('by_player', ['playerId'])
    .index('by_player_day', ['playerId', 'dayKey'])
    .index('by_player_expiresAt', ['playerId', 'expiresAt']),

  // Favoriler
  favorites: defineTable({
    playerId: v.id('players'),
    listingGameId: v.string(),
    vehicleGameId: v.string(),
    title: v.string(),
    priceAtSave: v.number(),
    savedAt: v.number(),
  })
    .index('by_player', ['playerId'])
    .index('by_player_savedAt', ['playerId', 'savedAt'])
    .index('by_listing', ['listingGameId'])
    .index('by_player_listing', ['playerId', 'listingGameId']),

  listingStats: defineTable({
    listingGameId: v.string(),
    viewCount: v.number(),
    // Eski satırlarda backfill tamamlanana kadar opsiyonel kalır.
    favoriteCount: v.optional(v.number()),
    recentViewerIds: v.optional(v.array(v.id('players'))),
    lastViewedAt: v.number(),
  }).index('by_listing', ['listingGameId']),

  // Fiyat alarmları
  priceAlerts: defineTable({
    playerId: v.id('players'),
    listingGameId: v.string(),
    vehicleGameId: v.string(),
    title: v.string(),
    targetPrice: v.number(),
    active: v.boolean(),
    triggeredAt: v.optional(v.number()),
    // Aynı fiyat düşüşü için genel favori bildiriminin de
    // gönderilmesini engelleyen, kalıcı fan-out işi kimliği.
    triggeredByFanoutJobId: v.optional(v.id('notificationFanoutJobs')),
    createdAt: v.number(),
  })
    .index('by_player', ['playerId'])
    .index('by_player_createdAt', ['playerId', 'createdAt'])
    .index('by_listing', ['listingGameId'])
    .index('by_listing_and_active_and_targetPrice', ['listingGameId', 'active', 'targetPrice'])
    .index('by_player_listing', ['playerId', 'listingGameId']),

  // Admin duyuruları. Aktif olanlar her oyuncunun ana sayfasının en üstünde
  // görünür. kind='poll' ise oyuncular seçeneklerden birini oylayabilir
  // (yol haritası / gelecek özellik anketi).
  announcements: defineTable({
    title: v.string(),
    body: v.string(),
    kind: v.union(v.literal('info'), v.literal('poll')),
    options: v.optional(v.array(v.string())),
    pollCounts: v.optional(v.array(v.number())),
    totalVotes: v.optional(v.number()),
    active: v.boolean(),
    createdById: v.id('players'),
    createdByName: v.string(),
    createdAt: v.number(),
    closedAt: v.optional(v.number()),
  })
    .index('by_active', ['active'])
    .index('by_created', ['createdAt']),

  // Anket oyları — oyuncu başına tek oy (değiştirilebilir).
  announcementVotes: defineTable({
    announcementId: v.id('announcements'),
    playerId: v.id('players'),
    optionIndex: v.number(),
    createdAt: v.number(),
  })
    .index('by_announcement', ['announcementId'])
    .index('by_announcement_player', ['announcementId', 'playerId']),

  // Admin denetim günlüğü: para/XP/seviye/araç hediyesi, rol değişikliği ve toplu
  // işlemler burada kalıcı kaydedilir. Ekonomiye dışarıdan yapılan her müdahalenin
  // izlenebilir olması için silinmez.
  adminActions: defineTable({
    adminId: v.id('players'),
    adminName: v.string(),
    action: v.string(), // grant_cash | grant_xp | set_level | grant_vehicle | set_role | broadcast
    targetPlayerId: v.optional(v.id('players')),
    targetName: v.optional(v.string()),
    amount: v.optional(v.number()),
    detail: v.optional(v.string()),
    note: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index('by_created', ['createdAt'])
    .index('by_admin', ['adminId'])
    .index('by_target', ['targetPlayerId']),

  adminOperationKeys: defineTable({
    adminId: v.id('players'),
    idempotencyKey: v.string(),
    operation: v.union(v.literal('add_vehicle'), v.literal('archive_vehicle')),
    targetPlayerId: v.id('players'),
    vehicleGameId: v.string(),
    requestFingerprint: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index('by_admin_key', ['adminId', 'idempotencyKey'])
    .index('by_createdAt', ['createdAt']),

  // Admin tarafından başlatılan sistem pazarı üretim işleri. Cursor ve konum
  // alanları her küçük batch sonunda güncellenir; iş güvenle kaldığı yerden sürer.
  systemGenerationJobs: defineTable({
    idempotencyKey: v.string(),
    requestedBy: v.id('players'),
    requestedByName: v.string(),
    status: v.union(v.literal('queued'), v.literal('running'), v.literal('completed')),
    targetPerYear: v.number(),
    batchSize: v.number(),
    catalogCursor: v.optional(v.string()),
    currentCatalogId: v.optional(v.id('vehicleCatalog')),
    yearIndex: v.number(),
    slotIndex: v.number(),
    processed: v.number(),
    created: v.number(),
    skipped: v.number(),
    currentBrand: v.optional(v.string()),
    currentModel: v.optional(v.string()),
    currentYear: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index('by_idempotencyKey', ['idempotencyKey'])
    .index('by_status', ['status'])
    .index('by_createdAt', ['createdAt']),

  // Admin panelindeki serbest rastgele ilan üretimi de tek büyük mutation yerine
  // küçük, tekrar başlatılabilir batch'ler halinde yürür.
  randomListingGenerationJobs: defineTable({
    idempotencyKey: v.string(),
    requestedBy: v.id('players'),
    requestedByName: v.string(),
    status: v.union(v.literal('queued'), v.literal('running'), v.literal('completed'), v.literal('cancelled')),
    items: v.array(v.object({ catalogId: v.id('vehicleCatalog'), photoSequence: v.number() })),
    cursor: v.number(),
    batchSize: v.number(),
    created: v.number(),
    failed: v.optional(v.number()),
    lastError: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index('by_idempotencyKey', ['idempotencyKey'])
    .index('by_status', ['status'])
    .index('by_createdAt', ['createdAt']),

  // Bir katalog modeli/yıl/hedef slotu yalnızca bir kez üretilebilir. Bu kayıt,
  // tamamlanmış bir iş yeni anahtarla tekrar başlatılsa da çoğalmayı engeller.
  systemGenerationSlots: defineTable({
    slotKey: v.string(),
    catalogId: v.id('vehicleCatalog'),
    year: v.number(),
    slot: v.number(),
    vehicleGameId: v.string(),
    listingGameId: v.string(),
    createdAt: v.number(),
    replacementCount: v.optional(v.number()),
    lastCheckedAt: v.optional(v.number()),
    lastReplenishedAt: v.optional(v.number()),
    lastReplenishmentSource: v.optional(v.union(v.literal('deletion_pool'), v.literal('generated'))),
    lastError: v.optional(v.string()),
    lastErrorAt: v.optional(v.number()),
  })
    .index('by_slotKey', ['slotKey'])
    .index('by_catalogId', ['catalogId'])
    .index('by_listingGameId', ['listingGameId']),

  // Otomatik sistem pazarı ikmal taramasının tekil, cursor tabanlı durumu.
  systemReplenishmentState: defineTable({
    key: v.string(),
    status: v.union(v.literal('idle'), v.literal('running')),
    runId: v.optional(v.string()),
    cursor: v.optional(v.string()),
    triggerReason: v.optional(v.union(v.literal('cron'), v.literal('listing_closed'), v.literal('admin'), v.literal('continuation'))),
    processed: v.number(),
    reusedFromPool: v.number(),
    generated: v.number(),
    errors: v.number(),
    totalReplacements: v.number(),
    lastStartedAt: v.optional(v.number()),
    lastHeartbeatAt: v.optional(v.number()),
    lastCompletedAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
    lastErrorAt: v.optional(v.number()),
  }).index('by_key', ['key']),

  // Oyuncu ilanlarını değerlendiren Sistem Alıcısı. Kayıt yoksa bot kapalıdır.
  systemBuyerSettings: defineTable({
    key: v.string(), enabled: v.boolean(), minimumAgeMinutes: v.number(),
    purchaseProbabilityPercent: v.number(), maximumAskPercent: v.number(),
    affordableMarketValueLimit: v.optional(v.number()), affordableExtraPercent: v.optional(v.number()),
    dailyMaximum: v.number(), dailyBudget: v.number(), resaleDelayMinutes: v.number(),
    directPurchaseEnabled: v.boolean(), offerEnabled: v.boolean(), offerMaximumAskPercent: v.number(),
    offerProbabilityPercent: v.number(), notifyOnOffer: v.boolean(),
    reservedBudget: v.number(), reservedCount: v.number(),
    cursor: v.optional(v.string()), dayKey: v.string(), boughtToday: v.number(), spentToday: v.number(),
    updatedAt: v.number(),
    enabledAt: v.optional(v.number()),
    legacyScanStartedAt: v.optional(v.number()),
    dryRun: v.optional(v.boolean()),
    stageProbabilities: v.optional(v.array(v.number())),
  }).index('by_key', ['key']),
  systemBuyerDecisions: defineTable({
    listingGameId: v.string(), vehicleGameId: v.string(), sellerId: v.id('players'),
    status: v.union(v.literal('skipped'), v.literal('watching'), v.literal('manual_review'), v.literal('offered'), v.literal('declined'), v.literal('expired'), v.literal('bought'), v.literal('listed')),
    reason: v.string(), price: v.optional(v.number()), initialOfferPrice: v.optional(v.number()),
    askingPrice: v.optional(v.number()),
    counterPrice: v.optional(v.number()), counteredAt: v.optional(v.number()), marketValue: v.number(),
    attemptedStages: v.optional(v.array(v.number())),
    decidedAt: v.number(), expiresAt: v.optional(v.number()),
    resaleAt: v.optional(v.number()), resaleListingGameId: v.optional(v.string()),
  }).index('by_listingGameId', ['listingGameId'])
    .index('by_status_resaleAt', ['status', 'resaleAt'])
    .index('by_status_expiresAt', ['status', 'expiresAt'])
    .index('by_status_decidedAt', ['status', 'decidedAt'])
    .index('by_seller_status_decidedAt', ['sellerId', 'status', 'decidedAt'])
    .index('by_decidedAt', ['decidedAt']),

  systemSellerSettings: defineTable({
    key: v.literal('default'), enabled: v.boolean(), dryRun: v.boolean(),
    minimumReplySeconds: v.number(), maximumReplySeconds: v.number(),
    autoInspection: v.boolean(), followupLimit: v.number(),
    tradeAutoAccept: v.boolean(),
    bands: v.array(v.object({ firstCounterPercent: v.number(), floorPercent: v.number(), maxLossPercent: v.number() })),
    updatedAt: v.number(),
  }).index('by_key', ['key']),
  systemSellerControls: defineTable({
    listingGameId: v.string(), mode: v.union(v.literal('auto'), v.literal('manual')),
    updatedAt: v.number(), updatedBy: v.id('players'),
  }).index('by_listing', ['listingGameId']),
  systemSellerActions: defineTable({
    listingGameId: v.string(), kind: v.string(), actor: v.union(v.literal('bot'), v.literal('admin')),
    outcome: v.string(), reason: v.string(), amount: v.optional(v.number()),
    offerId: v.optional(v.id('offers')), tradeOfferId: v.optional(v.id('tradeOffers')),
    threadId: v.optional(v.id('messageThreads')), buyerId: v.optional(v.id('players')),
    createdAt: v.number(),
  }).index('by_createdAt', ['createdAt'])
    .index('by_listing_createdAt', ['listingGameId', 'createdAt']),

  // Haftalık görev ödül talepleri (hangi görevlerin o hafta alındığı). İlerleme
  // transaction'lardan canlı hesaplanır; burada yalnızca alınan görevler tutulur.
  weeklyMissionClaims: defineTable({
    playerId: v.id('players'),
    weekKey: v.number(),
    claimedIds: v.array(v.string()),
    updatedAt: v.number(),
  }).index('by_player', ['playerId']),

  weeklyBrandWeeks: defineTable({
    weekKey: v.number(),
    brands: v.array(v.string()),
    availableAtStart: v.array(v.number()),
    candidatePool: v.optional(v.array(v.object({ brand: v.string(), available: v.number() }))),
    createdAt: v.number(),
  }).index('by_weekKey', ['weekKey']),

  weeklyBrandChanges: defineTable({
    weekKey: v.number(), oldBrand: v.string(), newBrand: v.string(),
    oldAvailable: v.number(), newAvailable: v.number(), reason: v.string(),
    changedBy: v.id('players'), changedByName: v.string(), changedAt: v.number(),
  }).index('by_week_changedAt', ['weekKey', 'changedAt']),

  weeklyBrandPlayers: defineTable({
    playerId: v.id('players'),
    weekKey: v.number(),
    tier: v.union(v.literal('starter'), v.literal('developing'), v.literal('experienced'), v.literal('expert')),
    missionBrands: v.optional(v.array(v.string())),
    availableAtStart: v.optional(v.array(v.number())),
    claimedBrands: v.array(v.string()),
    bonusClaimed: v.boolean(),
    settledAt: v.optional(v.number()),
    updatedAt: v.number(),
  }).index('by_player_week', ['playerId', 'weekKey'])
    .index('by_player_settledAt', ['playerId', 'settledAt']),

  weeklyBrandPurchases: defineTable({
    playerId: v.id('players'),
    weekKey: v.number(),
    brand: v.string(),
    vehicleGameId: v.string(),
    transactionId: v.id('transactions'),
    completedAt: v.number(),
  }).index('by_player_week_brand', ['playerId', 'weekKey', 'brand'])
    .index('by_player_week_vehicle', ['playerId', 'weekKey', 'vehicleGameId']),

  tkWallets: defineTable({
    playerId: v.id('players'),
    balance: v.number(),
    seals: v.number(),
    updatedAt: v.number(),
  }).index('by_playerId', ['playerId']),

  tkLedger: defineTable({
    playerId: v.id('players'),
    eventKey: v.string(),
    kind: v.union(v.literal('mission'), v.literal('weekly_bonus'), v.literal('seal_exchange'), v.literal('collectible_purchase'), v.literal('chest_purchase'), v.literal('admin_grant'), v.literal('battle_pass')),
    amount: v.number(),
    balanceAfter: v.number(),
    createdAt: v.number(),
  }).index('by_eventKey', ['eventKey'])
    .index('by_player_createdAt', ['playerId', 'createdAt']),

  tkFeatureSettings: defineTable({
    key: v.literal('tk-token'),
    enabled: v.boolean(),
    updatedAt: v.number(),
  }).index('by_key', ['key']),

  releaseFeatureControls: defineTable({
    key: v.union(v.literal('brokerage'), v.literal('battle_pass'), v.literal('tk_event')),
    enabled: v.boolean(),
    updatedAt: v.number(),
    updatedBy: v.id('players'),
  }).index('by_key', ['key']),

  tkShopStats: defineTable({
    key: v.literal('tk-shop'),
    sales: v.number(),
    spentTokens: v.number(),
    updatedAt: v.number(),
  }).index('by_key', ['key']),

  tkShopOffers: defineTable({
    vehicle: tkOfferVehicle,
    collectionKey: v.string(),
    collectibleOnly: v.optional(v.boolean()),
    price: v.number(), requiredSeals: v.number(), stock: v.number(), sold: v.number(),
    published: v.boolean(), startsAt: v.optional(v.number()), endsAt: v.optional(v.number()),
    createdAt: v.number(), updatedAt: v.number(),
  }).index('by_collectionKey', ['collectionKey'])
    .index('by_published', ['published']),

  tkShopSales: defineTable({
    offerId: v.optional(v.id('tkShopOffers')),
    playerId: v.id('players'), vehicleGameId: v.string(),
    serialNumber: v.optional(v.string()), price: v.number(), purchasedAt: v.number(),
  }).index('by_offer_purchasedAt', ['offerId', 'purchasedAt'])
    .index('by_offer_player', ['offerId', 'playerId'])
    .index('by_player_purchasedAt', ['playerId', 'purchasedAt'])
    .index('by_purchasedAt', ['purchasedAt']),

  tkChestConfigs: defineTable({
    tier: v.union(v.literal('city'), v.literal('garage'), v.literal('prestige')),
    name: v.optional(v.string()), artworkStorageId: v.optional(v.id('_storage')),
    price: v.number(), published: v.boolean(), version: v.number(), updatedAt: v.number(),
  }).index('by_tier', ['tier']),

  tkChestEntries: defineTable({
    tier: v.union(v.literal('city'), v.literal('garage'), v.literal('prestige')),
    catalogId: v.id('vehicleCatalog'), weight: v.number(),
    template: v.optional(v.object({
      minYear: v.number(), maxYear: v.number(),
      minMileage: v.number(), maxMileage: v.number(),
      minCondition: v.number(), maxCondition: v.number(),
    })),
    snapshot: v.optional(v.object({
      brand: v.string(), model: v.string(), category: v.string(), bodyType: v.string(),
      defaultFuel: v.string(), defaultTransmission: v.string(), model3d: v.string(),
      photoStorageId: v.id('_storage'), baseMarketValue: v.number(),
      yearsData: v.optional(v.array(v.object({ year: v.number(), marketValue: v.number() }))),
    })),
  }).index('by_tier', ['tier']),

  tkChestOpens: defineTable({
    playerId: v.id('players'), requestId: v.string(),
    tier: v.union(v.literal('city'), v.literal('garage'), v.literal('prestige')),
    configVersion: v.number(), price: v.number(),
    catalogId: v.id('vehicleCatalog'), weight: v.number(),
    vehicleGameId: v.string(), openedAt: v.number(), balanceAfter: v.number(),
    // Older openings have no deliveryState; they were delivered by open itself.
    deliveryState: v.optional(v.union(v.literal('pending'), v.literal('delivered'))),
    deliveredAt: v.optional(v.number()),
    inventoryId: v.optional(v.id('battlePassChestInventory')),
    conditionRange: v.optional(v.object({ min: v.number(), max: v.number() })),
    reward: v.optional(v.object({
      brand: v.string(), model: v.string(), model3d: v.string(), category: v.string(),
      year: v.number(), mileage: v.number(), marketValue: v.number(),
      bodyType: v.optional(v.string()), fuel: v.optional(v.string()), transmission: v.optional(v.string()),
      photoStorageId: v.id('_storage'),
    })),
  }).index('by_player_requestId', ['playerId', 'requestId'])
    .index('by_player_deliveryState_openedAt', ['playerId', 'deliveryState', 'openedAt'])
    .index('by_vehicleGameId', ['vehicleGameId'])
    .index('by_player_openedAt', ['playerId', 'openedAt'])
    .index('by_tier_openedAt', ['tier', 'openedAt']),

  tkChestStats: defineTable({
    tier: v.union(v.literal('city'), v.literal('garage'), v.literal('prestige')),
    opened: v.number(), spentTokens: v.number(), updatedAt: v.number(),
  }).index('by_tier', ['tier']),

  battlePassSeasons: defineTable({
    key: v.string(),
    title: v.string(),
    status: v.union(v.literal('draft'), v.literal('active'), v.literal('ended')),
    startsAt: v.number(), endsAt: v.number(),
    updatedAt: v.number(), updatedBy: v.id('players'),
  }).index('by_key', ['key']).index('by_status', ['status']),

  battlePassSeasonChests: defineTable({
    seasonId: v.id('battlePassSeasons'),
    tier: v.union(v.literal('city'), v.literal('garage')),
    configVersion: v.number(), entries: v.array(bpChestEntry),
  }).index('by_season_tier', ['seasonId', 'tier']),

  battlePassProgress: defineTable({
    playerId: v.id('players'), seasonId: v.id('battlePassSeasons'),
    xp: v.number(), updatedAt: v.number(),
  }).index('by_player_season', ['playerId', 'seasonId']),

  battlePassXpEvents: defineTable({
    playerId: v.id('players'), seasonId: v.id('battlePassSeasons'),
    eventKey: v.string(), kind: v.string(), amount: v.number(), createdAt: v.number(),
  }).index('by_eventKey', ['eventKey'])
    .index('by_player_season', ['playerId', 'seasonId']),

  battlePassClaims: defineTable({
    playerId: v.id('players'), seasonId: v.id('battlePassSeasons'),
    level: v.number(), claimedAt: v.number(),
  }).index('by_player_season_level', ['playerId', 'seasonId', 'level']),

  battlePassChestInventory: defineTable({
    playerId: v.id('players'), seasonId: v.optional(v.id('battlePassSeasons')),
    level: v.optional(v.number()), tier: v.union(v.literal('city'), v.literal('garage'), v.literal('prestige')),
    source: v.optional(v.union(v.literal('shop'), v.literal('battle_pass'), v.literal('rewarded_ad'))),
    purchasePrice: v.optional(v.number()), purchaseRequestId: v.optional(v.string()),
    poolEntries: v.optional(v.array(bpChestEntry)),
    configVersion: v.number(),
    catalogId: v.id('vehicleCatalog'), weight: v.number(),
    template: bpChestEntry.fields.template,
    snapshot: bpChestEntry.fields.snapshot,
    grantedAt: v.number(), openedAt: v.optional(v.number()),
    requestId: v.optional(v.string()),
  }).index('by_player', ['playerId'])
    .index('by_player_openedAt', ['playerId', 'openedAt'])
    .index('by_player_purchaseRequestId', ['playerId', 'purchaseRequestId'])
    .index('by_player_season_level', ['playerId', 'seasonId', 'level']),

  tkChestAdDays: defineTable({
    playerId: v.id('players'), dayKey: v.string(), nonce: v.string(), accountToken: v.string(),
    expiresAt: v.number(), completedAt: v.optional(v.number()),
    providerTransactionId: v.optional(v.string()), inventoryId: v.optional(v.id('battlePassChestInventory')),
  }).index('by_player_day', ['playerId', 'dayKey'])
    .index('by_nonce', ['nonce'])
    .index('by_provider_transaction', ['providerTransactionId']),

  // Haftalık görev ilerlemesi artık işlem tablosunu tekrar tekrar taramak yerine
  // her satışla aynı transaction içinde güncellenir. Yeni tablo olduğu için eski
  // kayıtları zorunlu alan ekleyerek bozmaz; aşağıdaki backfill durumu geçişi
  // kesintisiz ve kaldığı yerden devam ettirilebilir yapar.
  weeklyPlayerMetrics: defineTable({
    playerId: v.id('players'),
    weekKey: v.number(),
    buyCount: v.number(),
    sellCount: v.number(),
    tradeCount: v.number(),
    volume: v.number(),
    limitedTradeCount: v.number(),
    limitedBuyCount: v.number(),
    limitedSellCount: v.number(),
    updatedAt: v.number(),
  })
    .index('by_playerId', ['playerId'])
    .index('by_weekKey_and_playerId', ['weekKey', 'playerId']),

  // Aynı araç aynı hafta aynı görev metriğine yalnızca bir kez katkı yapar.
  // Dedupe kaydı sayaçla aynı transaction'da yazıldığı için backfill/retry güvenlidir.
  weeklyMissionVehicleEvents: defineTable({
    dedupeKey: v.string(),
    playerId: v.id('players'),
    weekKey: v.number(),
    metric: v.union(v.literal('buy'), v.literal('sell'), v.literal('limitedTrade')),
    vehicleGameId: v.string(),
    price: v.number(),
    occurredAt: v.number(),
  })
    .index('by_dedupeKey', ['dedupeKey'])
    .index('by_weekKey_and_playerId', ['weekKey', 'playerId'])
    .index('by_playerId', ['playerId']),

  weeklyMissionMetricsBackfill: defineTable({
    key: v.string(),
    status: v.union(v.literal('running'), v.literal('completed')),
    cursor: v.optional(v.string()),
    processed: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
  }).index('by_key', ['key']),

  weeklyLeaderboardStats: defineTable({
    weekKey: v.number(),
    playerId: v.id('players'),
    points: v.number(),
    profit: v.number(),
    volume: v.number(),
    sales: v.number(),
    buys: v.optional(v.number()),
    xp: v.number(),
    missionCompletions: v.number(),
    trades: v.number(),
    tieBreaker: v.number(),
    league: v.optional(v.union(v.literal('bronze'), v.literal('silver'), v.literal('gold'), v.literal('platinum'), v.literal('legend'))),
    group: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index('by_playerId', ['playerId'])
    .index('by_weekKey_and_playerId', ['weekKey', 'playerId'])
    .index('by_weekKey_and_league_and_group_and_points', ['weekKey', 'league', 'group', 'points', 'tieBreaker'])
    .index('by_weekKey_and_points_and_tieBreaker', ['weekKey', 'points', 'tieBreaker']),

  weeklyLeaderboardGroups: defineTable({
    weekKey: v.number(),
    league: v.union(v.literal('bronze'), v.literal('silver'), v.literal('gold'), v.literal('platinum'), v.literal('legend')),
    group: v.number(),
    memberCount: v.number(),
    createdAt: v.number(),
  })
    .index('by_weekKey', ['weekKey'])
    .index('by_weekKey_and_league_and_group', ['weekKey', 'league', 'group']),

  weeklyLeaderboardRuns: defineTable({
    weekKey: v.number(),
    status: v.union(v.literal('running'), v.literal('completed')),
    processedCount: v.number(),
    startedAt: v.number(),
    completedAt: v.optional(v.number()),
  }).index('by_weekKey', ['weekKey']),

  weeklyLeaderboardRewards: defineTable({
    weekKey: v.number(),
    playerId: v.id('players'),
    rank: v.number(),
    points: v.number(),
    cash: v.number(),
    xp: v.number(),
    badgeId: v.optional(v.string()),
    league: v.optional(v.union(v.literal('bronze'), v.literal('silver'), v.literal('gold'), v.literal('platinum'), v.literal('legend'))),
    group: v.optional(v.number()),
    movement: v.optional(v.union(v.literal('promote'), v.literal('stay'), v.literal('demote'))),
    nextLeague: v.optional(v.union(v.literal('bronze'), v.literal('silver'), v.literal('gold'), v.literal('platinum'), v.literal('legend'))),
    createdAt: v.number(),
  })
    .index('by_weekKey_and_playerId', ['weekKey', 'playerId'])
    .index('by_weekKey_and_rank', ['weekKey', 'rank'])
    .index('by_weekKey_and_league_and_group_and_rank', ['weekKey', 'league', 'group', 'rank'])
    .index('by_playerId_and_weekKey', ['playerId', 'weekKey']),

  // Günlük giriş ödülü takvimi (7 günlük döngü, streak). lastClaimDay = gerçek takvim günü indeksi.
  dailyRewards: defineTable({
    playerId: v.id('players'),
    lastClaimDay: v.number(),
    dayIndex: v.number(), // 1..7 döngüdeki konum
    updatedAt: v.number(),
  }).index('by_player', ['playerId']),

  // Günlük şans çarkı. Oyuncu başına tek satır tutulur; sonuç ve ödül sunucuda
  // belirlenir. lastSpinDay İstanbul takvim günüdür.
  dailyWheelSpins: defineTable({
    playerId: v.id('players'),
    lastSpinDay: v.number(),
    rewardIndex: v.number(),
    updatedAt: v.number(),
  }).index('by_player', ['playerId']),
  dailyWheelAdIntents: defineTable({
    playerId: v.id('players'), dayIndex: v.number(), nonce: v.string(),
    expiresAt: v.number(), completedAt: v.optional(v.number()),
    rewardIndex: v.optional(v.number()), accountToken: v.optional(v.string()),
    providerTransactionId: v.optional(v.string()),
  }).index('by_player_day', ['playerId', 'dayIndex'])
    .index('by_nonce', ['nonce'])
    .index('by_provider_transaction', ['providerTransactionId'])
    .index('by_player', ['playerId']),

  // Aksiyon başına kaba hız sınırı (spam/abuse koruması). key = `${playerId}:${action}`.
  rateLimits: defineTable({
    key: v.string(),
    count: v.number(),
    windowStart: v.number(),
  })
    .index('by_key', ['key'])
    // Süresi geçmiş satırların cron ile temizlenebilmesi için.
    .index('by_windowStart', ['windowStart']),

  // Kimlik doğrulama denemeleri. Oturum açılmadan çağrılan yüzeyler (giriş, kayıt,
  // hesap kurtarma) oyuncu kimliğine bağlanamadığı için ayrı tutulur: sayaç
  // kullanıcı adı bazlıdır ve ardışık başarısızlıkta üstel gecikme uygular.
  // Hesap KİLİTLENMEZ — aksi hâlde saldırgan başkasının hesabını kasten
  // kilitleyebilirdi. Doğru şifre girildiği anda kayıt silinir.
  authAttempts: defineTable({
    key: v.string(),
    failures: v.number(),
    windowStart: v.number(),
    windowCount: v.number(),
    nextAttemptAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_key', ['key'])
    .index('by_updatedAt', ['updatedAt']),

  // İnsan doğrulama kanıtları hız sınırı değildir: her JTI, süresi dolana kadar
  // kalıcı biçimde yalnız bir kez tüketilebilir. Ayrı tablo, kayan pencere
  // hesaplarının aynı kanıtı yeniden kabul etmesini önler.
  consumedAuthProofs: defineTable({
    proofId: v.string(),
    expiresAt: v.number(),
    consumedAt: v.number(),
  })
    .index('by_proofId', ['proofId'])
    .index('by_expiresAt', ['expiresAt']),

  // Hesap kurtarma kodu. E-posta sağlayıcısı kullanılmadığı için şifre sıfırlama
  // kayıt anında bir kez gösterilen, tek kullanımlık koda dayanır. Kodun kendisi
  // asla saklanmaz; yalnızca Scrypt özeti tutulur.
  accountRecoveryCodes: defineTable({
    userId: v.id('users'),
    codeHash: v.string(),
    createdAt: v.number(),
    usedAt: v.optional(v.number()),
    consumedBy: v.optional(v.string()),
  }).index('by_user', ['userId']),

  // Araçların gizli gerçek durumu (yalnızca ekspertizle görünür).
  vehicleConditions: defineTable({
    vehicleGameId: v.string(),
    damageRecordKnown: v.optional(v.boolean()),
    permanentHistory: v.optional(permanentVehicleHistory),
    structuralCondition: v.optional(v.union(v.literal('intact'), v.literal('repaired'), v.literal('damaged'))),
    drivability: v.optional(v.union(v.literal('drivable'), v.literal('requires_repair'), v.literal('scrap'))),
    enginePercent: v.number(),
    transmissionPercent: v.number(),
    bodyPercent: v.number(),
    localPaintedParts: v.optional(v.array(v.string())),
    paintedParts: v.array(v.string()),
    replacedParts: v.array(v.string()),
    damagedParts: v.optional(v.array(v.string())),
    damageClass: v.optional(
      v.union(
        v.literal('none'),
        v.literal('light'),
        v.literal('medium'),
        v.literal('heavy'),
        v.literal('total_loss'),
      ),
    ),
    damageVersion: v.optional(v.number()),
    repairAttemptVersion: v.optional(v.number()),
    repairAttemptOutcome: v.optional(v.union(v.literal('success'), v.literal('failed'))),
    damageSeverityByPart: v.optional(v.record(v.string(), v.number())),
    repairCost: v.optional(v.number()),
    scrapOffer: v.optional(v.number()),
    damageRecord: v.number(),
    airbagStatus: v.string(),
    mileageVerified: v.boolean(),
    overallPercent: v.number(),
  }).index('by_vehicle', ['vehicleGameId']),

  // İstemci zamanlayıcısı başlamadan önce oluşturulan kısa ömürlü yetki kaydı.
  // İlan işlem sırasında kapanırsa ücret alınmaz; aktif ilanlarda ücret ve
  // rapor tek atomik mutation'da işlenir.
  inspectionRequests: defineTable({
    listingGameId: v.string(),
    vehicleGameId: v.string(),
    requestedBy: v.id('players'),
    listingPrice: v.number(),
    readyAt: v.number(),
    expiresAt: v.number(),
    createdAt: v.number(),
  })
    .index('by_listingGameId_and_requestedBy', ['listingGameId', 'requestedBy'])
    .index('by_requestedBy_and_expiresAt', ['requestedBy', 'expiresAt'])
    .index('by_expiresAt', ['expiresAt']),

  inspectionPermissions: defineTable({
    listingGameId: v.string(),
    buyerId: v.id('players'),
    sellerId: v.id('players'),
    status: v.union(v.literal('pending'), v.literal('approved'), v.literal('denied')),
    updatedAt: v.number(),
  }).index('by_listing_buyer', ['listingGameId', 'buyerId'])
    .index('by_seller_status_updatedAt', ['sellerId', 'status', 'updatedAt'])
    .index('by_seller_buyer_status_updatedAt', ['sellerId', 'buyerId', 'status', 'updatedAt']),

  // Ekspertiz raporları (satın alan oyuncuya özel).
  inspections: defineTable({
    listingGameId: v.string(),
    vehicleGameId: v.string(),
    requestedBy: v.id('players'),
    fee: v.number(),
    inspectedAt: v.number(),
    conditionFingerprint: v.optional(v.string()),
    expired: v.optional(v.boolean()),
    condition: v.object({
      damageRecordKnown: v.optional(v.boolean()),
      permanentHistory: v.optional(permanentVehicleHistory),
      enginePercent: v.number(),
      transmissionPercent: v.number(),
      bodyPercent: v.number(),
      localPaintedParts: v.optional(v.array(v.string())),
      paintedParts: v.array(v.string()),
      replacedParts: v.array(v.string()),
      damageRecord: v.number(),
      airbagStatus: v.string(),
      mileageVerified: v.boolean(),
      overallPercent: v.number(),
      scrapNote: v.optional(v.string()),
    }),
  })
    .index('by_requester', ['requestedBy'])
    .index('by_requester_inspectedAt', ['requestedBy', 'inspectedAt'])
    .index('by_listing_requester', ['listingGameId', 'requestedBy']),

  // İşlem değerlendirmeleri (itibar).
  reviews: defineTable({
    transactionId: v.string(),
    vehicleGameId: v.string(),
    reviewerId: v.id('players'),
    reviewerName: v.string(),
    revieweeId: v.id('players'),
    revieweeName: v.string(),
    rating: v.number(),
    tagIds: v.array(v.string()),
    createdAt: v.number(),
  })
    .index('by_transaction', ['transactionId'])
    .index('by_reviewee', ['revieweeId'])
    .index('by_reviewee_createdAt', ['revieweeId', 'createdAt'])
    .index('by_reviewer', ['reviewerId'])
    .index('by_reviewer_transaction', ['reviewerId', 'transactionId']),

  // Oyunun kendisi için verilen tek seferlik geri bildirim. Mağaza puanı bu
  // tablodan ve ödülden bağımsızdır; oyuncu başına tek kayıt tutulur.
  appFeedback: defineTable({
    playerId: v.id('players'),
    rating: v.number(),
    category: v.union(
      v.literal('gameplay'),
      v.literal('market'),
      v.literal('design'),
      v.literal('bug'),
    ),
    comment: v.optional(v.string()),
    appVersion: v.optional(v.string()),
    rewardedAt: v.number(),
  }).index('by_playerId', ['playerId']),

  // Haftalık galeri oylaması katılımları ve oyları.
  contestEntries: defineTable({
    weekKey: v.string(),
    playerId: v.id('players'),
    playerName: v.string(),
    galleryName: v.string(),
    showcaseVehicleIds: v.array(v.string()),
    baseVoteCount: v.number(),
    score: v.optional(v.number()),
    scoreVersion: v.optional(v.number()),
    rankingKey: v.optional(v.string()),
    joinedAt: v.number(),
  })
    .index('by_week', ['weekKey'])
    .index('by_week_and_playerId', ['weekKey', 'playerId'])
    .index('by_week_and_rankingKey', ['weekKey', 'rankingKey'])
    .index('by_player', ['playerId']),

  // Eski yarışma girdilerindeki oyları sınırsız okumadan, cursor ile sayıp
  // `contestEntries.score` sayacına taşıyan kalıcı işler.
  contestScoreBackfillJobs: defineTable({
    entryId: v.id('contestEntries'),
    status: v.union(v.literal('queued'), v.literal('running'), v.literal('completed')),
    cursor: v.optional(v.string()),
    countedVotes: v.number(),
    processedVotes: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index('by_entryId', ['entryId'])
    .index('by_status_and_updatedAt', ['status', 'updatedAt']),

  contestScoreBackfillState: defineTable({
    key: v.string(),
    status: v.union(v.literal('running'), v.literal('completed')),
    cursor: v.optional(v.string()),
    scanCompleted: v.boolean(),
    pendingJobs: v.number(),
    processedEntries: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
  }).index('by_key', ['key']),

  contestVotes: defineTable({
    weekKey: v.string(),
    entryId: v.id('contestEntries'),
    voterId: v.id('players'),
    createdAt: v.number(),
  })
    .index('by_week', ['weekKey'])
    .index('by_entryId', ['entryId'])
    .index('by_voter', ['voterId'])
    .index('by_week_voter', ['weekKey', 'voterId']),

  // Sonuçlanan haftalar kalıcı olarak burada tutulur; ana sayfa gerçek son şampiyonu okur.
  contestResults: defineTable({
    weekKey: v.string(),
    winnerPlayerId: v.id('players'),
    winnerName: v.string(),
    galleryName: v.string(),
    voteCount: v.number(),
    vehicleGameId: v.string(),
    finalizedAt: v.number(),
  })
    .index('by_week', ['weekKey'])
    .index('by_winner', ['winnerPlayerId'])
    .index('by_finalized', ['finalizedAt']),

  // Per-owner, resumable initialization; live vehicle changes update the same index.
  carQuizAdIntents: defineTable({
    playerId: v.id('players'), dayKey: v.string(), targetRun: v.number(), nonce: v.string(),
    expiresAt: v.number(), completedAt: v.optional(v.number()),
  }).index('by_nonce', ['nonce']).index('by_playerId_and_dayKey_and_targetRun', ['playerId', 'dayKey', 'targetRun'])
    .index('by_expiresAt', ['expiresAt']),
  carQuizAdRewards: defineTable({
    playerId: v.id('players'), nonce: v.string(), accountToken: v.string(), providerTransactionId: v.string(), expiresAt: v.number(), verifiedAt: v.number(),
  }).index('by_providerTransactionId', ['providerTransactionId']).index('by_playerId', ['playerId']).index('by_expiresAt', ['expiresAt']),

  carQuizPacks: defineTable({
    dayKey: v.string(), questions: v.array(quizQuestion), createdAt: v.number(),
  }).index('by_dayKey', ['dayKey']).index('by_createdAt', ['createdAt']),
  carQuizDays: defineTable({
    playerId: v.id('players'), dayKey: v.string(), runsStarted: v.number(),
    unlockedRuns: v.number(), createdAt: v.number(),
  }).index('by_playerId_and_dayKey', ['playerId', 'dayKey']).index('by_createdAt', ['createdAt']),
  carQuizSessions: defineTable({
    playerId: v.id('players'), dayKey: v.string(), run: v.number(),
    status: v.union(v.literal('active'), v.literal('completed'), v.literal('expired')),
    questions: v.array(quizQuestion), answers: v.array(quizAnswer),
    rewardPerCorrect: v.number(), earnedCash: v.number(), expiresAt: v.number(), createdAt: v.number(),
  }).index('by_playerId_and_status', ['playerId', 'status']).index('by_playerId_and_dayKey', ['playerId', 'dayKey'])
    .index('by_expiresAt', ['expiresAt']),

  dailyDuelGarageState: defineTable({
    playerId: v.id('players'), cursor: v.optional(v.string()), ready: v.boolean(),
  }).index('by_player', ['playerId']),

  // Günlük araç düellosunda oyuncunun otomatik katılım tercihi.
  dailyDuelProfiles: defineTable({
    playerId: v.id('players'),
    selectedVehicleGameId: v.optional(v.string()), // Legacy clients only; never used for selection.
    enabled: v.boolean(),
    nextMatchPriority: v.number(),
    updatedAt: v.number(),
  }).index('by_player', ['playerId']).index('by_enabled', ['enabled']),

  // Her İstanbul takvim günü için tek katılım kaydı oluşturulur.
  dailyDuelEntries: defineTable({
    dayKey: v.string(),
    playerId: v.id('players'),
    vehicleGameId: v.string(),
    category: v.string(),
    marketValue: v.number(),
    playerLevel: v.number(),
    priority: v.number(),
    status: v.union(v.literal('waiting'), v.literal('matched'), v.literal('bye')),
    matchId: v.optional(v.id('dailyDuelMatches')),
    createdAt: v.number(),
    matchingCursor: v.optional(v.string()),
    automaticReplacementUsed: v.optional(v.boolean()),
  })
    .index('by_day_createdAt', ['dayKey', 'createdAt'])
    .index('by_day_player', ['dayKey', 'playerId'])
    .index('by_day_status', ['dayKey', 'status'])
    .index('by_player_day', ['playerId', 'dayKey']),

  // Araç bilgileri snapshot olarak tutulur; araç satılsa da günlük sonuç bozulmaz.
  dailyDuelMatches: defineTable({
    dayKey: v.string(),
    pairKey: v.string(),
    playerAId: v.id('players'),
    playerBId: v.id('players'),
    vehicleA: v.object({
      gameId: v.string(), brand: v.string(), model: v.string(), trim: v.string(),
      year: v.number(), mileage: v.number(), marketValue: v.number(), category: v.string(),
    }),
    vehicleB: v.object({
      gameId: v.string(), brand: v.string(), model: v.string(), trim: v.string(),
      year: v.number(), mileage: v.number(), marketValue: v.number(), category: v.string(),
    }),
    voteCountA: v.number(),
    voteCountB: v.number(),
    status: v.union(v.literal('open'), v.literal('finalized')),
    closesAt: v.number(),
    createdAt: v.number(),
    finalizedAt: v.optional(v.number()),
    winnerPlayerId: v.optional(v.id('players')),
    minimumVoteMet: v.optional(v.boolean()),
  })
    .index('by_day_createdAt', ['dayKey', 'createdAt'])
    .index('by_day_status', ['dayKey', 'status'])
    .index('by_status_closesAt', ['status', 'closesAt'])
    .index('by_playerA_day', ['playerAId', 'dayKey'])
    .index('by_playerB_day', ['playerBId', 'dayKey'])
    .index('by_pair_day', ['pairKey', 'dayKey']),

  dailyDuelVotes: defineTable({
    dayKey: v.string(),
    matchId: v.id('dailyDuelMatches'),
    voterId: v.id('players'),
    choice: v.union(v.literal('a'), v.literal('b')),
    rewarded: v.boolean(),
    createdAt: v.number(),
  })
    .index('by_match', ['matchId'])
    .index('by_match_voter', ['matchId', 'voterId'])
    .index('by_voter_day', ['voterId', 'dayKey']),

  // İlk beş ödüllü oyu O(1) sayaçla izler; sonraki oylar yine kabul edilir.
  dailyDuelVoteProgress: defineTable({
    dayKey: v.string(),
    playerId: v.id('players'),
    rewardedVoteCount: v.number(),
    totalVoteCount: v.number(),
    updatedAt: v.number(),
  }).index('by_day_player', ['dayKey', 'playerId'])
    .index('by_player_day', ['playerId', 'dayKey']),

  // Bildirimler
  notificationPreferences: defineTable({
    playerId: v.id('players'),
    values: v.record(v.string(), v.object({ push:v.boolean(), inApp:v.boolean() })),
  }).index('by_playerId', ['playerId']),
  activityReminderDeliveries: defineTable({
    playerId: v.id('players'), dayKey: v.string(), activity: v.union(v.literal('quiz'), v.literal('duel'), v.literal('contest')),
    createdAt: v.number(),
  }).index('by_playerId_and_dayKey', ['playerId', 'dayKey']),
  notifications: defineTable({
    playerId: v.id('players'),
    listingGameId: v.optional(v.string()),
    vehicleGameId: v.optional(v.string()),
    targetPath: v.optional(v.string()),
    type: v.string(),
    title: v.string(),
    message: v.string(),
    read: v.boolean(),
    createdAt: v.number(),
    counterCounted: v.optional(v.boolean()),
  })
    .index('by_player', ['playerId'])
    .index('by_created', ['createdAt']),

  // Uygulama kabuğunun liste sayfalarını indirmeden okuyabildiği O(1)
  // oyuncu sayaçları. Her alan ilgili kaynak mutation ile aynı transaction'da
  // değiştirilir.
  playerMessageCenterSummaries: defineTable({
    playerId: v.id('players'),
    unreadMessages: v.number(),
    awaitingOffers: v.number(),
    awaitingTrades: v.number(),
    unreadSupportThreads: v.number(),
    unreadNotifications: v.number(),
    updatedAt: v.number(),
  }).index('by_playerId', ['playerId']),

  messageCenterGlobals: defineTable({
    key: v.string(),
    unreadAdminSupportThreads: v.number(),
    updatedAt: v.number(),
  }).index('by_key', ['key']),

  promotionEntitlementBalances: defineTable({
    playerId: v.id('players'),
    availableCount: v.number(),
    updatedAt: v.number(),
  }).index('by_playerId', ['playerId']),

  commonCounterBackfillJobs: defineTable({
    key: v.string(),
    phase: v.union(
      v.literal('notifications'),
      v.literal('messages'),
      v.literal('offers'),
      v.literal('trades'),
      v.literal('support'),
      v.literal('entitlements'),
      v.literal('completed'),
      v.literal('failed'),
    ),
    cursor: v.optional(v.string()),
    processed: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
  }).index('by_key', ['key']),

  // Yüksek alıcı sayılı bildirimleri ana pazar işleminden ayıran,
  // cursor ile kaldığı yerden devam eden kalıcı iş kayıtları.
  notificationFanoutJobs: defineTable({
    kind: v.union(
      v.literal('price_drop'),
      v.literal('listing_closed'),
      v.literal('gallery_followers'),
    ),
    phase: v.union(v.literal('alerts'), v.literal('favorites'), v.literal('followers')),
    status: v.union(
      v.literal('queued'),
      v.literal('running'),
      v.literal('completed'),
      v.literal('failed'),
    ),
    listingGameId: v.optional(v.string()),
    vehicleGameId: v.optional(v.string()),
    sellerId: v.optional(v.id('players')),
    galleryOwnerId: v.optional(v.id('players')),
    listingTitle: v.optional(v.string()),
    notificationTitle: v.optional(v.string()),
    message: v.optional(v.string()),
    oldPrice: v.optional(v.number()),
    newPrice: v.optional(v.number()),
    cursor: v.optional(v.string()),
    eventAt: v.number(),
    processed: v.number(),
    notified: v.number(),
    retryCount: v.number(),
    lastError: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
    failedAt: v.optional(v.number()),
  })
    .index('by_status_and_updatedAt', ['status', 'updatedAt'])
    .index('by_listingGameId_and_createdAt', ['listingGameId', 'createdAt']),

  // 3D araç modelleri (glb) — Convex storage'da barındırılır, istemci URL ile çeker.
  // slug = katalogdaki model3d anahtarı (ör. "aurin-a4"). Uygulama bundle'ına gömülmez.
  vehicleModels: defineTable({
    slug: v.string(),
    storageId: v.id('_storage'),
    originalFileName: v.optional(v.string()),
    originalSize: v.optional(v.number()),
    optimizedSize: v.optional(v.number()),
    optimization: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index('by_slug', ['slug'])
    .index('by_storageId', ['storageId'])
    .searchIndex('search_slug', { searchField: 'slug' }),

  // Retained indefinitely until a separate reference-aware deletion policy exists.
  vehicleModelVersions: defineTable({
    slug: v.string(),
    storageId: v.id('_storage'),
    updatedAt: v.number(),
    retainedAt: v.number(),
  }).index('by_slug_and_storageId', ['slug', 'storageId'])
    .index('by_storageId', ['storageId']),

  // Admin katalogu: marka + model + 3D (slug) + temel özellikler. Önce buraya model
  // eklenir, sonra bu modelden araç/ilan oluşturulur. Statik data/catalog'un dinamik hali.
  vehicleCatalog: defineTable({
    brand: v.string(),
    model: v.string(),
    normalizedKey: v.optional(v.string()),
    searchText: v.optional(v.string()),
    model3d: v.string(),
    // Legacy rows belong to Cilt I; newly added models belong to Cilt II.
    albumVolume: v.optional(v.literal('road-v2')),
    category: v.string(),
    bodyType: v.string(),
    defaultFuel: v.string(),
    defaultTransmission: v.string(),
    baseMarketValue: v.number(),
    yearsData: v.optional(
      v.array(
        v.object({
          year: v.number(),
          marketValue: v.number(),
        }),
      ),
    ),
    // Marka/modele kayıtlı ilan fotoğrafları (storage). İlan oluşturulurken kullanılır.
    photos: v.optional(v.array(v.id('_storage'))),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  })
    .index('by_brand', ['brand'])
    .index('by_brand_and_model', ['brand', 'model'])
    .index('by_createdAt', ['createdAt'])
    .index('by_normalizedKey', ['normalizedKey'])
    .index('by_model3d', ['model3d'])
    .searchIndex('search_normalizedKey', { searchField: 'normalizedKey' })
    .searchIndex('search_text', { searchField: 'searchText' }),

  // Filtre performansını korumak için marka ve modellerin anlık ilan sayaçları
  // Ana sayfanın kategori özeti: marka/model başına binlerce satır yerine
  // kategori başına tek küçük sayaç. İlan yaşam döngüsüyle aynı transaction'da
  // güncellenir (incrementMarketCount).
  marketCategoryCounts: defineTable({
    category: v.string(),
    count: v.number(),
  }).index('by_category', ['category']),

  marketAggregations: defineTable({
    brand: v.string(),
    model: v.string(),
    count: v.number(),
    category: v.optional(v.string()),
    categoryCounts: v.optional(v.record(v.string(), v.number())),
    categoryCountsReady: v.optional(v.boolean()),
    brandAggregateReady: v.optional(v.boolean()),
  })
    .index('by_brand', ['brand'])
    .index('by_brand_model', ['brand', 'model']),

  // Haftalık marka görevleri model satırlarının bir bölümünü toplamak yerine
  // marka başına tek, kesin sayaçtan beslenir.
  marketBrandAggregations: defineTable({
    brand: v.string(),
    count: v.number(),
    updatedAt: v.number(),
  })
    .index('by_brand', ['brand'])
    .index('by_count', ['count']),

  marketBrandAggregationBackfills: defineTable({
    key: v.literal('v1'),
    status: v.union(v.literal('running'), v.literal('completed')),
    phase: v.literal('source'),
    cursor: v.optional(v.string()),
    processed: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
  }).index('by_key', ['key']),

  recentBrandRenameJobs: defineTable({
    key: v.literal('2026-10-recent-brands'),
    status: v.union(v.literal('running'), v.literal('completed')),
    stage: v.number(),
    cursor: v.optional(v.string()),
    examined: v.number(),
    changed: v.number(),
    updatedAt: v.number(),
  }).index('by_key', ['key']),

  brandAliasMergeJobs: defineTable({
    key: v.literal('2026-10-brand-alias-merge'),
    status: v.union(v.literal('running'), v.literal('completed')),
    stage: v.number(),
    cursor: v.optional(v.string()),
    examined: v.number(),
    changed: v.number(),
    updatedAt: v.number(),
  }).index('by_key', ['key']),
  brandAliasPositionConversions: defineTable({
    playerId: v.id('players'),
    oldBrand: v.string(),
    newBrand: v.string(),
    originalQuantity: v.number(),
    convertedQuantity: v.number(),
    originalCostBasis: v.number(),
    convertedCostBasis: v.number(),
    cash: v.number(),
    oldPrice: v.number(),
    newPrice: v.number(),
    createdAt: v.number(),
  }).index('by_player', ['playerId']),

  systemStats: defineTable({
    type: v.literal('singleton'),
    totalScrapIncome: v.number(),
    totalScrapExpenses: v.number(),
    totalListingFees: v.number(),
  }).index('by_type', ['type']),

  galleryBrandRanks: defineTable({ ownerId: v.string(), brand: v.string(), sales: v.number() })
    .index('by_ownerId_and_brand', ['ownerId', 'brand'])
    .index('by_ownerId_and_sales', ['ownerId', 'sales']),
  // Published once; dashboards do not subscribe to every backfill cursor update.
  galleryHistoryReady: defineTable({ key: v.literal('v1'), readyAt: v.number() }).index('by_key', ['key']),
  galleryHistoryBackfill: defineTable({
    key: v.literal('v1'), phase: v.union(v.literal('transactions'), v.literal('offers'), v.literal('galleryDeals'), v.literal('done')),
    cursor: v.optional(v.string()), processed: v.number(), readyAt: v.optional(v.number()),
  }).index('by_key', ['key']),

  // Immutable pre-sharding baseline and release readiness metadata.
  systemMetrics: defineTable({
    key: v.literal('global'),
    shardedCountersStartedAt: v.optional(v.number()),
    totalPlayers: v.number(),
    directoryPlayerCount: v.optional(v.number()),
    directoryCountReadyAt: v.optional(v.number()),
    listingSearchReadyAt: v.optional(v.number()),
    vehicleSearchReadyAt: v.optional(v.number()),
    wantedMatchReadyAt: v.optional(v.number()),
    directorySearchReadyAt: v.optional(v.number()),
    gallerySearchReadyAt: v.optional(v.number()),
    refundedPromotionsReadyAt: v.optional(v.number()),
    marketBrandAggregationsReadyAt: v.optional(v.number()),
    totalAdmins: v.number(),
    totalGalleries: v.number(),
    totalVehicles: v.number(),
    playerOwnedVehicles: v.number(),
    activeListings: v.number(),
    systemListings: v.number(),
    openReports: v.number(),
    moneySupply: v.number(),
    transactionsTotal: v.number(),
    totalTradeVolume: v.number(),
    updatedAt: v.number(),
    backfilledAt: v.optional(v.number()),
  }).index('by_key', ['key']),

  // Parçalamadan önceki günlük başlangıç değerleri. Yeni farklar component içinde; Türkiye takvim günü kullanılır.
  dailyMetrics: defineTable({
    dayKey: v.string(),
    transactionCount: v.number(),
    transactionVolume: v.number(),
    galleryCommission: v.number(),
    storePurchaseCount: v.number(),
    storeCoinsGranted: v.number(),
    storeRefundCount: v.number(),
    newPlayerCount: v.number(),
    updatedAt: v.number(),
    backfilledAt: v.optional(v.number()),
  }).index('by_dayKey', ['dayKey']),

  // Bir oyuncu her takvim gününde ve ayında yalnızca bir kez sayılır.
  playerActivityMarkers: defineTable({
    playerId: v.id('players'),
    kind: v.union(v.literal('day'), v.literal('month')),
    periodKey: v.string(),
    expiresAt: v.number(),
  }).index('by_player_kind_period', ['playerId', 'kind', 'periodKey'])
    .index('by_expiresAt', ['expiresAt']),
  playerActivityCounts: defineTable({
    kind: v.union(v.literal('day'), v.literal('month')),
    periodKey: v.string(),
    shard: v.number(),
    count: v.number(),
    expiresAt: v.number(),
  }).index('by_kind_period_shard', ['kind', 'periodKey', 'shard'])
    .index('by_expiresAt', ['expiresAt']),

  metricsBackfillState: defineTable({
    key: v.literal('v1'),
    phase: v.union(
      v.literal('players'),
      v.literal('listings'),
      v.literal('vehicles'),
      v.literal('transactions'),
      v.literal('reports'),
      v.literal('galleries'),
      v.literal('listingFavorites'),
      v.literal('done'),
    ),
    cursor: v.optional(v.string()),
    processed: v.number(),
    totalPlayers: v.number(),
    totalAdmins: v.number(),
    totalGalleries: v.number(),
    moneySupply: v.number(),
    activeListings: v.number(),
    systemListings: v.number(),
    totalVehicles: v.number(),
    playerOwnedVehicles: v.number(),
    transactionsTotal: v.number(),
    totalTradeVolume: v.number(),
    openReports: v.number(),
    // Yeni alanlar optional tutulur; eski state belgeleri geçiş sırasında geçerli kalır.
    pendingJobs: v.optional(v.number()),
    scanCompleted: v.optional(v.boolean()),
    startedAt: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
  }).index('by_key', ['key']),

  // Büyük galerilerin ve popüler ilanların ilişkili kayıtlarını tek transaction'a
  // sığdırmaya çalışmadan hesaplayan, cursor tabanlı metrik alt işleri.
  galleryMetricsBackfillJobs: defineTable({
    galleryOwnerId: v.id('players'),
    phase: v.union(
      v.literal('listings'),
      v.literal('deals'),
      v.literal('transactions'),
      v.literal('done'),
    ),
    cursor: v.optional(v.string()),
    activeListingCount: v.number(),
    inspectionSharedActiveListingCount: v.number(),
    acceptedDealCount: v.number(),
    rejectedDealCount: v.number(),
    cancelledDealCount: v.number(),
    expiredDealCount: v.number(),
    totalSalesCount: v.number(),
    totalRevenue: v.number(),
    totalCommission: v.number(),
    lastSaleAt: v.optional(v.number()),
    status: v.union(v.literal('queued'), v.literal('running'), v.literal('completed')),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index('by_galleryOwnerId', ['galleryOwnerId'])
    .index('by_status_and_updatedAt', ['status', 'updatedAt']),

  listingFavoriteBackfillJobs: defineTable({
    listingGameId: v.string(),
    cursor: v.optional(v.string()),
    favoriteCount: v.number(),
    status: v.union(v.literal('queued'), v.literal('running'), v.literal('completed')),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index('by_listingGameId', ['listingGameId'])
    .index('by_status_and_updatedAt', ['status', 'updatedAt']),

  // Bütün alt backfill'leri sırayla başlatan ve eski/yeni toplamların eşleşmesini
  // kalıcı olarak kanıtlayan tek geçiş kapısı. Alanlar geçiş tamamlanana kadar
  // optional kalır; böylece mevcut canlı kayıtlar hiçbir aşamada reddedilmez.
  safeMigrationState: defineTable({
    key: v.literal('scale_v1'),
    status: v.union(v.literal('running'), v.literal('completed'), v.literal('failed')),
    phase: v.union(
      v.literal('operationalMetrics'),
      v.literal('weeklyMetrics'),
      v.literal('contestScores'),
      v.literal('collectibleUnlocks'),
      v.literal('verifyPlayers'),
      v.literal('verifyListings'),
      v.literal('verifyVehicles'),
      v.literal('verifyTransactions'),
      v.literal('verifyReports'),
      v.literal('verifyContest'),
      v.literal('verifyCollectibles'),
      v.literal('done'),
    ),
    cursor: v.optional(v.string()),
    processed: v.number(),
    rawTotalPlayers: v.optional(v.number()),
    rawTotalAdmins: v.optional(v.number()),
    rawTotalGalleries: v.optional(v.number()),
    rawMoneySupply: v.optional(v.number()),
    rawActiveListings: v.optional(v.number()),
    rawSystemListings: v.optional(v.number()),
    rawTotalVehicles: v.optional(v.number()),
    rawPlayerOwnedVehicles: v.optional(v.number()),
    rawTransactionsTotal: v.optional(v.number()),
    rawTotalTradeVolume: v.optional(v.number()),
    rawOpenReports: v.optional(v.number()),
    contestEntriesMissingScore: v.optional(v.number()),
    collectibleUnlocksMissing: v.optional(v.number()),
    mismatchReport: v.optional(v.array(v.string())),
    startedAt: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
  }).index('by_key', ['key']),
});
