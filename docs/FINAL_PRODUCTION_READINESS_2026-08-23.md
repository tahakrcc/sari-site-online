# Final production readiness — 23 Ağustos 2026

## Karar

**NOT READY.** P0–P8 kapsamındaki kod ve yerel doğrulamalar tamamlandı; ancak mağaza portalları, production kimlikleri, gerçek cihaz testleri, monitoring sahipliği ve restore drill tamamlanmadan yayın kapısı açılmaz. Bu değerlendirme production deploy, EAS cloud build/submit veya production ortam değişkeni değişikliği yapmadı.

## Tamamlanan güvenlik ve operasyon işleri

- P0: Tehlikeli bakım yüzeyleri kaldırıldı; sistem araç üretimi bounded, idempotent ve audit'li hale getirildi.
- P1: `owner/admin/player` rolleri, immutable ilk-owner provisioning, owner-only rol yönetimi, session revoke ve TOTP MFA/recovery akışları eklendi.
- P2: 30 günlük hesap kapatma/geri açma/kalıcı anonimleştirme, ilan kapatma, araç arşivi ve resumable deletion işi eklendi.
- P3: MFA korumalı admin işlem geçmişi, profil/garaj yönetimi, idempotent araç ekleme ve hard-delete yerine audit'li arşivleme eklendi.
- P4: Apple signed-data doğrulaması, Google purchase/consume/reconciliation, AdMob SSV, Expo push ticket/receipt ve tekil token sahipliği sertleştirildi.
- P5: Görsel/GLB upload intent, content decode/magic/pixel/size/ownership doğrulaması, cleanup ve Sharp 0.35.3 güvenlik yükseltmesi tamamlandı.
- P6: Silinen hesap araç havuzunu önce kullanan bounded/idempotent sistem pazarı ikmali ve indexed scale düzeltmeleri eklendi.
- P7: Redaksiyonlu uygulama içi operational events, admin health görünümü, retention, backup/restore guard scriptleri ve runbook'lar eklendi.
- P8: Mobil hedef yalnız iOS/Android yapıldı; Expo ses izinleri least-privilege'a çekildi; legacy public seed UI/API ve obsolete self-patch scripti kaldırıldı; release gate genişletildi.

## Mobil ve mağaza yapılandırması

- Expo SDK 57 public config yalnız `ios` ve `android` platformlarını üretir. Ayrı Vite admin uygulaması bundan etkilenmez.
- iOS bundle ID ve Android package: `com.sariaraba.app`; URL scheme: `sariaraba`.
- `eas.json`: remote app version source, production auto-increment ve Android AAB etkin. Gerçek EAS project ID ile submit kimlikleri bilerek uydurulmadı.
- `expo-notifications`, `expo-iap`, AdMob, SecureStore ve splash config plugin'leri mevcut. `expo-audio` mikrofon, kayıt ve arka plan playback/recording istemez; Android public config yalnız playback için `MODIFY_AUDIO_SETTINGS` gösterir.
- iOS non-exempt encryption `false`; UserDefaults privacy reason `CA92.1` tanımlı. Hukuki/privacy metinlerindeki yayın öncesi alanlar hâlâ blocker'dır.
- Uygulama ikonu 1024×1024; splash 1200×400; adaptive icon katmanları 512×512 olarak doğrulandı.
- Production AdMob config örnek ID'ye düşmez; gerçek dört mobil AdMob değeri yoksa dynamic config fail-closed davranır.

## IAP ürün sözleşmesi

İstemci ve sunucu aynı `shared/storeProducts.ts` listesini kullanır. Release check tam listeyi ve sıralamayı doğrular:

1. `com.sariaraba.app.coins75k`
2. `com.sariaraba.app.coins160k`
3. `com.sariaraba.app.coins425k`
4. `com.sariaraba.app.coins900k`

Bu dört ürünün portalda oluşturulması ve sandbox/license-tester ile test edilmesi kod doğrulamasının yerine geçmez; ayrı manuel blocker'dır.

## Yerel doğrulama kanıtı

| Kontrol | Sonuç |
|---|---|
| Root TypeScript | PASS — `tsc --noEmit` |
| Root Vitest | PASS — 32 test dosyası, 169/169 test |
| Scale regression | PASS |
| Root npm audit | PASS — 0 vulnerability |
| Admin build | PASS — TypeScript + Vite production build |
| Admin npm audit | PASS — 0 vulnerability |
| Expo dependency check | PASS — dependencies up to date |
| Expo Doctor | PASS — 21/21 |
| Expo public config | PASS — iOS/Android, identifiers/scheme/permissions doğrulandı |
| Native JS export | PASS — iOS ve Android; geçici export dizini silindi |
| Local Convex | PASS — `npx convex dev --once`, local port 3210 |
| Backup guard dry-run | PASS |
| Production release negative gate | PASS — eksik manuel/production girdilerinde beklenen non-zero sonuç |

Admin paketinde ayrı bir test scripti yoktur; admin kodu TypeScript+Vite build ile, backend/admin iş kuralları root Vitest suite'iyle doğrulandı. Signed native binary, cihaz ve portal testleri bu pass listesine dahil değildir.

## Code-only launch-readiness skoru

P5 salt-okunur başlangıç skoru aynı additive formülle `0/100` idi. P8 sonrası doğrulanmış kalan code bulguları: **0 HIGH, 6 MEDIUM**.

`max(0, 100 - 0×15 HIGH - 6×5 MEDIUM) = 70/100` — **+70 puan**.

Kalan orta önem bulguları:

1. Registered Convex fonksiyonlarının önemli bir bölümünde exact `returns` validator borcu sürüyor.
2. Bazı admin dashboard/ban/purge yolları bounded olsa da scan/fan-out veya yaklaşık toplam kullanıyor.
3. Listing/follower benzeri bazı hot counter belgelerinde yüksek trafikte OCC contention riski var.
4. Vehicle ownership history gibi büyüyen embedded alanlar uzun vadede normalize edilmeli.
5. `blocks`, listing offers ve watchlist alert fan-out gibi birkaç hot path hâlâ per-user/per-listing unbounded `collect` kullanıyor.
6. Ayrı admin web yalnız local/özel origin için tasarlandı; internete açılırsa CSP/HSTS/origin/session hardening ayrıca kanıtlanmalı.

Bu skor production sağlık skoru değildir. Convex Advisor/Insights ve 72 saat cloud traffic/log pass'leri local-anonymous hedefte mevcut olmadığından **SKIPPED**; sonuç doğrudan kod şekilleri ve yerel kontrollerden üretilmiştir.

## Yayını kapalı tutan kesin blocker'lar

1. Gerçek `extra.eas.projectId`, iOS `ascAppId`/submit yetkisi ve Android Play submit service-account yetkisi doğrulanmalı; credential dosyaları repoya eklenmemeli.
2. Convex production env adları doğrulanmalı: admin MFA encryption; Apple issuer/key/private key/app ID; Google Play service account; AdMob SSV; gerekiyorsa Expo access token. Secret değerleri loglanmamalı.
3. Apple ve Google portallarında yukarıdaki dört ürün oluşturulmalı; purchase, replay, pending/network recovery, consume, refund/revoke ve reconciliation testleri geçmeli.
4. App Store Server Notifications V2 ve AdMob SSV production callback'leri uçtan uca doğrulanmalı.
5. İlk owner immutable player kimliğiyle provision edilmeli; TOTP enrollment/challenge/recovery ve role-change session revoke gerçek build'de doğrulanmalı.
6. Expo Push gerçek cihazda ticket→receipt ve `DeviceNotRegistered` token cleanup ile doğrulanmalı.
7. KVKK/gizlilik/kullanım metinlerindeki yayın öncesi alanlar gerçek tüzel/iletişim verileriyle tamamlanıp hukukça onaylanmalı.
8. Convex Logs alarmları ve incident/on-call sahipliği atanmalı. `@convex-dev/sentinel` paketinin resmi/npm kaynağı bulunmadığından bu entegrasyon coverage gap olarak kalır.
9. Günlük snapshot işi kurulmalı; disposable non-production deployment ve Preview Deploy Key ile gerçek restore/count/sample drill yapılmalı.
10. Signed iOS/Android production adayları üzerinde gerçek cihaz smoke/e2e, deep link, push, IAP, reklam, hesap silme/restore ve admin MFA testleri geçmeli.
11. Staging migration/index backfill ve rollback runbook'u rehearsal edilmeden production Convex deploy yapılmamalı.

## Bilerek çalıştırılmayan kontroller

- EAS cloud build/submit ve mağaza gönderimi: ücretli/harici durum değiştiren işlem olduğu için çalıştırılmadı.
- Production Convex deploy/env değişikliği, export veya import: çalıştırılmadı.
- Production Advisor/Insights, load/soak ve p95/p99: canlı trafik erişimi yok.
- Gerçek restore drill: disposable hedef ve Preview Deploy Key yok; yalnız guard dry-run/snapshot araçları doğrulandı.
- Maestro gerçek cihaz E2E: bağlı uygun cihaz/signed aday build yok.

## Kullanıcının sıradaki adımları

1. Önce Apple ve Google'da dört ürünü oluşturup sandbox/license-tester testlerini tamamlayın.
2. Gerçek EAS project/submit yapılandırmasını ve production AdMob app/reward IDs ile SSV callback'ini kurun.
3. Staging Convex'te production env isimlerini, ilk owner+MFA'yı, Apple notifications, Google reconciliation ve push receipts'i doğrulayın.
4. Hukuki metinleri tamamlayıp monitoring/backup sahiplerini atayın ve disposable restore drill yapın.
5. Signed production adaylarını gerçek iOS/Android cihazlarda smoke/e2e'den geçirin.
6. Yalnız bütün release flag'leri gerçek kanıtla karşılandığında `npm run check:release` sonucunu yeşile çevirin; ardından runbook sırasıyla production deploy/build/submit yapın.
