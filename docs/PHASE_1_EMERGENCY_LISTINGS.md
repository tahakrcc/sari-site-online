# Sarı Araba — FAZ 1 teslim notu

FAZ 1 mevcut `/Users/tk/Desktop/Projeler/sahibinden-oyun` projesine uygulandı. Expo uygulaması, ayrı React admin paneli ve Convex mimarisi korundu. Üretim yayını ve production migration çalıştırılmadı; otomatik üretim başlangıçta kapalıdır.

## Uygulanan davranış

- Acil ilanlar mevcut `listings` tablosunda `kind: emergency` ile tanımlanır. Ekspertiz ve pazarlık sunucuda reddedilir; rezervasyon oluşturulmaz. Mevcut sabit fiyat satın alma API’si kullanılır.
- Satıcı beyanı ilanda, gerçek kondisyon mevcut `vehicleConditions` tablosunda kalır. Liste ve detay API’leri yalnızca beyanı döndürür. Satın alma sonrası gerçek durum mevcut sahibine açılır ve satın alma makbuzunda gösterilir.
- Ana sayfada aktif fırsatlar, fiyat ve kalan süre görünür. İlan detayında Acil Satılık açıklaması vardır; ekspertiz/mesaj/takas işlemleri gösterilmez.
- Admin → Acil Satılık: katalog modeli, yıl, km, fiyat, renk, ayrı beyan ve gerçek kondisyon, başlangıç ve süre ile manuel ilan oluşturulur. Başlangıç boşsa hemen yayınlanır; saat seçimi tarayıcının yerel saatidir. Gerçek kondisyon ve beyanda gövde diyagramı kullanılabilir.
- Otomatik üretim ayarları: aktif/pasif, minimum–maksimum aralık, günlük limit, minimum–maksimum indirim, doğru beyan oranı, marka/kategori filtresi, piyasa değeri sınırları, ilan süresi ve bildirim seçeneği.
- Convex cron her dakika kontrol eder. Yayına giriş ve kapanış kalıcı scheduled mutation’larla yürütülür. Satın alma ayrıca sunucu saatini kontrol eder; geciken kapanış işi süre dolmuş aracı satamaz.
- Bildirim seçildiğinde mevcut uygulama içi bildirim ve push servisine 20 kişilik partilerle bağlanır. Satılmış/süresi bitmiş fırsat için sonraki partiler durur; kapalı veya askıya alınmış hesaplar atlanır.

## Mimari kararlar

1. Araç için yeni sahiplik sistemi kurulmadı: mevcut `vehicleGameId`, bakiye, sahiplik geçmişi, işlem defteri ve XP akışı kullanıldı.
2. `purchases.purchaseListing` → `settleSale` tek Convex mutation transaction’ıdır. İlan kontrolü, bakiye, sahiplik devri, satış kaydı ve ilan kapanışı aynı transaction’dadır. Convex optimistic concurrency çatışmalarını yeniden çalıştırır; ikinci işlem kapalı ilanı görür. İstemci kilidi veya geçici rezervasyon kullanılmaz.
3. Yeni alanlar opsiyoneldir: mevcut ilanlar normal davranışını korur. Tekrar çalıştırılabilir migration sadece eksik otomatik üretim ayarlarını ekler; kayıtlı admin ayarlarını değiştirmez.
4. Üretim sayacı ve sonraki çalışma zamanı aynı ayar kaydında atomik güncellenir. Günlük limit Türkiye gününe (UTC+3) göre sıfırlanır. Ayar kaydı güncellenince sonraki aralık yeniden seçilir.
5. Otomatik indirim katalogdaki model/yıl piyasa değerinden hesaplanır. Acil ilan kapanışı normal pazar ikmalini tetiklemez.
6. Gizli otomatik kondisyon rastgele, gizli bir tohumla üretilir; halka açık araç kimliğinden yeniden hesaplanamaz. Doğru beyan oranı, ilan bazında doğru/yanıltıcı beyan seçme olasılığıdır; küçük örneklemde birebir oran garantisi değildir.

## Mantıksal değişiklik adımları ve dosyalar

Repo başlangıçta çok sayıda mevcut değişiklik içerdiği için bunları birleştiren commit oluşturulmadı. Çalışma şu inceleme gruplarına ayrılabilir:

1. **Veri ve servis:** `convex/emergencyListings.ts`, `convex/schema.ts`, `convex/migrations/initializeEmergencyListings.ts`, `convex/crons.ts`, `convex/_generated/api.d.ts`.
2. **Satın alma ve gizlilik:** `convex/purchases.ts`, `convex/lib/trade.ts`, `convex/offers.ts`, `convex/inspections.ts`, `convex/lib/aggregations.ts`, `convex/lib/mappers.ts`, `convex/lib/clientValidators.ts`, `types/market.ts`.
3. **Admin:** `admin/src/pages/EmergencyListings.tsx`, `admin/src/App.tsx`, `admin/src/Layout.tsx`, `admin/src/components/BodyDiagram.tsx`. Diyagramın rastgeleleştirme düğmesine formu yanlışlıkla göndermemesi için `type=button` eklendi.
4. **Oyuncu ekranları:** `components/ui/EmergencyListings.tsx`, `components/ui/EmergencyNotice.tsx`, `app/(tabs)/index.tsx`, `app/listing/[id].tsx`, `app/purchase/[id].tsx`.
5. **Doğrulama ve teslim:** `convex/emergencyListings.test.ts`, `docs/PHASE_1_EMERGENCY_LISTINGS.md`.

## API

| API | İşlev |
| --- | --- |
| `emergencyListings.active` | Aktif Acil Satılık kartları; yalnızca beyan |
| `emergencyListings.create` | Doğrulanmış admin oturumuyla manuel oluşturma |
| `emergencyListings.getSettings` | Doğrulanmış admin oturumuyla ayar okuma |
| `emergencyListings.saveSettings` | Doğrulanmış admin oturumuyla doğrulanmış ayar kaydı |
| `purchases.purchaseListing` | `listingGameId` ile atomik sabit fiyat satın alma |
| `emergencyListings.actualCondition` | Satın alma sonrası mevcut sahibine gerçek kondisyon |

`publish`, `expire`, `tick`, `notifyBatch` ve migration sadece internal API’dir. Mevcut mimariye uygun olarak ayrı REST katmanı eklenmedi; Convex’in doğrulanmış query/mutation uçları kullanıldı.

## Yapılan doğrulama

- `npm run typecheck`: başarılı.
- `npx tsc --noEmit -p admin/tsconfig.json`: başarılı.
- `npm run test:once`: 49 dosya, 243 test başarılı.
- Son düzenlemeler sonrasında `npx vitest run convex/emergencyListings.test.ts`: 9/9 başarılı.
- `npm --prefix admin run build`: başarılı. Mevcut 3D model görüntüleyici için büyük bundle uyarısı var.
- `npx expo export --platform ios --output-dir work/emergency-ios-build`: başarılı, 2642 modül derlendi. Bu bir JavaScript/Hermes paket kontrolüdür; imzalı iOS uygulaması veya cihaz testi değildir.
- `git diff --check`: temiz.
- Web export denenince projenin web platformunu kapattığı görüldü; yapılandırma değiştirilmedi ve iOS hedefi doğrulandı.

Yeni testler: beyan/gerçek ayrımı (liste ve detay dahil), yalnızca sahibine açılma, ekspertiz/pazarlık reddi, eşzamanlı iki istekte tek satış, tekrar satın alma reddi, bakiye yetersizliğinde geri alma, süre dolumu, gelecek yayın, tekrar yayın/kapanış çağrıları, satıştan sonra kapanış işinin zararsız olması, admin yetkisi ve validation, üretim aralığı/günlük limit/gün değişimi, filtre ve migration koruması, bildirim partilerinin süre dolunca durması.

## Geliştirme ortamında çalıştırma

Komutları proje kökünde çalıştır:

```sh
npx convex dev
```

Başka bir terminalde migration:

```sh
npx convex run migrations/initializeEmergencyListings:run '{}'
```

Uygulama ve admin:

```sh
npm start
npm --prefix admin run dev
```

Mevcut admin girişini ve mobil yönetici kodunu kullan. **Acil Satılık** ekranından beyanı temiz, gerçek kondisyonu kusurlu bir araç oluştur. İki oyuncu hesabından aynı ilanı açıp satın almayı dene: yalnızca bir işlem tamamlanmalı; kaybedenin bakiyesi korunmalı. Kazananın satın alma makbuzunda gerçek kondisyon görünmeli.

Zamanlayıcı denemesi için otomatiği 1–1 dakika aralık, günlük maksimum 1 ve kısa süreyle aç. İlk üretimden sonra ikinci üretimin engellendiğini gözle. Sonra kapat. Bildirim denemesi için kayıtlı push token bulunan test cihazı ve bildirim seçeneği gerekir.

## FAZ 2 öncesindeki riskler ve yayın notları

- Üretime alınmadan önce mevcut Convex deployment süreci, migration ve admin/app yayını uygulanmalı. Yeni index büyük ilan tablolarında backfill süresini artırabilir; büyük production veri setinde staged index ile iki aşamalı yayın tercih edilmeli.
- Eşzamanlılık testleri `convex-test` üzerindedir. Gerçek deployment üzerinde iki hesapla yarış ve yük testi henüz yapılmadı. Gerçek cihazda ekran ve push teslimatı da doğrulanmadı.
- Otomatik üretim katalog taraması en fazla 1000 model, ana sayfa sorgusu en fazla 100 aktif fırsatla sınırlıdır. Daha büyük katalog/aktif fırsat hacminde sayfalı havuz ve liste gerekir.
- Otomatik üretim bir dakikalık cron çözünürlüğündedir. Kapanış işi gecikse bile satın alma sunucuda reddedilir; ana sayfa kartları istemci saatine göre gizlenir. Yanlış cihaz saati görsel geri sayımı etkileyebilir, satın alma yetkisini etkilemez.
- Süresi bitmiş satılmayan araçlar mevcut sistem araç kayıtlarında kalır; uzun vadede saklama/arşivleme politikası gerekir.
- Bildirimlerin büyük oyuncu kitlesine ulaşması ilan süresini aşabilir; kısa fırsatlarda herkese eşzamanlı push garantisi yoktur. Varsayılan kapalıdır.
- İndirim ve sıklık oyun ekonomisi üzerinde test edilmelidir. FAZ 2 sürüş/kilometre ve etkinlik sistemleri bu çalışmanın kapsamına alınmadı.
