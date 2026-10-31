# Simsarlık — Adım 4: Admin taslak ve yayın temeli

Durum: Yerel uygulama ve otomatik doğrulamalar tamamlandı. Canlıya dağıtım yapılmadı. Kullanıcının “devam” mesajıyla Adım 5'e geçiş onaylandı; sonucu ayrı Adım 5 raporundadır.

## Yapılanlar

- Yönetim menüsüne Simsarlık sayfası eklendi. Sayfa ayrı yüklenir; başlangıç paketine alınmaz.
- Karakter/konuşma ve süre/yetenek ayarları ayrı sürümlenir. Yeni kayıt taslaktır; kaydetmek yayınlamak değildir.
- Taslak kaydetme beklenen revizyonu denetler. Başka yöneticinin güncellemesi eski form tarafından ezilemez; ekranda güncel hali yeniden yükleme sunulur.
- Yayınlama ayrıca onay ister ve sunucuda bütün kontrolleri yeniden çalıştırır. Yayınlanmış içerik düzenlenemez; yeni taslağa kopyalanır.
- Yönetici rolüne ek olarak mevcut panelin ikinci doğrulaması zorunludur. Anonim, normal oyuncu, doğrulanmamış/süresi dolmuş/kapalı yönetici oturumları engellenir.
- Değişiklik yapan yönetici, zaman, önceki/yeni revizyon, kaynak sürüm ve içerik/ayarların önceki/yeni hali denetim tablosuna yazılır. Mevcut yönetici hareketleri günlüğüne de özet eklenir.

## Editör ve yayın kontrolleri

Karakter: isim, mekân, altı kişilikten seçim, dürüstlük/sabır aralıkları, sahne görseli, başlangıç düğümü. Konuşma: NPC sözü, üç cevap, cevap hedefi ve altı yetenekten asgari seviye koşulu. Konuşma düğümünde teklif alanının açılacağı işaretlenebilir; anlaşma/ayrılma düğümü yolu sonlandırır.

Yayın kontrolleri: boş/uzun metin, geçersiz veya yinelenen kimlik, tam üç cevap, eksik hedef, erişilemeyen düğüm, döngü, başlangıç seviyesinde ilerlenemeyen konuşma ve sekiz turu aşan yol. Önizleme seçilen ayar sürümünün daha kısa tur sınırını da kontrol eder.

Ayarlar: arama alt/üst süresi, yeniden arama beklemesi, fırsat/görüşme süresi, en fazla tur, bağlantı etkisi ve dokuz yetenek yükseltme maliyeti. Negatif, sonlu olmayan, ters aralıklı veya izin verilen sınırı aşan değerler yayınlanamaz. Eksik taslak saklanabilir; yayın kontrolünden geçemez.

## Salt okunur önizleme

Yönetici bir ayar ve içerik sürümü seçer. Altı yetenek seviyesini değiştirir ve konuşma seçenekleriyle ilerler; yetenek koşulu karşılanmayan cevap kilitli kalır. Konuşma geçmişi ve baştan deneme vardır. Normal arama süresinin bağlantı seviyesiyle değişimi gösterilir.

Önizleme bir sorgudur: para, oyuncu araması, araç, işlem veya denetim kaydı oluşturmaz. Bütçe ve hasar bu adımda yalnızca örnek senaryo bağlamıdır; gerçek fiyat/hasar/ödeme simülasyonu değildir. NPC anlaşma düğümüne ulaşılması satın alma yapmaz.

## Doğrulama — 21 Ekim 2026

- Kök `tsc --noEmit`: başarılı.
- Admin `npm run build`: başarılı; admin tür kontrolü, üretim derlemesi ve başlangıç paket bütçesi geçti. Başlangıç JavaScript'i 345.627 bayt, gzip 107.385 bayt; sınırlar 360.000 / 115.000. Mevcut ayrı 3D görüntüleyici için büyük parça uyarısı sürüyor; bu adımın başlangıç paketine eklenmedi.
- `vitest run convex/brokerageAdmin.test.ts convex/brokerage.test.ts convex/purchases.test.ts convex/inspections.test.ts convex/vehicleOwnershipTransitions.test.ts convex/lib/vehicleDamage.test.ts`: **6 dosyada 85/85 test**. 24 yeni admin, 26 önceki Simsarlık temeli ve 35 mevcut oyun regresyonu.
- Admin testleri: tüm uçlarda yetki, ikinci doğrulama, taslak/yayın ayrımı, eski revizyon, yayın değişmezliği, kopyalama, önce/sonra denetim kaydı, görsel ve senaryo doğrulaması, beceri/tur sınırları ve önizlemenin ekonomik tablolara yazmaması.
- Gerçek sayfa bileşeni ayrı bir yerel test sunucusunda, yalnızca örnek verilerle açıldı. 1440 px ve 390 px görünüm kontrol edildi; yatay taşma yok. Taslak kaydı, kaydedilmemiş formda önizleme engeli, eksik görselde yayın engeli ve önizlemede yetenek kilidi denendi.
- UI test düzeneği `admin/tests/brokerage.*` dosyalarındadır. Üretim uygulamasına ithal edilmez; Convex bağlantısı açmaz. Sunucu testleriyle tarayıcı örnek veri testleri farklı kanıtlardır; canlı uçtan uca doğrulama yapılmış sayılmaz.
- İzole tarayıcıda ayrıca yayın onayı kutusu, yayın sonrası alan kilidi ve yeni taslağa kopyalama başarılı şekilde denendi. Geliştirme sırasında örnek veri modülü yenilendiğinde revizyon farkı uyarısı da görüldü; form güncel kaydı sessizce ezmedi.

Görsel kanıtlar: [masaüstü](../artifacts/simsarlik-admin-step4-desktop.png), [mobil](../artifacts/simsarlik-admin-step4-mobile.png).

## Sınırlar ve sonraki bağlantılar

1. Sahne şu anda mevcut depolama kimliğiyle seçilir. Yayında dosya varlığı, MIME türü (PNG/JPEG/WebP) ve 10 MB sınırı kontrol edilir. Yeni AI görsel üretimi/yükleme yönetimi Adım 6 kapsamındadır; piksel veya lisans denetimi iddiası yoktur.
2. İçerik listesi en son 50 sürümle sınırlıdır ve bu sınır ekranda belirtilir. Ayrıntılı denetim gezgini ve daha geniş içerik operasyonları sonraki yönetim entegrasyonlarıdır.
3. Bakım/aç-kapat politikası, gerçek arama ve zamanlayıcı Adım 5; fiyat etkileri ve kişilikli pazarlık Adım 7; hasar/ekspertiz Adım 8; ücretli yetenek geliştirme Adım 9; ödeme/araç teslimi Adım 10; özel saatler ve havuzlar Adım 11'de bağlanacaktır. Bu kapsamlar çıkarılmadı.
4. Yayımlama işlemi içerik kaydını sürüm olarak işaretler; özelliği oyunculara açmaz. Bu turda yalnızca yerel test verileri üzerinde denenmiştir.
5. Mevcut tablolara eklenen içerik/revizyon alanları isteğe bağlıdır. Eski eksik kayıt yeni yayın kontrolünden geçemez. Aktif oturumların verisi değiştirilmez.
6. API dosyaları elle değiştirilmedi. Admin tipleri backend sürümünden türetilen ortak tip üzerinden alınır; normal kod üretimi ve dağıtım ayrı yayın onayıyla yapılacaktır.

## Dosyalar

- Sunucu: `convex/brokerageAdmin.ts`, `convex/lib/brokerageContent.ts`, `convex/brokerageAdmin.test.ts`, `convex/schema.ts` içindeki eklemeler.
- Admin: `admin/src/pages/Brokerage.tsx`, `admin/src/pages/brokerage.css`, `admin/src/App.tsx`, `admin/src/Layout.tsx`, `shared/brokerageAdminApi.ts`.
- İzole UI doğrulaması: `admin/tests/brokerage.*`.

Sonraki adım: normal araç araması, süreler, tek aktif oturum ve uygulamaya geri dönünce devam etme.
