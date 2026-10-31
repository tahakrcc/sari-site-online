# Araç Fotoğraf Albümü — Ürün ve Uygulama Raporu

**Tarih:** 14 Ekim 2026  
**Durum (14 Ekim):** İlk kodlama dilimi yerelde tamamlandı: sürümlü 59 model manifesti, gerçek satış/takas sonrası tekil çekim hakkı, doğrulanmış fotoğraf kaydı, albüm ekranı, otomatik 3D çekim, profil ödülleri ve hesap silme temizliği. Tür kontrolü ile hedefli sunucu testleri geçti. Geçmiş alım aktarımı, gerçek cihaz denemeleri ve canlı yayın henüz yapılmadı.  
**Temel karar:** Satın alma çekim hakkını açar; oyuncu daha sonra işaretli araca dokununca oyun otomatik fotoğraf çekme sahnesini oynatır ve albüme kaydeder.

## 1. Amaç

Oyuncunun edindiği farklı marka ve modelleri kalıcı bir fotoğraf albümünde biriktirmesi. Satın alma anı normal akışı kesmez. İlk kez edinilen model Fotoğraf Stüdyosu'nda çekim bekler; oyuncu daha sonra stüdyoya girip işaretli araca dokunduğunda oyun fotoğrafı **otomatik çekiyormuş gibi** bir animasyon oynatır. Fotoğraf albümün ilgili yerine yapışır, ilerleme barı dolar ve varsa ödül açılır. Oyuncu gerçek kamera kullanmaz, aracı kadrajlamaz veya fotoğraf çekme düğmesine basmaz.

Bu kişisel albüm, mevcut canlı sahiplik/nadir araç ekranından ayrıdır. Araç satılsa bile albümdeki edinme ve fotoğraf kaydı kalır.

## 2. Mevcut oyuna uyum ve kapsam

Bu rapor hazırlanırken kodda ayrı bir **Fotoğraf Stüdyosu** ekranının ilan ve vitrin fotoğrafları için kullanıldığı görüldü. Orada oyuncu açıyı seçip çekim düğmesine basıyor; albümde tarif edilen otomatik çekim **bu işlevi değiştirmeyecek**. Albüm için ayrı rota ve ayrı kayıtlar oluşturulacak. Mevcut 3D sahnenin ışık/platform parçaları gerektiğinde yeniden kullanılabilir; aynı fotoğraf kayıtları ve yükleme akışı paylaşılmayacak.

Kodda statik araç kataloğunda inceleme anında 81 model vardı: 37 otomobil, 15 SUV, 4 elektrikli, 3 klasik; bunlar **ilk otomobil cildi için 59 aday model** yapıyor. Kalan motor, deniz, ATV/UTV ve karavan modelleri ayrı cilt adaylarıdır. Bu sayılar sürüm anında tekrar doğrulanmalı; admin panelinden eklenen dinamik katalog modelleri de ayrıca eşleştirilmelidir. İlk cildin kesin listesi ve paydası açılıştan önce sabitlenecektir. Katalogda olup elde edilmesi fiilen mümkün olmayan, kaldırılmış veya test amaçlı modeller bu listeye alınmaz.

Özellik galeri binası, galeri kademesi veya oyuncu seviyesi satın almayı gerektirmez. İlk geçerli model alımıyla kullanılabilir. Admin/test araçlarının ve sistem hesaplarının albüm ilerlemesine etkisi ayrı kurallarla sınırlandırılır; normal kullanıcı tarafından sistem pazarından **gerçek satın alma** ise geçerli edinmedir.

## 3. Oyuncu akışı

### A. Araç edinme

1. Sistem pazarından veya oyuncudan satın alma, teklif kabulü, açık artırma, galeri üzerinden tamamlanan satış ve takas gibi geçerli sahiplik devri başarıyla tamamlanır. Bağış/hediye gibi başka kalıcı edinme akışları varsa aynı kurala göre ayrıca incelenir.
2. Model oyuncunun albümünde daha önce yoksa sunucu bir **çekim bekleyen model** kaydı oluşturur. Farklı yıl, renk ve donanım paketleri aynı model yerini ikinci kez açmaz.
3. Satın alma ekranında kısa bir bilgi görünür: “Yeni model Albüm Stüdyosu'nda seni bekliyor.” Albüm/Stüdyo girişindeki sayı artar. Ekran stüdyoya zorla yönlendirilmez; mevcut satın alma kutlaması da bölünmez.
4. Bu aşamada oyuncunun edinme hakkı kaydedilmiştir; fotoğraf henüz yapıştırılmadığından ödül barı ilerlemez.

### B. Albüm Stüdyosu'nda bekleyen araçları görme

Stüdyo başlığında “Çekim bekleyenler: 3” gibi bir sayaç yer alır. Bekleyen her modelin kartında küçük araç görseli, marka-model adı, sarı işaret ve “Otomatik çekimi başlat” eylemi bulunur. Kartlar edinilme sırasına göre görünür; oyuncu marka filtresiyle de bulabilir. Albümde ilgili boş yerin üzerinde de fotoğraf işareti vardır; buna dokunmak aynı stüdyo kartına götürür. Gerçek kamera izni istenmez.

Oyuncu bir karta dokunarak o modeli işler. Birden çok model birikmişse **“Sırayla işle”** eylemi kartları peş peşe açar; her fotoğraf kendi yerine yapışır ve işlem istediği anda durdurulabilir. Kalan kartlar beklemede kalır. İşlem sırasında oyuncu başka araca dokunamaz; çift dokunma ikinci kayıt oluşturmaz. Toplu işlem, modelleri tek bir ödül veya tek bir fotoğraf gibi birleştirmez. Bir bağlantı hatasında seri işlem durur ve hangi araçların kaldığı görünür.

### C. Otomatik fotoğraf ve albüme yapıştırma

Bir karta dokununca aşağıdaki sahne oynar:

| Sıra | Görsel ve ses | Yaklaşık süre |
| --- | --- | ---: |
| 1 | Araç stüdyo platformunda hazır görünür; beyaz ışıklar sırayla yanar ve kamera açısı hafifçe oturur. | 0,4 sn |
| 2 | Deklanşör sesi, kısa titreşim ve yumuşak flaş. | 0,2 sn |
| 3 | Polaroid kâğıdı çıkar; araç görüntüsü belirir, altına marka-model ve ilk edinme tarihi yazılır. | 0,7 sn |
| 4 | Albüm ilgili marka sayfasında açılır; fotoğraf boş yere kayıp hafifçe dönerek yapışır. | 0,7 sn |
| 5 | Model işareti tamamlanır, alt bar yeni değere akar; ödül eşiği geçildiyse ödül kartı açılır. | 0,4 sn |

Hedef toplam süre yaklaşık **2–3 saniye**; süreler görsel kalite ve cihaz performansına göre ayarlanır. Ekrana dokunma veya “Geç”, animasyonu tamamlanmış duruma götürür; kazanımı iptal etmez. Ses ve titreşim kapatılabilir. Hareket azaltma ayarında flaş ve uzun hareketler sade geçişe dönüşür. Fotoğrafın albüme kaydı animasyonun bitmesine bağlı değildir. Ödül kartı, fotoğraf yerleştikten sonra gösterilir; ardışık çekimlerde birden çok ödül tek anlaşılır sonuç ekranında özetlenebilir.

## 4. Ekran tasarımı ve gezinti

- Albüm bir kitap gibi açılır. Her marka ayrı bölüm olur; **her sayfada dört model yeri** bulunur.
- Telefonda bir sayfa, geniş ekranda uygun olduğunda iki sayfa yan yana gösterilir. Sağ-sol ok veya yatay hareketle sayfa çevrilir. Aktif sayfa ve komşu sayfalar hazırlanır; bütün albüm aynı anda yüklenmez.
- Henüz edinilmemiş model yerinde siluet ve model adı; edinilmiş fakat işlenmemiş modelde sarı çekim işareti; tamamlanmış modelde Polaroid fotoğrafı ve tarih görünür.
- Bölüm başlığında marka ilerlemesi, kitabın altında sabit genel ilerleme barı yer alır. Sayaç açık yazılır: **“12 model edinildi · 9 fotoğraf albümde · 3 çekim bekliyor.”** Genel ödül barı 9 tamamlanmış fotoğrafa göre dolar.
- Otomobil, SUV, elektrikli ve klasik otomobil modelleri ilk cildin aday kapsamıdır. Diğer araç türleri ayrı ciltler olarak tasarlanır; ilk cildin tamamlanmasını imkânsızlaştırmaz.

Stüdyo sahnesi için siyaha yakın arka plan, aracı okunur kılan beyaz ışıklar ve oyunun sarı vurgusu kullanılır. Platform, araç boyuna göre otomatik ölçülenir; kamera duvarın içine giremez ve araba kadrajdan taşmaz. Marka/model adı Polaroid'in altında okunur; oyuncunun galeri adı varsa ayrı küçük imza olarak eklenebilir, galeri sahibi olmayanın fotoğrafı boş kalmaz. Albüm sayfaları için ağır 3D varlıklar yeniden indirilmez; küçük ve önbelleğe alınabilir fotoğraf görselleri kullanılır.

Kitap kapağından önce “Bekleyen çekimler” ve “Markalara göz at” seçimi vardır. Marka dizininde her bölümün dolu/toplam sayısı görünür. Sayfa okları hızlı art arda basıldığında hareket kuyruğu sınırsız büyümez; son hedef sayfaya ulaşır. Son sayfadan ilk sayfaya yanlışlıkla sarılmaz. Dört modele tamamlanmayan sayfada kalan yerler süslü boş alan olarak görünür, ilerleme paydasına girmez. Kapalı yerin model adı önceden gösterilir; oyuncu hangi aracı arayacağını bilir. Ekran okuyucu için her yer “Aurin A4, albümde”, “Aurin Q5, çekim bekliyor” gibi durumuyla okunur.

## 5. İlerleme, yüzdeler ve ödüller

Her benzersiz uygun marka-model bir albüm yeri sayılır. İlk başarılı edinme **çekim hakkı**, stüdyoda işleme **tamamlanmış fotoğraf** oluşturur. Satış, yeniden satın alma, farklı renk/yıl veya aynı işlemin tekrarı fotoğrafı silmez ve ikinci ilerleme vermez.

Önerilen ödül düzeni:

| Tamamlanma | Ödül |
| --- | --- |
| Bir markanın tüm modelleri | O markaya özel albüm damgası |
| Genel %25 | Albüm kapağı görünümü |
| Genel %50 | Polaroid/sayfa süsü |
| Genel %75 | Özel albüm sayfası efekti |
| Genel %100 | Yalnızca albümden kazanılan profil çerçevesi ve rozet |

Ödüller tek seferlik, kalıcı ve ağırlıkla kozmetiktir; oyun parasını gereksiz büyütmez. Gösterilen yüzde `tamamlanmış fotoğraf / ciltteki uygun model sayısı` üzerinden hesaplanır. Eşik bir tam sayı fotoğrafla geçilir; ödül koşulu yüzdeyi yuvarlayarak erkene çekmez. Marka damgası da yalnızca o markanın uygun modellerinin tamamı fotoğraflanınca verilir. Oyuncu animasyonu geçse veya uygulama kapanıp açılsa da hak ettiği ödül hesapta bulunur. Yeni katalog modelleri sonradan eklendiğinde mevcut tamamlanma ödülleri geri alınmaz: ilk cildin model listesi sürümlenir, yeni modeller yeni cilde veya ek bölüme alınır.

İlk cildin uygun listesi gerçekten **59 model** olarak sabitlenirse ödül eşikleri sırasıyla **15, 30, 45 ve 59 fotoğraf** olur. Bu sayılar son manifest onaylanınca manifestten üretilir; ekrana ayrı yazılmış sabit sayılar olmaz. Örneğin oyuncunun 12 farklı modeli edinip 9'unu stüdyoda işlemesi, `9/59` albüm ilerlemesi ve `3` bekleyen çekim demektir.

%100 profil çerçevesi ve rozet otomatik takılmaz; oyuncu ödül ekranından veya profilinden seçer. Oyunda mevcut çerçeveler çoğunlukla seviyeye, rozetler kazanım listesine bağlıdır. Albüm ödülü bu mevcut donatma denetimlerinde **ayrı bir hak** olarak tanınmalıdır; yalnızca görseli eklemek yeterli değildir. Satın alınabilir ürünle karıştırılmaması için ödülün açıklamasında “Albüm Cildi 1 tamamlanınca kazanılır” yazar.

## 6. Fotoğrafın kaynağı ve kalite standardı

Oyuncunun basacağı bir deklanşör yoktur. Yeni alınan araç için ilk tercih, **o aracın modelini ve rengini** sabit stüdyo kamerasından otomatik görüntülemektir. Şasi/renk/kadraj hazır olduğunda tek kare yakalanır; Polaroid çerçevesi bu kare üzerine uygulanır. Araç yılı ve donanımı 3D görünümü değiştirmiyorsa fotoğrafın altında metin olarak gösterilir; görsel bunları yanlış temsil ediyormuş gibi sunulmaz. Görselde satıcının özel ilan fotoğrafı, kişisel bilgisi veya plakası kullanılmaz.

3D model yüklenemezse çekim hakkı kaybolmaz. Önce aynı modele ait doğrulanmış katalog görseliyle otomatik kart oluşturulması, katalog görseli de yoksa “Görsel hazırlanıyor” durumuyla tekrar deneme seçeneği önerilir. Yanlış modelin fotoğrafını basmak kabul edilmez. Fotoğraf küçük, optimize edilmiş tek kare olarak saklanır; aynı modelin 3D dosyası her albüm sayfasında yeniden açılmaz. Görsel üretiminin nerede yapılacağı, mevcut mobil yakalama ve CDN akışı cihazlarda ölçüldükten sonra kesinleştirilir. Varsayılan yol: çekim anında cihazın hazır stüdyo sahnesinden kare, sunucuda kalıcı küçük görsel; model yükleme gecikmesi yüksekse önceden hazırlanmış katalog karesi. Kullanıcı tek tek çekime dokunduğunda algılanan bekleme hedefi ölçülür.

## 7. Veri ve güvenilirlik kuralları

- Sunucu, model kimliğini yalnızca değişebilir görünen ada göre değil, katalogdaki sabit model anahtarına göre tutar. Statik katalogda `model3d` slug'ı, dinamik katalogda kayıt kimliği/anahtar eşleştirmesi bulunur; albüm için kalıcı bir `albumModelKey` ve yeniden adlandırma eşleme tablosu tanımlanır. Görünen ad değişse bile açılmış yer korunur.
- Her oyuncu + albüm cildi + model için en fazla bir kayıt olur. Durumlar **çekim bekliyor → albüme eklendi** şeklindedir; aynı eylemin tekrar gelmesi ikinci ödül vermez.
- Çekim hakkı yalnızca doğrulanmış sahiplik devriyle doğar. Yönetici/test amaçlı araç verme, sistem hesabının kendi hesabına alımı veya başarısız/iptal edilmiş alım otomatik albüm kazanımı sayılmaz. Gerçek oyuncunun sistem pazarından yaptığı olağan satın alma sayılır. Admin hesabının oyun içi normal ticareti ile yönetim panelinden verilen araç ayrı değerlendirilir; yönetimsel edinme ödül kasmaz.
- Stüdyo kartına dokununca sunucu fotoğrafın eklenmesini ve varsa ödülü güvenli biçimde kaydeder. Görsel yakalama gerekiyorsa fotoğraf önce hazır hâle getirilir, sonra kayıt tamamlanır; “bar doldu fakat görsel yok” durumu oluşmaz. Uygulama animasyon ortasında kapanırsa yeniden açıldığında kayıt tamamlanmış görünür. Ağ hatasında bekleyen kart korunur ve bar yanlışlıkla dolmaz. Aynı isteğin tekrar gönderilmesi veya iki cihazın aynı karta aynı anda basması tek sonuç verir.
- Eski oyuncuların geçmiş edinmeleri doğrulanabilir sahiplik/işlem kayıtlarından güvenli partilerle **çekim bekleyen** durumuna aktarılır. Araç belgesindeki eski `ownershipHistory` sınırlı pencere tuttuğundan tek başına tam geçmiş kanıtı değildir; asıl kaynak kalıcı sahiplik olayları ve işlem kayıtlarıdır. Mevcut envanter ayrıca taranır. Geçmiş kaydı kesin olmayan modeller otomatik açılmaz; oyuncuya yeniden aldırmamak için önce eksik kapsam raporu çıkarılır.
- Albüm özeti ve sayfalar parça parça okunur. Oyuncunun tüm modelleri tek büyüyen profil kaydında tutulmaz. Bu, çok sayıda model ve yeni cilt eklendiğinde ekranın yavaşlamasını önler.

Önerilen kayıtlar: sürümlü cilt/model listesi; oyuncu+cilt+model tekil çekim hakkı (`pending`, `completed`, ilk edinme zamanı, kaynak olay kimliği, tamamlanma zamanı, fotoğraf görseli); cilt başına tamamlanan/bekleyen özet sayıları; tek seferlik ödül hakları. Bekleyenler oyuncuya göre, sayfa kayıtları cilt ve model anahtarına göre indekslenir. Kullanıcı yalnız kendi albüm kaydını tamamlayabilir; istemciden gönderilen araç adı, yüzde veya ödül kimliği güvenilir kabul edilmez. Sunucu sahiplik kanıtını ve cilt listesini doğrular. Fotoğrafın depolama yaşam döngüsü, kişisel hesap silme ve görsel erişim politikası ayrıca mevcut hesap silme akışına bağlanır.

## 8. Eski oyuncu aktarımı ve katalog değişimi

Aktarımın ilk geçişi **salt okunur sayım** olmalıdır: kaç oyuncuda kaç doğrulanmış benzersiz model, kaç belirsiz kayıt ve beklenen görsel maliyeti raporlanır. Sonra küçük partilerle kayıt açılır; işlem tekrar çalıştırılabilir ve aynı model için mükerrer kart üretmez. Oyuncu ilk girişte yüzlerce animasyona zorlanmaz; kartlar stüdyoda bekler. Çok sayıda bekleyen model için marka filtresi ve isteğe bağlı sırayla işleme bulunur. Canlı alımlar ve aktarım aynı anda çalışırsa tekil anahtar çift sayımı önler.

İlk cildin manifesti yayımlandığında model sırası, kimliği ve tamamlanma paydası değişmez. Sonradan eklenen admin katalog modeli bir sonraki cilde alınır; silinen modelin yeri ve geçmiş fotoğrafı korunur. Bir modelin marka veya görünen adı düzeltilirse eski fotoğraf yeni ada eşlenir, koleksiyon sıfırlanmaz. Cilt tamamlanamayan bir model saptanırsa bunu gizlice paydadan çıkarmak yerine sürümlü katalog düzeltmesi ve oyuncuların ödül haklarına etkisi ayrıca doğrulanır.

## 9. Ekranlar ve giriş noktaları

1. Profil ve ana menüde **“Albümüm”** girişi; ilk araçtan itibaren erişilebilir, galeri binası satın almayı gerektirmez. Girişteki kırmızı/sarı sayaç yalnız işlenmemiş benzersiz modelleri gösterir; işlem bittiğinde söner.
2. Albüm kapağında toplam fotoğraf, bekleyen çekim ve son açılan model özeti.
3. Kitap görünümünde marka bölümleri, dört yerlik sayfalar ve alt ilerleme barı.
4. Ayrı **Albüm Stüdyosu** ekranında işaretli bekleyen araçlar ve “Sırayla işle”. İlan fotoğrafı için var olan stüdyo aynı kalır.
5. Tamamlanan fotoğrafa dokununca büyük Polaroid görünümü; tarih ve model bilgisi.
6. Ödül ekranında kazanılan damga, profil çerçevesi veya rozet ve kullanılacağı yer.

## 10. İş paketleri ve bağımlılıklar

1. **Envanter ve kapsam:** İlk cilde giren katalog modellerini, edinilebilirliği ve bütün sahiplik devri yollarını çıkar. Mevcut oyun hesabı/ödül düzenindeki bağlantıları doğrula.
2. **Manifest ve görsel kararı:** Sabit model anahtarı, dört yerlik sayfa sırası, payda, fotoğraf kadrajı ve görsel yedeği belirle. İlk cildin listesini sürümle.
3. **Sunucu kayıtları:** Tekil çekim hakkı, bekleyen/tamamlanan durumları, özet sayaçları, sahiplik kanıtı ve tek seferlik ödül haklarını kur. Her gerçek edinme yolunu bu kayda bağla.
4. **Geçmiş prova ve aktarımı:** Önce doğrulanmış alımları sayan rapor, ardından küçük, tekrar çalıştırılabilir partilerle geçmiş kartları oluştur. Canlı veriyle çakışmayı test et.
5. **Ekranlar:** Albüm kapağı, marka dizini, dört yerlik sayfalar, bekleyen kartlar, sayaçlar ve ödül ekranını oluştur. İlan fotoğraf stüdyosunu değiştirme.
6. **Otomatik görsel ve animasyon:** Sabit kadraj, ışık, otomatik yakalama, Polaroid, yapıştırma ve ilerleme geçişini kur. Geçme, ses/haptik kapatma ve hareket azaltmayı ekle.
7. **Profil ödülleri:** Yeni çerçeve ve rozeti çiz; sunucunun mevcut donatma kontrolü ve istemcinin kazanılmış rozet/çerçeve listesiyle bağla.
8. **Doğrulama ve kademeli açılış:** Sunucu kural testleri, arayüz testleri, gerçek iPhone/Android cihaz testi, geçmiş aktarım doğrulaması ve performans ölçümünden sonra özellik bayrağıyla sınırlı aç; hata oranını izleyip genel açılışa geç.

Her iş paketi bitmeden bir sonraki paket “tamamlandı” sayılmaz. Özellikle animasyonun çalışması, sahiplik ve ödül kaydının doğru olduğuna tek başına kanıt değildir.

## 11. Performans, erişilebilirlik ve gözlem

Albüm sayfası açıldığında tüm 3D modelleri indirmek yasaktır. İlk ekran için yalnız özet ve görünen dört küçük görsel alınır; sonraki sayfa önceden hazırlanır, önceki sayfa bellekten çıkarılabilir. Bekleyen stüdyo listesi de sayfalı okunur. Görseller cihaz boyutuna uygun küçük çözünürlükte sunulur ve önbelleğe alınır. Toplu çekimde aynı anda yalnız bir 3D sahne/görsel yakalama işi çalışır; bellek artışı izlenir.

Sayfa çevirme, bar dolma ve fotoğraf hareketi ekran okuyucu bilgisini saklamaz. Her etkileşim düğmesinin açık etiketi ve durum metni vardır; renk tek durum göstergesi değildir. Hareket azaltma ve ses kapatma tercihleri uygulamanın genel erişilebilirlik davranışıyla uyumlu olur.

Ürün ölçümleri: ilk alımdan stüdyoya giriş oranı, bekleyen kart sayısı, çekimi tamamlama oranı, tek çekim süresi, görsel yükleme hataları, animasyon geçme oranı, ödül eşikleri ve albüm ekranındaki bellek/çökme oranı. Bunlar kişisel plaka veya ilan fotoğrafı verisi toplamadan ölçülür. Açılışta hata artarsa yeni çekim hakkı üretimini durdurmadan albüm ekranı/animasyonu bayrakla kapatabilme ve biriken hakları sonra gösterme yolu hazırlanır.

## 12. Test senaryoları ve kabul ölçütleri

- İlk kez alınan uygun model stüdyoda **bir** işaretli kart oluşturur; satın alma sırasında kamera/stüdyo ekranı açılmaz.
- Oyuncu karta dokununca fotoğraf otomatik çekiliyormuş gibi görünür, doğru marka sayfasındaki doğru yere eklenir ve bar tam **bir** model kadar ilerler.
- Araç satışı, uygulamayı kapatma, animasyonu geçme ve aynı modelin yeniden satın alınması kazanılmış fotoğrafı veya ödülü değiştirmez.
- Toplu işlem yarıda durdurulunca tamamlananlar kalır, işlenmeyenler bekler.
- %25/%50/%75/%100 ödülleri eşik başına yalnızca bir kez verilir; profil çerçevesi ve rozet kazanılınca gerçekten kullanılabilir.
- Eksik görsel ve zayıf bağlantıda ekran boş kalmaz; orta sınıf iPhone/Android cihazlarda sayfa çevirme akıcıdır.
- Sistem pazarından gerçek oyuncunun alımı sayılır; sistem hesabının alımı, admin panelinden verilen araç ve başarısız işlem sayılmaz. Teklif, açık artırma, galeri satışı ve takas akışları tek tek doğrulanır.
- İki cihaz aynı bekleyen karta eşzamanlı dokunsa veya bağlantı isteği tekrar etse yalnız bir fotoğraf, bir bar ilerlemesi ve bir ödül hakkı oluşur.
- Eski alımların aktarımı tekrar çalıştırılınca sayaç değişmez; sahiplik geçmişi sınırlı olan hesaplarda belirsiz kayıtlar raporlanır.
- Dinamik katalog modelinin eklenmesi veya model adının değiştirilmesi tamamlanmış cildin yüzdesini ve kazanılmış çerçeveyi geri almaz.
- Albüm ve ilan/vitrin Fotoğraf Stüdyosu birbirini etkilemez; mevcut ilan fotoğrafı çekme akışı aynı davranır.
- Uygulama fotoğraf oluşturma, kayıt veya ödül anında kapatılıp yeniden açıldığında ekran sunucudaki doğru durumu gösterir; bekleyen iş kaybolmaz.
- Gerçek iPhone ve Android cihazlarda ilk açılış, çok bekleyen kart, düşük bellek ve yavaş bağlantı senaryoları ölçülür; hedefler ilk sınırlı testte sayısallaştırılır.

**Not:** Bu belge kalan ürün ve teknik işleri de kapsar. Yerel ilk dilim kodlanmıştır; sunucu yayını veya mağaza sürümü yapılmamıştır.
