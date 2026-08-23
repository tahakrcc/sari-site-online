import { existsSync, readFileSync } from 'node:fs';

const checks = [
  ['convex/lib/vehicleLifecycle.ts', /\.collect\(\)/, 'günlük araç cronunda sınırsız collect'],
  ['convex/lib/galleryFollowers.ts', /take\(500\)|NOTIFICATION_LIMIT/, 'takipçi fan-out sabit kullanıcı sınırı'],
  ['convex/players.ts', /chargeGalleryUpkeep[\s\S]{0,700}take\(500\)/, 'galeri giderinde ilk 500 kullanıcı sınırı'],
  ['convex/buyRequests.ts', /expireDue[\s\S]{0,500}\.collect\(\)/, 'alım talebi cronunda sınırsız collect'],
  ['convex/adminPanel.ts', /broadcast[\s\S]{0,900}take\(500\)/, 'duyuruda ilk 500 kullanıcı sınırı'],
  ['convex/listings.ts', /activeCount[\s\S]{0,400}\.collect\(\)/, 'aktif ilan sayacında sınırsız collect'],
  ['convex/galleryDashboard.ts', /\.collect\(\)/, 'galeri kontrol merkezinde sınırsız collect'],
  ['convex/garageContest.ts', /(?:current|finalizeDue)[\s\S]{0,1800}\.collect\(\)/, 'garaj yarışmasında sınırsız collect'],
  ['convex/support.ts', /markRead[\s\S]{0,900}\.collect\(\)/, 'destek okundu işleminde sınırsız collect'],
  ['convex/players.ts', /export const directory = query/, 'oyuncu rehberinin sayfasız eski sorgusu'],
  ['app/gallery/[id].tsx', /useAllVehicles/, 'galeri vitrininde tüm araç envanterini çekme'],
  ['convex/transactions.ts', /export const mine = query/, 'işlem geçmişinin sayfasız eski sorgusu'],
  ['convex/watchlist.ts', /export const my(?:Favorites|Alerts) = query/, 'takip listesinin sayfasız eski sorgusu'],
  ['convex/galleryDeals.ts', /export const (?:incoming|mine) = query/, 'galeri anlaşmalarının sayfasız eski sorgusu'],
  ['convex/vehicles.ts', /export const myVehicleEvents = query/, 'araç olaylarının sayfasız eski sorgusu'],
  ['convex/vehicles.ts', /export const (?:list|mine) = query/, 'tüm araç envanterini döndüren eski sorgu'],
  ['convex/lib/vehicleAvailability.ts', /\.collect\(\)/, 'araç uygunluk invariant kontrolünde sınırsız collect'],
  ['convex/lib/trade.ts', /assertGalleryInventorySpace[\s\S]{0,500}\.collect\(\)/, 'galeri kapasite kontrolünde tüm garajı okuma'],
  ['convex/listings.ts', /export const marketAggregations = query/, 'piyasa özetleri sayfasız eski sorgu'],
  ['convex/systemReplenishment.ts', /\.collect\(\)/, 'sistem ikmal işinde sınırsız collect'],
  ['convex/lib/listingLifecycle.ts', /\.collect\(\)/, 'ilan kapanışında teklifleri sınırsız toplama'],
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
  ['convex/lib/galleryDenorm.ts', /export async function syncListingGalleryFields/, 'galeri denormalizasyon senkronizasyonu yok'],
  ['convex/lib/playerXp.ts', /syncListingGalleryFieldsOnLevelChange/, 'seviye değişiminde galeri tier senkronizasyonu yok'],
  ['convex/announcements.ts', /export const notifyBatch = internalMutation/, 'duyuru yayını partili değil'],
  // Kimlik yüzeyleri oturum gerektirmediği için tek koruma hız sınırıdır.
  ['convex/auth.ts', /internal\.authGuard\.beginAttempt/, 'giriş akışında kaba kuvvet koruması yok'],
  ['convex/auth.ts', /internal\.authGuard\.recordFailure/, 'başarısız giriş sayılmıyor'],
  ['convex/authAvailability.ts', /internal\.authGuard\.beginAttempt/, 'kullanıcı adı sorgusu sınırsız (enumeration)'],
  ['convex/accountRecovery.ts', /internal\.authGuard\.beginAttempt/, 'hesap kurtarma denemeleri sınırsız'],
  ['convex/accountRecovery.ts', /invalidateSessions/, 'kurtarma sonrası oturumlar kapatılmıyor'],
  ['convex/accountRecovery.ts', /RECOVERY_WINDOWS/, 'kurtarma kodu denemeleri katmanlı tavana bağlı değil'],
  ['convex/accountRecovery.ts', /notifyFailedAttempts/, 'başarısız kurtarma denemesi hesap sahibine bildirilmiyor'],
  ['convex/crons.ts', /internal\.authGuard\.cleanupExpired/, 'kimlik sayaç tabloları temizlenmiyor'],
];

const failures = [];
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

if (failures.length) {
  console.error('Scale regression check failed:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log('Scale regression check passed.');
