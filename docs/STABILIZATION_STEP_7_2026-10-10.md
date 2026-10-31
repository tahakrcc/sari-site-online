# Stabilizasyon — Adım 7

Tarih: 10 Ekim 2026. Kapsam: ölçülebilen gereksiz okumalar, açılış paketi ve zamanlayıcı kaynaklı çizimler. Yerel değişiklikler; yayın yapılmadı.

## Yönetim paneli

15 yönetim sayfası dinamik yüklemeye taşındı. Giriş sayfası ve ortak uygulama kabuğu başlangıçta kalır. Sayfa yüklenirken menü korunur; yalnızca içerikte yükleniyor durumu gösterilir. Mevcut hata sınırı başarısız modül yüklemesini de karşılar.

Üretim derlemesindeki ilk JavaScript paketi:

| Ölçüm | Önce | Sonra | Azalma |
| --- | ---: | ---: | ---: |
| Sıkıştırılmamış | 451,98 KB | 343,79 KB | yaklaşık %23,9 |
| Gzip | 135,15 KB | 106,86 KB | yaklaşık %20,9 |

Son kesin boyut 343.790 bayt / gzip 106.857 bayt. Bunlar başlangıç JavaScript boyutlarıdır; CSS, açılan sayfanın ek paketi, ağ gecikmesi ve cihaz çalıştırma süresi dahil değildir. Bütün sayfalar gezilirse toplam indirme miktarının aynı oranda azalacağı iddia edilmiyor.

Derleme manifesti ve `admin/scripts/check-bundle.mjs` ile başlangıç JavaScript ve statik bağımlılık toplamına 360.000 bayt / gzip 115.000 bayt sınırı getirildi. Statik bağımlılıklara yönetim sayfası veya model-viewer girmesi de reddedilir. Kontrol normal admin derlemesinin ve dolayısıyla genel kalite komutunun parçasıdır. Küçük geçerli paket, sınırı aşan paket ve yanlışlıkla başlangıca bağlanan sayfa örnekleriyle kontrolün geçme/kalma davranışı doğrulandı.

1.046,10 KB model-viewer paketi daha önce de dinamikti ve değişmedi. Manifestte yalnızca AddModel tarafından dinamik yüklendiği doğrulandı. Büyük paket uyarısı saklanmadı veya eşik yükseltilerek gizlenmedi; 3B ekranın ilk kullanım maliyeti sürüyor.

## Zamanlayıcılar ve çizim

AdminGate'in saniyelik oturum kontrolü yerine doğrulama süresinin dolacağı ana tek zamanlayıcı kurulur. Süre uzarsa önceki zamanlayıcı iptal edilir. Pencereye dönüşte/sayfa görünürlüğü değiştiğinde saat yenilenir. Sunucu tarafındaki yönetici yetki kontrolü değişmedi.

Menüdeki saniyelik kalan süre etiketi kendi küçük bileşenine ayrıldı; bu sayaç artık Layout durumunu her saniye güncellemez. Süre dolumunu AdminGate yönetir. Layout'taki koşullu dönüşün sonraki useMemo çağrısını atlaması riski de ortadan kalktı.

Düello 3B karşılaştırması yalnızca iki aracın marka/model/kategori bilgisi değiştiğinde üst bileşen güncellemesi nedeniyle yeniden çizilir. Geri sayım veya oy sayısı değişimi aynı araçların 3B bileşenini yeniden çalıştırmaz. Canvas'ın kendi animasyonu, dahili durumu ve context güncellemeleri bu optimizasyonun dışındadır. Cihazda FPS veya pil ölçümü yapılmadı.

## Düello eşleştirme okuma maliyeti

Adayın güncel araç sahipliği/uygunluğu ve marka kontrolü, aday oyuncusunu okuma ve iki yönlü engelleme kontrolünden önce yapılır. Katılımcının kendi aracı geçersizse aday sayfası bile okunmaz. Marka, güncel araç kaydından alınmaya devam eder; eski kayıt veya varsayılan marka üzerinden aday elenmez. Uygun adayların hesap, engelleme ve yakın eşleşme kontrolleri korunur.

61 aynı markalı oyuncu içeren test havuzunun tamamı işlendi:

- Önce: 1.830 `arePlayersBlocked` çağrısı.
- Sonra: 0 çağrı. Bu senaryoda 3.660 engelleme indeksi sorgusu ve 1.830 aday oyuncu okuması yapılmaz.
- Her oyuncu için üç sayfa; toplam 183 eşleştirme çağrısı. Sonunda bekleyen kayıt kalmaz.

Ölçüm, düzeltme öncesinde başarısız olan ve sonrasında geçen yerel convex-test regresyonuna dayanır. 31./61. uygun adaya ulaşma, erken bye verilmemesi, tekrar çağrıda çift eşleşme oluşmaması, engellenen/yasaklanan/satılan/yakın zamanda eşleşmiş adayın reddi testleri de geçti.

Bu optimizasyon toplam aday taramasını doğrusal hale getirmez. En kötü durumda O(N²) aday taraması ve araç okumaları sürer. Yasaklı oyuncuların ağırlıkta olduğu farklı bir dağılımda araç kontrolünü öne almak her durumda daha az okuma garantisi vermez. Üretimde havuz büyüklüğü/marka dağılımı ve fonksiyon metrikleri ölçülmeden kapasite iddiasında bulunulmamalı. Daha büyük ölçek için marka gruplu aday indeksi ve eski kayıtlara uyumlu geçiş ayrı bir çalışma gerektirir.

## Son doğrulama

`npm run check` çıkış kodu 0 ile tamamlandı:

- 177 dosyada **852 Vitest testi** geçti.
- **16 Node testi** geçti.
- Test keşfi, tip kontrolü, Expo bağımlılık kontrolü, Expo Doctor 21/21, admin derlemesi ve yeni paket sınırı, ölçek ve yedekleme korumaları geçti.
- `git diff --check` geçti.

Üretim yük testi, gerçek cihaz ölçümü veya giriş yapılmış tarayıcıda sayfa geçişi UAT yapılmadı. Şema, paket bağımlılığı ve üretim verisi değiştirilmedi; commit/push/deploy yapılmadı.
