import { cronJobs, makeFunctionReference } from 'convex/server';
import { internal } from './_generated/api';

const crons = cronJobs();
crons.interval('prepare daily car quiz', { hours: 1 }, internal.carQuiz.prepareDailyPacks, {});
crons.interval('clean expired car quiz records', { hours: 1 }, internal.carQuiz.cleanup, {});
// 15:00 UTC = 18:00 Türkiye. Hatırlatmalar yalnızca açıkça izin veren hesaplara gider.
crons.cron('send optional daily activity reminders', '0 15 * * *', makeFunctionReference<'mutation', { cursor?: string; dayKey?: string }, null>('activityReminderNotifications:sendDue'), {});
crons.interval('sync fictional brand markets', { minutes: 5 }, internal.brandMarket.syncBrands, { cursor: undefined });
crons.interval('move fictional brand markets', { minutes: 5 }, internal.brandMarket.tick, { cursor: undefined });
const resumeSafeMigration = makeFunctionReference<'mutation', {}, null>('migrations/safeTransition:run');
const recoverListingReportCleanup = makeFunctionReference<'mutation', {}, number>('lib/listingReportCleanup:recoverStale');

// Süresi biten garaj yarışmalarını saatte bir sonuçlandır.
crons.interval('finalize garage contest', { hours: 1 }, internal.garageContest.finalizeDue, {});
crons.interval('backfill garage contest scores', { hours: 1 }, internal.garageContest.backfillScores, {});
crons.cron('prepare automatic daily duels', '5 19 * * *', internal.dailyDuels.prepareAutomaticEntries, {});
crons.interval('finalize daily vehicle duels', { minutes: 5 }, internal.dailyDuels.finalizeDue, {});
// Türkiye saatiyle 00.05 = 21.05 UTC. Önceki akşam seçilen araçları eşleştir.
crons.cron('match daily vehicle duels', '5 21 * * *', internal.dailyDuels.matchDailyEntries, {});
// Deploy veya geçici kesinti tam zamanlı işi kaçırırsa idempotent kurtarma turu çalışır.
crons.interval('recover daily vehicle duel matching', { minutes: 5 }, internal.dailyDuels.matchDailyEntries, {});

// Eski bildirimleri günde bir temizle (tablo sınırsız büyümesin).
crons.interval('prune old notifications', { hours: 24 }, internal.notifications.pruneOld, {});

// Süresi dolan galeri alım taleplerini saatte bir kapat.
crons.interval('expire buy requests', { hours: 1 }, internal.buyRequests.expireDue, {});
// Eski açık konsinye tekliflerine 24 saatlik bitişi kaldığı yerden uygular.
crons.interval('backfill legacy consignment expiry', { minutes: 5 }, internal.galleryDeals.ensureLegacyExpiryBackfill, {});
crons.interval('expire wanted requests', { minutes: 15 }, makeFunctionReference<'mutation', {}, { processed: number; isDone: boolean }>('wantedRequests:expireDue'), {});

// Süresi dolan aktif takas tekliflerini 15 dakikada bir 'expired'a çek (Paket 12:
// zaman-bağlı durum bayatlığı). Teklif listeleri + sunulan aracın uygunluğu reaktif
// tazelenir; on-demand kontrol (respond) yine ilk temasta kesin sonucu verir.
crons.interval('expire trade offers', { minutes: 15 }, internal.tradeOffers.expireDue, {});

// Tekil zamanlama kaçırılırsa süresi dolan ilan düzenleme isteklerini tamamla.
crons.interval('approve due listing edits', { hours: 1 }, internal.listingEdits.processDue, {});

// Haftalık galeri işletme gideri: deployment anına göre değil, her Pazartesi 00:00 UTC.
crons.weekly('gallery upkeep', { dayOfWeek: 'monday', hourUTC: 0, minuteUTC: 0 }, internal.players.chargeGalleryUpkeep, {});

// Türkiye saatiyle Pazartesi 00.00 = Pazar 21.00 UTC. Önceki haftanın sıralamasını
// kilitleyip bütün puan alan oyunculara kademeli ödül verir.
crons.cron('finalize weekly leaderboard', '0 21 * * 0', internal.weeklyLeaderboard.beginFinalization, {});

// League/group alanları eklenmeden önce oluşmuş açık hafta satırlarını otomatik
// olarak tamamla; böylece yeni aktivite beklemeden sıralamada görünürler.
crons.interval('migrate open weekly leaderboard', { minutes: 5 }, internal.weeklyLeaderboard.migrateOpenWeek, {});

// Haftalık görev sayaçlarının eski transaction kayıtlarından kaldığı yerden
// doldurulmasını başlatır; tamamlandıktan sonra yalnızca ucuz durum kontrolü yapar.
crons.interval('backfill weekly mission metrics', { minutes: 5 }, internal.weeklyMissionMetrics.ensureBackfill, {});

// Bir deploy/restart scheduler zincirini keserse ortak geçiş cursor'ından devam eder.
// Geçiş hiç başlatılmadıysa mutation salt okunur no-op olarak döner.
crons.interval('resume safe scale migration', { minutes: 10 }, resumeSafeMigration, {});

// Süresi dolan ilk üç rozetlerini küçük partiler halinde temizler.
crons.interval('cleanup weekly leaderboard badges', { hours: 1 }, internal.weeklyLeaderboard.cleanupExpiredBadges, {});

// Araçların günlük kullanımı ve rastgele kaza/olay simülasyonu — günde 1 kez.
crons.interval('simulate daily vehicle usage', { hours: 24 }, internal.lib.vehicleLifecycle.simulateDailyUsage, {});

// Hesap silme talebi üzerinden 30 gün geçen hesapları kalıcı olarak sil.
crons.interval('process soft deletions', { hours: 24 }, internal.players.processSoftDeletions, {});
crons.interval('recover account deletion jobs', { minutes: 10 }, internal.players.recoverStaleAccountDeletionJobs, {});

// Ban/ban kaldırma sırasındaki ilan taraması deployment veya geçici bir
// hata nedeniyle kesilirse kalıcı cursor kaydından devam eder.
crons.interval('recover player moderation jobs', { minutes: 5 }, internal.lib.playerModerationJobs.recoverStale, {});

// Tamamlanmamış eski SSV niyetlerini indeksli, küçük partilerle temizle.
crons.interval('cleanup expired ad reward intents', { hours: 6 }, internal.ads.cleanupExpiredIntents, {});

// Süresi dolan upload intentlerini ve ilana bağlanmamış doğrulanmış medyaları
// küçük, devam ettirilebilir partilerle temizle.
crons.interval('cleanup expired upload intents', { hours: 1 }, internal.uploadSecurity.cleanupExpired, {});

// Kapanan/satılan sistem ilanlarının hedef slotlarını küçük, idempotent batchlerle doldur.
crons.interval('replenish system market slots', { minutes: 15 }, internal.systemReplenishment.trigger, { reason: 'cron' });
crons.interval('publish due brokerage sale stock', { minutes: 15 },
  makeFunctionReference<'mutation', {}, number>('brokerageSaleStock:publishDue'), {});
crons.interval('evaluate stale player listings for system buyer', { minutes: 15 }, internal.systemBuyer.tick, {});
// Yeniden satış ayrı aşamadır; satın alma botu kendi başına ilan açmaz.
crons.interval('expire system buyer offers', { minutes: 15 }, internal.systemBuyer.expireOffers, {});

// Kimlik doğrulama deneme sayaçları ve hız sınırı kayıtları günlük temizlenir;
// aksi hâlde her kullanıcı adı/aksiyon için satır birikerek sınırsız büyürler.
crons.interval('cleanup auth attempt counters', { hours: 12 }, internal.authGuard.cleanupExpired, {});

// Yeni oturumlar tam bitiş anında scheduler ile pasifleştirilir. Dakikalık
// temizlik, deploy öncesinden kalan (scheduler kaydı olmayan) oturumları da
// kısa sürede kapatıp silen geriye dönük güvenlik ağıdır.
crons.interval('cleanup admin portal sessions', { minutes: 1 }, internal.adminPortalSessions.cleanupExpired, {});
crons.interval('cleanup admin access state', { minutes: 1 }, internal.adminAccess.cleanupExpiredAccessState, {});

// Uygulama içi hata kayıtlarını 30 günlük saklama süresi sonunda küçük partilerle temizle.
crons.interval('cleanup operational incidents', { hours: 6 }, internal.operationalEvents.cleanupExpired, {});
crons.interval('cleanup player activity markers', { hours: 6 }, internal.playerActivity.cleanupExpired, {});

// Hata alan veya scheduler zinciri kesilen bildirim fan-out işlerini yeniden
// başlatır; kalıcı hatalar sınırlı denemeden sonra failed durumuna geçer.
crons.interval('recover notification fanout jobs', { minutes: 5 }, internal.lib.notificationFanout.recoverStale, {});

// Yönetici ilan kaldırma sırasında kuyruğa alınan rapor temizliği deploy veya
// geçici hata yüzünden kesilirse kalıcı cursor'dan devam eder.
crons.interval('recover listing report cleanup jobs', { minutes: 5 }, recoverListingReportCleanup, {});

// Google RTDN yerine güvenli, sınırlı ve sayfalanabilir voided-purchase uzlaştırması.
crons.interval('reconcile google play voided purchases', { hours: 6 }, internal.storeVerification.reconcileGoogleVoidedPurchases, {});

crons.interval('acil-ilan-uretimi', { minutes: 1 }, internal.emergencyListings.tick, {});
crons.interval('acik-artirma-durum-ve-otomatik-uretim', { minutes: 1 }, internal.auctions.tick, {});
crons.interval('acik-artirma-duyuru-kurtarma', { minutes: 5 }, internal.auctions.recoverBroadcast, {});

crons.interval('recover google play finalizations', { minutes: 1 }, internal.store.recoverFinalizations, {});

export default crons;
