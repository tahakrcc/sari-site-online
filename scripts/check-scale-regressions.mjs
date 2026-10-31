import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const failures = [];

const checks = [
  ['convex/lib/vehicleLifecycle.ts', /\.collect\(\)/, 'günlük araç cronunda sınırsız collect'],
  ['convex/lib/galleryFollowers.ts', /take\(500\)|NOTIFICATION_LIMIT/, 'takipçi fan-out sabit kullanıcı sınırı'],
  ['convex/players.ts', /chargeGalleryUpkeep[\s\S]{0,700}take\(500\)/, 'galeri giderinde ilk 500 kullanıcı sınırı'],
  ['convex/buyRequests.ts', /expireDue[\s\S]{0,500}\.collect\(\)/, 'alım talebi cronunda sınırsız collect'],
  ['convex/adminPanel.ts', /broadcast[\s\S]{0,900}take\(500\)/, 'duyuruda ilk 500 kullanıcı sınırı'],
  ['convex/listings.ts', /activeCount[\s\S]{0,400}\.collect\(\)/, 'aktif ilan sayacında sınırsız collect'],
  ['convex/galleryDashboard.ts', /\.collect\(\)/, 'galeri kontrol merkezinde sınırsız collect'],
  ['convex/garageContest.ts', /(?:current|finalizeDue)[\s\S]{0,1800}\.collect\(\)/, 'garaj yarışmasında sınırsız collect'],
  ['convex/garageContest.ts', /take\(10_?000\)/, 'yarışma oy sayımı ilk 10.000 oyda kesiliyor'],
  ['convex/weeklyMissions.ts', /withIndex\('by_(?:buyer|seller)_completedAt'[\s\S]{0,220}\.take\(200\)/, 'haftalık görev ilerlemesi ilk 200 işlemde kesiliyor'],
  ['convex/support.ts', /markRead[\s\S]{0,900}\.collect\(\)/, 'destek okundu işleminde sınırsız collect'],
  ['convex/players.ts', /export const directory = query/, 'oyuncu rehberinin sayfasız eski sorgusu'],
  ['app/gallery/[id].tsx', /useAllVehicles/, 'galeri vitrininde tüm araç envanterini çekme'],
  ['convex/transactions.ts', /export const mine = query/, 'işlem geçmişinin sayfasız eski sorgusu'],
  ['convex/watchlist.ts', /export const my(?:Favorites|Alerts) = query/, 'takip listesinin sayfasız eski sorgusu'],
  ['hooks/api/useNotifications.ts', /usePaginatedQuery\(api\.notifications\.unreadStatePaged/, 'bildirim rozeti bütün geçmişi istemcide sayfalıyor'],
  ['app/(tabs)/_layout.tsx', /useMyOffersState|useMyTradeOffersState|useMyThreads|useSupportThreads/, 'alt sekme rozeti mesaj merkezi listelerine abone oluyor'],
  ['convex/adminAccess.ts', /export const loginEvents = query/, 'admin giriş kayıtlarının sayfasız eski sorgusu'],
  ['convex/galleryDeals.ts', /export const (?:incoming|mine) = query/, 'galeri anlaşmalarının sayfasız eski sorgusu'],
  ['convex/vehicles.ts', /export const myVehicleEvents = query/, 'araç olaylarının sayfasız eski sorgusu'],
  ['convex/vehicles.ts', /export const (?:list|mine) = query/, 'tüm araç envanterini döndüren eski sorgu'],
  ['convex/lib/vehicleAvailability.ts', /\.collect\(\)/, 'araç uygunluk invariant kontrolünde sınırsız collect'],
  ['convex/lib/trade.ts', /assertGalleryInventorySpace[\s\S]{0,500}\.collect\(\)/, 'galeri kapasite kontrolünde tüm garajı okuma'],
  ['convex/listings.ts', /export const marketAggregations = query/, 'piyasa özetleri sayfasız eski sorgu'],
  ['convex/reviews.ts', /requestReview[\s\S]{0,900}\.collect\(\)/, 'değerlendirme isteği işlemdeki tüm yorumları okuyor'],
  ['convex/systemReplenishment.ts', /\.collect\(\)/, 'sistem ikmal işinde sınırsız collect'],
  ['convex/lib/listingLifecycle.ts', /\.collect\(\)/, 'ilan kapanışında teklifleri sınırsız toplama'],
  ['convex/lib/aggregations.ts', /query\('favorites'\)[\s\S]{0,300}\.collect\(\)/, 'ilan kapanışında favorileri sınırsız toplama'],
  ['convex/watchlist.ts', /query\('priceAlerts'\)[\s\S]{0,300}\.collect\(\)/, 'fiyat alarmlarını ana işlemde sınırsız toplama'],
  ['convex/adminPanel.ts', /(?:banPlayer|restoreBanSuspendedListings)[\s\S]{0,1400}\.take\((?:100|200)\)/, 'ban veya ban kaldırma yalnız ilk ilan grubunu işliyor'],
  ['convex/adminPanel.ts', /deletePlayer[\s\S]{0,1600}query\('pushTokenRegistrations'\)[\s\S]{0,200}\.take\(100\)/, 'admin hesap silme yalnız ilk 100 cihaz kaydını temizliyor'],
  ['convex/players.ts', /requestAccountDeletion[\s\S]{0,1600}query\('pushTokenRegistrations'\)[\s\S]{0,200}\.take\(100\)/, 'oyuncu hesap silme talebi yalnız ilk 100 cihaz kaydını temizliyor'],
  ['convex/lib/blocks.ts', /query\('playerBlocks'\)[\s\S]{0,220}\.collect\(\)/, 'oyuncu listesi bütün engel geçmişini topluyor'],
  ['convex/players.ts', /withIndex\('by_owner_rarity'[\s\S]{0,300}\.take\(200\)/, 'avatar kilidi ilk 200 nadir araçla kesiliyor'],
  ['convex/players.ts', /query\('vehicles'\)\.withIndex\('by_owner'[\s\S]{0,160}\.collect\(\)/, 'avatar kilidi bütün garajı okuyor'],
  ['convex/players.ts', /query\('authVerifiers'\)\.take\(500\)/, 'hesap silme yalnız ilk 500 auth verifier kaydını tarıyor'],
  ['convex/players.ts', /phase === 'reviewsReviewer'[\s\S]{0,1000}query\('reviews'\)[\s\S]{0,200}\.take\(500\)/, 'hesap silme yorum özetini ilk 500 yorumla hesaplıyor'],
  ['convex/vehicles.ts', /myVehicleIdsPaged[\s\S]{0,500}\.take\(/, 'sayfalı oyuncu araç kimlikleri sabit sınırla kesiliyor'],
  ['components/auth/AuthGate.tsx', /myVehicleIdsPaged|usePaginatedQuery/, 'uygulama kökü araç kimliklerini sayfalıyor'],
];

// Zaman istemciden argüman olarak alınırsa sorgu anahtarı her dakika değişir ve
// bütün istemcilerde eşzamanlı cache-miss doğar. Sunucu kendi saatini okumalıdır.
const clientClockArgs = [
  'convex/listings.ts',
  'convex/buyRequests.ts',
  'convex/galleryDashboard.ts',
  'convex/garageContest.ts',
  'convex/inspections.ts',
  'convex/weeklyLeaderboard.ts',
  'convex/adminPanel.ts',
];
for (const file of clientClockArgs) {
  const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  if (/args:\s*\{[^}]*\bnow:\s*v\.number\(\)/.test(source)) {
    failures.push(`${file}: istemciden gelen 'now' argümanı dakikalık cache-miss fırtınası doğurur`);
  }
}

const requiredChecks = [
  ['convex/players.ts', /export const directoryPaged = query/, 'oyuncu rehberi sayfalı değil'],
  ['convex/players.ts', /export const connectionsPaged = query/, 'takip bağlantıları sayfalı değil'],
  ['convex/support.ts', /export const markReadBatch = internalMutation/, 'destek okundu işlemi partili değil'],
  ['convex/players.ts', /phase === 'listings'[\s\S]{0,500}\.take\(BATCH\)/, 'hesap silme işi partili değil'],
  ['convex/transactions.ts', /export const mineAsBuyerPaged = query/, 'alıcı işlem geçmişi sayfalı değil'],
  ['convex/transactions.ts', /export const mineAsSellerPaged = query/, 'satıcı işlem geçmişi sayfalı değil'],
  ['convex/watchlist.ts', /export const myFavoritesPaged = query/, 'favoriler sayfalı değil'],
  ['convex/watchlist.ts', /export const myAlertsPaged = query/, 'fiyat alarmları sayfalı değil'],
  ['convex/watchlist.ts', /export const isFavorite = query/, 'favori kalp durumu birleşik indeksle tekil okunmuyor'],
  ['convex/notifications.ts', /export const minePaged = query/, 'bildirim geçmişi sayfalı değil'],
  ['convex/notifications.ts', /export const mine = query\([\s\S]{0,700}\.take\(100\)/, '1.0.2 bildirim uyumluluk sorgusu güvenli 100 kayıt sınırında değil'],
  ['convex/listings.ts', /export const mine = query\([\s\S]{0,700}\.take\(100\)/, '1.0.2 ilan uyumluluk sorgusu güvenli 100 kayıt sınırında değil'],
  ['convex/buyRequests.ts', /export const browse = query\([\s\S]{0,900}\.take\(100\)/, '1.0.2 alım talebi uyumluluk sorgusu güvenli 100 kayıt sınırında değil'],
  ['convex/watchlist.ts', /export const myFavoriteListingIds = query\([\s\S]{0,700}\.take\(1_000\)/, '1.0.2 favori kimliği uyumluluk sorgusu güvenli 1.000 kayıt sınırında değil'],
  ['convex/vehicleModels.ts', /export const getAll = query\([\s\S]{0,700}\.take\(500\)/, '1.0.2 model uyumluluk sorgusu güvenli 500 kayıt sınırında değil'],
  ['convex/notifications.ts', /export const unreadSummary = query/, 'okunmamış bildirim rozeti O(1) özete bağlı değil'],
  ['convex/messageCenter.ts', /export const summary = query/, 'mesaj merkezi tek özet sorgusu sunmuyor'],
  ['hooks/api/useNotifications.ts', /useQuery\(api\.notifications\.unreadSummary/, 'bildirim rozeti O(1) sunucu özetini kullanmıyor'],
  ['hooks/api/useMessaging.ts', /useQuery\(api\.messageCenter\.summary/, 'mesaj merkezi rozeti özet sorgusunu kullanmıyor'],
  ['app/(tabs)/_layout.tsx', /useMessageCenterSummary/, 'alt sekme mesaj rozeti özet hookuna bağlı değil'],
  ['convex/schema.ts', /playerMessageCenterSummaries: defineTable/, 'mesaj ve bildirim sayaç tablosu yok'],
  ['convex/schema.ts', /promotionEntitlementBalances: defineTable/, 'öne çıkarma hakkı sayaç tablosu yok'],
  ['convex/notifications.ts', /export const markAllReadBatch = internalMutation/, 'tüm bildirimleri okuma işlemi sunucuda partili değil'],
  ['convex/notifications.ts', /export const removeAllBatch = internalMutation/, 'tüm bildirimleri silme işlemi sunucuda partili değil'],
  ['convex/buyRequests.ts', /export const browsePaged = query/, 'alım talepleri sayfalı değil'],
  ['convex/support.ts', /export const allThreadsPaged = query/, 'admin destek talepleri sayfalı değil'],
  ['convex/support.ts', /export const myThreadsPaged = query/, 'oyuncu destek talepleri sayfalı değil'],
  ['convex/adminPanel.ts', /export const playersPaged = query/, 'admin oyuncu listesi sayfalı değil'],
  ['convex/adminPanel.ts', /export const auditLogPaged = query/, 'admin denetim günlüğü sayfalı değil'],
  ['convex/adminAccess.ts', /export const loginEventsPaged = query/, 'admin giriş günlüğü sayfalı değil'],
  ['convex/reports.ts', /export const openListingReportsPaged = query/, 'ilan moderasyon kayıtları sayfalı değil'],
  ['convex/reports.ts', /export const openContentReportsPaged = query/, 'içerik moderasyon kayıtları sayfalı değil'],
  ['hooks/api/useNotifications.ts', /usePaginatedQuery\(api\.notifications\.minePaged/, 'bildirim ekranı sayfalı sorguya bağlı değil'],
  ['hooks/api/useBuyRequests.ts', /usePaginatedQuery\(api\.buyRequests\.browsePaged/, 'alım talebi ekranı sayfalı sorguya bağlı değil'],
  ['hooks/api/useMessaging.ts', /api\.support\.allThreadsPaged/, 'destek merkezi admin sayfalamasına bağlı değil'],
  ['admin/src/pages/Players.tsx', /api\.adminPanel\.playersPaged/, 'admin oyuncu ekranı sayfalı sorguya bağlı değil'],
  ['admin/src/pages/Audit.tsx', /api\.adminPanel\.auditLogPaged/, 'admin denetim ekranı sayfalı sorguya bağlı değil'],
  ['admin/src/pages/Moderation.tsx', /api\.reports\.openListingReportsPaged/, 'admin moderasyon ekranı sayfalı sorguya bağlı değil'],
  ['convex/vehicles.ts', /export const myVehicleEventsPaged = query/, 'araç olayları sayfalı değil'],
  ['convex/listings.ts', /export const marketAggregationsPaged = query/, 'piyasa özetleri sayfalı değil'],
  ['convex/systemReplenishment.ts', /paginate\(\{ numItems: SLOT_BATCH/, 'sistem ikmal slotları partili değil'],
  ['convex/systemReplenishment.ts', /by_pool_eligible_brand_model_year/, 'silinmiş araç havuzu indeksli değil'],
  ['convex/lib/listingLifecycle.ts', /by_listing_status/, 'ilan kapanış teklifleri durum indeksini kullanmıyor'],
  // Galeri bilgisi ilana denormalize edilmezse her liste sorgusu satıcının
  // `players` belgesini okur ve tek bir bakiye değişimi bütün pazar akışını
  // tüm istemcilerde yeniden çalıştırır.
  ['convex/schema.ts', /galleryName: v\.optional\(v\.string\(\)\)/, 'ilan şemasında denormalize galeri alanı yok'],
  ['convex/lib/mappers.ts', /galleryFieldsFromListing/, 'ilan mapper\'ı galeri bilgisini ilandan okumuyor'],
  ['convex/lib/mappers.ts', /export async function resolveListingCatalogPhotos/, 'ilan sayfalarında katalog fotoğrafları tekilleştirilmiyor'],
  ['convex/schema.ts', /by_status_and_category_and_brand_and_model_and_publishedAt/, 'en yeni ilan filtresinin kategori-marka-model indeksi yok'],
  ['convex/schema.ts', /by_status_and_location_and_publishedAt/, 'en yeni ilan filtresinin konum indeksi yok'],
  ['convex/schema.ts', /by_listing_and_active_and_targetPrice/, 'fiyat alarmları aktif hedef fiyat indeksi kullanmıyor'],
  ['convex/lib/galleryDenorm.ts', /export async function syncListingGalleryFields/, 'galeri denormalizasyon senkronizasyonu yok'],
  ['convex/lib/playerXp.ts', /patchPlayerWithMetrics/, 'XP yazımı galeri haklarını koruyan ortak yardımcıdan geçmiyor'],
  ['convex/lib/metrics.ts', /await syncListingGalleryFields/, 'ticari kademe değişiminde ilan galeri senkronizasyonu yok'],
  ['convex/announcements.ts', /export const notifyBatch = internalMutation/, 'duyuru yayını partili değil'],
  ['convex/lib/notificationFanout.ts', /export const process = internalMutation/, 'pazar bildirimleri kalıcı iş kuyruğunda değil'],
  ['convex/lib/notificationFanout.ts', /export const recoverStale = internalMutation/, 'takılan bildirim işleri için kurtarma işi yok'],
  ['convex/lib/notificationFanout.ts', /\.paginate\(\{ cursor, numItems: PAGE_SIZE \}\)/, 'pazar bildirim kuyruğu cursor ile sayfalanmıyor'],
  ['convex/schema.ts', /notificationFanoutJobs: defineTable/, 'pazar bildirim işlerinin kalıcı tablosu yok'],
  ['convex/schema.ts', /by_status_and_updatedAt/, 'takılan bildirim işleri durum ve güncelleme zamanıyla indekslenmiyor'],
  ['convex/crons.ts', /notificationFanout\.recoverStale/, 'bildirim işi kurtarma cron\'u bağlı değil'],
  ['convex/lib/playerModerationJobs.ts', /export const process = internalMutation/, 'ban ilanları kalıcı partili işte işlenmiyor'],
  ['convex/lib/playerModerationJobs.ts', /\.paginate\(\{ cursor: job\.cursor \?\? null, numItems: PAGE_SIZE \}\)/, 'ban ilan işi cursor ile sayfalanmıyor'],
  ['convex/lib/playerModerationJobs.ts', /export const recoverStale = internalMutation/, 'yarım kalan ban ilan işlerinin kurtarma yolu yok'],
  ['convex/schema.ts', /playerModerationJobs: defineTable/, 'ban ilan işlerinin kalıcı tablosu yok'],
  ['convex/crons.ts', /playerModerationJobs\.recoverStale/, 'ban ilan işi kurtarma cron\'u bağlı değil'],
  ['convex/players.ts', /export const recoverStaleAccountDeletionJobs = internalMutation/, 'yarım kalan hesap silme işlerinin kurtarma yolu yok'],
  ['convex/crons.ts', /players\.recoverStaleAccountDeletionJobs/, 'hesap silme kurtarma cron\'u bağlı değil'],
  ['convex/schema.ts', /weeklyPlayerMetrics: defineTable/, 'haftalık görev ilerlemesinin kalıcı sayaç tablosu yok'],
  ['convex/lib/metrics.ts', /recordWeeklyMissionTransaction\(ctx, transaction\)/, 'işlem yazımı haftalık görev sayacını atomik güncellemiyor'],
  ['convex/weeklyMissionMetrics.ts', /query\('transactions'\)\.paginate/, 'eski haftalık görev verileri cursor ile doldurulmuyor'],
  ['convex/crons.ts', /weeklyMissionMetrics\.ensureBackfill/, 'haftalık görev backfill kurtarma cron\'u bağlı değil'],
  ['convex/schema.ts', /contestScoreBackfillJobs: defineTable/, 'yarışma oy sayacı geçişinin kalıcı iş tablosu yok'],
  ['convex/garageContest.ts', /export const processScoreBackfill = internalMutation/, 'yarışma oyları cursor tabanlı iş ile sayılmıyor'],
  ['convex/crons.ts', /garageContest\.backfillScores/, 'yarışma oy sayacı backfill cron\'u bağlı değil'],
  // Kimlik yüzeyleri: başarısız deneme sayacı + tek kullanımlık insan kanıtı.
  ['convex/auth.ts', /internal\.authGuard\.beginAttempt/, 'giriş akışında kaba kuvvet koruması yok'],
  ['convex/auth.ts', /internal\.authGuard\.recordFailure/, 'başarısız giriş sayılmıyor'],
  ['convex/auth.ts', /internal\.authGuard\.consumeAuthProof/, 'insan doğrulama kanıtı tek kullanımlık değil'],
  ['convex/authGuard.ts', /export const challengeRequired = internalQuery/, 'riskli girişler insan doğrulaması istemiyor'],
  ['convex/schema.ts', /consumedAuthProofs: defineTable/, 'tüketilen insan doğrulama kanıtları kalıcı tutulmuyor'],
  ['convex/accountRecovery.ts', /internal\.authGuard\.beginAttempt/, 'hesap kurtarma denemeleri sınırsız'],
  ['convex/accountRecovery.ts', /internal\.authGuard\.challengeRequired/, 'hesap kurtarma Scrypt öncesi insan doğrulaması istemiyor'],
  ['convex/accountRecovery.ts', /internal\.authGuard\.consumeAuthProof/, 'hesap kurtarma insan doğrulama kanıtı tek kullanımlık değil'],
  ['convex/accountRecovery.ts', /invalidateSessions/, 'kurtarma sonrası oturumlar kapatılmıyor'],
  ['convex/accountRecovery.ts', /RECOVERY_WINDOWS/, 'kurtarma kodu denemeleri katmanlı tavana bağlı değil'],
  ['convex/authAvailability.ts', /available: valid/, 'eski kayıt endpointi güvenli geriye uyumluluk davranışını kaybetmiş'],
  ['convex/support.ts', /export const getMyThreads = query\([\s\S]{0,700}\.take\(100\)/, 'eski mobil destek sorgusu kaldırılmış veya sınırsız bırakılmış'],
  ['convex/support.ts', /export const getAllThreads = query\([\s\S]{0,500}\.take\(100\)/, 'eski yönetici destek sorgusu kaldırılmış veya sınırsız bırakılmış'],
  ['site/kayit-dogrula.html', /sariaraba:\/\/signup-verified/, 'eski uygulamaların kayıt doğrulama dönüş adresi korunmuyor'],
  ['convex/accountRecovery.ts', /notifyFailedAttempts/, 'başarısız kurtarma denemesi hesap sahibine bildirilmiyor'],
  ['convex/crons.ts', /internal\.authGuard\.cleanupExpired/, 'kimlik sayaç tabloları temizlenmiyor'],
  ['convex/catalog.ts', /export const listPaged = query/, 'araç katalogu cursor ile sayfalanmıyor'],
  ['convex/catalog.ts', /export const listForPhotosPaged = query/, 'fotoğraf katalogu cursor ile sayfalanmıyor'],
  ['convex/vehicleModels.ts', /export const listPaged = query/, '3D model yönetim listesi cursor ile sayfalanmıyor'],
  ['convex/vehicleModels.ts', /export const getSource = query/, 'mobil istemci tek 3D model kaynağını alamıyor'],
  ['convex/catalog.ts', /export const list = query/, '1.0.2 admin katalog uyumluluk sorgusu yok'],
  ['convex/catalog.ts', /export const listForPhotos = query/, '1.0.2 admin fotoğraf katalog uyumluluk sorgusu yok'],
  ['convex/adminPanel.ts', /export const players = query/, '1.0.2 admin oyuncu uyumluluk sorgusu yok'],
  ['convex/adminPanel.ts', /export const auditLog = query/, '1.0.2 admin denetim uyumluluk sorgusu yok'],
  ['convex/reports.ts', /export const openReports = query/, '1.0.2 admin şikâyet uyumluluk sorgusu yok'],
  ['convex/galleryDashboard.ts', /export const bulkManageListings = mutation/, '1.0.2 galeri toplu işlem uyumluluk mutationı yok'],
  ['convex/adminMfa.ts', /export const status = query[\s\S]*isPrivileged: false/, 'eski mobil admin erişimi güvenli biçimde kapatılmamış'],
  ['convex/adminMfa.ts', /export const beginEnrollment = action/, 'eski mobil MFA kurulum çağrısı güvenli uyumluluk yüzeyine bağlı değil'],
  ['convex/adminMfa.ts', /export const confirmEnrollment = action/, 'eski mobil MFA onay çağrısı güvenli uyumluluk yüzeyine bağlı değil'],
  ['convex/adminMfa.ts', /export const verifyChallenge = action/, 'eski mobil MFA doğrulama çağrısı güvenli uyumluluk yüzeyine bağlı değil'],
  ['convex/adminMfa.ts', /export const setRole = action/, 'eski mobil rol çağrısı güvenli uyumluluk yüzeyine bağlı değil'],
  ['convex/vehicles.ts', /export const myVehicleIdsPaged = query/, 'oyuncu araç kimlikleri cursor ile sayfalanmıyor'],
  ['convex/vehicles.ts', /export const myVehicleIds = query\([\s\S]{0,700}\.take\(1_000\)/, 'eski mobil araç kimliği sorgusu kaldırılmış veya sınırsız bırakılmış'],
  ['convex/schema.ts', /vehicleOwnershipSummaries: defineTable/, 'oyuncu garaj özeti materyalize değil'],
  ['convex/players.ts', /ownedVehicleCount/, 'oyuncu açılış profili garaj özetini döndürmüyor'],
  ['convex/vehicles.ts', /export const isOwnedByMe = query/, 'tek araç sahiplik kontrolü hedefli sorgu kullanmıyor'],
  ['convex/migrations/backfillVehicleOwnershipSummaries.ts', /export const run = internalMutation/, 'eski araç sahiplik özetleri partili migration ile doldurulmuyor'],
  ['components/auth/PlayerSync.tsx', /ownedVehicleCount: me\.ownedVehicleCount/, 'oyuncu storeu sabit boyutlu garaj özetine bağlı değil'],
  ['convex/lib/blocks.ts', /candidateIds: Iterable<string>/, 'engel ilişkileri yalnız görünür adaylar için çözümlenmiyor'],
  ['convex/players.ts', /query\('authVerifiers'\)\.paginate\(/, 'auth verifier temizliği cursor ile devam etmiyor'],
  ['convex/players.ts', /export const syncCollectibleAvatarUnlocksBatch = internalMutation/, 'eski özel araç avatarları partili doldurulmuyor'],
];

for (const obsoleteFile of [
  'convex/wipe_all.ts',
  'convex/delete_listings.ts',
  'convex/revert_catalog.ts',
  'convex/tempQuery.ts',
  'convex/tempDump.ts',
  'convex/seed.ts',
  'patch_admin_agg.js',
]) {
  if (existsSync(new URL(`../${obsoleteFile}`, import.meta.url))) {
    failures.push(`${obsoleteFile}: obsolete/dangerous production surface must stay removed`);
  }
}
// Liste sorgularında satıcı `players` belgesinin yeniden okunmaya başlaması
// denormalizasyonu geçersiz kılar.
const listingsSource = readFileSync(new URL('../convex/listings.ts', import.meta.url), 'utf8');
if (/galleryInfoFromSeller/.test(listingsSource)) {
  failures.push('convex/listings.ts: liste sorguları satıcı belgesini okumamalı; galeri bilgisi ilana denormalize edilir');
}

// Giriş hatası mesajı, kullanıcı adının kayıtlı olup olmadığını sızdırmamalı.
const authSource = readFileSync(new URL('../convex/auth.ts', import.meta.url), 'utf8');
if (!/const INVALID_CREDENTIALS = /.test(authSource)) {
  failures.push('convex/auth.ts: giriş hatası tek ve ayırt edilemez bir mesaj kullanmalı');
}

for (const [file, pattern, reason] of checks) {
  const url = new URL(`../${file}`, import.meta.url);
  if (!existsSync(url)) continue;
  const source = readFileSync(url, 'utf8');
  if (pattern.test(source)) failures.push(`${file}: ${reason}`);
}

const announcementSource = readFileSync(new URL('../convex/announcements.ts', import.meta.url), 'utf8');
if (/query\('announcementVotes'\)[\s\S]{0,300}\.collect\(\)/.test(announcementSource)) {
  failures.push('convex/announcements.ts: poll results must use bounded counters, not collect every vote');
}
// Duyuru yayını sabit bir üst sınırla kesilirse oyuncuların çoğu bildirimi hiç almaz.
if (/query\('players'\)\.take\(/.test(announcementSource)) {
  failures.push('convex/announcements.ts: duyuru yayını sabit sınırla kesilemez; cursor ile zincirlenmeli');
}
for (const [file, pattern, reason] of requiredChecks) {
  const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  if (!pattern.test(source)) failures.push(`${file}: ${reason}`);
}

// Yeni bir tablo veya fonksiyon eklendiğinde yukarıdaki hedefli kontrollerin
// unutulması mümkündür. Bu genel kapı, büyüyebilen tablolardaki yeni sınırsız
// `collect()` ve "tam liste" gibi kullanılan büyük sabit `take(...)` kalıplarını yakalar.
// Testler, generated dosyalar ve yalnızca yerel seed aracı kapsam dışıdır.
const growableTables = new Set([
  'players', 'vehicles', 'vehicleConditions', 'listings', 'transactions',
  'favorites', 'priceAlerts', 'notifications', 'supportThreads', 'supportMessages',
  'offers', 'tradeOffers', 'reports', 'vehicleCatalog', 'vehicleModels',
  'contestEntries', 'contestVotes', 'playerBlocks', 'playerFollows',
  'pushDeliveries', 'pushTokenRegistrations', 'promotionEntitlements',
  'galleryDeals', 'adminAccessCodes', 'adminLoginContextChallenges',
  'marketAggregations',
  'messageThreads', 'marketMessages', 'contentReports', 'adminActions',
  'storePurchases', 'walletTransactions', 'inspections', 'reviews',
  'vehicleEvents', 'adRewardTransactions', 'announcementVotes', 'buyRequests',
  'listingEditRequests', 'listingMediaUploads', 'adminUploadIntents',
  'storeServerEvents', 'weeklyMissionVehicleEvents',
]);

const ignoredScaleAuditFiles = new Set([
  // Yalnız geliştirme verisini sıfırlayan yerel araç.
  'convex/devSeed.ts',
  // Tek seferlik eski migration'lar; yeni geçişler safeTransition zincirinde
  // cursor ile yazılmak zorunda. Bu dosyalar ürün sorgusu değildir.
  'convex/migrations/dedupeVehicleData.ts',
  'convex/migrations/fixAdminOwnershipHistory.ts',
  'convex/migrations/rebuildMarketAggregations.ts',
]);

// Bilinçli olarak küçük veya ürün gereği kesin üst sınırlı kalan sorgular.
// Anahtar başına izin verilen tekrar sayısı sabittir; aynı dosya/tabloya yeni
// bir collect eklemek dahi kapıyı kırar ve ayrıca gözden geçirilmesini ister.
const intentionalBoundedQueries = new Map([
  ['collect:convex/admin.ts:reports', 1], // Tek ilan moderasyon kayıtları.
  ['collect:convex/admin.ts:vehicleCatalog', 1], // Eski, tek seferlik yıl güncellemesi.
  ['collect:convex/adminAccess.ts:adminAccessCodes', 1], // Hız limitli tek yönetici kodları.
  ['collect:convex/adminAccess.ts:adminLoginContextChallenges', 1], // Tek oturumun kısa ömürlü challenge'ları.
  ['collect:convex/adminPortalSessions.ts:players', 2], // Yalnız admin ve owner rollerinin küçük alıcı kümesi.
  ['collect:convex/lib/mappers.ts:vehicleCatalog', 1], // Tek 3D slug eşleşmeleri.
  ['collect:convex/support.ts:players', 2], // Yalnız admin ve owner rollerinin küçük alıcı kümesi.
  ['take500:convex/listings.ts:listings', 2], // Galeri kapasitesi 105; marka filtresi ve sayaç için güvenli tavan.
  ['take500:convex/operationalEvents.ts:pushDeliveries', 1], // Yönetici ekranındaki bilinçli son 500 vitrini.
  ['take500:convex/players.ts:galleryDeals', 1], // Migration tamamlanana kadarki, yalnız güven puanı fallback'i.
  ['take250:convex/adminOperations.ts:vehicleCatalog', 1], // Admin seçim listesindeki geçici katalog tavanı.
  ['take1000:convex/emergencyListings.ts:vehicleCatalog', 2], // Acil ilan katalog seçiminin geçici tavanı.
  ['take1000:convex/admin.ts:vehicles', 1], // Koleksiyon üretimi şemada en fazla 999 adetle sınırlı.
  ['take1000:convex/vehicles.ts:vehicles', 1], // Mağazadaki 1.0.2 istemcisinin geriye uyumluluk sorgusu; yeni istemci sayfalı yolu kullanır.
  ['take1000:convex/watchlist.ts:favorites', 1], // 1.0.2 favori kalpleri; yeni istemci hedefli indeks sorgusu kullanır.
  ['take500:convex/catalog.ts:vehicleCatalog', 2], // Yalnız eski mobil admin uyumluluğu; yeni admin cursor kullanır.
  ['take500:convex/catalog.ts:vehicleModels', 1], // Eski mobil admin katalog eşlemesi.
  ['take500:convex/vehicleModels.ts:vehicleModels', 1], // 1.0.2 model önbelleği; yeni istemci tek slug çeker.
  ['take5000:convex/listings.ts:marketAggregations', 1], // Paket 6'da aggregate/cursor yapısına taşınacak.
  ['take5001:convex/listings.ts:marketAggregations', 1], // Sentinel aşılınca kesin toplam yerine null; listingLocationFilter regresyonu.
  ['take5001:convex/listings.ts:listings', 7], // Paket 6'da filtre sayaçlarıyla kaldırılacak.
  ['take250:convex/players.ts:listings', 1], // Galeri güven puanı fallback'i.
  ['take250:convex/reviews.ts:reviews', 1], // Eski değerlendirme isteği fallback'i.
]);

function listTypeScriptFiles(directory) {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? listTypeScriptFiles(path) : [path];
  });
}

const observedBoundedQueries = new Map();
const queryPatterns = [
  ['collect', /query\(\s*['"]([^'"]+)['"]\s*\)((?:(?!query\().){0,800}?)\.collect\(\)/gs],
  ['take250', /query\(\s*['"]([^'"]+)['"]\s*\)((?:(?!query\().){0,1200}?)\.take\(\s*250\s*\)/gs],
  ['take500', /query\(\s*['"]([^'"]+)['"]\s*\)((?:(?!query\().){0,1200}?)\.take\(\s*500\s*\)/gs],
  ['take1000', /query\(\s*['"]([^'"]+)['"]\s*\)((?:(?!query\().){0,1200}?)\.take\(\s*1_?000\s*\)/gs],
  ['take5000', /query\(\s*['"]([^'"]+)['"]\s*\)((?:(?!query\().){0,1200}?)\.take\(\s*5_?000\s*\)/gs],
  ['take5001', /query\(\s*['"]([^'"]+)['"]\s*\)((?:(?!query\().){0,1200}?)\.take\(\s*5_?001\s*\)/gs],
  ['take10000', /query\(\s*['"]([^'"]+)['"]\s*\)((?:(?!query\().){0,1200}?)\.take\(\s*10_?000\s*\)/gs],
];

const repositoryRoot = fileURLToPath(new URL('..', import.meta.url));
for (const absolutePath of listTypeScriptFiles(join(repositoryRoot, 'convex'))) {
  const file = relative(repositoryRoot, absolutePath);
  if (!file.endsWith('.ts') || file.endsWith('.test.ts') || file.includes('/_generated/') || ignoredScaleAuditFiles.has(file)) continue;
  const source = readFileSync(absolutePath, 'utf8');
  if (file !== 'convex/lib/commonCounters.ts' && /db\.insert\(\s*['"]notifications['"]/.test(source)) {
    failures.push(`${file}: bildirim doğrudan eklenemez; okunmamış sayacı için insertNotification kullanılmalı`);
  }
  for (const [kind, pattern] of queryPatterns) {
    for (const match of source.matchAll(pattern)) {
      const table = match[1];
      if (!growableTables.has(table)) continue;
      const key = `${kind}:${file}:${table}`;
      observedBoundedQueries.set(key, (observedBoundedQueries.get(key) ?? 0) + 1);
    }
  }
}

for (const [key, count] of observedBoundedQueries) {
  const allowed = intentionalBoundedQueries.get(key) ?? 0;
  if (count > allowed) failures.push(`${key}: ${count - allowed} yeni sınırsız veya sabit tavanlı sorgu bulundu`);
}

// Public Convex yüzeyleri istemci girdisini ve çıktısını doğrulamak zorunda.
// AST kullanmak yorum, satır kırılması ve iç içe object validator'larda regex
// kaynaklı kaçakları engeller. Yeni bir public fonksiyon validatorsız eklenemez.
for (const absolutePath of listTypeScriptFiles(join(repositoryRoot, 'convex'))) {
  const file = relative(repositoryRoot, absolutePath);
  if (!file.endsWith('.ts') || file.endsWith('.test.ts') || file.includes('/_generated/')) continue;
  const source = readFileSync(absolutePath, 'utf8');
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const visit = (node) => {
    if (ts.isVariableDeclaration(node)
      && ts.isIdentifier(node.name)
      && node.initializer
      && ts.isCallExpression(node.initializer)
      && ts.isIdentifier(node.initializer.expression)
      && ['query', 'mutation', 'action'].includes(node.initializer.expression.text)) {
      const config = node.initializer.arguments[0];
      if (config && ts.isObjectLiteralExpression(config)) {
        const properties = new Set(config.properties.map((property) => property.name?.getText(sourceFile)));
        if (!properties.has('args')) failures.push(`${file}:${node.name.text}: public fonksiyonda args validator yok`);
        if (!properties.has('returns')) failures.push(`${file}:${node.name.text}: public fonksiyonda returns validator yok`);
      }
    }
    if (ts.isCallExpression(node)
      && ts.isPropertyAccessExpression(node.expression)
      && ['runAfter', 'runAt'].includes(node.expression.name.text)
      && ts.isPropertyAccessExpression(node.expression.expression)
      && node.expression.expression.name.text === 'scheduler') {
      const reference = node.arguments[1]?.getText(sourceFile) ?? '';
      if (reference.startsWith('api.')) failures.push(`${file}: scheduler public api.* yerine internal.* çağırmalı (${reference})`);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
}

// Sayfalı sorguyu useEffect içinde durum her CanLoadMore olduğunda otomatik
// boşaltmak, cursor kullanılsa bile kök ekranda bütün veriyi indirmek demektir.
// Bunlar bilinen borçlardır; dosya başına sayı sabitlenir ve Paket 2/3/7'de azalır.
const intentionalAutoDrainEffects = new Map([
  ['hooks/useMarketData.ts', 2],
]);
for (const directory of ['app', 'components', 'hooks', 'admin/src']) {
  for (const absolutePath of listTypeScriptFiles(join(repositoryRoot, directory))) {
    const file = relative(repositoryRoot, absolutePath);
    if (!/\.tsx?$/.test(file) || file.endsWith('.test.ts') || file.endsWith('.test.tsx')) continue;
    const source = readFileSync(absolutePath, 'utf8');
    const effects = source.match(/useEffect\(\(\) => \{[\s\S]{0,500}?CanLoadMore[\s\S]{0,180}?loadMore\([^)]*\)[\s\S]{0,180}?\},\s*\[[^\]]*\]\);/g) ?? [];
    const unconditional = effects.filter((effect) => !/results?\.length\s*===\s*0|shouldScanRemainingPages|vehicleListOpen/.test(effect)).length;
    const allowed = intentionalAutoDrainEffects.get(file) ?? 0;
    if (unconditional > allowed) failures.push(`${file}: ${unconditional - allowed} yeni otomatik sayfa boşaltma effect'i bulundu`);
  }
}

// Filtreyi paginate sonrasında uygulayan mevcut fonksiyonlar açıkça kayıtlıdır.
// Yeni bir örnek eklendiğinde sonuç sayısı/arama semantiği incelenmeden geçemez.
const intentionalPostPaginationFilters = new Set([
  // Viewer-specific votes/blocks cannot be encoded by the match index. Empty
  // pages preserve continuation; the duel UI keeps load-more visible.
  'convex/dailyDuels.ts:feedPaged',
  'convex/adminOperations.ts:transactionsPaged', 'convex/adminPanel.ts:playersPaged',
  'convex/buyRequests.ts:browsePaged', 'convex/catalog.ts:listForPhotosPaged',
  'convex/emergencyListings.ts:notifyBatch', 'convex/galleryDeals.ts:incomingPaged',
  // Gallery request search pages are bounded; budget/availability/blocks apply
  // only to that page. GalleryMatchPicker preserves explicit empty-page continuation.
  'convex/galleryDashboard.ts:candidatesPaged',
  'convex/galleryDeals.ts:minePaged', 'convex/garageContest.ts:entriesPaged',
  // searchGlobalPaged keeps the cursor from the search index; blocked sellers and
  // false-positive token matches are filtered per page, then the UI offers the next cursor.
  'convex/listings.ts:listActivePaged', 'convex/listings.ts:searchGlobalPaged', 'convex/migrations/operationalMetricsJobs.ts:processGallery',
  // Showcase scans at most three small pages automatically; blocked sellers
  // cannot be encoded in the listing index. The full feed exposes load-more.
  'convex/listings.ts:showcasePaged',
  'convex/migrations/safeTransition.ts:run', 'convex/offers.ts:mineAsBuyerPaged',
  'convex/offers.ts:mineAsSellerPaged', 'convex/offers.ts:mineByStatusPaged', 'convex/players.ts:syncCollectibleAvatarUnlocksBatch',
  'convex/players.ts:galleriesPaged', 'convex/players.ts:directoryPaged',
  'convex/players.ts:chargeGalleryUpkeep', 'convex/support.ts:myThreadsPaged',
  'convex/support.ts:backfillThreadUnread', 'convex/tradeOffers.ts:myEligibleVehiclesPaged',
  'convex/tradeOffers.ts:mineAsProposerPaged', 'convex/tradeOffers.ts:mineAsRecipientPaged',
  'convex/vehicles.ts:minePaged', 'convex/vehicles.ts:mineGallerySaleCandidatesPaged',
  // Wanted ads page through the indexed active feed; blocked buyers are
  // removed only within that bounded page. The UI exposes the next cursor.
  'convex/wantedRequests.ts:browse',
]);
for (const absolutePath of listTypeScriptFiles(join(repositoryRoot, 'convex'))) {
  const file = relative(repositoryRoot, absolutePath);
  if (!file.endsWith('.ts') || file.endsWith('.test.ts') || file.includes('/_generated/')) continue;
  const source = readFileSync(absolutePath, 'utf8');
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  for (const statement of sourceFile.statements) {
    // History indexes must see admin, deletion and scheduled writes too.
    if (file !== 'convex/functions.ts' && ts.isImportDeclaration(statement)
      && ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text.endsWith('_generated/server')) {
      const imports = statement.importClause?.namedBindings;
      if (imports && ts.isNamedImports(imports) && imports.elements.some(element => ['mutation', 'internalMutation'].includes((element.propertyName ?? element.name).text))) {
        failures.push(`${file}: mutation kayıtları galeri geçmişi tetikleyicilerini içeren functions modülünden gelmeli`);
      }
    }
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || !declaration.initializer || !ts.isCallExpression(declaration.initializer)) continue;
      const text = declaration.initializer.getText(sourceFile);
      if (!text.includes('.paginate(') || !/\.page\s*\.filter\(/.test(text)) continue;
      const key = `${file}:${declaration.name.text}`;
      if (!intentionalPostPaginationFilters.has(key)) failures.push(`${key}: paginate sonrasında filtreleme açık inceleme olmadan eklenemez`);
    }
  }
}

// Ölçek paketinin sayısal eşikleri tesadüfen küçültülürse testler yeşil kalsa
// bile sertifika geçersiz sayılır.
const requiredScaleScenarios = [
  ['convex/listingSearch.test.ts', /index < 521[\s\S]*searchGlobalPaged[\s\S]*toHaveLength\(521\)/, '501+ ilanlık global arama sayfalama senaryosu yok'],
  ['convex/vehicleOwnership.test.ts', /1_001[\s\S]*activeOwnedCount[\s\S]*1_001/, '1.001 araçlı açılış sahiplik özeti senaryosu yok'],
  ['convex/paginationScale.test.ts', /1_001[\s\S]*pagination_player_1000/, '1.001 oyuncu sayfalama senaryosu yok'],
  ['convex/safeTransition.test.ts', /521 oyuncuyu[\s\S]*kesintiden sonra/, '501+ migration devam senaryosu yok'],
  ['convex/catalog.test.ts', /more than 500 catalog[\s\S]*index < 521/, '501 katalog ve model senaryosu yok'],
  ['convex/watchlist.test.ts', /TOTAL = 1_001/, '1.000+ favori ve fiyat alarmı senaryosu yok'],
  ['convex/weeklyMissionMetrics.test.ts', /offset < 501[\s\S]*processed: 25, completed: false/, '500+ haftalık işlem kesinti/devam senaryosu yok'],
  ['convex/garageContest.test.ts', /10_001[\s\S]*processed: 500, completed: false/, '10.000+ yarışma oyu kesinti/devam senaryosu yok'],
  ['convex/adminPlayerManagement.test.ts', /processed: 521, affected: 521[\s\S]*playerModerationJobs\.process/, 'moderasyon işi tekrar güvenliği senaryosu yok'],
  ['convex/watchlist.test.ts', /Tamamlanmış bir iş yeniden çağrılsa bile bildirim çoğalmamalı/, 'bildirim işi idempotency senaryosu yok'],
];
for (const [file, pattern, reason] of requiredScaleScenarios) {
  const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  if (!pattern.test(source)) failures.push(`${file}: ${reason}`);
}

if (failures.length) {
  console.error('Scale regression check failed:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log('Scale regression check passed.');
