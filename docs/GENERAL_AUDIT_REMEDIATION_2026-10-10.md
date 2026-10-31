# Genel tarama düzeltmeleri — 10 Ekim 2026

## Durum

1. Erken mağaza iadesi: yerel düzeltme ve regresyon testleri tamamlandı.
2. Android satın alma sonlandırma: kalıcı sunucu kuyruğu ve yerel testler tamamlandı.
3. Filtre sayacı: eksik taramanın kesin toplam gibi sunulması düzeltildi; yerel testler tamamlandı.
4. Android cihaz kabulü: bağlı cihaz/emülatör yok; tamamlanmadı.
5. Eşzamanlı ekonomi yük testi: ayrı test deployment adresi ve kontrollü test hesapları bekleniyor; ölçüm yapılmadı, sayaç mimarisi değiştirilmedi.
6. Bağımlılık ve yayın: yerel kalite kontrolleri yapıldı; canlı dağıtım yapılmadı. Native APK sonucu aşağıda ayrıca kaydedilecek.

## 1. İade sıralaması

- Satın alma henüz yoksa doğrulanmış iade `recorded` olarak saklanır.
- Kredi ekleme mutasyonu sağlayıcı + işlem kimliği + iade türü indeksinden iade kanıtını okur. Eski `ignored` iadeler de kredi eklenmeden önce dikkate alınır; sıradan bilgilendirme bildirimleri iadeyle karıştırılmaz.
- Erken iade varsa işlem deftere `refunded` kaydedilir; bakiye, promosyon, cüzdan hareketi veya başarı bildirimi oluşturulmaz.
- Eski `ignored` iade sonradan tekrar teslim edilirse mevcut kredi bir kez geri alınır. Geçmiş veriler otomatik taranmadı veya topluca değiştirilmedi.
- İstemciye `refunded` sonucu döner; para eklendi mesajı gösterilmez.
- Önce eklenen beş regresyon testi eski kodda başarısız oldu; düzeltme ardından geçti.
- Aşama 1 kalite paketi: 179 test dosyası / 874 test, 20 Node testi, tip kontrolü, Expo Doctor 21/21, admin derlemesi, ölçek ve yedekleme korumaları geçti.

## 2. Google sonlandırma kuyruğu

- Doğrulanmış satın alma ve yeniden deneme kaydı aynı mutasyonda yazılır.
- `storeFinalizationJobs` yalnız sunucu fonksiyonları tarafından kullanılır. Anahtar public/admin satın alma cevaplarına eklenmez; scheduler argümanları yalnız işlem kimliğini taşır.
- İlk sunucu denemesi 1 dakika sonra; hatalarda artan bekleme, en fazla 8 kuyruk denemesi, 24 saat kayıt ömrü.
- İki dakikalık işlem kilidi aynı işi eşzamanlı çalışanların tekrar işlemesini sınırlar. Eski çalışanın geç sonucu yeni denemeyi değiştiremez.
- Dakikalık kurtarma görevi vadesi gelen en fazla 20 işi başlatır; yarıda kalan eylemler yeniden denenebilir.
- Başarı, iade, kalıcı ret veya deneme sınırında anahtar silinir. `provider_rejected` ve `retry_exhausted` mevcut yönetici satın alma ekranında hata olarak görünür.
- HTTP 409 tek başına başarı sayılmaz. Google'ın `productOfferDetails.consumptionState = CONSUMPTION_STATE_CONSUMED` alanı kontrol edilir.
- Oturum olmadan başarılı sonlandırma, geçici hata sonrası devam, çift kredi önleme, eski çalışan sonucu, iade, süre/deneme sınırı ve anahtar temizliği test edildi.
- Aşama 2 kalite paketi: 179 dosya / 881 test ve ortak kontroller geçti.
- Eski satın alma kayıtlarında yalnız token özeti bulunduğundan ham anahtar geri üretilemez. Bunlar istemci doğrulamayı yeniden gönderirse kuyruğa alınabilir; bu değişiklik geçmişteki bütün bekleyen işlemleri otomatik kurtardı anlamına gelmez.

Google kaynakları:
- https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.products/consume
- https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.productsv2

## 3. Filtre sayımı

- `activeFilteredCount` artık `number | null` döner. `null`, sınırlı okumada kesin toplamın belirlenemediğini gösterir.
- 5.001 eşleşme varsa mevcut `5000+` gösterimi korunur. Okuma tavanında daha az eşleşme varsa bu sayı kesin toplam diye döndürülmez.
- Özet tablosu için de ek sentinel kaydı kontrol edilir; kesilmiş özetlerden yanlış sıfır üretilmez.
- Ana listede bilinmeyen toplam yerine yüklenen ilan sayısı, filtre düğmesinde sayı yerine “İlanları Göster” görünür.
- 5.003 ilanlı senaryoda iki eşleşme artık sıfır diye bildirilmez. Daraltılmış sorgu 2, boş sorgu 0, yeterli eşleşme 5000+ döndürür.
- Ölçek kontrolünün izin listesi bir eski 5.000 özet okumasından sentinel kullanan 5.001 okumaya güncellendi; toplam izin sayısı artırılmadı.

## Ortam ve yayın koşulları

- Android ADB listesi boş; SDK'da emulator çalıştırıcısı bulunmuyor. Ekranları cihazda geçti olarak işaretlemeyin. Mevcut ayrıntılı matris: `ANDROID_LAYOUT_AUDIT_2026-10-10.md`.
- Üretimde yük testi, ödeme veya veri düzeltmesi yapılmadı. Yazma yükü ölçülmeden ortak sayaçları bölmek bu aşamanın dışında bırakıldı.
- npm kayıtlarında braces 3.0.3 ve node-forge 1.4.0 son sürümler. Yerel hash kontrollü güvenlik yamaları korundu. Kök audit 23 high / 0 critical; admin audit 0. Bu sayılar yamaları değerlendirmeyen bağımlılık metaverisini yansıtır.
- Yeni `storeServerEvents.by_provider_and_externalTransactionId_and_eventType` indeksi, `recorded` outcome ve `storeFinalizationJobs` tablosu backend dağıtımına dahildir. Büyük olay tablosunda indeks önce staged olarak hazırlanıp tamamlandıktan sonra sorgulayan kod devreye alınabilir.
- Mobil istemcide yeni `refunded` yanıtı ve nullable sayaç desteği var. Eski mağaza sürümlerinin bu yanıtlarla davranışı yayın öncesi ayrıca doğrulanmalıdır; uygulama yayını backend dağıtımından ayrı izlenmelidir.
- Rollback sırasında yeni kuyruk/olay verisi dururken şemayı daraltmayın. İşçi/cron kodunu durdurmak gerekiyorsa genişletilmiş şemayı koruyun; işlenmiş iadeleri veya satın alma kimliklerini silmeyin.
- Kaynak başlangıç kopyaları `/tmp/sari-araba-remediation-stage1-20261010`, `stage2-20261010`, `stage3-20261010` klasörlerinde. Mevcut kullanıcı değişiklikleri geri alınmadı; commit/push/deploy yapılmadı.

## Son yerel doğrulama

- `npm run check`: tamamı geçti. 179 Vitest dosyası / 883 test; 20 Node testi; TypeScript; Expo bağımlılık kontrolü; Expo Doctor 21/21; admin derlemesi ve paket bütçesi; ölçek regresyonları; yedekleme korumaları.
- `git diff --check`: geçti.
- Android Expo export: başarılı, Hermes uygulama paketi üretildi. Bu cihaz kabulü değildir.
- Kullanıcı kapsamı Android/iPhone hata düzeltmeleri ve otomatik test dosyaları olarak netleştirdi. Elle cihaz testi ve yük testi mevcut çalışmanın kapsamından çıkarıldı.
- Ayrı geçici klasörde Android prebuild başarılıydı. Debug APK derlemesi, kullanıcı kapsamı netleştirdikten sonra durduruldu; APK başarı iddiası yok.
- Kontrol logları: `/tmp/sari-araba-remediation-final-quality-20261010.log`, `/tmp/sari-araba-remediation-export-20261010.log`, `/tmp/sari-araba-remediation-gradle-20261010.log`.

## Android ve iPhone otomatik regresyon düzeltmeleri

- `ScreenSafeArea` iOS için düz View döndürüyordu. Artık Android ve iOS ekranlarında sol/sağ/alt güvenli alan, mutlak konumlu alt düğmelerin dışındaki kapsayıcıda uygulanıyor. Üst boşluk kök düzenin sorumluluğunda kalıyor.
- Galeri araç seçicinin klavye kaçınma düzeni eksikti. Liste artık klavyeye göre daralan kapsayıcıda; güvenli alan pencerenin kendi sağlayıcısından okunuyor. Dış ekrandan alınan alt inset ve bunun listeye eklenen ikinci boşluğu kaldırıldı.
- `components/ui/mobile-layout.test.ts`: gerçek uygulama bileşenlerini, yerel platform bileşenleri taklit edilerek çalıştıran 6 test. Android/iOS güvenli alan yerleşimi, klavye kapsayıcısı, arama/seçim/geri çağrıları ve pencere sağlayıcısı doğrulanıyor. Bunlar piksel veya gerçek klavye animasyonu ölçümü değildir.
- Düzeltme öncesi 3 test başarısızdı; düzeltme sonrası hedefli 25 test geçti. Tam otomatik paket: 180 dosya / 889 test geçti. TypeScript ve diff boşluk kontrolü geçti.
- Loglar: `/tmp/mobile-layout-red.log`, `/tmp/mobile-layout-full-tests.log`. Cihaz testi, yeni APK derlemesi veya dağıtım yapılmadı.
