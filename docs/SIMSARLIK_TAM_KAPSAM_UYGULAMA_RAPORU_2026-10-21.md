# Sarı Araba — Simsarlık Tam Kapsam Uygulama Raporu

Tarih: 21 Ekim 2026  
Durum: Planlandı; uygulama başlamadı.  
Hedef platformlar: Android ve iPhone; yönetim için mevcut web admin paneli.  
Çalışma biçimi: Adım adım uygulama, her adım sonunda kanıtlı kontrol ve kullanıcı onayı.

## 1. Amaç ve kapsamın bağlayıcılığı

Oyuncu bir araç simsarı olarak araç arar, farklı mekânlarda NPC satıcılarla görüşür, kişiliklerine göre üç seçenekli konuşmalar yapar, araçların gizli kusurlarını araştırır ve mevcut oyun parasıyla satın alır. Aynı para birimiyle simsarlık yeteneklerini geliştirir. Belirli saatlerde özel araç havuzları kullanılabilir. Görünüşü iyi veya nadir bir araç ağır hasarlı ya da pert geçmişli çıkabilir.

Bu belge küçük bir ilk sürüm önerisi değildir. Aşağıdaki kapsamın tamamı teslimat hedefidir. Adımlar yalnızca uygulama sırasıdır; sonraki adımlardaki özellikler isteğe bağlı ek iş sayılmaz.

“Hatasız” hedefi; açık kabul koşulları, ekonomi ve güvenlik kontrolleri, otomatik testler ve iki mobil platformdaki manuel doğrulamalarla takip edilir. Henüz uygulanmamış sistem için hatasızlık garantisi veya tamamlanma iddiası verilmez.

## 2. Kesinleşmiş kullanıcı gereksinimleri

| Kimlik | Gereksinim |
|---|---|
| K01 | Sağdaki mevcut açılır/kapanır kısayol menüsüne ayrı Simsarlık düğmesi |
| K02 | Oyuncunun kendi isteğiyle Araba Ara işlemini başlatması |
| K03 | Aramadan sonra bekleme ekranı ve süre sonunda NPC araç fırsatı |
| K04 | Farklı mekânlar ve farklı kişiliklere sahip NPC satıcılar |
| K05 | AI ile hazırlanmış arka plan ve önde karakter |
| K06 | NPC başının yanında konuşma balonu; altta üç oyuncu cevap kutusu |
| K07 | Diyalogla ilerleyen pazarlık ve satın alma |
| K08 | Alımın mevcut araç alımında kullanılan oyun parasıyla yapılması |
| K09 | Pazarlık, ikna ve diğer simsarlık yeteneklerinin aynı parayla geliştirilmesi |
| K10 | Bazı saatlerde ekstra iyi/nadir araçların teklif havuzuna girmesi |
| K11 | Araçların gizli kusurlu, ağır hasarlı veya pert geçmişli olabilmesi |
| K12 | Admin panelinden zamanlama, içerik ve denge yönetimi |
| K13 | Kapsamın bütünü için adım adım uygulama ve doğrulama |

Önceki “günde rastgele saatlerde normal fırsat çıkar” tasarımı kaldırılmıştır. Normal arama oyuncu tarafından başlatılır; saat kuralı yalnızca özel havuzlara uygulanır.

## 3. Mevcut projeye bağlanma ve kanıt sınırı

Bu sohbet sırasında incelenen `components/ui/HomeShortcutRail.tsx`, Aktiviteler, TK Etkinliği ve Battle Pass için üç kısayol ve üç animasyon değeri içeriyor. Yeni düğme eklenirken yalnızca bir bağlantı eklemek yeterli değildir: animasyon sayısı, menü yüksekliği, basılabilir alan ve erişilebilirlik metinleri de güncellenmelidir.

İncelenen `app/activities.tsx` mevcut aktivite girişlerini içeriyor. Simsarlığın ana girişi kullanıcının istediği sağ menüdür; mevcut aktivite sayfasına ek bağlantı ana girişin yerine geçmez.

Araç satın alma, bakiye, rezervasyonlar, kapasite, onarım, hurdaya ayırma, bildirim ve admin yetkilendirmesinin tam bağlantıları henüz denetlenmedi. Bunlar Adım 1'de güncel kaynaklardan doğrulanacak; var olmayan bir entegrasyon hazır kabul edilmeyecek.

Çalışma alanında çok sayıda mevcut değişiklik var. Uygulama başlamadan ilgili değişikliklerin sınırları belirlenmeli; kullanıcıya ait değişiklikler korunmalı. Kod yazılmadan önce proje talimatındaki Expo v57 belgeleri; Convex çalışmasından önce `convex/_generated/ai/guidelines.md` okunmalı.

## 4. Ekranlar ve gezinme

### 4.1 Sağ kısayol

- Ad: Simsarlık; anlaşılır araç/anahtar veya el sıkışma simgesi.
- Yeni bulunan araç için nokta veya sayı; görüşme varsa devam durumu.
- Özel saat açıkken ölçülü bir özel fırsat göstergesi; sürekli yanıp sönme yok.
- Kapalı menüde gizlenen düğmeler dokunma ve ekran okuyucu odağı almamalı.
- Dördüncü düğme küçük cihazlarda ekran dışına taşmamalı; alt gezinmeyle çakışmamalı.

### 4.2 Simsarlık merkezi

Fırsatlar, Yetenekler ve Geçmiş bölümleri bulunur. Fırsatlar içinde mevcut bakiye, Araba Ara, aktif arama/görüşme ve varsa özel saat bilgisi gösterilir. Buton durumları: hazır, aranıyor, araç bulundu, görüşme sürüyor, kısa bekleme, bakımda.

### 4.3 Arama tercihleri

Bütçe, araç türü ve normal/masraflı/karışık araç tercihleri desteklenir. “Normal” temiz araç garantisi değildir; bu anlam metinde açık olmalı. İlgili havuz yoksa seçenek devre dışı bırakılır. Oyuncunun bütçe tercihi para rezervasyonu oluşturmaz.

### 4.4 Bekleme ekranı

Mekân/harita görseli, arama ilerlemesi, sunucu bitişinden hesaplanan kalan süre ve “Arka planda ara” eylemi bulunur. İlerleme metinleri görsel anlatımdır; gerçek olmayan bağlantı veya oyuncu aktivitesi iddiası taşımaz. Ekrandan çıkmak aramayı iptal etmez.

### 4.5 Bulunan fırsat

Mekân, satıcı, araç özeti, satıcının istediği bedel, ziyaret süresi ve “Satıcıya git” gösterilir. Doğrulanmamış kondisyon veya kilometre iddiası satıcı beyanı olarak etiketlenir. Vazgeçme ve yeniden arama koşulları açık gösterilir.

### 4.6 Görüşme sahnesi

Arka planda mekân ve doğru araç; önde karakter; başının yanında konuşma balonu. Alt bölümde üç büyük cevap kutusu, araç bilgisi, bakiye, satıcı tavrı ve görüşmeden ayrılma erişimi vardır. Satıcının gerçek taban fiyatı veya dürüstlük puanı gösterilmez.

Üç kutu konuşma turu içindir. İnceleme sonucu, ödeme onayı ve tamamlanmış görüşme gibi ara/son ekranlarda zorunlu olarak üç diyalog seçeneği gösterilmez. Yetenek gerektiren seçenek kilitli gösteriliyorsa turda ilerlemeyi sağlayan kullanılabilir alternatif mutlaka bulunur.

### 4.7 Araç dosyası ve inceleme

Teknik özellikler, satıcı beyanları, doğrulanan bulgular, bilinmeyen alanlar, yapılan incelemeler ve masraflar ayrı gösterilir. Oyuncu araç dosyasından aynı konuşma turuna döner.

### 4.8 Anlaşma ve geçmiş

Alım özeti: ilk fiyat, son fiyat, doğrulanan hasar, bilinmeyen alanlar, önceden ödenmiş inceleme giderleri, toplam edinme maliyeti ve alım sonrası bakiye. Geçmişte başarılı/başarısız/ayrılınan/süresi dolan görüşmeler, satın alınan araç ve işlem bağlantısı bulunur.

## 5. Arama ve süre kuralları

1. Araba Ara isteği sunucuda kimlik, aktif arama, bekleme, havuz ve özellik durumu açısından doğrulanır.
2. Tek aktif arama veya görüşme kuralı uygulanır. Tekrar dokunma aynı aramayı döndürür.
3. Kullanılan ayar sürümü, tercihler, özel havuz uygunluğu, başlangıç ve bitiş zamanları kaydedilir.
4. NPC, araç gerçekliği ve rastlantısal sonuçlar sunucuda bir kez belirlenir; uygulama yenilenince yeniden çekilmez.
5. Normal koşulda geçerli arama süre sonunda bir NPC bulur. İçerik/havuz arızası oyuncuya “şanssızlık” diye yansıtılmaz; yeniden denenebilir teknik durum olur.
6. Arama bitişi istemci saatinden bağımsızdır. Uygulama kapanabilir, başka cihaza geçilebilir.
7. Bildirim yardımcıdır; gönderilememesi aramanın tamamlanmasını engellemez.
8. Bulunan fırsatın ziyaret süresi vardır. Süresi içinde girilen görüşmeye ayrı tamamlanma süresi verilir.
9. Görüşme, ekspertiz ve ödeme süreleri birlikte tanımlanır. Ekspertize süre yetmiyorsa ücret alınmadan engellenir veya önceden belirlenmiş tek seferlik süre uzatımı uygulanır; sonradan keyfî karar verilmez.
10. Normal ayrılma, iptal, teknik hata ve sürenin dolması ayrı sonuçlardır. Yeniden arama beklemesinin hangi sonuçlarda uygulanacağı panelde açık ayardır.

Önerilen başlangıç değerleri: arama 30–90 saniye; görüşme 5–8 tur ve yaklaşık 2–4 dakika; görüşme üst süresi 10 dakika. Bunlar kesinleşmiş ekonomik kurallar değildir. Ziyaret süresi, yeniden arama beklemesi ve ücretler Adım 1'de karara bağlanır.

## 6. Özel saatler ve araç havuzları

- Normal arama özel saat dışında da çalışır.
- Admin gün, başlangıç/bitiş, saat dilimi, araç havuzu, ağırlık/olasılık ve oyuncu sınırı belirler.
- Panelde Türkiye saati gösterilir; zamanlar sunucuda tutarlı biçimde saklanır.
- Özel havuz hakkı aramanın başlama anına göre alınır. Bitiş anında yeniden hesaplanmaz.
- Çakışan kampanyaların öncelik/birleşme kuralı açıkça belirlenir; aynı avantaj iki kez uygulanmaz.
- “Özel”, nadirlik veya fırsat niteliğidir. Temiz araç veya garantili kâr anlamına gelmez.
- Başlangıç tasarımı oyuncuya özel araç fırsatıdır; başka oyuncunun alımı mevcut fırsatı tüketmez.
- Oyuncu aynı aramadan yalnızca bir araç alabilir. Özel havuzların kişi başına sınırı sunucuda uygulanır.
- Çevrimdışı oyuncuya geçmiş saatlerin fırsatları sınırsız birikmez.

## 7. NPC karakter ve mekân sistemi

Mekân havuzu: sanayi, apartman önü/mahalle, köy/çiftlik, oto pazarı, küçük galeri, otopark. Her mekânın diyalog ve araç bağlamı tutarlı olmalı.

| Kişilik | Önceliği | Beklenen yaklaşım |
|---|---|---|
| Aceleci | Hızlı sonuç | Kısa, net, makul teklif |
| Aracına bağlı | Saygı ve güven | Dinleme, bakım geçmişine ilgi |
| Tecrübeli esnaf | Gerekçe ve piyasa | Masrafa dayalı tutarlı pazarlık |
| Şüpheci | Güvenilirlik | Açıklık ve tutarlı cevaplar |
| Konuşkan | İletişim | Sohbetten bilgi çıkarma |
| İnatçı | Karar kontrolü | Sabırlı, küçük adımlı görüşme |

Ek gizli özellikler: dürüstlük, sabır, güven, satış aciliyeti, araca bağlılık, pazarlık esnekliği. Kişilik ve dürüstlük ayrı eksenlerdir. Aynı karakter her seferinde aynı hasarı veya doğru cevabı garanti etmez.

Karakter için ad, görünüm, konuşma tarzı, mekân uyumu, izin verilen araç havuzları ve ifade görselleri tanımlanır. Nötr, memnun, şüpheli, kızgın ve anlaşmaya hazır ifadeleri hedeflenir. Gerçek kişileri taklit eden yüzler zorunlu değildir; özgün kurgu karakterler kullanılır.

## 8. Diyalog ve pazarlık motoru

Akış: tanışma → aracı tanıma → bilgi/inceleme → ilk teklif → itiraz/karşı teklif → anlaşma veya ayrılma. İnceleme ve soru sorma aşamaları diyalogla birbirine bağlanabilir; her karakter aynı düz çizgiyi izlemez.

Her seçenek metin, yaklaşım türü, yetenek koşulu, önceki bilgi koşulu, güven/sabır etkisi, fiyat etkisi ve sonraki sahne içerir. Sistem birden fazla makul yol destekler. Aynı taktiği tekrar etmek azalan etki yaratır. Aynı düğme konumu sürekli doğru cevap olmamalı.

Fiyat görüşmesi satıcının başlangıç bedeli, gerçek kabul alt sınırı, araç gerçekliği, edinilmiş bilgiler, kişilik, güven/sabır ve oyuncu yeteneklerini dikkate alır. Alt sınırın altına düşen veya negatif fiyat üreten sonuçlara izin verilmez. Yetenekler ve indirimler sınırsız üst üste eklenmez.

Rastlantı kullanılırsa görüşmeye/tura bağlı sunucuda sabitlenir; ağ tekrarında veya geri dönmede farklı sonuç üretilmez. Üç seçenek ve açıklayıcı ipuçları dışında gizli değerler istemciye gönderilmez.

Karakterin tavrı sözel ipuçlarıyla gösterilir. “Soruyu geçiştirdi” bir şüphe ipucudur; kesin pert teşhisi değildir. Görüşmeden çıkarken varsa tamamlanma süresi ve devam edebilme durumu açıklanır.

### Örnek, uygulama kuralı yerine geçmeyen senaryo

Satıcı: “Araç temiz, kapıda boya var. 680 bin istiyorum.”

1. “Hasar kaydına birlikte bakalım.”
2. “Direklerde işlem var mı? İncelemek istiyorum.” — Araç Bilgisi koşullu.
3. “620 bine bırakırsan bugün alırım.”

Satıcı soruyu geçiştirirse oyuncu ekspertiz isteyebilir, belirsizliğe göre teklif verebilir veya ayrılabilir. Ekspertizle şasi işlemi bulunursa bu bilgi sonraki fiyat seçeneklerine yansır. Satıcı bilgileri satın alma esnasında değişmez.

## 9. Araç gerçekliği, ağır hasar ve pert

Aracın gerçek durumu fırsat oluşturulurken belirlenir ve değişmez. Satın alma sonrasında yeni bir zar atılarak araç pert yapılmaz.

Gerçeklik alanları: model/varyant, yıl, gerçek kilometre ve satıcı beyanı, boya/değişen, şasi/yapısal durum, airbag, motor, şanzıman, hasar geçmişi, mevcut sürülebilirlik, onarım ihtiyacı. Pert geçmişi ile halen onarılamaz/hurda olma durumu aynı alan değildir. Oyundaki tam tanımları mevcut kondisyon sistemiyle eşleştirilir; kavramlar gelişigüzel birbirinin yerine kullanılmaz.

Satıcı beyanı, gerçek kayıt ve oyuncunun öğrendiği bilgi ayrı tutulur. İstemci yalnızca yetkili olduğu görünür bilgiyi alır; gizli gerçeklik veri yanıtlarında sızdırılmaz. Bilinmeyen alan temiz olarak işaretlenmez.

Hasarlar birbirini tutmalı: araç görseli, model/yıl, rapor, mekanik durum ve fiyat hesabı çelişmemeli. Satıcının yalan söylemesi bilinçli senaryo davranışıdır; veri tutarsızlığı değildir.

## 10. Araştırma ve ekspertiz

| Yöntem | Sonuç | Sınır |
|---|---|---|
| Soru sorma | Beyan ve çelişki ipuçları | Yanlış beyan mümkün |
| Görsel inceleme | Görünür parça/hasar bulguları | Tüm gizli hasarı kapsamaz |
| Kayıt sorgulama | Oyundaki kayıtlı geçmiş | Mekanik sağlığı garanti etmez |
| Kapsamlı ekspertiz | Kapsamındaki kesin gerçek durum | Kapsam ve ücret önceden açıklanır |

Kapsamlı ekspertiz, oyunda modellenen pert/ağır hasar ve şasi durumunu kesin ortaya çıkarmalı. Kapsam dışı bilgi “bilinmiyor” kalır. Araç Bilgisi yeteneği inceleme seçeneklerini ve yorumları geliştirir; ücretli kesin raporu anlamsızlaştıran rastgele sonuç üretmez.

Ücret onaydan önce görünür. Sonucun erişilebilir olması ve ücret kaydı birlikte güvenceye alınır. Aynı incelemenin tekrar isteği yeniden ücret kesmez. Teknik hata sonucu veremiyorsa ücret alınmamalı veya kayıtlı telafi işlemiyle iade edilmeli. Geçerli rapordan sonra alımdan vazgeçilmesi ücret iadesi doğurmaz; bu koşul önceden gösterilir.

NPC incelemeyi reddedebilir. Bu, kesin hasar kanıtı değildir; oyuncuya risk ve ayrılma seçeneği sunulur. Kesin kusur bulgusu elde edildiğinde sonraki konuşmalarda ve alım özetinde korunur.

## 11. Yetenekler ve gelişim

| Yetenek | Etki | Sınır |
|---|---|---|
| Pazarlık | Gerekçeli teklif ve indirim seçenekleri | Satıcının gerçek alt sınırını aşamaz |
| İkna | İtiraz karşılama, bilgi/inceleme izni seçenekleri | Her satıcıyı ikna garantisi yok |
| İnsan Okuma | Kaçamak cevap ve tavır ipuçları | Gizli hasarı doğrudan teşhis etmez |
| Araç Bilgisi | Teknik soru ve inceleme seçenekleri | Bilinmeyeni otomatik temiz saymaz |
| Piyasa Bilgisi | Daha dar değer/onarım tahmin aralığı | Kesin satış ve kâr garantisi yok |

- Yükseltmeler mevcut araç alımındaki oyun parasıyla yapılır; yeni zorunlu para birimi yok.
- Her seviyenin maliyeti ve somut etkisi önceden görünür; alım sonrası bakiye gösterilir.
- 1–10 seviye öneridir; seviye eğrisi ve üst sınır denge adımında kesinleşir.
- Görüşme başında yetenek anlık görüntüsü alınır. Görüşme sırasında yapılan yükseltme sonraki görüşmede etkili olur ve kullanıcıya belirtilir.
- Yükseltme tekrarı, eşzamanlı alım ve farklı cihaz istekleri fazla harcamaya yol açmamalı.
- Üst seviyede para kesilmez. Yetersiz bakiyede seviye değişmez.
- Kendiliğinden eklenen zorunlu XP, eğitim bekleme süresi veya reklam şartı yoktur.

## 12. Ekonomi ve araç teslimi

Anlaşma ile ödeme iki ayrı adımdır. Oyuncu toplamı görüp açık satın alma onayı verir. Sunucu oyuncunun sahipliğini, görüşme durumunu/süresini, kayıtlı kabul fiyatını, harcanabilir bakiyeyi ve mevcut kapasite kurallarını yeniden doğrular.

Tek işlemde: oyun parası düşer, tek araç oluşturulur/aktarılır, sahiplik belirlenir, edinme tarihi atanır, finansal geçmiş yazılır, görüşme satın alındı durumuna geçer. Teknik uygulama bunu atomik veya eşdeğer güvenli bir işlem sınırıyla sağlamalı. Başarısız sonuçta para/araç yarım kalmaz.

Tekrarlanan başarılı satın alma isteği önceki işlem sonucunu döndürür. İstemciden fiyat veya hasar gerçeği kabul edilmez. Başka alışverişte harcanan ya da rezerve edilen para tekrar kullanılamaz. Fırsat süresi içinde yeterli parayı bulmak için uygulama dışına çıkılabilir; fiyatın geçerlilik süresi değişmez.

Toplam edinme maliyeti = araç bedeli + bu fırsata ait ücretli sorgu/ekspertiz giderleri. Onarım ayrı gider olarak izlenir. İlk istek fiyatından indirim kâr değildir. Gerçekleşen kâr ancak satış bedeli ve ilgili maliyetlerin tutarlı muhasebesiyle gösterilir.

NPC alımlarında ödenen para sistemden çıkar; normal oyuncular arası para transferi gibi çift taraflı kullanıcı bakiyesi üretilmez. Sisteme giren araç miktarı, tahmini yeniden satış kazancı ve yeteneklere çıkan para birlikte izlenir. Tekrar arama ucuz araç üretim makinesine dönüşmemeli; ayarlanabilir süre/sınır ve fiyat dağılımı test edilir.

## 13. Alım sonrası yaşam döngüsü

- Araç mevcut envanter/galeri akışına girer; doğru edinme tarihi ve kaynak bilgisi korunur.
- İnceleme, onarım, satış, hurda işlemleri mevcut yetki ve uygunluk kurallarına bağlanır.
- Hasar geçmişi onarımla silinmez; onarılmış durum ayrıca tutulur.
- Doğrulanmış ağır hasar sonraki satışta gizlenemez. Bilinmeyen alanlar yalancı “temiz” beyanına dönüşmez.
- Süresi dolan/ayrılınan fırsattan araç edinilemez.
- Elde edilmiş ekspertiz raporu oyuncunun geçmişinde kalır.
- Özel sistem aracı veya hurda durumları mevcut koleksiyon, yarışma, takas ve satış uygunluk kurallarını atlayamaz.

## 14. AI görsel üretim ve mobil sunum

Katmanlar: yazısız mekân, şeffaf karakter/ifadeler, gerçek araçla eşleşen araç görseli, uygulamada çizilen balon ve cevaplar. Balon yazıları ve butonlar görsele gömülmez.

Her sahne için baş/balon konumu ve güvenli metin bölgesi tanımlanır. Dar/geniş telefonlarda yüz ve cevaplar kesilmez. Uzun Türkçe metin, büyük yazı ayarı ve Android alt gezinme alanı test edilir. Görseller yüklenemezse konuşma ve seçenekler kullanılabilir kalır; nötr yedek görsel gösterilir.

Görseller önceden hazırlanır, optimize edilir ve admin tarafından onaylanır. Her görüşmede yeniden AI üretimi zorunlu değildir. Başlangıç içerik hedefi altı mekân türü, altı kişilik ailesi ve her karakter için beş ifade; kesin karakter sayısı/içerik matrisi Adım 2'de onaylanır. Aynı karakterin ifadelerinde yüz, kıyafet ve görsel dil tutarlı olmalı.

Diyaloglar sürümlü senaryo motorundan gelir. AI içerik hazırlamaya yardım edebilir; canlı fiyat, para ve araç kararlarını dil modeli vermez. Gereksiz video/ses zorunluluğu yoktur; hafif ifade geçişleri, yazma efekti ve azaltılmış hareket desteği yeterlidir.

## 15. Admin paneli

### 15.1 Genel ayarlar

Özelliği aç/kapat; yeni aramaları durdur; arama süresi aralığı; yeniden arama beklemesi; ziyaret/görüşme süresi; eşzamanlılık; varsa günlük sınırlar. Bakımda mevcut görüşmelerin devam/iptal politikası açık olmalı.

### 15.2 İçerik yönetimi

NPC, kişilik, dürüstlük dağılımı, mekân, ifade görselleri, diyalog düğümleri, üç seçenek, koşullar, fiyat etkileri, araç ve hasar havuzları. Kaydetmek yayınlamak değildir: taslak → doğrulama → önizleme → yayın akışı olmalı.

### 15.3 Ekonomi ve inceleme

Fiyat taban/tavan, araç gerçek durumuna göre değerleme, indirim sınırı, ekspertiz kapsam/ücret/süre, yetenek maliyet/etki tabloları. Negatif tutar, ters aralık, toplamı bozuk olasılık ve olanaksız koşullar yayınlanamaz.

### 15.4 Özel saatler

Gün/saat dilimi, tekrarlama, havuz, nadirlik ağırlığı, kişi başına haklar, çakışma önceliği, başlangıç/bitiş ve devre dışı bırakma. Özel etiketi kondisyon garantisi gibi kullanılamaz.

### 15.5 Önizleme ve denetim

Admin oyuncu gibi tüm yolları deneyebilir; farklı yetenek, bütçe ve hasarla senaryo önizler. Önizleme üretim parası/araç oluşturmaz. Değişikliklerde yapan kişi, tarih, önceki/yeni sürüm ve yayın kaydı tutulur. Admin olmayan kişi bu işlemleri yapamaz; mobil istemci gizli ayarlara erişemez.

### 15.6 İçerik sürümleme

Başlamış arama/görüşmeler içerik ve ekonomi sürümünü korur. Yeni ayar yeni aramalarda kullanılır. Kullanımdaki sürüm/görsel sert silinemez; arşivlenir. Acil kapatma ve telafi işlemleri ayrı yetkili, kayıtlı eylemlerdir.

## 16. Önerilen veri ve servis sınırları

İsimler taslaktır; Adım 1'de mevcut veri modeliyle doğrulanır.

| Kayıt grubu | Sorumluluk |
|---|---|
| Simsarlık ayar sürümleri | Süre, denge, fiyat ve uygunluk kuralları |
| NPC/mekân/içerik sürümleri | Kişilik, görsel ve diyalog ağacı |
| Araç/hasar havuzları | Uyumlu gerçek araç ve kondisyon üretimi |
| Özel zaman pencereleri | Özel havuz uygunluğu ve limitler |
| Oyuncu yetenekleri | Kalıcı seviye ve yükseltme kayıtları |
| Aramalar | Sahip, tercihler, durum, zamanlar, sabit sonuç |
| Görüşmeler | Tur, tavır, fiyat, yetenek snapshot, içerik sürümü |
| İnceleme ve bulgular | Kapsam, ücret, durum, oyuncuya açılmış bilgiler |
| İşlem bağlantıları | Bakiye hareketi, tek araç edinimi ve tekrar güvenliği |

Gizli araç gerçekliği ve NPC alt sınırları yalnızca yetkili sunucu işlemlerinde okunur. Her kullanıcı sorgusu sahibini doğrular ve yalnızca görünür alanları döndürür. Listelemeler sınırlı/sayfalı; aktif durum sorguları küçük; geçmiş ayrı yüklenir. Her saniye sunucu sorgusu yapılmaz; ekrandaki sayaç kayıtlı bitişten hesaplanır.

## 17. Durum geçişleri

Arama: `hazır → aranıyor → bulundu → görüşmeye aktarıldı`; alternatif sonlar `iptal`, `süresi doldu`, `teknik hata`.

Görüşme: `aktif ↔ inceleme bekliyor → anlaşma hazır → satın alındı`; alternatif sonlar `ayrıldı`, `satıcı bitirdi`, `süresi doldu`, `idari iptal`.

İnceleme: `talep → işlemde → rapor hazır`; hata durumunda `telafi bekliyor → telafi tamamlandı` gerekebilir.

- Sonlanmış durumdan aktif duruma istemci isteğiyle dönüş yok.
- Her cevap beklenen tur/revizyonla gönderilir; eski tur cevabı reddedilir.
- Süre sonu ile satın alma yarışında tek geçerli sonuç oluşur.
- Zamanlayıcı iki kez çalışırsa sonuç çoğalmaz.
- Görüşme kapatılmadan ikinci görüşme yaratılamaz.
- Uygulama arka plandan geldiğinde sunucu durumu okunur; eski seçenekler körlemesine uygulanmaz.

## 18. Kabul ve test matrisi

| Alan | Zorunlu doğrulama |
|---|---|
| Menü | Aç/kapa, dört düğme, küçük ekran, görünmez düğmeye dokunulamaması |
| Arama | Tek dokunma/çoklu dokunma, iki cihaz, kapat/aç, saat değiştirme |
| Arama sonucu | Aynı aramada aynı NPC/araç/hasar; geçerli havuzda sonuç bulunması |
| Süre | Sınır anları, özel pencere başlangıç/bitiş, ziyaret/görüşme ayrımı |
| Diyalog | Üç seçenek, geçerli yollar, kilitli seçenek, döngü/çıkmaz kontrolü |
| Kişilik | Aynı yaklaşımın farklı kişiliklerde tanımlı etkisi |
| Gizli bilgi | Diğer oyuncuya erişim yok; gerçek hasar/taban fiyat yanıt sızıntısı yok |
| Ekspertiz | Kapsam doğruluğu, kesin pert bulgusu, tek ücret, hata/telafi |
| Yetenek | Tek yükseltme, bakiye yeterliliği, tavan, görüşme snapshot |
| Pazarlık | Fiyat sınırı, tekrar cevap, azalan etki, yeteneklerin birleşimi |
| Ödeme | Çift dokunma/istek tekrarı, eşzamanlı harcama, tek araç/tek kesinti |
| Teslim | Model, kondisyon, sahiplik, edinme tarihi ve kapasite tutarlılığı |
| Sonraki satış | Hasar geçmişinin korunması, onarımın geçmişi silmemesi |
| Admin | Yetki, taslak/yayın, geçersiz ayar, önizlemede parasal işlem olmaması |
| Sürüm | Eski görüşmenin yeni ayar/görsel kaldırılmasından etkilenmemesi |
| Mobil | iPhone/Android güvenli alan, büyük yazı, uzun balon, dokunma boyutu |
| Ağ | Bağlantı kaybı, sonucu dönmeyen başarılı istek, devam, bozuk görsel |
| Ekonomi | Araç girişi, para çıkışı, alım başarısı ve yeniden satış kazancı dağılımı |
| Regresyon | Mevcut alım/satım, onarım, envanter ve sağ menünün çalışması |

Test raporları otomatik test, yerel derleme, simülatör, fiziksel cihaz ve canlı ortam kanıtını ayrı belirtmeli. Bir platformdaki sonuç diğerine aktarılmaz.

## 19. Adım adım uygulama ve onay kapıları

Her adım sonunda: değişen davranış, ilgili dosyalar, yapılan doğrulamalar, sonuç/kanıt, kalan sorunlar ve sonraki adım bildirilir. Kullanıcının son “devam tüm adımları sırayla yap” talebi, normal yerel uygulama adımları arasında tekrar onay bekleme koşulunu kaldırmıştır. Başarısız test varsa adım tamamlandı sayılmaz. Canlı dağıtım, gerçek veri işlemi ve mağaza yayını hâlâ ayrı onay gerektirir.

| Adım | Yapılacak iş | Tamamlanma ve onay için sunulacak çıktı |
|---|---|---|
| 1 | Güncel kaynak/ekonomi entegrasyon incelemesi, sayısal kararlar | Bakiye, kapasite, satın alma, hasar, onarım, bildirim ve admin bağlantı haritası; açık kararların kapanması |
| 2 | İçerik matrisi ve mobil ekran tasarımı | Tüm ekran/durumlar, altı kişilik ve mekân ailesi, AI görsel listesi; küçük iPhone/Android görünüm onayı |
| 3 | Veri modeli, yetki, sürümleme ve durum altyapısı | Sahiplik ve gizli veri testleri; geçerli/engellenen geçişler; üretime uygulanmamış değişiklik planı |
| 4 | Admin taslak, doğrulama, önizleme ve yayın temeli | Geçersiz içerik yayınlanamıyor; yetki ve sürüm testleri; önizleme gerçek ekonomiye dokunmuyor |
| 5 | Normal arama, süreler, arka plan ve devam | Tek arama, sabit sonuç, uygulama kapanınca devam; ağ/çoklu cihaz testleri |
| 6 | AI karakter/mekân üretimi ve sahne sunumu | Onaylı tüm görsel seti; balon/üç cevap, ifadeler, yüklenemeyen görsel ve erişilebilirlik kontrolleri |
| 7 | Kişilikli diyalog ve pazarlık | Tüm kişilik yolları, fiyat sınırları, tur tekrarları, çıkmaz/döngü kontrolleri |
| 8 | Gizli hasar, kayıt sorgusu ve ekspertiz | Gerçeklik/beyan/bulgu ayrımı, kesin rapor kapsamı, ücret/telafi ve bilgi sızıntısı testleri |
| 9 | Altı yetenek ve parayla gelişim | Tüm seviyeler/etkiler, maliyet tablosu, bakiye eşzamanlılığı ve snapshot testleri |
| 10 | Gerçek satın alma, muhasebe ve araç yaşam döngüsü | Tek kesinti/tek araç, kapasite, geçmiş, onarım ve sonraki satışa hasar aktarımı |
| 11 | Özel saatler, havuzlar ve limitler | Saat sınırları, kampanya çakışmaları, özel ama hasarlı araç senaryoları, admin raporları |
| 12 | Sağ menü, bildirim, geçmiş ve uçtan uca bağlama | Tüm girişler çalışıyor; aramadan sonraki satışa kadar Android/iPhone kanıtı |
| 13 | Tam kapsam dengeleme ve regresyon | Test matrisi sonuçları, ekonomi dağılımları, mevcut oyunda gerileme kontrolü; açık kritik hata yok |
| 14 | Dağıtım hazırlığı ve kontrollü açılış | Uyumlu backend/mobil/admin paketleri, özellik anahtarı, geri alma ve mevcut görüşme politikası; ayrı yayın onayı |

Adımlar arasında teknik bağımlılık nedeniyle hazırlık kodu gerekirse kapsam ve gerekçe o adımın başında belirtilir; tamamlanmamış özellik bitmiş gösterilmez. Hiçbir adım kalan kapsamı “sonraki sürüm” diye dışarı atmaz.

## 20. Adım 1'de netleştirilecek sayısal kararlar

- Arama süresi aralığı, yeniden arama beklemesi, ziyaret/görüşme süreleri.
- Normal arama ücretsizliği; varsa günlük limit ve limit sonrası davranış.
- Araç fiyat bantları, kondisyon/nadirlik dağılımları ve NPC fiyat alt sınırları.
- Gizli ağır hasar/pert oranları ve her incelemenin kesin kapsamı.
- Ekspertiz ücretleri/süreleri, ret davranışı ve süre uzatma kuralı.
- Altı yeteneğin üst seviyesi, seviye maliyetleri ve somut etkileri.
- Özel saatler, kampanya çakışma kuralı ve kişi başına özel haklar.
- Teknik hata/telafi, bakımda aktif görüşme ve içerik saklama politikası.

Bu kararlar kapsam eksiği değil, ölçüm ve kullanıcı kararı gerektiren denge parametreleridir. Rapordaki örnek rakamlar onaylı üretim ayarı değildir. Nihai değerler karar kaydına işlenmeden ilgili adım kapatılmaz.

## 21. Tam teslim tanımı

- K01–K13 gereksinimlerinin tamamı uygulanmış ve testlerle eşleştirilmiş.
- Normal arama, üç seçenekli karakter görüşmesi, gizli hasar, inceleme, altı yetenek, satın alma, özel saatler ve admin yönetimi birlikte çalışıyor.
- Güncel logo/oyun tasarımına uygun mobil ekranlar ve onaylı AI görselleri mevcut.
- Aynı işlemden çift para/araç oluşmuyor; gizli bilgi ve başka oyuncunun kayıtları erişilemiyor.
- Araç gerçekliği ve hasar geçmişi alım, onarım ve satış boyunca korunuyor.
- iPhone ve Android uçtan uca doğrulama kanıtları mevcut; yapılmayan cihaz testleri açıkça belirtilmiş.
- Açık kritik hata yok; kalan sorunlar varsa teslim raporunda görünür ve kabul kararı kayıtlı.
- Canlı yayın ancak ayrıca onaylanmış; yerel test sonucu canlı çalışıyor iddiası yerine kullanılmamış.

## 22. İlerleme kaydı

| Adım | Durum | Test/kanıt | Kullanıcı onayı |
|---|---|---|---|
| Rapor | Hazır | Gereksinim, akış, risk ve adım eşleştirmesi | İncelemeye sunuldu |
| 1 | Başlangıç karar seti kabul edildi | Entegrasyon ek raporu; 4 dosyada 35 mevcut test geçti | Kullanıcının “devam” mesajı; kalibrasyon koşulu korunuyor |
| 2 | Tam ekran AI sahnesi, kompakt panelsiz kontroller, altı yetenek ve elle teklif tasarımı onaylandı | Statik önizleme ve tarayıcı kontrolleri; yerel uygulama cihaz testi sonraki entegrasyon adımında | Kullanıcı: “tamamdır devam edelim” |
| 3 | Yerel veri, yetki, sürüm ve durum altyapısı tamamlandı | 26 yeni + 35 regresyon testi başarılı; tür kontrolü temiz; yayın yok | Kullanıcı “devam” diyerek Adım 4'e geçişi onayladı |
| 4 | Admin taslak, doğrulama, salt okunur önizleme ve yayın temeli yerelde tamamlandı | Birleşik 85 test; kök tür kontrolü ve admin derlemesi başarılı; izole masaüstü/mobil UI kontrolü; canlı dağıtım yok | Kullanıcı “devam” diyerek Adım 5'e geçişi onayladı |
| 5 | Normal arama, zamanlayıcı, tek aktif oturum ve mobil yeniden bağlanma katmanı yerelde tamamlandı | Birleşik 126 test; kök tür kontrolü ve admin derlemesi başarılı; oyuncu ekranı bağlantısı ve gerçek cihaz testi henüz yok; yayın yok | Kullanıcı “devam” diyerek Adım 6'ya geçişi onayladı |
| 6 | 37 temel görsel üretildi: 6 mekân, 30 ifade, 1 yedek zemin; ek 11 birleşik sahne korundu | 270 ifade/zemin/boyut kontrolü; hata, yeniden deneme, azaltılmış hareket, gecikmeli ifade ve satıcı geçişi geçti. 48 aktif dosya 113,25→8,37 MB. Gerçek cihaz, tam ekran okuyucu ve üretim görüşmesine bağlantı açık | Kullanıcı tüm adımları sırayla sürdürmeyi onayladı; görsel üretim tamam, entegrasyon kapısı kapanmadı |
| 7 | Altı kişilik, üç cevap ve elle teklif sunucu/istemci bağlantısı yazıldı | Revizyon, tekrar istek, fiyat tabanı, sabit karşı teklif ve yetki regresyonu geçti | Tüm adımlara devam |
| 8 | Gözle kontrol, kayıt, kapsamlı ekspertiz ve bir defalık izin isteme eklendi | Bilinmeyen alanlar null; ücret sınırları ve gizli referanstan bağımsızlık test edildi | Kullanıcı herkese açık fiyat bazlı sabit ücret dilimlerini seçti |
| 9 | Altı yetenek, 1–10 seviye ve iki sütun mobil kontroller eklendi | 54 yükseltme, bakiye ve snapshot testleri; 320/390/1280 px izole kontrol testi geçti | Çevre ve Bağlantılar dahil |
| 10 | Atomik alım, muhasebe, kalıcı hasar geçmişi ve onarım/satış maliyetleri eklendi | Tek ödeme/tek araç, kapasite, eşzamanlılık ve sonraki satış regresyonu geçti; gerçek cihaz kabulü açık | Yerel uygulama yetkisi |
| 11 | Özel saatler, kampanya kotası ve admin yönetimi eklendi | Saat sınırları, çakışma, iptal kotası; admin 390/1280 px izole testleri geçti | Canlı kampanya yayınlanmadı |
| 12 | Mobil rota, sağ menü, 3D giriş, ücret onayları, geçmiş ve bildirim altyapısı bağlandı | Mobil özellik varsayılan kapalı. İzole React Native Web kontrolleri geçti; iPhone/Android uçtan uca kabulü açık | Canlı olmadığı doğrulanmış geliştirme test kurulumu onaylandı |
| 13 | Yerel regresyon ve kalibrasyon tamam; pazar/cihaz kabulü açık | 22 dosyada 296 test; 120.000 kalibrasyon örneği. Ayrıntılar kalibrasyon raporunda | Doğru kontrol ve pazarlıkla çoğunlukla küçük kâr, kontrolsüz alımda belirgin zarar hedefi onaylandı |
| 14 | Yayın kapıları ve geri alma hazırlığı sürüyor | Canlı dağıtım, mağaza yayını, gerçek oyuncu seed'i veya commit yok | Canlı açılış ayrıca onaylanacak |

Adım 1 çıktısı: [Entegrasyon ve karar raporu](SIMSARLIK_ADIM_01_ENTEGRASYON_VE_KARAR_RAPORU_2026-10-21.md). Kalıcı pert geçmişi, NPC alım muhasebesi ve ekspertiz kapsamı için mevcut sistemde ek çalışma gerektiği tespit edildi. Oyun davranışı ve canlı ortam değiştirilmedi.

Adım 2 çıktısı: [Ekran ve içerik matrisi](SIMSARLIK_ADIM_02_EKRAN_VE_ICERIK_MATRISI_2026-10-21.md). Kullanıcının logo düzeltmesi işlendi: `brand-header.png` ve `brand-symbol.png` referans; eski altın renkli logo kullanılmayacak.

Önizleme: [Mobil ekran galerisi](simsarlik-preview/index.html). Önceki Adım 3–6 raporları tarihsel kanıtı korur; güncel Adım 7–14 durumu [entegrasyon ve kabul raporunda](SIMSARLIK_ADIM_07_14_ENTEGRASYON_VE_KABUL_2026-10-21.md), ekonomi sonuçları [kalibrasyon raporunda](SIMSARLIK_ADIM_13_KALIBRASYON_2026-10-21.md). Kodun yazılmış olması gerçek cihaz veya canlı yayın tamamlandı anlamına gelmez.

## Kullanıcı onaylı revizyon — altıncı yetenek ve görüşme tasarımı

- Altıncı yetenek **Çevre ve Bağlantılar**: 1–10 seviye; her ek seviye normal arama süresini %3 kısaltır, toplam üst sınır %27. Formül: temel süre × (1 − 0,03 × (seviye − 1)); sunucuda milisaniye hesabı yapılır. 60 saniye, seviye 10'da 43,8 saniyedir. 30–90 saniyelik temel aralık üst seviyede 21,9–65,7 saniye olur.
- Arama başlangıcındaki seviye sabitlenir; devam eden arama değişmez. Ücretsiz arama, tek aktif kayıt, 60 saniyelik yeniden arama beklemesi korunur. Özel saatleri/özel hakları veya aracın hasar, dürüstlük ve nadirlik dağılımını değiştirmez. Özel havuz aramasını hızlandırmaz. Etkinlik havuzu önce belirlenir, süre bonusu yalnızca normal havuza uygulanır.
- Diğer becerilerle aynı maliyetler: bir beceri 920.000; altı beceri toplam 5.520.000 oyun parası. Eğitim, arama ve satın almanın eşzamanlılığı test edilir. Hızlanan aramanın araç arzına etkisi Adım 13'te ölçülür.
- Yetenekler iki sütun × üç satır: Pazarlık/İkna, İnsan Okuma/Araç Bilgisi, Piyasa Bilgisi/Çevre ve Bağlantılar. Küçük ekranda kartlar dikey uzayabilir; başlık ve ücret kesilmez.
- Fırsat bulundu ekranında temsili düz çizim yerine katalogla eşleşen, sürüklenerek döndürülebilen gerçek 3D araç kullanılır. Model yükleme/hata durumu bulunur. Önizleme yerel Pejo 301 aday GLB dosyasını kullanır; canlı katalog eşleşmesi ayrıca doğrulanacaktır.
- Görüşmede AI mekân/satıcı görseli tüm telefon yüzeyinin arka planıdır. Başlık, NPC balonu, araç bilgisi ve alttaki cevap/teklif paneli bunun üzerinde yer alır. Küçük ekran ve klavye açılmasında içerik kayar; kontroller görsel uğruna kesilmez. Önceki sınırlı üst sahne tasarımı bu kararla değişmiştir.
- Çok turlu konuşma ve geçmiş korunur. Üç konuşma seçeneğine ek olarak pazarlık açıldıktan sonra oyuncu pozitif tam sayı tutar yazar. Geçersiz tutar, bakiye üstü teklif, süresi geçmiş veya eski tur isteği reddedilir. Doğrulama üretimde sunucuda yapılır; istemcinin gizli taban fiyatı bilmesi gerekmez.
- Yazılı teklifler de sekiz turluk sınıra dahildir. Aynı isteği tekrarlamak yeni teklif/ödeme yaratmaz. Kabul, karşı teklif ve ret kişilik, yetenek, bulgu ve sabit görüşme durumuna bağlıdır. Kabul otomatik ödeme değildir; ayrı satın alma onayı gerekir.
- V2 önizlemenin konuşmaları ve fiyat eşikleri yalnızca tarayıcıda çalışan örneklerdir; gerçek gizli durum/ekonomi motoru değildir. AI görseli bir örnek sahnedir, tüm karakter setinin üretimi tamamlanmış sayılmaz. Yeni logo korunur.
