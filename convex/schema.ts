import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';
import { authTables } from '@convex-dev/auth/server';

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
  type: v.union(v.literal('offer'), v.literal('counter'), v.literal('accepted'), v.literal('rejected')),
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

export default defineSchema({
  // Convex Auth tabloları (users, authAccounts, authSessions, ...)
  ...authTables,

  // Oyuncu profili — sunucu otoritesi. Bakiye/istatistik burada tutulur.
  players: defineTable({
    userId: v.id('users'),
    role: v.union(v.literal('player'), v.literal('admin'), v.literal('owner')),
    displayName: v.string(),
    username: v.string(),
    deletionRequestedAt: v.optional(v.number()),
    deletionDeadlineAt: v.optional(v.number()),
    accountStatus: v.optional(v.union(v.literal('active'), v.literal('deletion_pending'), v.literal('deleted'))),
    accountLifecycleToken: v.optional(v.string()),
    bannedUntil: v.optional(v.number()),
    banReason: v.optional(v.string()),
    avatarInitials: v.string(),
    avatarStyle: v.optional(v.string()),
    unlockedAvatarStyles: v.optional(v.array(v.string())),
    city: v.string(),
    balance: v.number(),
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
    // Apple appAccountToken / Google obfuscatedAccountId için anonim, sabit UUID.
    iapAccountToken: v.optional(v.string()),
    // Eski lig gelirinden kalan kayıtlarla şema uyumu için tutulur; artık okunmaz/yazılmaz.
    galleryIncomeLastClaimedAt: v.optional(v.number()),
    gallery: v.optional(
      v.object({
        id: v.string(),
        name: v.string(),
        slug: v.string(),
        description: v.string(),
        foundedAt: v.number(),
        theme: v.string(),
        plateText: v.optional(v.string()),
        logoText: v.optional(v.string()),
        announcement: v.optional(v.string()),
        announcementUpdatedAt: v.optional(v.number()),
        ownedCustomizationIds: v.optional(v.array(v.string())),
        equippedCustomizationIds: v.optional(v.array(v.string())),
        // Parayla satın alınan ek envanter slotu (tier tabanının üstüne eklenir).
        extraInventorySlots: v.optional(v.number()),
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
    .index('by_role', ['role'])
    .index('by_deletionDeadlineAt', ['deletionDeadlineAt'])
    .index('by_temporaryBadgeExpiresAt', ['temporaryBadgeExpiresAt']),

  // Admin/owner TOTP sırrı yalnız sunucuda şifreli saklanır. Kurtarma kodlarının
  // kendisi değil, anahtarlı özetleri tutulur.
  adminMfaCredentials: defineTable({
    playerId: v.id('players'),
    encryptedSecret: v.string(),
    recoveryCodeHashes: v.array(v.string()),
    enabledAt: v.number(),
    updatedAt: v.number(),
  }).index('by_player', ['playerId']),

  // Doğrulanmamış enrollment kısa ömürlüdür; başarılı onayda silinir.
  adminMfaEnrollments: defineTable({
    playerId: v.id('players'),
    encryptedSecret: v.string(),
    recoveryCodeHashes: v.array(v.string()),
    expiresAt: v.number(),
    createdAt: v.number(),
  }).index('by_player', ['playerId']),

  // MFA doğrulaması auth session kimliğine bağlıdır. Rol değişimi auth
  // session'larını iptal ettiğinde bu kayıt tek başına yetki veremez.
  adminMfaSessions: defineTable({
    playerId: v.id('players'),
    authSessionId: v.id('authSessions'),
    verifiedAt: v.number(),
    verifiedUntil: v.number(),
    method: v.union(v.literal('totp'), v.literal('recovery')),
  })
    .index('by_session', ['authSessionId'])
    .index('by_player', ['playerId']),

  // MFA brute-force koruması auth session + işlem türü başına sabit pencere
  // uygular. Başarılı doğrulamada kayıt silinir, başarısız denemeler pencere
  // sonuna kadar korunur.
  adminMfaRateLimits: defineTable({
    key: v.string(),
    playerId: v.id('players'),
    authSessionId: v.id('authSessions'),
    action: v.union(v.literal('enrollment_start'), v.literal('enrollment_confirm'), v.literal('challenge')),
    windowStart: v.number(),
    count: v.number(),
  })
    .index('by_key', ['key'])
    .index('by_player', ['playerId'])
    .index('by_session', ['authSessionId']),

  accountDeletionJobs: defineTable({
    userId: v.id('users'),
    playerId: v.optional(v.id('players')),
    status: v.union(v.literal('queued'), v.literal('running'), v.literal('completed')),
    phase: v.optional(v.string()),
    cursor: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
    tombstoneId: v.optional(v.string()),
  })
    .index('by_user', ['userId'])
    .index('by_status', ['status']),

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
    trim: v.string(),
    year: v.number(),
    mileage: v.number(),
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
    editionNumber: v.optional(v.number()),
    editionSize: v.optional(v.number()),
    category: v.optional(v.string()),
    categoryLabel: v.optional(v.string()),
    bodyType: v.optional(v.string()),
    model3d: v.optional(v.string()),
    usageLabel: v.optional(v.string()),
    description: v.optional(v.string()),
    mediaCount: v.optional(v.number()),
    exchange: v.optional(v.boolean()), // Eski kayıt uyumluluğu; uygulama takas özelliği sunmaz.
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
    ownershipHistory: v.array(ownershipRecord),
    createdAt: v.number(),
  })
    .index('by_gameId', ['gameId'])
    .index('by_owner', ['ownerId'])
    .index('by_owner_deletionArchiveState', ['ownerId', 'deletionArchiveState'])
    .index('by_owner_rarity', ['ownerId', 'rarity'])
    .index('by_ownerType', ['ownerType'])
    .index('by_model3d', ['model3d'])
    .index('by_collectionKey', ['collectionKey'])
    // Koleksiyon ekranı nadir araçları tam tablo taraması yapmadan okur.
    .index('by_rarity', ['rarity'])
    .index('by_rarity_deletionArchiveState', ['rarity', 'deletionArchiveState'])
    .index('by_pool_eligible_brand_model_year', [
      'deletionArchiveState', 'eligibleForReplenishment', 'brand', 'model', 'year',
    ]),

  // İlanlar — status 'active' iken piyasada görünür.
  listings: defineTable({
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
        airbagClaim: v.string(),
        description: v.string(),
      }),
    ),
    // Konsinye (galeri aracılığıyla satış): araç asıl sahipte kalır, galeri adına listelenir.
    consignedById: v.optional(v.id('players')), // asıl sahip
    listedByGalleryId: v.optional(v.id('players')), // aracı listeleyen galeri
    commissionRate: v.optional(v.number()), // 0-1 arası galeri komisyonu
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
    postedAtLabel: v.string(),
    publishedAt: v.number(),
    searchTokens: v.optional(v.string()),
  })
    .searchIndex('search_all', { searchField: 'searchTokens', filterFields: ['status'] })
    .index('by_gameId', ['gameId'])
    .index('by_model3d', ['model3d'])
    .index('by_vehicle', ['vehicleGameId'])
    .index('by_vehicle_status', ['vehicleGameId', 'status'])
    .index('by_status', ['status'])
    .index('by_status_price', ['status', 'price'])
    .index('by_status_category', ['status', 'category'])
    .index('by_status_and_category_and_price', ['status', 'category', 'price'])
    .index('by_status_and_brand_and_price', ['status', 'brand', 'price'])
    .index('by_status_and_model_and_price', ['status', 'model', 'price'])
    .index('by_status_and_category_and_brand_and_price', ['status', 'category', 'brand', 'price'])
    .index('by_status_and_brand_and_model_and_price', ['status', 'brand', 'model', 'price'])
    .index('by_status_and_category_and_brand_and_model_and_price', ['status', 'category', 'brand', 'model', 'price'])
    .index('by_seller', ['sellerId'])
    .index('by_seller_status', ['sellerId', 'status'])
    .index('by_sellerId_and_status_and_brand', ['sellerId', 'status', 'brand'])
    .index('by_consignor', ['consignedById'])
    .index('by_consignor_status', ['consignedById', 'status']),

  // İlan fotoğrafı yüklemelerini kullanıcıya bağlayan kısa ömürlü, tek kullanımlık kayıtlar.
  listingUploadIntents: defineTable({
    playerId: v.id('players'),
    token: v.string(),
    expiresAt: v.number(),
    storageId: v.optional(v.id('_storage')),
    processingAt: v.optional(v.number()),
    usedAt: v.optional(v.number()),
  })
    .index('by_token', ['token'])
    .index('by_storageId', ['storageId'])
    .index('by_player', ['playerId'])
    .index('by_expiresAt', ['expiresAt'])
    .index('by_player_and_expiresAt', ['playerId', 'expiresAt']),

  listingMediaUploads: defineTable({
    playerId: v.id('players'),
    storageId: v.id('_storage'),
    contentType: v.string(),
    size: v.number(),
    createdAt: v.number(),
    claimedAt: v.optional(v.number()),
    cleanupAt: v.optional(v.number()),
  })
    .index('by_storage', ['storageId'])
    .index('by_player', ['playerId'])
    .index('by_cleanupAt', ['cleanupAt']),

  // Admin dosyalarını MFA oturumuna, hedefe ve akış türüne bağlar. Storage kimliği
  // yalnız sunucu doğrulamasından sonra ilgili katalog/ilan/model mutation'ında tüketilir.
  adminUploadIntents: defineTable({
    adminId: v.id('players'),
    authSessionId: v.id('authSessions'),
    token: v.string(),
    purpose: v.union(v.literal('catalog_photo'), v.literal('system_listing_photo'), v.literal('vehicle_model')),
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
    .index('by_player_and_verifiedAt', ['playerId', 'verifiedAt'])
    .index('by_token_fingerprint', ['tokenFingerprint'])
    .index('by_serverFinalizationStatus', ['serverFinalizationStatus']),

  operationalEvents: defineTable({
    fingerprint: v.string(),
    playerId: v.id('players'),
    source: v.union(v.literal('render'), v.literal('unhandled'), v.literal('rejection'), v.literal('background')),
    severity: v.union(v.literal('error'), v.literal('fatal')),
    context: v.string(),
    message: v.string(),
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
    outcome: v.union(v.literal('processed'), v.literal('ignored'), v.literal('failed')),
    errorCode: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index('by_provider_event', ['provider', 'eventId'])
    .index('by_external_transaction', ['externalTransactionId']),

  pushDeliveries: defineTable({
    ticketId: v.optional(v.string()),
    playerId: v.id('players'),
    token: v.string(),
    status: v.union(v.literal('ticket_ok'), v.literal('ticket_error'), v.literal('receipt_ok'), v.literal('receipt_error'), v.literal('retry_pending')),
    errorCode: v.optional(v.string()),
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
    source: v.union(v.literal('iap'), v.literal('rewarded_ad')),
    durationHours: v.number(),
    status: v.union(v.literal('available'), v.literal('used')),
    purchaseId: v.optional(v.id('storePurchases')),
    adRewardId: v.optional(v.id('adRewardTransactions')),
    listingGameId: v.optional(v.string()),
    createdAt: v.number(),
    usedAt: v.optional(v.number()),
    expiresAt: v.optional(v.number()),
  })
    .index('by_player_and_status', ['playerId', 'status'])
    .index('by_player_and_status_and_source', ['playerId', 'status', 'source'])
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

  // Araçların başından geçen olaylar (kaza, bakım, tramer işlenmesi vb.)
  vehicleEvents: defineTable({
    vehicleGameId: v.string(),
    type: v.union(v.literal('accident'), v.literal('maintenance'), v.literal('milestone'), v.literal('admin_added'), v.literal('admin_removed')),
    title: v.string(),
    description: v.string(),
    damagedParts: v.optional(v.array(v.string())),
    accidentSeverity: v.optional(
      v.union(v.literal('light'), v.literal('medium'), v.literal('heavy'), v.literal('total_loss')),
    ),
    location: v.optional(v.string()), // İl, ilçe, mahalle bilgisi için
    createdAt: v.number(),
  }).index('by_vehicle', ['vehicleGameId']),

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
    status: v.union(v.literal('pending'), v.literal('countered'), v.literal('accepted'), v.literal('rejected')),
    events: v.array(offerEvent),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_listing', ['listingGameId'])
    .index('by_listing_buyer', ['listingGameId', 'buyerId'])
    .index('by_listing_status', ['listingGameId', 'status'])
    .index('by_listing_buyer_status', ['listingGameId', 'buyerId', 'status'])
    .index('by_vehicle_status', ['vehicleGameId', 'status'])
    .index('by_buyer', ['buyerId'])
    .index('by_buyer_updatedAt', ['buyerId', 'updatedAt'])
    .index('by_seller', ['sellerId'])
    .index('by_seller_updatedAt', ['sellerId', 'updatedAt']),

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
    status: v.union(
      v.literal('pending'),
      v.literal('countered'),
      v.literal('accepted'),
      v.literal('rejected'),
      v.literal('cancelled'),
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
    .index('by_vehicle_status_mode', ['vehicleGameId', 'status', 'mode'])
    .index('by_buyRequest', ['buyRequestId']),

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
    .index('by_status', ['status'])
    .index('by_status_expiresAt', ['status', 'expiresAt']),

  // Tamamlanan işlemler (defter)
  transactions: defineTable({
    listingGameId: v.string(),
    vehicleGameId: v.string(),
    buyerType: v.union(v.literal('player'), v.literal('system')),
    buyerId: v.string(),
    buyerName: v.string(),
    sellerType: v.union(v.literal('player'), v.literal('system')),
    sellerId: v.string(),
    sellerName: v.string(),
    price: v.number(),
    source: v.union(v.literal('listing'), v.literal('offer'), v.literal('direct'), v.literal('consignment')),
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
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_pair', ['participant1Id', 'participant2Id'])
    .index('by_p1_updatedAt', ['participant1Id', 'updatedAt'])
    .index('by_p2_updatedAt', ['participant2Id', 'updatedAt']),

  // Serbest metin yazılabilen destek sistemi
  supportThreads: defineTable({
    playerId: v.id('players'),
    playerName: v.string(),
    adminId: v.optional(v.id('players')), // İlgilenen admin
    status: v.union(v.literal('open'), v.literal('closed')),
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
  })
    .index('by_player', ['playerId'])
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
    createdAt: v.number(),
  })
    .index('by_player', ['playerId'])
    .index('by_player_createdAt', ['playerId', 'createdAt'])
    .index('by_listing', ['listingGameId'])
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

  // Haftalık görev ödül talepleri (hangi görevlerin o hafta alındığı). İlerleme
  // transaction'lardan canlı hesaplanır; burada yalnızca alınan görevler tutulur.
  weeklyMissionClaims: defineTable({
    playerId: v.id('players'),
    weekKey: v.number(),
    claimedIds: v.array(v.string()),
    updatedAt: v.number(),
  }).index('by_player', ['playerId']),

  weeklyLeaderboardStats: defineTable({
    weekKey: v.number(),
    playerId: v.id('players'),
    points: v.number(),
    profit: v.number(),
    volume: v.number(),
    sales: v.number(),
    xp: v.number(),
    missionCompletions: v.number(),
    trades: v.number(),
    tieBreaker: v.number(),
    updatedAt: v.number(),
  })
    .index('by_playerId', ['playerId'])
    .index('by_weekKey_and_playerId', ['weekKey', 'playerId'])
    .index('by_weekKey_and_points_and_tieBreaker', ['weekKey', 'points', 'tieBreaker']),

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
    createdAt: v.number(),
  })
    .index('by_weekKey_and_playerId', ['weekKey', 'playerId'])
    .index('by_weekKey_and_rank', ['weekKey', 'rank'])
    .index('by_playerId_and_weekKey', ['playerId', 'weekKey']),

  // Günlük giriş ödülü takvimi (7 günlük döngü, streak). lastClaimDay = gerçek takvim günü indeksi.
  dailyRewards: defineTable({
    playerId: v.id('players'),
    lastClaimDay: v.number(),
    dayIndex: v.number(), // 1..7 döngüdeki konum
    updatedAt: v.number(),
  }).index('by_player', ['playerId']),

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

  // Hesap kurtarma kodu. E-posta sağlayıcısı kullanılmadığı için şifre sıfırlama
  // kayıt anında bir kez gösterilen, tek kullanımlık koda dayanır. Kodun kendisi
  // asla saklanmaz; yalnızca Scrypt özeti tutulur.
  accountRecoveryCodes: defineTable({
    userId: v.id('users'),
    codeHash: v.string(),
    createdAt: v.number(),
    usedAt: v.optional(v.number()),
  }).index('by_user', ['userId']),

  // Araçların gizli gerçek durumu (yalnızca ekspertizle görünür).
  vehicleConditions: defineTable({
    vehicleGameId: v.string(),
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

  // Ekspertiz raporları (satın alan oyuncuya özel).
  inspections: defineTable({
    listingGameId: v.string(),
    vehicleGameId: v.string(),
    requestedBy: v.id('players'),
    fee: v.number(),
    inspectedAt: v.number(),
    condition: v.object({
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
    .index('by_reviewer', ['reviewerId']),

  // Haftalık galeri oylaması katılımları ve oyları.
  contestEntries: defineTable({
    weekKey: v.string(),
    playerId: v.id('players'),
    playerName: v.string(),
    galleryName: v.string(),
    showcaseVehicleIds: v.array(v.string()),
    baseVoteCount: v.number(),
    score: v.optional(v.number()),
    rankingKey: v.optional(v.string()),
    joinedAt: v.number(),
  })
    .index('by_week', ['weekKey'])
    .index('by_week_and_playerId', ['weekKey', 'playerId'])
    .index('by_week_and_rankingKey', ['weekKey', 'rankingKey'])
    .index('by_player', ['playerId']),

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

  // Bildirimler
  notifications: defineTable({
    playerId: v.id('players'),
    listingGameId: v.optional(v.string()),
    vehicleGameId: v.optional(v.string()),
    type: v.string(),
    title: v.string(),
    message: v.string(),
    read: v.boolean(),
    createdAt: v.number(),
  })
    .index('by_player', ['playerId'])
    .index('by_created', ['createdAt']),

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
  }).index('by_slug', ['slug']),

  // Admin katalogu: marka + model + 3D (slug) + temel özellikler. Önce buraya model
  // eklenir, sonra bu modelden araç/ilan oluşturulur. Statik data/catalog'un dinamik hali.
  vehicleCatalog: defineTable({
    brand: v.string(),
    model: v.string(),
    normalizedKey: v.optional(v.string()),
    model3d: v.string(),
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
    .index('by_createdAt', ['createdAt'])
    .index('by_normalizedKey', ['normalizedKey'])
    .index('by_model3d', ['model3d']),

  // Filtre performansını korumak için marka ve modellerin anlık ilan sayaçları
  marketAggregations: defineTable({
    brand: v.string(),
    model: v.string(),
    count: v.number(),
    category: v.optional(v.string()),
  })
    .index('by_brand', ['brand'])
    .index('by_brand_model', ['brand', 'model']),

  systemStats: defineTable({
    type: v.literal('singleton'),
    totalScrapIncome: v.number(),
    totalScrapExpenses: v.number(),
    totalListingFees: v.number(),
  }).index('by_type', ['type']),
});
