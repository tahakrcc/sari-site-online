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
    role: v.union(v.literal('player'), v.literal('admin')),
    displayName: v.string(),
    username: v.string(),
    avatarInitials: v.string(),
    avatarStyle: v.optional(v.string()),
    unlockedAvatarStyles: v.optional(v.array(v.string())),
    city: v.string(),
    balance: v.number(),
    // Açık artırma teklifleri için bloke edilen (escrow) tutar. Kullanılabilir bakiye = balance - reservedBalance.
    reservedBalance: v.optional(v.number()),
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
    showcaseVehicleIds: v.array(v.string()),
    // Parayla satın alınan ek vitrin slotu (taban limitin üstüne eklenir).
    extraShowcaseSlots: v.optional(v.number()),
    locale: v.optional(v.union(v.literal('tr'), v.literal('en'))),
    tutorialVersion: v.optional(v.number()),
    tutorialCompletedSteps: v.optional(v.array(v.string())),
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
    .index('by_username', ['username']),

  playerBlocks: defineTable({
    blockerId: v.id('players'),
    blockedId: v.id('players'),
    createdAt: v.number(),
  })
    .index('by_blocker', ['blockerId'])
    .index('by_blocked', ['blockedId'])
    .index('by_pair', ['blockerId', 'blockedId']),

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
    exchange: v.optional(v.boolean()),
    specifications: v.optional(v.array(specification)),
    ownerType: v.union(v.literal('player'), v.literal('system')),
    ownerId: v.string(),
    ownerName: v.string(),
    ownershipHistory: v.array(ownershipRecord),
    createdAt: v.number(),
  })
    .index('by_gameId', ['gameId'])
    .index('by_owner', ['ownerId'])
    // Koleksiyon ekranı nadir araçları tam tablo taraması yapmadan okur.
    .index('by_rarity', ['rarity']),

  // İlanlar — status 'active' iken piyasada görünür.
  listings: defineTable({
    gameId: v.string(),
    vehicleGameId: v.string(),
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
    categoryLabel: v.optional(v.string()),
    bodyType: v.optional(v.string()),
    model3d: v.optional(v.string()),
    usageLabel: v.optional(v.string()),
    description: v.optional(v.string()),
    rarity: v.optional(v.string()),
    specialName: v.optional(v.string()),
    serialNumber: v.optional(v.string()),
    mediaCount: v.optional(v.number()),
    exchange: v.optional(v.boolean()),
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
    postedAtLabel: v.string(),
    publishedAt: v.number(),
  })
    .index('by_gameId', ['gameId'])
    .index('by_vehicle', ['vehicleGameId'])
    .index('by_status', ['status'])
    .index('by_seller', ['sellerId'])
    .index('by_consignor', ['consignedById']),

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
    .index('by_reporter', ['reporterId']),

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
    .index('by_seller', ['sellerId'])
    .index('by_vehicle', ['vehicleGameId'])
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
    .index('by_status', ['status']),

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
    source: v.union(v.literal('listing'), v.literal('offer'), v.literal('auction'), v.literal('direct'), v.literal('consignment')),
    // Konsinye satışta galeri komisyonu (varsa).
    commission: v.optional(v.number()),
    galleryId: v.optional(v.string()),
    completedAt: v.number(),
  })
    .index('by_buyer', ['buyerId'])
    .index('by_seller', ['sellerId'])
    .index('by_gallery', ['galleryId']),

  // Mesajlaşma — alıcı/satıcı arasında hazır cümlelerle güvenli sohbet.
  messageThreads: defineTable({
    listingGameId: v.string(),
    listingTitle: v.optional(v.string()),
    vehicleGameId: v.string(),
    buyerId: v.id('players'),
    buyerName: v.string(),
    sellerId: v.string(),
    sellerName: v.string(),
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
      }),
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_listing', ['listingGameId'])
    .index('by_listing_buyer', ['listingGameId', 'buyerId'])
    .index('by_buyer', ['buyerId'])
    .index('by_buyer_updatedAt', ['buyerId', 'updatedAt'])
    .index('by_seller', ['sellerId'])
    .index('by_seller_updatedAt', ['sellerId', 'updatedAt']),

  // Açık artırmalar — canlı teklif + zamanlanmış (cron) sonuçlandırma.
  auctions: defineTable({
    gameId: v.string(),
    vehicleGameId: v.string(),
    sellerType: v.union(v.literal('player'), v.literal('system')),
    sellerId: v.string(),
    sellerName: v.string(),
    startingPrice: v.number(),
    minimumIncrement: v.number(),
    startsAt: v.number(),
    endsAt: v.number(),
    status: v.union(v.literal('scheduled'), v.literal('active'), v.literal('ended')),
    bids: v.array(
      v.object({
        id: v.string(),
        bidderId: v.id('players'),
        bidderName: v.string(),
        amount: v.number(),
        placedAt: v.number(),
      }),
    ),
    winnerId: v.optional(v.string()),
    winnerName: v.optional(v.string()),
    winningPrice: v.optional(v.number()),
    settledAt: v.optional(v.number()),
  })
    .index('by_gameId', ['gameId'])
    .index('by_vehicle', ['vehicleGameId'])
    .index('by_status', ['status']),

  // İlan öne çıkarmaları (günde 1 ücretsiz, ödüllü reklam sonrası).
  promotions: defineTable({
    playerId: v.id('players'),
    listingGameId: v.string(),
    dayKey: v.string(),
    expiresAt: v.number(),
    createdAt: v.number(),
  }).index('by_player', ['playerId']),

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

  // Haftalık görev ödül talepleri (hangi görevlerin o hafta alındığı). İlerleme
  // transaction'lardan canlı hesaplanır; burada yalnızca alınan görevler tutulur.
  weeklyMissionClaims: defineTable({
    playerId: v.id('players'),
    weekKey: v.number(),
    claimedIds: v.array(v.string()),
    updatedAt: v.number(),
  }).index('by_player', ['playerId']),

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
  }).index('by_key', ['key']),

  // Araçların gizli gerçek durumu (yalnızca ekspertizle görünür).
  vehicleConditions: defineTable({
    vehicleGameId: v.string(),
    enginePercent: v.number(),
    transmissionPercent: v.number(),
    bodyPercent: v.number(),
    paintedParts: v.array(v.string()),
    replacedParts: v.array(v.string()),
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
      paintedParts: v.array(v.string()),
      replacedParts: v.array(v.string()),
      damageRecord: v.number(),
      airbagStatus: v.string(),
      mileageVerified: v.boolean(),
      overallPercent: v.number(),
    }),
  })
    .index('by_requester', ['requestedBy'])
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
    .index('by_reviewer', ['reviewerId']),

  // Haftalık galeri oylaması katılımları ve oyları.
  contestEntries: defineTable({
    weekKey: v.string(),
    playerId: v.id('players'),
    playerName: v.string(),
    galleryName: v.string(),
    showcaseVehicleIds: v.array(v.string()),
    baseVoteCount: v.number(),
    joinedAt: v.number(),
  })
    .index('by_week', ['weekKey'])
    .index('by_player', ['playerId']),

  contestVotes: defineTable({
    weekKey: v.string(),
    entryId: v.id('contestEntries'),
    voterId: v.id('players'),
    createdAt: v.number(),
  })
    .index('by_week', ['weekKey'])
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
    updatedAt: v.number(),
  }).index('by_slug', ['slug']),

  // Admin katalogu: marka + model + 3D (slug) + temel özellikler. Önce buraya model
  // eklenir, sonra bu modelden araç/ilan oluşturulur. Statik data/catalog'un dinamik hali.
  vehicleCatalog: defineTable({
    brand: v.string(),
    model: v.string(),
    model3d: v.string(),
    category: v.string(),
    bodyType: v.string(),
    defaultFuel: v.string(),
    defaultTransmission: v.string(),
    baseMarketValue: v.number(),
    // Marka/modele kayıtlı ilan fotoğrafları (storage). İlan oluşturulurken kullanılır.
    photos: v.optional(v.array(v.id('_storage'))),
    createdAt: v.number(),
  })
    .index('by_brand', ['brand'])
    .index('by_model3d', ['model3d']),
});
