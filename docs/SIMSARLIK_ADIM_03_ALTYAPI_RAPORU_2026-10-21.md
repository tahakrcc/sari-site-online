# Simsarlık — Adım 3: Veri ve güvenlik altyapısı

Durum: Yerel altyapı tamamlandı ve test edildi; kullanıcı “devam” diyerek Adım 4'e geçişi onayladı. Canlıya uygulanmadı. Güncel devam: [Adım 4 raporu](SIMSARLIK_ADIM_04_ADMIN_RAPORU_2026-10-21.md).

## Adım sınırı

Bu adım, onaylanan altı yetenekli Simsarlık tasarımının veri, yetki ve durum temellerini kurar. Admin içerik yayını, gerçek arama üretimi, NPC diyalog motoru, ekspertiz, yetenek satın alma ve araç ödeme akışı kendi adımlarında bağlanacaktır. Ekran önizlemesi gerçek backend'e bağlanmaz.

## Güvenlik sözleşmesi

- Oyuncu kimliği oturumdan çıkarılır; istemcinin gönderdiği oyuncu kimliği yetki sayılmaz.
- Başka oyuncunun oturumunu okumak engellenir. Var olmayan kayıt ile yetkisiz kayıt aynı dış davranışı verir.
- Oyuncuya dönen alanlar açık izin listesidir. Gerçek hasar, satıcı tabanı, dürüstlük ve gizli kişilik parametreleri farklı özel kayıttadır.
- Durum değişimi sadece sunucu yardımcılarından yapılır. İstemciye genel “istediğin duruma geçir” işlemi verilmez.
- Durum revizyonu, beklenen önceki durum, süre sınırları ve tekrar istek kimliği denetlenir.
- Arama başlangıcındaki Çevre ve Bağlantılar seviyesi, görüşme başlangıcındaki altı yetenek anlık görüntüsünden ayrıdır.
- Aktif oturum işaretçisi ve işlem kaydı aynı veri işlemi içinde tutulmalıdır. Eski/terminal oturum yeniden ödeme veya yeni araç yaratamaz.
- Gelecekteki satın alma adımı gerçek muhasebe ve araç teslimini aynı işlemde tamamlamadan satın alındı durumu yazmamalıdır.

## Üretime uygulanmamış değişiklik planı

1. Yeni tablolar eklenir; mevcut dolu tabloların zorunlu alanları değiştirilmez. Bu adım için mevcut oyunculara zorunlu geri doldurma yoktur.
2. Yeni tabloların indeksleri oyuncuya ait aktif kayıt, sürüm ve oturum işlem kimliği sorgularını destekler.
3. İçerik/ayar yayınlama yetkisi ve doğrulaması Adım 4'te eklenecek. Taslak sürüm gerçek oyunda kullanılamaz.
4. Aktif arama oluşturma, zamanlayıcı ve kaldığı yerden devam Adım 5'te bu temele bağlanacak.
5. Hesap silme temizliği, finansal kayıt saklama, üretim anahtarı ve eski istemci uyumu oyun açılmadan tamamlanacak. Yeni tabloların varlığı bunların bittiği anlamına gelmez.
6. Bu turda `convex dev`, deploy, canlı seed, ortam değişkeni veya mağaza yayını yapılmaz. Dağıtım ancak ayrıca onaylanan yayın adımında gerçekleştirilir.

## Başlangıç kontrolü

Kod eklenmeden önce çalışma ağacında `tsc --noEmit` başarılı. Mevcut satın alma, ekspertiz, hasar ve sahiplik dosyalarından 35 test başarılı. Bunlar tüm oyunun veya canlı ortamın doğrulandığı iddiası değildir.

## Adım sonu doğrulaması

21 Ekim 2026 yerel doğrulaması:

- `tsc --noEmit`: başarılı, hata yok.
- `vitest run convex/brokerage.test.ts convex/purchases.test.ts convex/inspections.test.ts convex/vehicleOwnershipTransitions.test.ts convex/lib/vehicleDamage.test.ts`: 5 dosyada 61/61 test başarılı. Bunların 26'sı yeni Simsarlık testidir, 35'i mevcut akışların regresyon testidir.
- Yeni test kapsamı: anonim/başka oyuncu erişimi, kapalı/yasaklı hesap, arama sırasında bilgi gizleme, satıcı beyanı–gerçek hasar ayrımı, seviye ve ayar sınırları, normal/özel arama süresi, erken sonuç, eski revizyon, aynı isteği tekrar gönderme, farklı yükle aynı anahtar, ayrı yetenek snapshotları, son saniye görüşmesi, tam süre sınırı, terminal oturumu yeniden açamama, iptal/teknik hata bekleme davranışı, tek aktif oturum ve işlem geri alma, taslak/arşiv sürümü reddi, sürüm kilidi ve değişmeyen snapshot.
- Satın alma geçişinin ayrılmış olması, sekiz tur sınırı ve bekleyen inceleme kilidi de test edildi. Bunlar henüz uygulanmamış satın alma/ekspertiz iş akışlarının tamamlandığı anlamına gelmez.
- Şema değişikliğinde boşluk/diff kontrolü başarılı. Mevcut çalışma ağacındaki ilgisiz değişiklikler korunmuştur.

## Eklenen yerel yapı

| Parça | Görev |
|---|---|
| `convex/schema.ts` içindeki altı yeni tablo | Ayar sürümleri, içerik sürümleri, oyuncu yetenekleri, oturum, gizli araç gerçekliği ve tekrar istek kayıtları |
| `convex/lib/brokerageValidators.ts` | Altı yetenek, durumlar, ayarlar, satıcı beyanı ve güvenli dış yanıt sözleşmesi |
| `convex/lib/brokerage.ts` | Sayısal doğrulama, süre hesabı, sahiplik, güvenli yanıt, tek aktif oturum, sürüm kilidi ve işlemsel durum geçişleri |
| `convex/brokerage.ts` | Sadece sahibi tarafından okunabilen oturum sorgusu; oyuncuya açık yazma işlemi yok |
| `convex/brokerage.test.ts` | 26 yerel altyapı testi; gerçek para veya canlı kayıt kullanılmaz |

Arama sırasında araç ve satıcı bilgileri gösterilmez. Araç bulunmadan kapanan bir oturum da bu bilgileri açmaz. Bulunduktan sonra gösterilen alanlar satıcı beyanıdır; taban fiyat, gerçek kilometre, hasar, pert geçmişi, dürüstlük ve sabır dış yanıta eklenmez.

Sunucu yardımcıları `bulundu`, `görüşmeye başla` ve kapanış geçişlerini destekler. `Anlaşıldı` ve `satın alındı` veri durumları ayrılmıştır ancak bu adımın yardımcıları bunlara geçiş yapamaz. Diyalog ve finansal teslimat kendi adımlarında uygulanmadan ödeme veya araç yaratılmaz.

Yayımlanmış/arşivlenmiş sürümler değiştirilemez. Bir oturum ayarları ve satıcı kimliğini kendi kaydında sabitler. Sonraki admin işlemlerinin de bu korumaları kullanması gerekir; admin yayınlama işlemi bu adımda mevcut değildir.

## Kalan entegrasyon sınırları

- Oturumlar bu aşamada yalnızca test verileriyle doğrulanır; gerçek oyuncu araması oluşturacak uç henüz yoktur.
- Yardımcıların çağrıldığı gelecekteki oyuncu/admin işlemleri kendi yetki kontrolünü yapmak zorundadır; sunucu yardımcısı tek başına admin yetkisi vermez.
- Süre bilgisi saklanır ve geçişte denetlenir; zamanlayıcı ve uygulama geri dönüş davranışı Adım 5'e aittir.
- Üretilmiş API dosyaları elle değiştirilmedi. Dağıtım ve istemci bağlama sırasında resmi kod üretimi ayrıca yapılmalıdır.
- Bu doğrulama yerel altyapı içindir; cihaz, mağaza veya canlı ekonomi testi değildir.
