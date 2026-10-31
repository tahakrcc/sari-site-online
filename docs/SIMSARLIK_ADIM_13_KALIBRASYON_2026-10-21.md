# Simsarlık — Adım 13 ekonomi kalibrasyonu

Tarih: 21 Ekim 2026. Durum: yerel uygulama ve otomatik doğrulama; canlı havuz değişikliği veya cihaz kabulü değildir.

## Onaylanan hedef

Doğru ekspertiz ve iyi pazarlıkla çoğunlukla küçük kâr; acele veya kontrolsüz alımda belirgin zarar riski. Her araçta kâr garantisi yoktur.

## Gerçek üretim mekanizmasına uygulanan değişiklik

Mevcut adaylar yönetim tarafından girilen ilan fiyatı, gizli referans değer ve gizli taban fiyatını taşır. Arama bunları oturum başlangıcında sabitler; otomatik piyasa değerlemesi yapmaz. Bu nedenle yalnız test girdileri değiştirilmedi: yeni aday oluşturma API'sine isteğe bağlı `checked_margin_v1` fiyat profili eklendi.

- İlan fiyatı: kondisyon sonrası yönetim referansının %100–106'sı.
- Gizli taban: aynı referansın %75–83'ü.
- İki aralık içindeki konumlar 0–10.000 tam sayı parametreleriyle yönetimden belirlenir; sunucu fiyatı hesaplar.
- Yönetim fiyat önizlemesi `brokerageSearchAdmin.pricingQuote` ile alınır. `addCandidate` aynı hesaplayıcıyı kullanır; saklanan profil/fiyat uyuşmazlığı aktif havuza girişi engeller.
- Profil oturumda sabitlenir. Yalnız bu profilde, kapsamlı ekspertiz raporu gerçekten açıldıktan sonra kanıt isteyen diyalog seçeneği bir kez 25 pazarlık-marj puanı kazandırır. Bu, araç fiyatına doğrudan %25 indirim değildir. Toplam taviz puanı 30 sınırında kalır; gizli taban aşılmaz.
- Eski manuel adaylar ve devam eden eski görüşmeler değişmez. Yeni profil seçilmeden mevcut havuzun kalibre edildiği söylenemez.
- Referans değer hâlâ yönetimin doğrulaması gereken girdidir; görselden otomatik değerleme veya gerçek satış garantisi yoktur.

Pert/hasar ağırlıkları (55/20/10/10/5), herkese açık başlangıç ilan fiyatına bağlı sabit ekspertiz ücretleri ve sistem geri alımının edinim fiyatı tavanı değiştirilmedi.

## Ölçüm yöntemi ve sınırları

`convex/brokerageCalibration.test.ts`: 3 seed × 2 havuz × 2 yetenek seviyesi × 10.000 = 120.000 deterministik stres örneği. Seed'ler: 42, 20261021, 98173. Üretimde kullanılan fiyat, diyalog/taviz, teklif eşiği, piyasa tahmini, ekspertiz ücreti, onarım şansı ve sistem geri alım yardımcıları çağrılır.

Varsayımlar:

- Normal referans aralığı 250 bin–1,5 milyon; özel havuz 500 bin–5 milyon TL.
- Olası yeniden satış, kondisyon sonrası referans çevresinde ±%8; gerçek oyuncu talebi veya satış süresi modellenmez.
- Sınıflara göre onarım stres maliyeti referansın %0/%4/%10/%25/%50'sidir. Bunlar gerçek havuz ölçümü değil, açık simülasyon varsayımlarıdır.
- Kontrollü strateji kapsamlı ekspertiz yapar, pert raporu çıkan aracı eler; erişilebilir doğrudan konuşma → kanıt → sabırlı konuşma yolunu izler. Yalnız satıcı karşı teklifi + ekspertiz + rapordaki onarım, oyuncuya gösterilen piyasa tahmini orta değerini aşmıyorsa alır. Gizli referans karar girdisi değildir.
- Reddedilen fırsatların ödenmiş ekspertiz ücretleri toplam net sonuca dahildir. Kontrollü alım için her zaman kâr seçimi yapılmaz.
- Kontrolsüz strateji ilan fiyatından incelemeden alır; gerekli onarım ve pert onarım başarısızlığı/hurda sonucu hesaba girer.
- Doğrudan satışta %2 satış ücreti hesaplanır. Ek ücretli ilan kotası, yetenek geliştirme yatırımının amortismanı, başlangıç sermayesi/likidite kısıtı ve piyasa bekleme süresi bu çalışmanın kapsamında değildir.

## Sonuçlar

Aralıklar üç seed'in en düşük–en yüksek sonuçlarıdır. Kârlı alım oranı yalnız satın alınan araçlar içindir; toplam net sonuç ayrıca reddedilen ekspertizleri de içerir. Medyan, net kârın referans değere oranıdır; yatırılan paranın getirisi olarak okunmamalıdır.

| Havuz / seviye | Kârlı alım oranı | Medyan net / referans |
| --- | ---: | ---: |
| Normal / 1 | %73,92–75,23 | %3,65–3,76 |
| Normal / 10 | %91,74–92,07 | %7,88–8,03 |
| Özel / 1 | %75,73–77,30 | %3,96–4,18 |
| Özel / 10 | %92,60–93,37 | %8,25–8,44 |

Kontrolsüz alımda zarar oranı %89,21–89,93; medyan net/referans yaklaşık -%8,5. Kontrollü alımlarda da en kötü örnek yaklaşık -%14,1 zarar üretmiştir. Kâr garantisi yoktur.

Seviye 1 stratejisi fırsatların yalnız %28,79–30,62'sini, seviye 10 ise %46,78–49,04'ünü almıştır. Sık vazgeçme ve bekleme hissi cihaz/oynanış kabulünde ayrıca değerlendirilmelidir.

Her 10.000 fırsatta, reddedilenlerin ücretleri dahil toplam kontrollü net:

- Normal seviye 1: 14.722.868–20.037.053 TL.
- Normal seviye 10: 264.787.407–271.324.381 TL.
- Özel seviye 1: 206.332.559–225.509.086 TL.
- Özel seviye 10: 1.012.471.865–1.043.620.507 TL.

Bu toplamlar yüksek sermayeli sentetik toplu senaryodur; tek oyuncunun gelir tahmini değildir. Önceki `brokerageBalance.test.ts` temel duyarlılık çalışması korunmuştur; yeni profil eski havuza geriye dönük uygulanmış gibi gösterilmez.

## Doğrulama ve açık kapılar

- Gerçek 6 kişilik × seviye 1/10 testleri: aday oluşturma → arama → konuşma → ücretli kapsamlı ekspertiz → kanıt → karşı teklif → satın alma → doğrudan satış muhasebesi.
- Raporsuz kanıt engeli, tekrar isteğinin ikinci indirim vermemesi, taban sınırı, eski adayın değişmemesi, yönetim yetkisi ve bozulmuş profil doğrulaması kapsandı.
- 22 ilgili test dosyasında 284 test geçti. Ardından ek yönetim/profil güvenlik testiyle fiyat test dosyası 14/14 geçti; toplam kapsamdaki test sayısı 285 oldu. Repo TypeScript kontrolü temiz.
- Yeni fiyat/kanıt profili için gerçek QA ve cihaz akışı, yönetimin referans değer doğrulaması, havuz seçimi, pazar likiditesi ve uzun dönem oynanış kabulü hâlâ gereklidir.
- Bu çalışma canlı deploy, canlı seed veya mevcut oyuncu/bakiye değişikliği yapmadı. Geçici yerel QA hazırlayıcısı yalnız `/tmp/sari-brokerage-qa.OUAoQI` içindedir; uygulama deposuna dahil değildir.

Başlıca kaynaklar: `convex/lib/brokeragePricing.ts`, `convex/lib/brokerageNegotiation.ts`, `convex/brokerageSearchAdmin.ts`, `convex/brokeragePricing.test.ts`, `convex/brokerageCalibration.test.ts`.
