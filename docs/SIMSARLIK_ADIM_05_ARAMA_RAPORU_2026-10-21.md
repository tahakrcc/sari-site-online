# Simsarlık — Adım 5: Normal araç araması ve geri dönüş

Durum: Yerel sunucu akışı ve mobil bağlantı katmanı uygulandı; otomatik kontroller başarılı. Canlıya dağıtım veya özellik açılışı yapılmadı. Oyuncu ekranlarına bağlama Adım 12 kapsamındadır. Adım 6 için kullanıcı onayı bekleniyor.

## Uygulanan davranış

1. Oyuncu bütçe aralığı, araç türü (tümü/otomobil/SUV) ve satıcının beyanına göre durum tercihi seçebilir. “Normal” seçimi temiz araç garantisi değildir; gizli hasar filtreleme yoluyla açığa çıkarılmaz.
2. Normal arama ücretsizdir. Sunucu yayınlanmış ayar ve içerik sürümlerini, yönetici tarafından hazırlanmış adayları ve katalog bağlantılarını doğrular. Uygun aday yoksa açık bir sonuç döner; para kesilmez ve arama oluşturulmaz.
3. Oyuncunun aynı anda yalnızca bir aktif araması olabilir. Eşzamanlı istekler ve ikinci cihazdan başlatma mevcut oturuma döner. Aynı istek kimliği tekrarlandığında yeni araç üretilmez; aynı kimliğin farklı tercihlerle kullanılması reddedilir.
4. Araç, satıcı, beyan, gizli gerçek durum, model kimliği ve arama ayarları arama başında sabitlenir. Uygulamayı kapatma, yeniden bağlanma veya aynı isteği tekrar gönderme sonucu yeniden seçmez. Gizli durum oyuncu yanıtına dahil edilmez.
5. Varsayılan arama 30–90 saniyedir. Çevre ve Bağlantılar seviyesi, başlangıç anındaki değeriyle normal arama süresini etkiler; her ek seviyede %3, en fazla %27. Özel saatli teklifler bu adımda uygulanmaz.
6. Sunucu aramanın tamamlanmasını ve fırsatın sona ermesini zamanlar. Gecikmiş görev veya uygulamaya dönüşte durum tekrar uzlaştırılır. Fırsat süresi aramanın planlanan bitişinden itibaren işler; geç dönüş oyuncuya fazladan süre vermez.
7. Arama ve bulunan fırsat iptal edilebilir. İptal/süre sonu aktif oturumu kapatır, son sonucu saklar ve yeniden arama beklemesini uygular. Gecikmiş süre sonu işlemi beklemeyi gerçek son tarihten hesaplar; geri giriş anından yeniden başlatmaz. Kapanmış oturum zamanlayıcı tarafından canlandırılmaz.
8. Sistem varsayılan olarak kapalıdır. Bakım veya kapatma yeni aramaları durdurur; mevcut oturumun sorgulanması, tamamlanması, iptali ve süre sonu devam eder. Bozuk aday/görsel kaydı, mevcut yapılandırmayı güvenle durdurmayı engellemez. Yeniden açmada tam doğrulama zorunludur.

## Mobil bağlantı ve yeniden deneme

- İstek kimliği ve tercihler göndermeden önce hesaba özel yerel kayda yazılır. Ağ sonucu belirsizse aynı kimlik korunur; yeni bir aramayla sessizce değiştirilmez. Gizli araç verisi cihazda saklanmaz.
- Tekrarlanan dokunmalar aynı uçuş halindeki isteği paylaşır. Gönderim beklerken form değişse bile ilk isteğin tercihleri değişmez. Çevrimdışı veya yerel kayıt yazımı başarısızken sunucuya başlangıç isteği gönderilmez.
- Uygulama öne geldiğinde ve bağlantı geri geldiğinde sunucuyla eşitlenir. Hesap değişikliği sonrası eski cevabın yeni hesabın durumunu değiştirmesi engellenir.
- Süre gösterimi sunucu zamanına ve monoton geçen süreye dayanır; telefonun duvar saati yetkili değildir. Eşitleme yokken süre uydurulmaz. Asıl bitiş kararı daima sunucudadır.
- `useBrokerageSearch` bağlantı katmanı varsayılan olarak devre dışıdır ve henüz bir oyun ekranına bağlanmamıştır. UI birleştirmesinde bekleyen isteği yeniden deneme, anlaşılır hata mesajları ve iptal isteğinin kimliğini koruma davranışları ekranlara bağlanmalıdır.

## Yönetim ve veri sınırları

Aday ekleme ve arama kontrolü sunucu uçları yönetici ve ikinci doğrulama gerektirir; eski revizyonla kaydetme engellenir. Adaylar değiştirilemeyen şablonlardır. Yayınlanmış karakter/ayar, katalog eşleşmesi, araç türü, ağırlık, kişilik aralıkları ve sahne dosyası doğrulanır. Bir yapılandırma en fazla 40 aday içerir. Başlangıç istekleri hız sınırına tabidir.

Bu adımda yeni havuz/özellik kontrol formu yönetim ekranına eklenmedi. Yetkili kontrol uçları hazırdır; özel saatler, kapsamlı havuz editörü ve operasyon araçları Adım 11'de birleştirilecektir. Üretim adayı veya kontrol kaydı oluşturulmadı.

Modelin katalog kimliği ve model referansı oturuma kopyalanır. Bu, 3D dosyasının byte düzeyinde değişmezliği veya cihazda başarılı çizildiğinin kanıtı değildir. Dosya sürümleme, erişilebilirlik ve görsel kalite kontrolleri içerik/entegrasyon adımlarında yapılacaktır. Yeni istek kayıtlarının saklama ve hesap silme politikaları yayın öncesi kontrol listesine dahildir.

## Doğrulama — 21 Ekim 2026

- Kök `npm run typecheck`: başarılı.
- `npm --prefix admin run build`: başarılı; tür kontrolü, üretim derlemesi ve başlangıç paket bütçesi geçti. Başlangıç paketi 345.627 bayt / gzip 107.385 bayt. Önceden bulunan ayrı 3D görüntüleyici parça büyüklüğü uyarısı sürüyor.
- Birleşik test seti: **9 dosyada 126/126 test başarılı**. Önceki 85 test, 20 yeni sunucu arama testi, 14 istemci istek/saat testi ve 7 bağlantı yaşam döngüsü testi.
- Test komutu: `npx vitest run convex/brokerageSearch.test.ts convex/brokerageAdmin.test.ts convex/brokerage.test.ts convex/purchases.test.ts convex/inspections.test.ts convex/vehicleOwnershipTransitions.test.ts convex/lib/vehicleDamage.test.ts hooks/api/useBrokerageSearch.test.ts lib/brokerageSearchClient.test.ts`.
- Sunucu testleri: yetki ve sahiplik, tek aktif arama, eşzamanlı başlatma, tekrarlanan istek, zamanlanmış tamamlanma/süre sonu, tam son tarih, gecikmiş geri dönüş, iptal, bakım, geçersiz yapılandırma, gizli veri koruması ve ekonomik tablolara yazmama.
- Mobil yaşam döngüsü testleri sahte bağlantı/depolama ve AppState düzeneğindedir. Gerçek iPhone/Android cihaz testi, canlı uçtan uca test veya yeni ekran görsel testi yapılmış sayılmaz.

## Dosyalar

- Sunucu: `convex/brokerage.ts`, `convex/brokerageSearchAdmin.ts`, `convex/lib/brokerageSearch.ts`, `convex/lib/brokerage.ts`, `convex/lib/brokerageValidators.ts`, `convex/schema.ts`, `convex/brokerageSearch.test.ts`.
- İstemci: `lib/brokerageSearchClient.ts`, `hooks/api/useBrokerageSearch.ts`, `shared/brokeragePlayerApi.ts` ve ilgili iki test dosyası.

## Sonraki adım

Adım 6: Onaylı karakter ve mekân planına göre AI sahneleri, ifade tutarlılığı, görsel dosya hazırlığı ve yönetim içerik bağlantıları. Gerçek pazarlık Adım 7, ekspertiz Adım 8, ücretli yetenek Adım 9, ödeme/teslim Adım 10, özel teklifler Adım 11 ve oyuncu ekranlarıyla birleştirme Adım 12 olarak korunmuştur.
