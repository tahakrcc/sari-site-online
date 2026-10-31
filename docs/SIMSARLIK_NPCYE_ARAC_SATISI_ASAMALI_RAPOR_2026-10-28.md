# Simsarlıkta NPC'ye Araç Satışı — Aşamalı Uygulama ve Kontrol Raporu

Tarih: 28 Ekim 2026  
Durum: Plan; bu raporla özellik uygulanmış veya test edilmiş sayılmaz.  
Hedef: iPhone ve Android uygulamasında, garajdaki aracın süreli yolculuk ve görüşme sonunda NPC'ye satılabilmesi.  
Çalışma kuralı: **Her adım uygulanır, o adımın kabul kontrolleri kaydedilir, bulunan kusurlar giderilip yeniden kontrol edilir; ardından sonraki adıma geçilir.** Toplu olarak "hepsi geçti" denmez.

## 1. Ürün kararı ve mevcut sistemle sınır

Simsarlık merkezinde iki açık giriş olacak: **Araç Al** ve **Araç Sat**. Araç Al mevcut NPC satıcılardan araç edinme akışıdır. Araç Sat oyuncunun sahip olduğu bir araçla NPC alıcıya gitmesi, aracın durumunu anlatması ve pazarlık etmesidir. Aynı altı kurgu karakter (Emre, Kemal, Murat, Selim, Hasan, Orhan) alıcı rolünde de kullanılabilir; satış diyalogları ve fiyat kararları ayrı yazılır.

Garajdaki mevcut **Hızlı Sat** anında ve önceden hesaplanan bir teklif sunar. Yeni Simsarlık satışı zaman, görüşme ve anlaşmanın bozulma ihtimali karşılığında daha iyi fiyat şansı verir. İki yol aynı araç için aynı anda yürüyemez. Oyuncu satış yolculuğu başlamadan önce seçimini, beklemeyi ve olası sonuçları görür.

Mevcut kaynakta `app/brokerage.tsx` ile görüşme bileşenleri alım merkezli, `convex/brokeragePurchases.ts` satın alma mutasyonu, `convex/schema.ts` içindeki Simsarlık oturumları da alım odaklıdır. `app/vehicle/quick-sell/[id].tsx` ve `convex/quickSell.ts` ayrı hızlı satış yoludur. Araç gerçekliği araç kaydı ile kondisyon kaydında tutulur; satıcının sözü bu gerçeği değiştiremez.

### Bağlayıcı tasarım ilkeleri

- Kazalı ve kazasız araçlar dahil edilir. Ağır hasarlı/pert geçmişli araçlar otomatik dışlanmaz; fiyat ve alıcı davranışı duruma göre değişir. Parça amaçlı araç gibi özel durumlar ayrı alıcı ve fiyat davranışı gerektirir.
- Mevcut Hızlı Sat, ağır/onarılmamış hasarı reddediyor; Simsarlık satışında bu engel aynen kullanılmaz. Buna karşılık TK Jetonu koleksiyon aracı, arşiv kaydı ve başka devre kapalı özel araç kuralları ortak sahiplik kontrolünden geçirilir.
- Aracın gerçek durumu oturum başında sunucuda sabitlenir. Sohbette değiştirilen yalnızca **oyuncunun beyanıdır**.
- NPC'nin bildiği, tahmin ettiği ve ekspertizle doğruladığı bilgiler ayrılır. Görünmeyen hasar, görsel incelemede kesin öğrenilmiş sayılmaz.
- Karakterin konuşması önceki cevapları hatırlar. Aynı soruya farklı cevap, aynı baskı cümlesinin tekrarı ve kanıt sonrası düzeltme farklı tepkiler doğurur.
- Görüşme sonunda fiyat ve araç devri tek işlemde tamamlanır; çift dokunuş, iki cihaz veya ağ tekrarı ikinci satış/ödeme oluşturamaz.
- Satış ekranı mevcut alım akışındaki yüz ifadeleri, düşünme gecikmesi, harf harf yanıt ve erişilebilirlik davranışını korur; yeni metinler bunlara uyarlanır.
- 1.0.12 hedefi için uygulama ve sunucu uyumu doğrulanır; mağazada yayınlanmış veya incelemede olan bir sürümün davranışı yerel koddan varsayılmaz.
- Alım ve satım için günlük **tamamlanan işlem** hakları ayrı sayılır; ikisi de aynı yönetim panelinden ayarlanır. Araç alınmaz veya satılmazsa günlük hak düşmez. Tek aktif Simsarlık oturumu ve mevcut arama beklemesi devam eder.

## 2. Oyuncunun göreceği akış

1. Simsarlık → **Araç Sat** → garajdan uygun aracı seç.
2. Araç özeti: model, gerçek kondisyon, piyasa tahmini, Hızlı Sat karşılaştırması, istenen fiyat ve olası bekleme. Fiyat tahmini kesin teklif değildir.
3. **Alıcıya gidiliyor**: sunucu zamanına dayalı sayaç ve yavaş ilerleyen temsili rota. Farklı görüşmelerde rota/mekân çeşitlenir; mevcut oturuma dönüşte aynı rota korunur. Uygulamadan çıkmak süreyi sıfırlamaz.
4. Varış: NPC'nin adı, mekânı, alıcı tarzı ve görüşmeye kalan süre görünür. Görüşmeye gir veya vazgeç.
5. Sohbet: alıcı sorar, oyuncu cevaplar, beyanını düzenler, kanıt gösterir, fiyat önerir, karşı teklife cevap verir; alıcı kontrol veya ekspertiz isteyebilir.
6. Anlaşma özeti: ilk istenen fiyat, son fiyat, açıklanan ve doğrulanan durum, varsa oyuncunun ödediği isteğe bağlı rapor ücreti, net eline geçecek tutar, aracın garajdan çıkacağı bilgisi.
7. Oyuncunun son onayıyla satış tamamlanır. Sonuçta bakiye, işlem geçmişi, aracın yeni sahibi ve varsa Simsarlık geçmiş kaydı tutarlı görünür.

Satışta yön metni **Alıcıya gidiliyor**; mevcut alımda **Satıcıya gidiliyor** olur. "Müşteri aranıyor" gibi harekete aykırı bir metin kullanılmaz.

Araç Al ve Araç Sat girişlerinde kalan günlük işlem hakkı ayrıca görünür: örneğin "Bugün 2/3 araç alma hakkın kaldı". Görüşme başarısız olursa hak değişmez. Hakkı biten yönün yeni arama düğmesi devre dışı kalır; sıfırlanma zamanı gösterilir. Devam eden görüşme ve geçmiş ekranı açık kalır.

## 3. Beyan kartı ve durumun anlatılması

"Araç hakkında bilgi ver" seçeneği, aracın gerçek kaydından önceden doldurulan bir **beyan kartı** açar. Karttaki alanlar: kilometre, boyalı/değişen/hasarlı parça sayısı ve ilgili parça adları, hasar/pert geçmişi, şasi ve airbag, motor/şanzıman durumu, bilinen onarım ihtiyacı. Oyunda kayıt bulunmayan alan **bilinmiyor** olarak gösterilir; temiz diye doldurulmaz.

Oyuncu bu alanları üç düzeyde sunabilir: tam ve doğru açıklama, eksik/seçilmiş açıklama, gerçeğe aykırı açıklama. Örneğin 2 boyalı ve 1 değişen parçası olan araç için "Hiç işlem yok" diyebilir. Ekran, gönderilecek cümleyi onaydan önce gösterir. Düzenleme aracın gerçek kondisyonuna veya geçmişine yazılmaz; oturumun beyan kaydına yazılır.

Serbest metin yerine yapılandırılmış alanlar ve bağlama uygun hazır cümleler kullanılır. Bu sayede fiyat hesabı, çelişki tespiti, karakter tepkisi ve test kapsamı belirli olur. Aynı kayıt tekrar açıldığında oyuncunun gönderdiği son beyan korunur. Yeni kanıt çıktıktan sonra oyuncu beyanı düzeltebilir; NPC önceki sözü unutmaz.

## 4. Sohbet ve karar modeli

### 4.1 Konu kümeleri

| Konu | NPC sorusu / olay | Oyuncu seçenekleri | Sonuç |
|---|---|---|---|
| Açılış | Aracı neden satıyorsun? | Kısa açıklama, bakım hikâyesi, hemen fiyat | İlk güven ve sabır |
| Kilometre | Gerçek kullanım ne? | Doğru değer, yuvarlatılmış değer, yanlış değer, kayıt göster | Beyan/gerçeklik farkı |
| Kaporta | Boyalı/değişen var mı? | Karttaki gerçek sayıyı söyle, kısmını söyle, yok de | Görsel kontrol olasılığı |
| Kaza ve yapı | Hasar/şasi/airbag geçmişi? | Açıkla, kısmen açıkla, reddet/yanlış beyan | Güven ve ekspertiz olasılığı |
| Mekanik | Motor/şanzıman/onarım ihtiyacı? | Bilgiyi açıkla, deneme sürüşü öner, geçiştir | Teklif ve kontrol |
| Kanıt | Kayıt veya rapor var mı? | Mevcut kanıtı göster, oyuncu raporu yaptır, yok de | Bilgi kesinliği |
| Ekspertiz | Alıcı kontrol istiyor | Kabul et, önce mevcut kaydı göster, vazgeçirmeye çalış, reddet | Kabul, şartlı teklif, ayrılma |
| Fiyat | İlk teklif/karşı teklif | Kabul et, gerekçeli karşı teklif, bekle, ayrıl | Fiyat/sabır/görüşme sonu |
| Çelişki | Önceki söz bulguyla uyuşmuyor | Düzelt ve açıkla, kanıt sun, ısrar et, ayrıl | Güven kaybı veya toparlama |

Tur sınırı, süre ve kilitli seçenekler anlaşılır gösterilir. Kilitli yetenek seçeneği varsa her turda ilerleten açık seçenek bulunur. Oyuncu aynı cümleyi tekrar seçerse NPC önce hatırlatır, sonra sinirlenir, sonunda görüşmeyi kapatabilir. Ağ tekrarı veya hızlı çift dokunuş tekrar konuşma sayılmaz.

### 4.2 NPC'lerin satıştaki kimliği

| NPC | Alıcı önceliği | Ekspertiz yaklaşımı | Yanlış beyana tepki |
|---|---|---|---|
| Emre | Hızlı karar ve makul fiyat | Süre kısaysa atlayabilir | Oyalanırsa hızla ayrılır |
| Kemal | Bakım ve sahiplenme | Bakım kanıtını sever | Kişisel güveni kırılır, fiyatı düşürür |
| Murat | Teknik durum ve onarım maliyeti | Görsel/mekanik kontrolü güçlü | Somut çelişkiyi gösterip yeniden fiyatlar |
| Selim | Yeniden satış marjı | Kayıt/ekspertiz isteme eğilimi yüksek | Şüphe artar, anlaşmayı kesebilir |
| Hasan | Ayrıntılı sohbet | Tutarlı anlatımla ikna olabilir | Sonradan fark ederse uzun sorgular |
| Orhan | Sabit bütçe | Fiyat yükseldikçe kontrol ister | Baskıya inatlaşarak cevap verir |

Kişilik aynı sonucu garanti etmez. Araç değeri, gerçek durumu, beyan, önceki sözler, karakterin o oturumdaki bütçesi ve sunucuda sabitlenen olasılık birlikte karar üretir. Aynı oturum yenilendiğinde NPC'nin kararı değişmez. Cümle havuzu oturum ve bağlama göre çeşitlenir; başka bir sahnenin sözleri kullanılmaz.

### 4.3 Görüşmenin makul sonları

- Açıklık ve makul fiyat → anlaşma; NPC rapor isteyebilir veya istemeyebilir.
- Eksik beyan, fakat kusur fark edilmedi → yüksekçe teklif mümkün; başarı olasılığı ve üst fiyat sınırı dengelenir.
- Yanlış beyan kontrolle ortaya çıktı → açıklama/düzeltme turu, indirilmiş teklif veya ayrılma.
- Ekspertiz reddi → karaktere göre şartlı düşük teklif veya ayrılma; otomatik başarı yok.
- Çok yüksek fiyat, biten sabır, süre dolması veya oyuncunun ayrılması → satış yok; araç ve para yerinde kalır.
- Teknik hata → görüşme durumu ve son gönderilen beyan korunur; gerekirse güvenli yeniden deneme yapılır.

Örnek kısa dal: NPC "Değişen var mı?" diye sorar. Oyuncu gerçekte bir değişen varken "Yok" der. Murat bunu görsel kontrolde fark ederse "Sağ ön çamurluk değişmiş görünüyor. Bunu neden söylemedin?" diye sorar; oyuncu açıklayabilir, kayıt sunabilir veya ısrar edebilir. Murat'ın sonraki teklifi ve yüz ifadesi seçime göre değişir. Görüşme başlamadan gerçek durum yeniden üretilmez.

## 5. Ekspertiz, fiyat ve ekonomi

- Alıcı NPC'nin istediği ekspertiz ücretini oyuncudan kesmeyiz. Oyuncu satış öncesi **kendi raporunu** isteğe bağlı ve ücreti açıkça gösterilerek satın alabilir. Aynı rapor için tekrar ödeme alınmaz.
- Görsel kontrol yalnız görünür kusurları, kayıt sorgusu kayıtlı geçmişi, kapsamlı ekspertiz tanımlı kesin alanları ortaya çıkarır. Sonuçlar sonraki cümle ve fiyata taşınır.
- İlk istenen fiyat oyuncunun girişidir; NPC teklifi piyasa değeri, mevcut/önceki hasar, onarım ihtiyacı, karakter bütçesi, güven, acele ve ekspertiz sonucundan hesaplanır. Teklif değişimi ve alt/üst fiyat sınırları sunucuda uygulanır.
- Simsarlık satışının beklenen getirisi Hızlı Sat'a göre çekici olmalı; her zaman daha yüksek net fiyat garantisi verilmez. Özellikle ağır kusur ve başarısız yanlış beyan fiyatı düşürebilir.
- Aracı NPC'ye sattıktan sonra sahiplik sistem alıcısına geçer; uygun araçlar, aşağıdaki bekleme ve fiyat kurallarıyla **Sistem Pazarı** ilanı olarak oyuna geri döner. Oyuncunun satış onayı ile ilanın açılması iki ayrı işlemdir; araç aynı anda iki sahibin veya iki ilanın altında görünmez.
- Satış sonucu, alış maliyeti ve varsa önceki Simsarlık alımıyla ilişkilendirilir. Kâr/zarar ve görev istatistikleri çift sayılmaz; oyun parası gerçek para gibi ifade edilmez.
- Araç bir sistem kaynağından ucuza alınıp tekrar NPC'ye satılarak sınırsız para üretilememeli. Fiyat tavanı, önceki edinme bedeli ve piyasa değeri birlikte denetlenir; özellikle Simsarlık alımı → Simsarlık satımı ve Hızlı Sat karşılaştırması ayrı ekonomi senaryolarında ölçülür.
- İlk sürümde satış tamamlandıktan sonra rastgele, açıklanmamış geri ödeme/ceza yok. Yanlış beyanın temel riski görüşme sırasında yakalanma, indirim veya görüşmenin bozulmasıdır.
- Yeteneklerin satış tarafındaki etkileri açık ve sınırlıdır: Pazarlık daha iyi karşı teklif, İkna ekspertiz/itiraz konuşması, İnsan Okuma alıcı tavrı ipucu, Araç Bilgisi teknik açıklama, Piyasa Bilgisi değer aralığı. Hiçbiri kesin satış veya kusur silme sağlamaz.

### 5.1 NPC'den Sistem Pazarı'na dönüş

Oyuncudan alınan araç önce **sistem stoku** kaydına geçer. Piyasaya dönüş için önerilen başlangıç beklemesi **6–24 saat**; gerçek süre oturumdan bağımsız olarak sunucuda bir kez belirlenir. Satış tamamlandığı anda uygulamada yeni ilan görünmez. Böylece aynı aracın hemen geri alınması ve piyasanın bir anda aynı araçlarla dolması önlenir. Varsayılan olarak piyasada satılabilir durumdaki araçların tamamı sıraya girer; günlük ilan çıkış üst sınırı dolarsa sırada bekler.

- **Sürülür ve ilan verilebilir araç:** Mevcut gerçek kilometre, parça, hasar ve geçmiş kaydı korunarak Sistem Pazarı ilanı açılır. Oyuncunun NPC'ye söylediği yanlış beyan yeni ilanın gerçeği olarak kopyalanmaz.
- **Onarım gerektiren araç:** Sistem onarım kararı ve maliyeti ayrı kaydedilmeden temiz ilan açılmaz. Onarılabiliyorsa onarım sonrası güncel kondisyonla sıraya girer; onarılamıyorsa sırada bekler veya hurda yoluna ayrılır.
- **Parça/hurda aracı veya devri kısıtlı koleksiyon:** Normal oyuncu ilanına çıkmaz. Sistem stok/hurda sonucu geçmişte görünür; görünmez biçimde kopyalanıp yeniden üretilmez.
- **Fiyat:** İlan bedeli aracın güncel değerini, NPC'nin ödediği tutarı, varsa onarım ve piyasa işlem maliyetini dikkate alır. Aynı oyuncunun satıp yeniden alarak kârlı bir döngü kurabileceği fiyat üretilmez. Değerlemenin sınırları panelde ayarlanır; yüksek bedelle satılmış araç makul olmayan bir sistem ilanına zorlanmaz, stokta bekleyebilir.
- **Tek araç/tek ilan:** Kuyruk işlemi tekrar çalışsa da yeni araç veya ikinci aktif ilan açmaz. Sistem sahibi, sahiplik geçmişi, ilan sayıları ve oyuncuya açık arama sonuçları aynı kaydı gösterir.

Yönetim panelinde **Sistem Pazarı'na dönüş** anahtarı, gecikme aralığı, günlük çıkış üst sınırı, hangi kondisyonların uygun olduğu, onarım ve fiyat kuralları, bekleyen/çıkan/hurdaya ayrılan araç sayıları bulunur. Yönetici tek aracı manuel erteleyebilir veya kurallara uygun biçimde yayına alabilir; bu işlemler kayda geçer. Kapatma, oyuncudan satış yapılmasını durdurmaz; satılan araçlar sistem stokunda bekler.

### 5.2 Günlük tamamlanan işlem limiti: alım ve satım

**Önerilen ilk ayar:** Türkiye takvim gününde **3 tamamlanan araç alımı ve 3 tamamlanan araç satışı**. Bunlar iki ayrı sayaçtır; yönetim panelinde ayrı değiştirilebilir. Nihai değer Adım 0'da oyun ekonomisi ve mevcut işlem sıklığı ölçülerek kesinleştirilir. Aynı anda tek aktif Simsarlık oturumu kuralı sürer.

- Arama veya yolculuk başlatmak hak harcamaz. **Yalnızca başarılı satın alma ya da satışın araç devri ve para işlemiyle birlikte tamamlandığı anda** ilgili günlük sayaç bir artar. Oyuncunun iptali, NPC'nin ayrılması, sürenin dolması, anlaşma olmaması ve teknik hata hak harcamaz; dolayısıyla iade işlemi gerekmez.
- Yeni görüşme açılırken sunucu güncel limite göre tamamlanabilecek yer olup olmadığını kontrol eder. Görüşme sırasında panel limiti düşerse **başlamış görüşmenin tek işlem hakkı korunur**; yeni görüşmeler güncel limitten etkilenir. Son onayda sunucu bu hakkı ve aynı günün tamamlanan işlemlerini atomik olarak doğrular. Aynı istek kimliğiyle yeniden gönderim, çift dokunuş veya ikinci cihaz aynı işlemi ikinci kez saymaz.
- Oyuncu başarısız karşılaşmadan sonra yeniden deneyebilir; mevcut arama bekleme süresi ve sunucu istek hız sınırı korunur. Bu bekleme günlük hak olarak sunulmaz ve sırf sonuç beğenilmedi diye hak kesilmez.
- Gün sınırı **Europe/Istanbul saatine göre 00.00**'dır. Hesap sunucu zamanını esas alır; cihaz saati, saat dilimi veya uygulamayı silip kurma hakkı artırmaz. Haklar gün sonunda birikmez.
- Gece yarısını aşan görüşme, başladığı güne değil **işlemin tamamlandığı güne** sayılır. Oyuncu son onaydan önce o günün kalan hakkını yeniden görür.
- Panelden gün içinde limit yükseltilirse kullanılabilir hak yeni limitten tamamlanmış işlem sayısı çıkarılarak hesaplanır. Düşürülürse tamamlanmış kayıtlar silinmez, kalan hak sıfırın altına düşmez. Başlamış görüşmenin yukarıdaki hakkı saklı kalır; panel önizlemesi bu istisnayı yöneticilere gösterir.
- Kullanıcıya iki sayaç, sıfırlanma zamanı ve hakkın yalnızca başarılı işlemde düşeceği son onaydan önce gösterilir. Admin panelinde arama/görüşme denemeleri, tamamlanan alım/satımlar ve limit nedeniyle engellenen son onaylar ayrı izlenir.

### 5.3 Yönetim paneli sözleşmesi

Mevcut Simsarlık panelinde ayarların taslak, doğrulama ve yayın akışı vardır; satış için rastgele ayrı bir sabit/arka kapı eklenmez. Panelde **Alım**, **Satım**, **Ortak kurallar** bölümleri önerilir. Alım ve satımın açık/kapalı durumu, günlük tamamlanan işlem limitleri, yolculuk ve bekleme süreleri, NPC ağırlıkları, ekspertiz davranışları, fiyat sınırları ve satış diyalog sürümü görünür. Ortak kurallar tek aktif oturum ve günlük sıfırlama saatini açıklar.

Panel kaydında alan doğrulaması, yetki denetimi, taslak → yayın işlemi ve değişiklik geçmişi bulunur. Yayınlanmış ayarlar yeni oturumlarda geçerlidir; mevcut oturumun zamanları, NPC'si ve fiyat sınırları başlangıçtaki sürümden korunur. Paneldeki **önizleme** seçili örnek araç ve karakter için beklenen fiyat aralığını, günlük limit davranışını ve kapatma etkisini gösterir; gerçek oyuncu hesabında işlem yapmaz. Eski ayar sürümleri ve eski uygulama istemcileri için uyumluluk ayrıca sınanır.

Panel bağlantısı son adıma bırakılmaz: temel aç/kapat, alım/satım limiti ve ayar sürümü Adım 1'de yönetilebilir hâle getirilir; Adım 8'de ayrıntılı içerik, fiyat ve davranış kontrolleri tamamlanır. Mevcut yayınlanmış ayarlara yeni alan eklenirken eski sürümler için açık varsayılanlar sağlanır; eski uygulama sürümlerine tanımadıkları satış oturumu biçimi gönderilmez.

## 6. Aşamalı uygulama ve geçiş kapıları

### Adım 0 — Başlangıç ölçümü ve kararların sabitlenmesi

**Yapılacak:** Güncel alım, hızlı satış, araç kondisyonu, sahiplik, bildirim ve admin ayarları okunur. İki platformdaki mevcut Simsarlık ekranı ve desteklenen uygulama sürümleri kaydedilir. Kirli çalışma ağacındaki ilgisiz değişiklikler ayrı tutulur. Fiyat/süre ve önerilen 3+3 tamamlanan işlem hakkı için başlangıç değerleri ekonomik örneklerle belirlenir; nihai değerler panelde yönetilebilir tasarlanır.

**Kontrol:** "Şu an ne çalışıyor?" listesi, test hesabı, yerel/sunucu/canlı hedef ayrımı ve açık kararlar rapora eklenir. Özellikle aktif ilan, galeri anlaşması, takas, açık artırma, onarım ve hasarlı araç uygunluğu doğrulanır. Günlük hakkın yalnızca tamamlanan işlemde harcanması ve Türkiye saatiyle sıfırlanması mevcut alım davranışıyla karşılaştırılır.

**Geçiş koşulu:** Kaynak gerçekliği ve satışa uygunluk kuralları belirsiz kalmaz. Kod yazmadan önce proje talimatındaki Expo v57 belgeleri; Convex kodundan önce `convex/_generated/ai/guidelines.md` okunur.

### Adım 1 — Satış oturumu ve araç kilidi

**Yapılacak:** Satış yönü, kaynak araç kimliği, araç/koşul anlık görüntüsü, oyuncu beyanları, NPC bilgisi, yolculuk ve görüşme zamanları, revizyon ve sonuç alanları sunucuda tanımlanır. Alım oturumlarının eski kayıtları geçerli kalır. Araç başka satış yolunda kullanılıyorsa oturum açılmaz; aktif satış oturumu açılan araç geçici olarak ilan, takas, galeri, açık artırma, Hızlı Sat, tamir ve başka devirlerden korunur. İptal, süre sonu ve hata durumlarında kilit kaldırılır. Alım ve satımın ayrı günlük tamamlanan işlem sayaçları tasarlanır; araç/para devriyle aynı işlemde tek kez artmaları güvenceye alınır. Temel panel aç/kapat ve iki limit alanı bu adımda bağlanır.

**Kontrol:** Sahibi olmayan araç reddedilir; ilan/ihale/galeri/takas çakışması reddedilir; kazalı araç desteklenir; iki cihazdan aynı anda başlatma tek oturum döndürür; eski alım oturumları açılır. Oturum açıkken başka devir veya kondisyon değişikliği yapılamaz; oturum kapandığında kilit çözülür. 3/3 sınırı ayrı işler; iptal, anlaşmazlık ve teknik hata hak tüketmez; yalnız tamamlanan işlem sayılır; gece yarısı, panelden limit düşürme ve cihaz saatini değiştirme durumları sınanır. Eski ayar sürümü ve eski uygulama istemcisiyle uyum doğrulanır.

**Geçiş koşulu:** Bu kurallar otomatik testte ve yerel sunucuda geçer; beklenmeyen araç/bakiye değişimi yoktur.

### Adım 2 — Araç seçimi ve yolculuk

**Yapılacak:** Simsarlık merkezinde iki yön, her yönün kalan günlük tamamlanan işlem hakkı, uygun garaj araçlarının seçimi, fiyat girişi ve süreli "Alıcıya gidiliyor" ekranı eklenir. Rota oturum boyunca kararlı, farklı oturumlarda değişken olur. Arka plana geçiş, geri dönüş, bildirim ve iptal davranışı tanımlanır.

**Kontrol:** Uygulamayı kapatıp açınca sayaç/rota yeniden başlamaz; süre dolunca tek alıcı oluşur; satın alma akışının satıcı rotası bozulmaz; günlük hak bitince açıklama ve sıfırlanma zamanı görünür; küçük ekran, büyük yazı, iPhone güvenli alanı ve Android alt gezinme alanında düğmeler erişilebilir.

**Geçiş koşulu:** Otomatik zaman/tekrar testleri ile iPhone ve Android cihaz/simülatör ekran kontrolü geçer.

### Adım 3 — Beyan kartı

**Yapılacak:** Gerçek kondisyon karttan okunur; oyuncu kilometre, parça, kaza ve mekanik beyanını düzenleyip konuşmada gönderir. Gerçek kayıt ayrı saklanır. Bilinmeyen alan temiz sayılmaz. Önceki sözler oturumda korunur.

**Kontrol:** Doğru, eksik ve yanlış beyanın üçü de temsil edilir; araç/rapor gerçekliği hiç değişmez; yeniden girişte son beyan ve çelişki geçmişi korunur; ekran okuyucu alanları açıkça söyler.

**Geçiş koşulu:** Kaydedilen beyanla gerçek durumun ayrılığı sunucu testinde kanıtlanır; mobil formda klavye açıkken kaydırma ve onay çalışır.

### Adım 4 — NPC alıcı diyalogları

**Yapılacak:** Altı karaktere ayrı satış açılışı, soru havuzu, kabul/şüphe/öfke yanıtı ve bağlama uygun ses/yüz ifadesi bağlanır. Konu, önceki cevap ve tekrar sayısına göre dallanma kurulur. Anlamlı birkaç metin varyantı kullanılır; rastgele sözcük değişimiyle yapay çeşitlilik yapılmaz.

**Kontrol:** Her NPC için en az bir doğru, eksik ve yanlış beyan görüşmesi oynanır. Aynı sorunun tekrarı doğal tepki verir; yeni kanıt aynı sorunun gereksiz tekrarı sayılmaz; hızlı çift dokunuş iki tur oluşturmaz; yüz ifadesi sözle uyumludur.

**Geçiş koşulu:** Konuşma durum testi ve iki platformda görsel kontrol geçer; boş cevap, kilitli tur veya karakter/araç karışması kalmaz.

### Adım 5 — Kontrol ve ekspertiz dalları

**Yapılacak:** NPC'nin görsel kontrol, kayıt ve kapsamlı ekspertiz kararları; oyuncunun kabul/ikna/ret seçenekleri uygulanır. Her yöntemin öğrenebileceği gerçek alanlar sınırlandırılır.

**Kontrol:** Kusur yalnız uygun yöntemle ortaya çıkar; "ekspertize gerek yok" her seferinde kazanmaz; oyuncudan NPC ekspertiz ücreti kesilmez; oyuncu raporu için ikinci onay ve tek ücret vardır; rapor sonucu ve çelişki sohbetten çıkınca kaybolmaz.

**Geçiş koşulu:** Tüm kontrol sonuçları ve masraf kaydı testlerde tutarlıdır. NPC ekspertizi ücret kesmez; oyuncunun onaylayıp tamamladığı isteğe bağlı raporun ücreti satış başarısız olsa da kalır. Rapor üretilemeyen teknik hatada ücret alınmaz veya iade edilir.

### Adım 6 — Fiyat görüşmesi ve denge

**Yapılacak:** Karakter bütçesi ve kondisyon temelli teklif, oyuncu karşı teklifi, taviz, sabır, yetenek etkisi, fiyat sınırları ve görüşmeden ayrılma tamamlanır. Hızlı Sat ile kazanç/süre dengesi ölçülür.

**Kontrol:** Uç değerli fiyat, çok hasarlı araç, arka arkaya karşı teklif ve aynı tutarın tekrarı sınırları aşmaz. Fiyat negatif/sonsuz olmaz; NPC aynı oturum tekrar açılınca başka fiyat zarına dönmez. Sisteme satılmış veya Simsarlıkla alınmış aracın tekrar satışı sınırsız kâr döngüsü oluşturmaz. Görüşme sonu nedenleri anlaşılır görünür.

**Geçiş koşulu:** Ekonomi tablosu ve testler kabul edilir; fiyat sömürüsü veya garanti kâr yolu kalmaz.

### Adım 7 — Satışın tamamlanması ve muhasebe

**Yapılacak:** Son onay ekranı, tek işlemde araç devri, net para girişi, sistem stok/sıraya alma kaydı ve ilgili günün tamamlanan satış sayacını artırma, işlem/geçmiş/XP/görev bağlantıları eklenir. Mevcut alımın son işlemi de tamamlanan alım sayacını aynı güvenlikle artırır. Araç orijinal sahibinde değilse veya başka işlem başladıysa satış engellenir. Süre dolunca uygun stok aracını tek kez Sistem Pazarı'nda yayımlayan işlem eklenir.

**Kontrol:** Çift dokunuş, ağ tekrar denemesi ve iki cihaz aynı aracı yalnız bir kez satar ve günlük sayacı yalnız bir kez artırır; başarısız onay hiçbir satış bedeli/araç/hak değişimi yapmaz; başarılı satışta garaj, bakiye, günlük sayaç ve geçmiş aynı sonuca gelir. Sistem ilanı bekleme bitmeden açılmaz; bitince uygun araçtan bir ilan oluşur. Yanlış beyan ilanın gerçek kondisyonunu değiştirmez. Onarım gerektiren ve hurda araç normal ilana yanlışlıkla çıkmaz. Hasarlı araç ve daha önce Simsarlıkla alınan araç ayrıca denenir.

**Geçiş koşulu:** Sunucu işlemi testleri ve gerçek yerel mobil satış akışı geçer.

### Adım 8 — Yönetim paneli ve içerik yönetimi

**Yapılacak:** Mevcut Simsarlık yönetim panelinde alım/satım/ortak bölümleri düzenlenir. İki yönün günlük tamamlanan işlem limitleri, satış için aç/kapat, yolculuk süresi, NPC ağırlıkları, fiyat bandı, ekspertiz davranışı ve diyalog metinleri yönetilir. Ayrıca Sistem Pazarı'na dönüş gecikmesi, günlük ilan üst sınırı, kondisyon uygunluğu, stok/sıra görünümü ve tek araç yönetimi eklenir. Taslak/yayın sürümü aktif oturumları ortada değiştirmez. Alım tarafı ayarları istemeden etkilenmez. Denemeler ve tamamlanan işlemler panelde ayrı izlenir.

**Kontrol:** Panel değişikliği yeni oturuma uygulanır, sürmekte olan oturuma uygulanmaz; limit 0, artırma ve gün içinde düşürme test edilir; geçersiz limit/fiyat/süre/ekspertiz veya sistem ilanı ayarı yayınlanamaz. Satışı kapatma yeni satışları engeller, dönüşü kapatma ise sistemdeki araçları stokta tutar. Tek araç manuel yayına alma/erteleme yetki ve kayıt kontrolünden geçer.

**Geçiş koşulu:** Panelden yapılan yerel değişiklik gerçek yeni oturumda görülür; yetkisiz kullanıcı ayarı değiştiremez.

### Adım 9 — Uçtan uca kabul ve sürüm kapısı

**Yapılacak:** Altı NPC × sağlam/hafif hasarlı/ağır hasarlı × doğru/eksik/yanlış beyan kapsanır. Her kombinasyonu elle baştan sona oynamak yerine karar motoru otomatik matriste, seçilen temsilî yollar ise iki platformda manuel denenir. Alım/satım günlük limitlerinin panelden değiştirilmesi, başarısız görüşmede hakkın korunması, başarılı işlemde hakkın tek kez düşmesi ve gece yarısı sıfırlaması da uçtan uca denenir. Sistem stokundan gecikmeli ilan, aynı işlemin yeniden çalışması, kondisyonun korunması, onarım/hurda ayrımı ve geri alım fiyat döngüsü sınanır. Ağ kopması, uygulama kapatma, süre bitmesi, yeniden giriş, düşük bağlantı, klavye ve erişilebilirlik ayrıca kontrol edilir.

**Kontrol:** Satış sonrası bakiye/araç geçmişi tutarlı; alım, Hızlı Sat ve diğer araç devirleri gerilemez. Eski uygulama sürümü yeni sunucu alanlarıyla çökmez. Yerel test sonucu canlı sonuç diye sunulmaz.

**Geçiş koşulu:** Hata listesi kapanır, test kanıtı ve kalan risk yazılır. Sonrasında uygun sürüm paketi ayrıca hazırlanır; yayın kararı bu rapordaki teknik kabulden ayrı tutulur.

## 7. Her adım sonunda tutulacak kontrol kaydı

| Alan | Kaydedilecek kanıt |
|---|---|
| Adım ve kapsam | Yapılan dosya/değişiklik ve dışarıda bırakılan iş |
| Otomatik kontrol | Çalıştırılan ilgili testler, sonuç ve başarısız test nedeni |
| Sunucu kontrolü | Yerel/deneme/canlı hedef, kullanılan hesap ve işlem sonucu |
| Mobil kontrol | iPhone ve Android cihaz/simülatör, görülen ekran ve davranış |
| Ekonomi kontrolü | Araç sahibi, kondisyon, işlem öncesi/sonrası bakiye, Sistem Pazarı dönüş fiyatı ve kayıt |
| Günlük hak kontrolü | Alım/satım limiti, başarısız görüşmede değişmeyen sayaç, başarılı işlemde tek artış, sıfırlanma günü ve paneldeki ayar sürümü |
| Admin kontrolü | Taslak/yayın, yetki, önizleme, kullanım sayacı ve aktif oturuma etkisi |
| Açık kusur | Yeniden üretim adımı, düzeltme ve tekrar kontrol sonucu |
| Geçiş kararı | **Geçti / Geçmedi / Cihaz kanıtı bekliyor** ve gerekçe |

"Geçmedi" veya "Cihaz kanıtı bekliyor" durumunda sonraki adıma geçilmeyecek. İlgisiz mevcut çalışma alanı değişiklikleri bu özelliğin başarısı ya da hatası olarak sayılmayacak. Canlı sunucu veya mağaza durumuna ilişkin sonuçlar ayrıca doğrulanacak.

## 8. Başlamadan netleştirilecek ürün kararları için öneri

Bu kararlar uygulamayı durduracak belirsizlik yaratmaması için başlangıç önerisidir; Adım 0'da mevcut ekonomi ve kurallarla doğrulanır:

1. **Aynı anda tek Simsarlık oturumu:** Alım ya da satım; ikisi birlikte açılmaz.
2. **Satış ücreti:** Yolculuğa girişte zorunlu ücret yok. Oyuncunun seçtiği ön ekspertiz ücretli olabilir; tutarı önce gösterilir.
3. **Vazgeçme:** Anlaşma onaylanmadan araç devri ve satış bedeli işlemez. Varsa önceden alınmış isteğe bağlı rapor ücreti iade edilmez; bu seçim öncesinde yazılır.
4. **Yanlış beyanın sonucu:** İlk sürümde görüşme içi güven/fiyat/ayrılma etkisi. Satış sonrası gizli ceza veya rastgele geri alma yok.
5. **Ağır hasarlı araç:** Satılabilir; parça/onarım odaklı alıcı ve düşük fiyat bandı desteklenir. Teknik olarak devredilemeyen özel araçlar açık gerekçeyle seçilemez.
6. **Bildirim:** Varış ve süresi dolmak üzere olan görüşme için isteğe bağlı bildirim; bildirimin gelmemesi oturumu durdurmaz.
7. **Günlük işlem hakkı:** Başlangıç önerisi Türkiye takvim gününde tamamlanan alım için 3, tamamlanan satım için 3. Panelden ayrı ayrı ayarlanır. Araç alınmaz veya satılmazsa hak değişmez; başarılı devirde ilgili sayaç bir artar.
8. **Sistem Pazarı'na dönüş:** İlan verilebilir araçlar 6–24 saatlik önerilen beklemeden sonra sisteme döner. Onarım gerektiren araç önce kayıtlı onarımdan geçer; hurda araç normal ilana çıkmaz. Gecikme, hız ve uygunluk panelden yönetilir.

## 9. Teslim tanımı

Özellik ancak oyuncu garaj aracını seçip alıcıya gidebildiğinde, farklı NPC'lerle gerçek araç durumuna dayalı konuşabildiğinde, beyanını değiştirebildiğinde, ekspertiz ve pazarlık dalları tutarlı çalıştığında, satış tek işlemde tamamlandığında ve bütün geçiş kapıları kanıtlandığında tamamlanmış sayılır. Yalnız ekranın açılması veya otomatik testlerin geçmesi tek başına teslim değildir.
