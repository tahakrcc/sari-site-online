# Production Öncesi Teknik, Güvenlik ve Ölçeklenebilirlik Audit'i

**Tarih:** 22 Ağustos 2026  
**Kapsam:** Expo mobil/web istemcisi, ayrı web admin paneli, Convex backend, veri modeli, auth/authz, storage, bildirim, cron, ödeme/reklam doğrulama, test ve release yapılandırması.  
**Sonuç:** **NO-GO — mevcut commit production'a çıkarılmamalı.**

Bu rapor salt statik tarama değildir. Route/API envanteri çıkarıldı; kritik çağrı zincirlerinde istemciden Convex fonksiyonuna, kimlik/yetki kontrolüne ve veri yazımına kadar akış izlendi. Typecheck, unit/integration testleri, admin build, Expo Doctor, Expo dependency kontrolü, release gate ve npm güvenlik taraması çalıştırıldı. Kaynak kod değiştirilmedi.

## Yönetici özeti

En yüksek risk, deploy edildiğinde herkesin çağırabildiği bakım fonksiyonlarıdır. `wipe_all:run` ve `delete_listings:run` login olmadan ilan, araç ve piyasa özetlerini siler. `rename_catalog:run` ve `revert_catalog:run` login olmadan kataloğun tamamını değiştirir. `admin:generateBulkAction` login/admin kontrolü olmadan tek çağrıda yaklaşık 1.350 sistem aracı/ilanı üretmeye çalışır. Bunlar Broken Function Level Authorization ve doğrudan veri kaybı/maliyet saldırısıdır.

İkinci kritik küme admin bootstrap ve operasyon güvenliğidir. Yeni profilin admin rolü, kullanıcının kendi seçebildiği username'in `ADMIN_USERNAMES` environment listesinde bulunmasına göre atanıyor. Production'da listelenen bir admin kullanıcı adı henüz kayıtlı değilse onu önce alan kişi admin olabilir. Admin için MFA, ayrı session policy veya ayrı güven sınırı yoktur. Web admin build'i de şu anda TypeScript hatasıyla başarısızdır.

Ölçek tarafında ilk darboğazlar galeri dashboard fan-out sorgusu, 500 kayıt tarayıp gerçek toplam gibi sunan admin dashboard'ları, ilan başına oy/favori toplama, sınırsız `gameIds` kabul eden `activeByVehicleIds`, hot counter dokümanları ve büyüyen embedded ownership history dizileridir. Convex'in transaction/OCC modeli satın alma akışında double-spend'e karşı iyi bir temel sağlıyor; fakat hot document contention ve sorgu limitleri yoğun trafikte erişilebilirlik sorunu yaratacaktır.

## 1. Mimari harita

| Katman | Tespit |
|---|---|
| Ana istemci | Expo SDK 57.0.15, React Native 0.86.2, React 19.2.3, Expo Router; iOS/Android ve web hedefi |
| Admin istemcisi | `admin/` altında Vite + React + React Router; `/admin` basename |
| Backend | Convex 1.44.0; public query/mutation/action, internal fonksiyonlar, HTTP router, scheduler/crons |
| Veri katmanı | Convex doküman DB; şema validator'ları ve Convex index'leri; klasik ORM/SQL/connection pool yok |
| Authentication | `@convex-dev/auth` Password provider; kullanıcı adı auth user `email` alanında; native tokenlar Expo SecureStore'da, web varsayılan localStorage'da |
| Authorization | `players.role` (`player`/`admin`), çoğu kritik backend fonksiyonunda `requireAdmin`/rol kontrolü; aşağıda kritik istisnalar var |
| Realtime/cache | Convex reactive queries ve platform query cache; Redis/harici cache yok |
| Storage | Convex Storage; ilan görselleri upload intent + registration akışı; admin GLB/model işleme |
| Bildirim | In-app notifications ve Expo Push API; e-posta servisi yok |
| Ödeme/reklam | Apple/Google store verification, AdMob SSV HTTP endpoint'i |
| Background işler | Convex scheduler ve crons; harici queue/worker yok |
| Monitoring | Console tabanlı hata kaydı; opsiyonel global reporter hook; merkezi kurulu hata/metric/alert sistemi yok |
| Deployment | EAS yapılandırması mevcut; EAS project ID ve production reklam/IAP doğrulama değişkenleri eksik; admin hosting/header config'i bulunamadı |

### İstemci route/screen envanteri

Expo Router altında tespit edilen 63 ekran/route:

`/(tabs)`, `/activity`, `/admin`, `/admin/announcements`, `/admin/audit`, `/admin/broadcast`, `/admin/generate`, `/admin/listings`, `/admin/model-photos`, `/admin/moderation`, `/admin/player/[id]`, `/admin/players`, `/admin/seed`, `/admin/vehicles/new`, `/blocked`, `/buy-request/new`, `/buy-requests`, `/collections`, `/conversation/[id]`, `/create`, `/galleries`, `/gallery/[id]`, `/gallery/dashboard`, `/gallery/deals`, `/gallery/manage`, `/gallery/sell`, `/garage-contest`, `/inspection/[id]`, `/inventory`, `/leaderboard`, `/legal`, `/listing/[id]`, `/listings`, `/messages`, `/missions`, `/my-listings`, `/my-reports`, `/notifications`, `/offer/[id]`, `/player-connections/[id]`, `/player/[id]`, `/players`, `/price-alert/[id]`, `/profile`, `/profile/appearance`, `/profile/edit`, `/profile/events`, `/profile/level`, `/profile/showcase`, `/promote-listing`, `/purchase/[id]`, `/review/[id]`, `/reviews`, `/rewards`, `/search`, `/settings`, `/store`, `/support/[id]`, `/vehicle/[id]`, `/vehicle/repair/[id]`, `/vehicle/scrap/[id]`, `/vehicle/search`, `/watchlist`.

Ayrı web admin paneli route'ları: `/`, `/models/new`, `/listings/new`, `/listings/generate`, `/players`, `/moderation`, `/announcements`, `/broadcast`, `/audit` (`/admin` basename altında).

Ayrı bir admin mobil uygulaması yoktur. Ana Expo istemcisinin içindeki `/admin/*` ekranları admin mobil client rolünü görür. Bunların görünürlüğü istemcide kısıtlanır; güvenlik için esas kontrol backend'dedir.

### Public backend API envanteri

Statik envanter 190 public query/mutation/action/httpAction ve 40 internal fonksiyon buldu. Public modül ve fonksiyonlar:

- `activity`: `recent`
- `admin`: `systemListingsMissingPhotos`, `generateSystemPhotoUploadUrl`, `setSystemListingPhotos`, `createSystemVehicle`, `forceRemoveListing`, `purgeSystemListings`, `generateBulkAction`, `generateRandom`
- `adminPanel`: `overview`, `players`, `playerDetail`, `auditLog`, `grantCash`, `grantXp`, `setLevel`, `grantVehicle`, `grantableVehicles`, `setRole`, `broadcast`, `adminListings`, `removeListing`, `systemBuyListing`, `banPlayer`, `getSystemStats`
- `ads`/HTTP: `status`, `createRewardIntent`, `intentStatus`, `cancelRewardIntent`, `usePackageRight`; `GET /admob/reward`
- `announcements`: `active`, `listAll`, `create`, `setActive`, `vote`
- Kullanıcı adı uygunluk endpoint'i 2026-09-19'da enumeration yüzeyi oluşturduğu için kaldırıldı; uygunluk yalnız insan doğrulamalı kayıt denemesinde kontrol edilir.
- `buyRequests`: `create`, `close`, `browse`, `minePaged`
- `catalog`: `list`, `addPhoto`, `removePhoto`, `setPhotos`, `listForPhotos`, `addModel`, `removeModel`, `importDefaults`
- `dailyReward`: `status`, `claim`
- `galleryDashboard`: `overview`, `recordListingView`, `bulkManageListings`, `publishAnnouncement`
- `galleryDeals`: `incomingPaged`, `minePaged`, `requestToGallery`, `inviteVehicle`, `respond`
- `garageContest`: `previousWinner`, `current`, `entriesPaged`, `join`, `vote`
- `inspections`: `sharedForListing`, `myReportsPaged`, `runInspection`
- `listings`: `feePreview`, `listActive`, `searchGlobal`, `listActivePaged`, `listBySellerPaged`, `sellerBrands`, `activeCount`, `get`, `getAny`, `mine`, `generateUploadUrl`, `registerMediaUpload`, `create`, `setInspectionShared`, `updatePrice`, `remove`, `activeByVehicleIds`, `marketAggregations`
- `messaging`: `myThreads`, `deleteThread`, `getThread`, `ensureThread`, `sendPreset`, `markRead`
- `notifications`: `mine`, `markAllRead`, `markRead`, `removeAll`, `remove`
- `offers`: `mine`, `forListing`, `submit`, `respond`
- `players`: `me`, `deleteAccount`, `restoreAccount`, `syncAchievements`, `ensureProfile`, `updatePreferences`, `changePassword`, `completeTutorialStep`, `resetTutorial`, `updateProfile`, `selectAvatar`, `toggleShowcase`, `showcaseCapacity`, `toggleFollow`, `toggleBlock`, `selectFrame`, `selectBadge`, `createGallery`, `galleriesPaged`, `updateGallery`, `migrateLegacyGalleryFlag`, `purchaseGalleryCustomization`, `toggleGalleryCustomization`, `directoryPaged`, `connections`, `connectionsPaged`, `myBlockedPlayersPaged`, `publicProfile`, `registerPushToken`
- `purchases`: `purchaseListing`
- `reports`: `submit`, `didReport`, `submitContent`, `didReportContent`, `openReports`, `markListingReviewed`, `markContentReviewed`, `myListingReportsPaged`, `myContentReportsPaged`
- `reviews`: `forPlayerPaged`, `myGivenTransactionIds`, `submitReview`
- `store`: `purchaseContext`, `history`; `storeVerification.verifyAndGrantPurchase`
- `support`: `getAllThreads`, `getMyThreads`, `getThread`, `ensureThread`, `sendMessage`, `markRead`
- `transactions`: `mineAsBuyerPaged`, `mineAsSellerPaged`, `getMine`, `mineForListing`
- `vehicleModelProcessing`: `optimizeAndRegister`
- `vehicleModels`: `adminGenerateUploadUrl`, `getAll`, `getUrl`
- `vehicles`: `collectibles`, `get`, `byGameIds`, `byGameIdsBatch`, `eventsPaged`, `hideVehicleEvent`, `myVehicleIds`, `minePaged`, `mySpecialVehicles`, `myDeclarationDefaults`, `repairVehicle`, `requestScrapOffer`, `scrapVehicle`, `myVehicleEventsPaged`, `myGarageConditionsForVehicles`, `getVehicleScrapInfo`, `resolveSearchId`
- `watchlist`: `myFavoritesPaged`, `myAlertsPaged`, `toggleFavorite`, `setPriceAlert`
- `weeklyLeaderboard`: `leaderboard`; `weeklyMissions`: `status`, `claim`
- Bakım/seed: `delete_listings.run`, `rename_catalog.run`, `revert_catalog.run`, `tempDump.dump`, `wipe_all.run`, `seed.importMarket`

## 2. Doğrulanmış bulgular

### [CRITICAL] Kimlik doğrulamasız public mutation'lar production verisini silebiliyor

**Konum:** `convex/wipe_all.ts:2-17` (`wipe_all:run`), `convex/delete_listings.ts:3-21` (`delete_listings:run`).

**Problem:** Fonksiyonlar `mutation` olarak export edilmiş, dolayısıyla public Convex API'dir. Auth veya admin kontrolü olmadan ilk 500/100 ilanı, aracı ve market aggregation kaydını siler.

**Nasıl tetiklenir:** Saldırgan deploy adını/API adresini bularak Convex client veya doğrudan function invocation ile bu fonksiyonları tekrar tekrar çağırır. UI'da link olmaması koruma değildir.

**Gerçek risk:** Tekrarlı çağrı bütün market verisini silebilir; ilişkili kayıtlar orphan kalabilir ve veri bütünlüğü bozulur. İşlem admin audit loguna da yazılmıyor.

**Binlerce kullanıcı altında etkisi:** Aktif işlemlerle eşzamanlı silmeler kullanıcı hataları, retry fırtınası ve tutarsız görünüm yaratır.

**Önerilen çözüm:** Bu dosyaları production deployment setinden çıkarın. Gerekliyse yalnız `internalMutation` yapın, ayrı bakım script'inden deploy-key/operasyon onayıyla çağırın; dry-run, bounded batch, yedek ve immutable audit kaydı ekleyin.

**Örnek düzeltme:** `export const run = internalMutation({...})`; public wrapper eklemeyin.

### [CRITICAL] Kimlik doğrulamasız katalog mutation'ları bütün kataloğu değiştirebiliyor

**Konum:** `convex/rename_catalog.ts:55-67`, `convex/revert_catalog.ts:55-67`.

**Problem:** Her iki public mutation auth olmadan `vehicleCatalog` tablosunu `collect()` edip topluca patch ediyor.

**Nasıl tetiklenir:** Herhangi bir kişi fonksiyon adını çağırır.

**Gerçek risk:** Katalog isimleri sürekli ileri/geri çevrilebilir; ilan/model ilişkileri ve arama sonuçları bozulabilir.

**Binlerce kullanıcı altında etkisi:** Tam tablo okuma/yazma işlem limitlerine çarpar; reaktif sorguları ve istemcileri topluca invalid eder.

**Önerilen çözüm:** Production kodundan çıkarın veya yalnız internal, idempotent ve migration-checkpoint'li hale getirin.

### [CRITICAL] Public action yaklaşık 1.350 sistem ilanı üretebiliyor

**Konum:** `convex/admin.ts:426-456`, `admin:generateBulkAction`.

**Problem:** Public action admin/auth kontrolü yapmadan 27 kez internal `generateChunk` çağırıyor; her chunk 50 kayıt üretmeye çalışıyor. Dosyadaki `MAX_GENERATE = 200` bu action'da uygulanmıyor.

**Nasıl tetiklenir:** Login olmayan saldırgan action'ı paralel/tekrarlı çağırır.

**Gerçek risk:** Veri/katalog kirliliği, ekonomi bozulması, DB write ve action maliyeti, işlem limiti ve kullanıcı hizmet kesintisi.

**Binlerce kullanıcı altında etkisi:** Eşzamanlı saldırı büyük write burst ve reaktif invalidation üretir.

**Önerilen çözüm:** Public action'ın başında backend kimliğini ve admin rolünü internal query ile doğrulayın; tercihen operasyonu yalnız internal yapın. Idempotency key, global concurrency lock, gerçek maksimum ve admin audit log ekleyin.

### [CRITICAL] Username tabanlı admin bootstrap hesap ele geçirme yarışı yaratıyor

**Konum:** `convex/players.ts:442-449`, `players.ensureProfile`; `ADMIN_USERNAMES` environment değişkeni.

**Problem:** Yeni kayıt olan kullanıcının rolü, kendi seçebildiği username `ADMIN_USERNAMES` listesinde ise `admin` atanıyor. Kimlik, önceden provision edilmiş auth user ID veya doğrulanmış kurumsal hesapla bağlanmıyor.

**Nasıl tetiklenir:** Production'da admin listesine eklenen isim henüz alınmamışsa saldırgan o username ile önce register olur ve profil oluşturur.

**Gerçek risk:** Tam admin yetkisi, kullanıcı/ekonomi/moderasyon verileri ve kritik mutations üzerinde kontrol.

**Önerilen çözüm:** Admin hesaplarını self-registration dışında, internal provisioning ile immutable auth user ID'ye bağlayın. Username hiçbir zaman rol kaynağı olmasın. Adminlerde MFA/passkey, kısa oturum, yeniden doğrulama ve acil revoke mekanizması kullanın.

### [HIGH] Hesap silme talebindeki kullanıcı sadece UI tarafından durduruluyor

**Konum:** `convex/lib/players.ts:15-25`, özellikle `deletionRequestedAt` kontrolünün kaldırıldığı satırlar 19-21.

**Problem:** `requirePlayer` silme sürecindeki hesabı kabul ediyor; yalnız AuthGate'in kullanıcıyı RestoreAccount ekranına hapsetmesine güveniliyor.

**Nasıl tetiklenir:** Kullanıcı silme talebinden sonra UI'yı bypass ederek doğrudan Convex mutation'larını çağırır.

**Gerçek risk:** Silme job'ı çalışırken yeni mesaj, teklif, ilan veya ilişkili veri üretilebilir; privacy/deletion garantisi ve referential cleanup bozulur.

**Önerilen çözüm:** Mutating endpoint'ler için backend'de `requireActivePlayer`; yalnız restore/logout ve gerekli salt-okuma fonksiyonlarına izin verin. Deletion sürecini durum makinesi ve idempotent cleanup ile yönetin.

### [HIGH] Sınırsız ID dizisi sorgu/maliyet amplifikasyonuna açık

**Konum:** `convex/listings.ts:689-714`, `listings.activeByVehicleIds`.

**Problem:** `gameIds` dizisine üst sınır yok. Her benzersiz ID için ayrı listing sorgusu ve sonuçlar için ek seller/gallery okumaları yapılıyor. Mevcut `by_vehicle_status` yerine `by_vehicle` + filter kullanılıyor.

**Nasıl tetiklenir:** Login gerektirmeyen query'ye binlerce string gönderilir.

**Gerçek risk:** Tek request binlerce DB operasyonuna ve büyük response'a dönüşür; botlar maliyet/limit saldırısı yapabilir.

**Binlerce kullanıcı altında etkisi:** Query read limitleri, yüksek p95/p99 latency ve Convex maliyet artışı ilk görülecek sorunlardandır.

**Önerilen çözüm:** Backend'de küçük sabit limit (örn. 50), string uzunluğu kontrolü ve request başına rate limit uygulayın; `by_vehicle_status` composite index'ini kullanın veya sayfalı/batched API tasarlayın.

### [HIGH] Bilinen yüksek riskli `sharp` sürümü gerçek dosya işleme yolunda kullanılıyor

**Konum:** root `package.json`/lock; resolved `sharp@0.34.5`, `@gltf-transform/functions -> ndarray-pixels -> sharp`; `convex/vehicleModelProcessing.ts` admin GLB/texture işleme.

**Problem:** `npm audit` üç HIGH advisory zinciri raporladı. `sharp <0.35.0`, libvips kaynaklı birden çok memory-safety/integer-overflow açığından etkileniyor. Proje paketi override ile 0.34.5'e sabitliyor ve upload edilen model texture'larını işliyor.

**Nasıl tetiklenir:** Kötü hazırlanmış desteklenen görüntü içeriği model işleme yoluna ulaştırılır. Mevcut akış admin gerektirir; bu nedenle unauth RCE olarak sınıflandırılmadı, fakat compromised admin/insider ve tedarik zinciri riski gerçektir.

**Gerçek risk:** İşleme action'ında crash, bütünlük/erişilebilirlik etkisi ve olası bellek güvenliği sonuçları.

**Önerilen çözüm:** Uyum testleriyle `sharp >=0.35.0` (tercihen güncel patched sürüm) ve bağlı paketleri yükseltin; override'ı kaldırın. İşlemeyi izole worker/sandbox'ta, CPU/memory/time limitleriyle çalıştırın.

### [HIGH] Admin web build'i ve iki kritik backend testi başarısız

**Konum:** `admin/src/pages/AddVehicle.tsx:78`; `convex/admin.test.ts:108`; `convex/lib/businessRules.test.ts:318`.

**Problem:** Admin build TS2353 ile `category` alanının generated draft tipinde olmadığını bildiriyor. Testlerde admin araç transferinde beklenen `ownerType=player` yerine `system`, hesap silmede ise oyuncunun silinmemesi gözlendi.

**Nasıl tetiklenir:** `cd admin && npm run build`; root `npm run test:once`.

**Gerçek risk:** Deploy edilemeyen admin paneli ve doğrulanmış business-rule regresyonları. Özellikle hesap silme testi privacy/data-retention akışını etkiliyor.

**Önerilen çözüm:** Release'i bloklayın; tip sözleşmesini ve transfer/deletion davranışının ürün kararını netleştirip kod/testi aynı doğru sözleşmeye getirin. Bu testler yeşil olmadan deploy etmeyin.

### [HIGH] Production release gate altı bağımsız blokta başarısız

**Konum:** `app.json`, `lib/legal.ts`, EAS/release environment; `npm run check:release`.

**Problem:** Yasal metinde yayın öncesi placeholder, eksik `extra.eas.projectId`, eksik Android/iOS rewarded AdMob unit ID'leri, Google sample AdMob app ID'leri ve doğrulanmamış IAP/SSV release flag'i var.

**Gerçek risk:** Yanlış reklam hesabı/ödül akışı, store submission ve observability bağlantısı sorunları, eksik yasal metin.

**Önerilen çözüm:** Release gate'in tüm maddelerini gerçek production değerleri ve uçtan uca sandbox/store doğrulamasıyla kapatın; gate'i CI'da zorunlu yapın.

### [MEDIUM] Rate limit kapsamı sistematik olarak yetersiz

**Konum:** `convex/lib/rateLimit.ts`; login için `@convex-dev/auth` built-in rate limit; birçok public mutation/query.

**Problem:** Custom sabit pencere limiti yalnız bazı işlemlerde çağrılıyor. Upload URL/registration, listing create/update, follow/block, push token, admin işlemleri, search ve pahalı query'lerin bir bölümü limitsiz. Login'de provider varsayılan olarak mevcut hesap başına yaklaşık 10 başarısız deneme/saat sınırı sağlıyor; fakat IP/device/global abuse ve admin credential stuffing için yeterli katman yok.

**Gerçek risk:** Botlar storage intent, DB read/write, notification ve üçüncü taraf maliyetlerini büyütebilir.

**Önerilen çözüm:** Merkezi rate-limiter component; actor + IP/device + endpoint anahtarları; burst/sustained limit; admin için daha katı policy ve MFA; limit olaylarını metric/alert'e bağlama.

### [MEDIUM] API dönüş validator'ları büyük ölçüde eksik

**Konum:** Convex public fonksiyonlarının 154/190'ında `returns` validator'ı tespit edilmedi.

**Problem:** Arg validator'ları yaygın olsa da dönüş sözleşmesi backend tarafından zorlanmıyor. Bazı legacy callback declaration'larında args/returns sözleşmesi de yok.

**Gerçek risk:** Internal alanların yanlışlıkla client'a eklenmesi, client/server sözleşme drift'i ve runtime sürprizleri daha kolaylaşır.

**Önerilen çözüm:** Tüm public/internal Convex fonksiyonlarına explicit `args` ve `returns`; client DTO'larını whitelist ile kurun. CI'da validator policy kontrolü ekleyin.

### [MEDIUM] Galeri dashboard query fan-out/N+1 ve büyük response üretiyor

**Konum:** `convex/galleryDashboard.ts:32-193`.

**Problem:** Tek `overview` çağrısı 7 ana listeyi (120/200/250/100/250/200/200), 40 satış için 80 lookup'ı, 120 ilana kadar stats+500 favorite lookup'ını ve 250 araç üzerinde her buy request için tekrar filtreleme yapıyor.

**Nasıl tetiklenir:** Galeri dashboard açılır veya reaktif bağımlılıklardan biri değişir.

**Binlerce kullanıcı altında etkisi:** Read amplification, büyük serialization payload'ı, yavaş reaktif yeniden hesaplama ve limit hataları.

**Önerilen çözüm:** Dashboard'u bağımsız paginated bölümlere ayırın; günlük/haftalık metrikleri materialized aggregate olarak background güncelleyin; listing engagement ve request matching için normalize/indexli özetler kullanın.

### [MEDIUM] Admin dashboard ve arama ilk 500 kaydı gerçek toplam gibi işliyor

**Konum:** `convex/adminPanel.ts:33-95` (`SCAN_LIMIT=500`), benzer admin listeleri.

**Problem:** Players/listings/vehicles/transactions tablolarının yalnız ilk 500'ü alınarak total, money supply, en zenginler ve 24 saat metrikleri hesaplanıyor; arama da yalnız bu kesitte in-memory yapılıyor.

**Gerçek risk:** 500 kayıt sonrası admin verisi yanlış ve eksik olur. Her refresh yine yüzlerce doküman okur.

**Önerilen çözüm:** Cursor pagination + search index; `systemStats`/materialized counters; zaman ve status composite index'leri. UI'da approximate/limited ölçümü gerçek toplam gibi göstermeyin.

### [MEDIUM] Duyuru broadcast yalnız ilk 500 kullanıcıya gider ve request içinde fan-out yapar

**Konum:** `convex/announcements.ts:76-134`.

**Problem:** `players.take(500)` sonrası aynı mutation içinde her oyuncuya notification insert edilir. 501. kullanıcı ve sonrası duyuruyu alamaz.

**Binlerce kullanıcı altında etkisi:** Eksik teslimat ve mutation write limiti/latency; reaktif notification sorgularının aynı anda invalidasyonu.

**Önerilen çözüm:** Announcement kaydını transaction'da oluşturup cursor-batched internal job schedule edin; idempotent delivery key ve retry/dead-letter görünürlüğü ekleyin. Alternatif olarak global announcement'ı kullanıcı başına kopyalamadan okunma durumunu ayrı tutun.

### [MEDIUM] Hot counter dokümanları yoğun trafikte OCC contention yaratır

**Konum:** `convex/galleryDashboard.ts:197-207` (`listingStats`); `convex/players.ts:692-717` (`followerCount`).

**Problem:** Her görüntüleme aynı listingStats dokümanını read-modify-write eder ve 500 viewer ID'lik array'i yeniden yazar. Her follow popüler hedefin tek player dokümanındaki sayacı günceller.

**Gerçek risk:** Convex OCC lost update'i engeller, fakat popüler ilan/hesapta conflict retry ve mutation failure/latency üretir.

**Önerilen çözüm:** Dedup olayını ayrı indexed tabloya, sayaçları sharded/aggregate counter'a taşıyın; view event'lerini batch edin. Follower sayısını normalize ilişkiden periyodik/materialized hesaplayın.

### [MEDIUM] Büyüyen embedded ownership history doküman limitine yaklaşır

**Konum:** `convex/lib/trade.ts:43-64`, `vehicles.ownershipHistory`.

**Problem:** Her satış bütün history array'ini kopyalayıp vehicle dokümanına geri yazar; sınır yok.

**Gerçek risk:** Çok el değiştiren araçlarda doküman boyutu ve mutation maliyeti sürekli artar; sonunda Convex doküman/array limitlerine çarpabilir.

**Önerilen çözüm:** Ownership history'yi ayrı `vehicleOwnerships` tablosunda vehicle+time index'iyle normalize edin; vehicle üzerinde yalnız current owner ve küçük özet tutun.

### [MEDIUM] Büyüyen sorgularda composite index/pagination eksikleri var

**Konum:** `support.ensureThread` (`by_player` + status filter), `adminPanel.banPlayer` (`by_seller` + status filter/collect), `listings.activeByVehicleIds`, `vehicles.resolveSearchId`, `lib/vehicleAvailability`, `vehicles.currentDamageClass`, players deletion taraması.

**Problem:** Var olan composite index yerine filter kullanılan veya composite index'i bulunmayan yollar var. `.filter()` index range'den okunan belge sayısını azaltmaz.

**Önerilen index'ler:**

- `supportThreads.by_player_and_status(playerId,status)`
- Var olan `listings.by_seller_status` ve `listings.by_vehicle_status` tüm ilgili akışlarda kullanılmalı
- `vehicleEvents.by_vehicle_and_type(vehicleGameId,type)`
- `players.by_deletionRequestedAt(deletionRequestedAt)` veya deletion workflow için durum+zaman index'i
- Gallery deal/listing history için kullanılan status+vehicle/owner+updatedAt kombinasyonlarına workload'a göre composite index

Ban işlemi gibi sınırsız `.collect()` + çoklu write akışları cursor batch job'a taşınmalı.

### [MEDIUM] Unbounded collect ve pagination olmayan response'lar büyümeye hazır değil

**Konum:** 66 non-test `.collect()` kullanımı; öne çıkanlar `listings.marketAggregations`, `vehicleModels.getAll`, `offers.forListing`, announcement vote okumaları, `tempDump.dump`, çeşitli per-user koleksiyonlar.

**Problem:** Bazıları doğal olarak küçük/config verisi olabilir; kod bunu invariant olarak enforce etmiyor. `marketAggregations` ve poll votes büyüdükçe tamamı RAM/response'a alınır.

**Önerilen çözüm:** User-facing listelerde cursor pagination; poll sonuçları için option bazlı counter; katalog/aggregation için versioned küçük snapshot veya explicit hard bound. `tempDump` tamamen kaldırılmalı.

### [MEDIUM] Upload doğrulaması metadata'ya güveniyor ve orphan cleanup yok

**Konum:** `listings.generateUploadUrl`, `registerMediaUpload`, `create`; storage tabloları ve `convex/crons.ts`.

**Problem:** Ownership/intent/claim kontrolleri iyi ve SVG kabul edilmiyor; fakat kayıt sırasında content type ve size metadata kontrol ediliyor, magic bytes/decode/image-bomb doğrulaması yok. Expired intents, kayıtlı fakat claim edilmemiş uploadlar ve upload URL alıp yarım bırakılan storage objeleri için cleanup cron'u bulunamadı.

**Gerçek risk:** Sahte MIME veya aşırı decode maliyeti; uzun vadeli storage maliyeti/orphan veri.

**Önerilen çözüm:** Server-side decode/magic-byte/dimension/pixel cap, re-encode; strict allowed formats; upload/intent/claim TTL cleanup job; quota ve rate limit; silinen listing media lifecycle'ı.

### [MEDIUM] Admin web session'ı localStorage etkisine ve eksik browser hardening'e açık

**Konum:** `admin/src/main.tsx`; admin hosting config'i bulunamadı.

**Problem:** ConvexAuthProvider web varsayılan storage kullanır; token browser localStorage bağlamındadır. React rendering doğrudan HTML escape eder ve uygulama verisinde doğrulanmış XSS bulunmadı; ancak XSS oluşursa admin token etkisi büyüktür. CSP/HSTS/frame-ancestors/Referrer-Policy/Permissions-Policy/Cache-Control yapılandırması repo içinde yok.

**Önerilen çözüm:** Admin'i ayrı origin'de yayınlayın; sıkı CSP (`script-src` nonce/hash), `frame-ancestors 'none'`, HSTS ve diğer header'ları CDN/reverse proxy'de zorunlu kılın. Mümkünse HttpOnly same-site session/BFF modeli veya XSS'e dayanıklı auth storage tasarımı değerlendirin.

### [MEDIUM] Merkezi observability, security event ve alert altyapısı yok

**Konum:** `lib/errors.ts`, `lib/convexLogger.ts`, `docs/OBSERVABILITY.md`.

**Problem:** Global reporter sadece hook; kurulu sağlayıcı yok. Production'da Convex raw error console'a yazılabiliyor. Request/correlation ID, SLO metrikleri ve auth/security alert'leri görünür değil.

**Gerçek risk:** Saldırı, cron arızası, store/reward doğrulama hatası, yüksek OCC retry veya veri silme çağrıları erken fark edilmez. Console mesajları teknik detay/request ID sızdırabilir.

**Önerilen çözüm:** Structured redacted logs, error reporter, metric/tracing ve alerting; admin action coverage; auth başarısızlıkları, role değişimi, destructive function invocation, purchase/reward verify, upload rejection, cron/backlog, read/write limit ve p95/p99 alarmları.

### [MEDIUM] Apple transaction JWS payload'ı signature doğrulaması olmadan decode ediliyor

**Konum:** `convex/storeVerification.ts:55-77`.

**Problem:** `signedTransactionInfo`, Apple Server API'den authenticated TLS çağrısıyla alındıktan sonra `decodeJwt` ile okunuyor; JWS certificate chain/signature yerelde doğrulanmıyor.

**Risk değerlendirmesi:** Client'ın doğrudan verdiği token decode edilmediğinden bugün kolay bir purchase forgery olarak doğrulanmadı. Yine de kriptografik provenance yalnız TLS/API güvenine bırakılıyor.

**Önerilen çözüm:** Apple'ın resmi signed-data verifier/sertifika zinciri ve environment/bundle/product/account token kontrollerini kullanın; dış çağrılara timeout, bounded retry ve circuit-breaker davranışı ekleyin.

### [LOW] Public katalog dump gereksiz veri ve tam tablo okuması sunuyor

**Konum:** `convex/tempDump.ts:2-4`.

**Problem:** Login olmadan bütün `vehicleCatalog` dönüyor.

**Gerçek risk:** Katalog hassas görünmüyor; ana risk gereksiz data exposure ve büyüdükçe pahalı tam tablo okumadır.

**Önerilen çözüm:** Production'dan kaldırın veya internal yapın; normal katalog API'sinin bounded DTO'sunu kullanın.

### [LOW] Çok büyük dosyalar bakım ve performans regresyonu riskini artırıyor

**Konum:** `app/(tabs)/create.tsx` 1.711 satır; `app/listing/[id].tsx` 1.524; `convex/players.ts` 1.205; `app/gallery/manage.tsx` 1.132; `convex/schema.ts` 953; `convex/vehicles.ts` 826.

**Problem:** UI state, validation, network orchestration ve rendering; backend'de çok sayıda domain işlemi tek dosyalarda birleşiyor.

**Önerilen çözüm:** Güvenlik düzeltmelerinden sonra domain/use-case bazlı modüller, reusable validated helpers ve ekran alt bileşenleri çıkarın. Cosmetic refactor'ı release blocker'larla karıştırmayın.

## 3. Olumlu kontroller

- Private mesaj, support thread, transaction, offer, report ve listing mutation'larının incelenen kritik yollarında actor backend identity'den türetiliyor ve ownership/participant kontrolü yapılıyor. Doğrulanmış genel bir cross-user IDOR bulunmadı.
- Satın alma/tekliften satışa geçiş Convex mutation transaction'ı içinde listing durumu, araç sahibi ve bakiye tekrar kontrol edilerek yapılıyor. Convex OCC eşzamanlı double-purchase/lost update'e karşı doğru temel sağlıyor.
- Admin panelindeki ana kullanıcı/ekonomi/moderasyon fonksiyonlarının çoğunda backend `requireAdmin` veya eşdeğer rol kontrolü var. Kritik açıklar yukarıda tek tek belirtilen istisnalardır.
- Password provider parola hash'lemeyi kütüphane içinde yapıyor; plain-text parola saklama bulunmadı. Parola politikası en az 10 karakter + harf/rakam. Native auth tokenları Expo SecureStore'da; AsyncStorage yalnız dil, haptic/sound ve font ölçeği için kullanılıyor.
- İlan media upload akışında intent sahibi ve upload sahibi doğrulanıyor, upload bir kez claim ediliyor; başka kullanıcının storage ID'sini ilana bağlamaya karşı testler mevcut.
- AdMob SSV Google signature doğrulaması, nonce/account token, intent expiry, 24 saat timestamp penceresi ve provider transaction ID replay dedupe kullanıyor.
- SQL/ORM yok; SQL injection ve connection-pool leak yüzeyi uygulanabilir değil. Key/value bazlı Convex query builder'da kullanıcı kontrollü operator/deserialization ile doğrulanmış NoSQL injection bulunmadı.
- React/React Native metin render'ı escape ediyor; kullanıcı verisiyle `dangerouslySetInnerHTML` bulunmadı. `app/+html.tsx` içindeki iki kullanım sabit CSS içindir. Doğrulanmış command injection, SSRF, XXE, path traversal veya open redirect bulunmadı.
- `npm run typecheck`, `npx expo install --check`, Expo Doctor (21/21) ve scale regex gate geçti.

## 4. Test ve build kanıtı

| Kontrol | Sonuç |
|---|---|
| Root TypeScript | PASS |
| Vitest | FAIL — 24 dosyanın 22'si; 122 testin 120'si geçti, 2 kritik davranış testi kaldı |
| Admin production build | FAIL — `AddVehicle.tsx:78` TS2353 |
| Expo dependency check | PASS |
| Expo Doctor | PASS — 21/21 |
| Scale check | PASS — regex/known-list gate; kapsamlı load testi değildir |
| Release check | FAIL — 6 blocker |
| Root npm audit | FAIL — 3 HIGH, 0 CRITICAL |
| Admin npm audit | PASS |
| E2E | Çalıştırılamadı — simulator/device yok; Maestro selector'ları mevcut UI placeholder'ıyla uyumsuz görünüyor |

Eksik zorunlu testler: unauthenticated invocation regression testleri; tüm admin fonksiyonları için player/admin matrisi; deletion-state mutation denial; username bootstrap takeover; `activeByVehicleIds` max input; upload magic bytes/image bomb/orphan cleanup; concurrent purchase/follow/view/property tests; broadcast >500; pagination/index scale fixtures; admin CSP/session E2E; store verification replay/timeout; release smoke on signed production-like build.

## 5. Production configuration ve dependency değerlendirmesi

- `.env.local` gitignore altında ve tracked değil. Taranan kaynaklarda private key/AWS key/hardcoded credential bulunmadı. `EXPO_PUBLIC_*` değerlerin secret olmadığı varsayılmalı; client bundle'a girer.
- İncelenen hedef `.env.local` nedeniyle **`local:local-taha7krc-sahibinden_oyun` / local-anonymous** olarak sınıflandırıldı. Cloud prod deployment, prod env/secrets, 72 saat log/insight, backup/restore, gerçek CORS/header ve trafik metrikleri doğrulanamadı.
- `app.json` sample AdMob app ID içeriyor; EAS project ID yok. `eas.json` yalnız basic preview/production profile içeriyor.
- Admin için repo içinde CDN/reverse proxy config bulunmadığından HTTPS, HSTS, CSP, frame protection, Referrer/Permissions Policy ve cache davranışı **doğrulanmış değil**.
- Expo 57 paket uyumluluğu Expo araçlarıyla geçti. Convex resolved sürümü 1.44.0 ve generated guideline ile uyumlu.
- `sharp@0.34.5` açığı kullanım yoluna ulaştığı için gerçek bulgudur; yalnız “eski paket” etiketi değildir.

## 6. Production Readiness Score

| Alan | Puan / 10 | Kısa gerekçe |
|---|---:|---|
| Security | 2 | Public destructive/bulk functions ve vulnerable upload processor |
| Authentication | 5 | Hash/SecureStore iyi; admin bootstrap ve MFA/session eksikleri ciddi |
| Authorization | 3 | Çoğu domain kontrolü iyi; birkaç public istisna doğrudan kritik |
| Database | 5 | Şema/index/transaction temeli iyi; scans, arrays ve deletion sorunları |
| Scalability | 4 | Fan-out, 500-limit admin, hot docs, collect/broadcast tasarımları |
| Performance | 5 | Paginated yollar var; dashboard/read amplification ve büyük ekranlar var |
| Admin Security | 2 | Bootstrap takeover, MFA yok, public admin-equivalent action, build kırık |
| API Security | 3 | Validator/ownership temeli kısmen iyi; unauth destructive ve abuse yüzeyi |
| Data Privacy | 5 | Genel IDOR bulunmadı; deletion akışı/testi ve logs/visibility kararları eksik |
| Error Handling | 5 | UI sanitization var; timeout/retry/circuit breaker ve merkezi raporlama zayıf |
| Logging / Monitoring | 3 | Audit log kısmi; merkezi reporter/metric/alert/correlation yok |
| Code Quality | 5 | Typecheck iyi; büyük dosyalar, legacy public scripts, returns eksikleri |
| Test Coverage | 5 | 122 test değerli; 2 fail ve güvenlik/concurrency/E2E boşlukları var |

**Genel Production Readiness: 3.8 / 10 — NO-GO.** Kritik public fonksiyonlar tek başına release'i bloklamaya yeterlidir.

### Convex launch-readiness code-only skoru

**Target:** `local-anonymous`. **Çalışan pass'ler:** `convex-authz`, `convex-reviewer`. **Atlanan pass'ler:** `convex-advisor` (trafikli cloud deployment yok), `convex-insights` (cloud deployment/log erişimi yok). Atlanan pass'ler başarılı kabul edilmedi.

Bu bileşik skor yalnız deduplicate edilmiş, doğrulanmış Convex code bulgularını sayar; dependency, admin build ve mobile release bulguları bu formüle dahil değildir. Formül: `max(0, 100 - 4×15 HIGH - 10×5 MEDIUM) = 0/100`.

| Sınıf / normalize identity | Seviye | Fix capability |
|---|---|---|
| Destructive maintenance public surface | HIGH | `convex-authz` — public exportları kaldır/internalize et |
| `admin:generateBulkAction` | HIGH | `convex-authz` — admin identity/role ve internal boundary |
| `players:ensureProfile` admin bootstrap | HIGH | `convex-authz` — immutable identity provisioning |
| `listings:activeByVehicleIds` abuse/read amplification | HIGH | `convex-reviewer` — bound, index, pagination/rate limit |
| `lib/players:requirePlayer` deletion state | MEDIUM | `convex-authz` — active-account guard |
| Public function return contracts | MEDIUM | `convex-reviewer` — validators |
| `galleryDashboard:overview` | MEDIUM | `convex-reviewer` — split/aggregate/paginate |
| `adminPanel` scan-based metrics/search | MEDIUM | `convex-reviewer` — index/materialized aggregate |
| `announcements:create` fan-out | MEDIUM | `convex-reviewer` — scheduled idempotent batches |
| Listing/follower hot counters | MEDIUM | `convex-reviewer` — normalized/sharded counters |
| Vehicle ownership embedded history | MEDIUM | `convex-migrate-rehearse` — normalize table/backfill |
| Filter/composite-index gaps | MEDIUM | `convex-migrate-rehearse` — schema/index change rehearsal |
| Unbounded collect/pagination gaps | MEDIUM | `convex-reviewer` — bounded indexed pagination |
| Upload validation/lifecycle | MEDIUM | `convex-reviewer` — content validation, quota, cleanup |

Skorun 0'a inmesi “hiçbir iyi kontrol yok” anlamına gelmez; additive blocker formülünün çok sayıda doğrulanmış bulguda tabana ulaşmasıdır. Canlı deployment kanıtı olmadığı için bu skor production doğrulaması değil, code-only launch blocker göstergesidir.

## 7. Production'a çıkmadan önce MUTLAKA düzeltilmesi gerekenler

1. `wipe_all`, `delete_listings`, `rename_catalog`, `revert_catalog`, `tempDump` public yüzeyini kaldırın/internalize edin; deploy manifestinde doğrulayın.
2. `admin.generateBulkAction` için backend admin authorization, idempotency, limit/concurrency lock ve audit ekleyin veya internalize edin.
3. Username tabanlı admin bootstrap'ı kaldırın; immutable identity provisioning + MFA + admin session/revoke policy kurun.
4. Admin build'i ve iki failing business-rule testini düzeltin; bütün CI gate'lerini zorunlu yeşil yapın.
5. Release gate'in 6 maddesini gerçek production EAS/AdMob/IAP/SSV/legal değerleriyle kapatın.
6. `sharp` ve zincirini patched sürüme yükseltin; model işlemeyi sandbox/limitlerle çalıştırın.
7. `activeByVehicleIds` ve diğer pahalı girişleri bound + rate limit + doğru composite index ile koruyun.
8. Silme talebindeki hesabı backend mutation katmanında engelleyin ve deletion integration testini geçirin.
9. Upload magic-byte/decode/pixel doğrulaması, quota/rate limit ve orphan cleanup job ekleyin.
10. Production observability/alerting, admin security headers ve gerçek deployment smoke/load/security testini devreye alın.

## 8. Production sonrası kısa vadede yapılması gerekenler

- `returns` validator kapsamını tamamlayın ve response DTO whitelist standardı koyun.
- Galeri/admin dashboard'larını paginated bölümlere ve materialized metriklere ayırın.
- Announcement delivery'yi idempotent batched scheduler'a taşıyın.
- Composite index'leri gerçek query workload ile ekleyip read-count/p95 ölçün.
- Poll votes ve favorites gibi sayımları aggregate edin.
- Store/AdMob/Expo Push dış çağrılarına timeout, bounded retry, backoff ve alarm ekleyin.
- Admin ayrı origin + sıkı CSP/header + güvenli session mimarisi kullanın.
- Maestro akışlarını güncelleyin ve signed preview build üzerinde CI E2E çalıştırın.

## 9. Uzun vadeli scalability iyileştirmeleri

- Ownership history, view dedupe ve follower ilişkilerini normalize edin; hot counters için sharding/aggregate component kullanın.
- Ekonomi/admin metriklerini request sırasında tablo tarayarak değil event-driven/materialized aggregate ile üretin.
- Search, dashboard ve activity response'larını cursor pagination ve explicit field projections ile küçültün.
- Global duyuru gibi verileri N kullanıcıya kopyalamak yerine shared record + per-user read marker modeliyle değerlendirin.
- Load test senaryoları: popüler ilan view burst, aynı ilana 100 purchase/offer, 10k galeri dashboard, 100k listing search, 100k poll votes, 1M notifications.
- Redis bu aşamada varsayılan çözüm değildir; önce Convex query cache, aggregate/component ve doğru index tasarımı kullanılmalı. Yalnız harici servis cevapları veya Convex dışında ortak dağıtık state gereksinimi ölçümle kanıtlanırsa ek cache düşünülmeli.

## 10. Sorulara net cevaplar

1. **Bu haliyle güvenli mi?** Hayır. Doğrudan public veri silme ve public bulk generation release blocker'dır.
2. **Binlerce eşzamanlı kullanıcıda ilk neresi bozulur?** Galeri dashboard fan-out'ı, admin scans, popüler ilan view/follower hot docs, announcement fan-out ve sınırsız/büyük query girişleri.
3. **DB büyüyünce hangi sorgular yavaşlar?** `galleryDashboard.overview`, `adminPanel.overview/players/adminListings`, `activeByVehicleIds`, announcement vote collect, `marketAggregations`, `offers.forListing`, vehicle event type filter ve status'u post-filter eden sorgular.
4. **En ciddi açık?** Login olmadan tekrar tekrar production market verisi silebilen `wipe_all:run`/`delete_listings:run`.
5. **Normal kullanıcı admin yetkisi/verisine ulaşabilir mi?** Ana admin endpoint'lerinin çoğu backend'de korunuyor; fakat herkes admin-equivalent destructive/bulk fonksiyonları çağırabilir. Ayrıca unclaimed `ADMIN_USERNAMES` adıyla kayıt yarışı admin takeover'a dönüşebilir.
6. **Kullanıcı başkasının verisine erişebilir mi?** İncelenen private mesaj/işlem/teklif/support yollarında doğrulanmış genel IDOR yok. Araç olay/geçmiş verilerinin bir kısmı ürün tasarımı gereği public; privacy sınıflandırması teyit edilmeli. Silme durumunun UI-only oluşu self-account lifecycle bypass'tır.
7. **Authentication yeterli mi?** Normal kullanıcı için makul temel var; admin production güvenliği için hayır: username bootstrap, MFA yokluğu, ayrı admin session/recovery/revoke eksikleri.
8. **Rate limiting yeterli mi?** Hayır. Login'de library limit var; upload/search/admin/expensive reads ve birçok write için kapsam yetersiz.
9. **Hassas veri sızıntısı noktası?** Doğrulanmış parola/token response'u bulunmadı. Admin compromise, raw console errors, public kabul edilen araç geçmişi ve yanlış DTO genişlemesi başlıca riskler; `returns` eksikliği bunu artırır.
10. **Admin web güvenli mi?** Hayır; build kırık, MFA yok, bootstrap kritik, browser header/session hardening doğrulanmadı.
11. **Admin uygulaması güvenli mi?** Ayrı admin app yok. Ana Expo içindeki admin ekranları native SecureStore kullanır ve backend kontrolleri çoğunlukla iyi; ortak auth/bootstrap/public function açıkları nedeniyle bütünüyle güvenli değil.
12. **Race/data integrity riski?** Satın alma transaction'ı iyi; hot counters OCC contention, deletion workflow, unbounded ownership array ve failing transfer/deletion testleri riskli.
13. **Eksik index'ler?** `supportThreads(playerId,status)`, `vehicleEvents(vehicleGameId,type)`, deletion status/time; ayrıca mevcut `listings(sellerId,status)` ve `(vehicleGameId,status)` index'leri filtreli yolların tümünde kullanılmalı.
14. **Pagination eksik endpoint'ler?** `marketAggregations`, `vehicleModels.getAll`, `offers.forListing`, announcement votes/results, `tempDump`, bazı admin ve per-user collect yolları; `activeByVehicleIds` bounded batch olmalı.
15. **Queue/background'a ne taşınmalı?** Announcement/broadcast fan-out, ban sırasında ilan kapatma, purge/migration, media cleanup, price/follower push fan-out, ağır model processing ve büyük admin generation.
16. **Cache nerede?** Galeri/admin aggregate metrikleri ve poll/listing counters materialized olmalı; katalog/model URL snapshot'ları versioned cache olabilir. Önce Convex-native cache/aggregate, ölçüm sonrası harici cache.
17. **Monitoring/alert?** Auth failure/lockout, admin login/role/action, destructive endpoint invocation, purchase/reward validation/replay, upload reject/storage growth, cron/backlog, push/store external failures, OCC/read-write limit, p95/p99 ve error rate.
18. **En önemli 10 değişiklik?** Bölüm 7'de öncelik sırasıyla verilmiştir.

## 11. İncelenen alanlar

- Repository klasör/file discovery; Expo/admin routes; public/internal Convex export envanteri.
- Schema ve index tanımları; auth provider, profile/bootstrap, role helpers ve admin gate'ler.
- İlan/araç/satın alma/teklif/mesaj/support/report/gallery/admin/upload/notification/store/AdMob kritik execution path'leri.
- Background scheduler/crons, deletion, counters, aggregation ve fan-out desenleri.
- Secrets pattern taraması, env/gitignore, client storage, XSS/command/SSRF benzeri tehlikeli primitive taraması.
- Typecheck, unit/integration testleri, admin build, Expo Doctor/dependency check, release/scale gate ve npm audit.
- Kod tabanı AST + semantic knowledge graph çıkarımı; mimari çapraz bağlantılar.

## 12. İncelenemeyen / emin olunamayan alanlar

- Hedef yalnız local-anonymous deployment olduğu için gerçek production Convex env/secrets, deployment authz, 72 saat logs/insights, quotas ve canlı veri hacmi incelenemedi.
- Cloud backup/restore drill, disaster recovery RPO/RTO ve prod migration rehearsal yapılmadı.
- Admin hosting/CDN/reverse proxy mevcut olmadığı için gerçek HTTPS/CORS/CSP/HSTS/header davranışı ölçülemedi.
- iOS/Android signed production build, device keychain davranışı, jailbreak/root, deep-link runtime ve logout sonrası provider token revocation dinamik test edilmedi.
- Maestro E2E simulator/device olmadığı için çalıştırılmadı; selector drift'i statik tespit edildi.
- Gerçek Apple/Google sandbox purchase, AdMob callback, Expo Push, network failure/timeout ve store review akışları canlı servislerle çalıştırılmadı.
- Load/soak/chaos testi ve gerçek p95/p99 latency/read-count profili yapılmadı; scalability sonuçları kodun boundedness/fan-out/index davranışına dayanır.
- Graph semantic extraction görsel assetlerin anlamını tam çözmez; `success.wav` için transcription dependency bulunmadığından ses içeriği çıkarılmadı (işlevsel risk değil).
- Knowledge graph health check 730 dangling-endpoint edge ve undirected build sırasında 41 aynı-endpoint collapse raporladı. Graph mimari navigasyon için kullanılabilir, fakat eksiksiz call graph kanıtı olarak görülmemelidir; güvenlik bulguları graph sonucuna değil doğrudan kaynak akışı ve çalıştırılan kontrollere dayanır.

## 13. Kaynak notu

`sharp` bulgusu [GitHub'ın reviewed advisory'si GHSA-f88m-g3jw-g9cj](https://github.com/advisories/GHSA-f88m-g3jw-g9cj) ile doğrulandı: etkilenen sürümler `<0.35.0`, patched sürüm `0.35.0`; proje 0.34.5 çözüyor. Rapor tarihi itibarıyla advisory güncel durum kontrol edilmiştir.
