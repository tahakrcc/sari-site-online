import { cronJobs } from 'convex/server';
import { internal } from './_generated/api';

const crons = cronJobs();

// Süresi biten garaj yarışmalarını saatte bir sonuçlandır.
crons.interval('finalize garage contest', { hours: 1 }, internal.garageContest.finalizeDue, {});

// Eski bildirimleri günde bir temizle (tablo sınırsız büyümesin).
crons.interval('prune old notifications', { hours: 24 }, internal.notifications.pruneOld, {});

// Süresi dolan galeri alım taleplerini saatte bir kapat.
crons.interval('expire buy requests', { hours: 1 }, internal.buyRequests.expireDue, {});

// Haftalık galeri işletme gideri: deployment anına göre değil, her Pazartesi 00:00 UTC.
crons.weekly('gallery upkeep', { dayOfWeek: 'monday', hourUTC: 0, minuteUTC: 0 }, internal.players.chargeGalleryUpkeep, {});

// Türkiye saatiyle Pazartesi 00.00 = Pazar 21.00 UTC. Önceki haftanın sıralamasını
// kilitleyip bütün puan alan oyunculara kademeli ödül verir.
crons.cron('finalize weekly leaderboard', '0 21 * * 0', internal.weeklyLeaderboard.beginFinalization, {});

// Süresi dolan ilk üç rozetlerini küçük partiler halinde temizler.
crons.interval('cleanup weekly leaderboard badges', { hours: 1 }, internal.weeklyLeaderboard.cleanupExpiredBadges, {});

// Araçların günlük kullanımı ve rastgele kaza/olay simülasyonu — günde 1 kez.
crons.interval('simulate daily vehicle usage', { hours: 24 }, internal.lib.vehicleLifecycle.simulateDailyUsage, {});

// Hesap silme talebi üzerinden 30 gün geçen hesapları kalıcı olarak sil.
crons.interval('process soft deletions', { hours: 24 }, internal.players.processSoftDeletions, {});

// Tamamlanmamış eski SSV niyetlerini indeksli, küçük partilerle temizle.
crons.interval('cleanup expired ad reward intents', { hours: 6 }, internal.ads.cleanupExpiredIntents, {});

// Süresi dolan upload intentlerini ve ilana bağlanmamış doğrulanmış medyaları
// küçük, devam ettirilebilir partilerle temizle.
crons.interval('cleanup expired upload intents', { hours: 1 }, internal.uploadSecurity.cleanupExpired, {});

// Kapanan/satılan sistem ilanlarının hedef slotlarını küçük, idempotent batchlerle doldur.
crons.interval('replenish system market slots', { minutes: 15 }, internal.systemReplenishment.trigger, { reason: 'cron' });

// Kimlik doğrulama deneme sayaçları ve hız sınırı kayıtları günlük temizlenir;
// aksi hâlde her kullanıcı adı/aksiyon için satır birikerek sınırsız büyürler.
crons.interval('cleanup auth attempt counters', { hours: 12 }, internal.authGuard.cleanupExpired, {});

// Uygulama içi hata kayıtlarını 30 günlük saklama süresi sonunda küçük partilerle temizle.
crons.interval('cleanup operational incidents', { hours: 6 }, internal.operationalEvents.cleanupExpired, {});

// Google RTDN yerine güvenli, sınırlı ve sayfalanabilir voided-purchase uzlaştırması.
crons.interval('reconcile google play voided purchases', { hours: 6 }, internal.storeVerification.reconcileGoogleVoidedPurchases, {});

export default crons;
