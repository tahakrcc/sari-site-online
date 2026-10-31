# TK Jetonu Sandık Sistemi — Uygulama Planı

Tarih: 18 Ekim 2026  
Durum: Yerel uygulama kodlandı; gerçek katalog araçlarıyla üç kapalı taslak kuruldu ve otomatik kontrollerden geçti. Canlıya yayımlanmadı.

## Uygulama durumu (18 Ekim 2026)

Şehir, Garaj ve Prestij sandıkları için sunucu şeması, admin fiyat/olasılık yönetimi, sürümlü yayın, oyuncu satın alma işlemi ve makbuz, mağaza ekranı ve özgün açılış animasyonu yerelde hazır. Fiyat başlangıçları sırasıyla **50, 125 ve 250 TK**; admin bunları değiştirebilir. Sunucu her açılışta tam bir araç seçer, yeterli TK ve garaj yeri arar, jeton düşümünü ve sahipliği tek işlemde kaydeder. Aynı istek tekrarlanırsa yeni araç veya ikinci kesinti olmaz. Oyuncu bütün araç olasılıklarını satın almadan görür. Sonuçta önce marka, sonra model ve aracın fotoğrafı/3D gösterilir; yalnızca kazanan model hazırlanır.

Admin ekranında katalogdan fotoğrafı ve 3D dosyası gerçekten erişilebilir araç seçme, araç başına yüzde, tam %100 yayın denetimi, sandık adı ve doğrulanmış özel görsel yükleme, fiyat, açık/kapalı durumu, 10.000 örnek çekiliş simülasyonu, toplam açılış/harcama ve son açılış kayıtları var. Her araç için yıl, kilometre ve kondisyon aralığı düzenlenebilir; seçilen yıl aralığında katalog fiyatı yoksa yayın engellenir. Yıllara göre olası en düşük/yüksek araç değeri ve ağırlıklı ortalama da gösterilir; bunlar TK fiyatıyla doğrudan karşılaştırılmaz. Yayımlanan havuz, araç adı, değer ve üretim şablonunun o anki kopyasını taşır; admin katalog verisini daha sonra değiştirse bile açılış eski havuz sürümündeki verilerle yapılır. Kazanılan aracın adı, yılı, kilometresi ve değeri ayrıca makbuza yazılır. Doğrudan satılan seri koleksiyon araçları bu havuza otomatik girmez.

**Yayımdan önce kalanlar:** Yerel taslaklardaki fiyat/olasılık/araç dağılımının admin tarafından ekonomi açısından gözden geçirilmesi; gerçek iPhone ve Android cihazlarda soğuk/önbellekli 3D açılış, dolu garaj ve bağlantı kopması akışlarının denenmesi; test hesabıyla gerçek jeton düşümü ve araç tesliminin doğrulanması. Plandaki ses aç/kapat seçeneği ve ayrıntılı hata oranı raporu henüz yok. Açılışta titreşim ve sistemin azaltılmış hareket tercihi desteklenir. Aşağıdaki bölümler tamamlanan işlerin yanında sonraki geliştirme hedeflerini de içerir.

### Yerel taslak ve kontrol kaydı

18 Ekim'de yerel Convex kataloğundaki fotoğrafı ve 3D dosyası mevcut 29 otomobil/SUV/elektrikli model tarandı. Şehir sandığına 10, Garaj sandığına 8, Prestij sandığına 4 model seçildi; her havuzun ağırlığı tam %100. Fiyatlar 50/125/250 TK. Taslakların üçü de `published: false`; oyuncu mağazasında satın alınabilir değiller. Şehir için uygun/orta/üst sınıf payları %85/%14/%1, Garaj için orta/üst/seçkin %75/%22/%3, Prestij için üst/seçkin %75/%25 olarak önerildi. Bu değerler canlı denge kararı değildir.

Tür kontrolü, 253 test dosyasında 1.477 test ve iOS/Android JavaScript paketlemesi geçti. Sandık testleri taslakların tekrar çalıştırıldığında çoğalmadığını, kapalı sandık ve dolu garajda ödeme alınmadığını, aynı isteğin iki kez araç vermediğini doğruluyor. iPhone 17 Pro simülatörü açıldı; orada kurulu uygulama 1.0.2 olduğu için yeni ekranın cihaz testi olarak sayılmadı. Android emülatörü/cihazı bu çalışma ortamında yok. Canlı sunucu, mağaza sürümleri ve gerçek oyuncu verileri değiştirilmedi.

## 1. Ürün kararı

TK Koleksiyon Mağazası'ndaki mevcut jeton ve mühür bakiyesinin altına üç sandık konur. Her açılış kesin olarak **bir araç** verir; boş sandık, yalnızca nakit/XP verme veya araç yerine parça verme yoktur. Ödül oyuncunun garajına geçer ve normal araç sahipliği kurallarıyla kullanılabilir. Sandık açılışı için mühür harcanmaz.

| Sandık | İlk fiyat | Temel ödül | Daha iyi ödül olasılığı |
| --- | ---: | --- | --- |
| Şehir | 50 TK | Uygun fiyatlı katalog araçları | Orta veya üst sınıfa geçiş |
| Garaj | 125 TK | Orta sınıf katalog araçları | Üst veya seçkin sınıfa geçiş |
| Prestij | 250 TK | Üst sınıf katalog araçları | Seçkin sınıfa geçiş |

Bu fiyatlar **yayımlama başlangıç değerleridir**, kod sabiti değildir. Admin panelinde değiştirilebilir. Mevcut haftalık marka görevlerinde dört görev ve bonusun toplamı oyuncu kademesine göre yaklaşık 25–50 TK olduğundan Şehir sandığı dahi biriktirme gerektirir. Fiyatları yayımdan önce gerçek görev tamamlama verileriyle yeniden kontrol etmek gerekir.

Mevcut, doğrudan satın alınan sınırlı seri araçlar ayrı kalır. Oyuncu başına bir adet kuralı ve #00001 gibi seri numaraları sandık araçlarına kendiliğinden uygulanmaz. Kullanıcının üretmeyi planladığı iki yeni 3D koleksiyon aracı da admin açıkça ayrı bir sandık varyantı tasarlamadıkça havuza girmez. Böylece doğrudan satışın kıtlığı ve fiyatı rastgele ödülle aşınmaz.

## 2. Ödül havuzları ve şans

Sandığa araç ekleme **admin seçimiyle** yapılır; kataloğa yeni model eklenmesi onu otomatik olarak sandığa sokmaz. Her havuz girdisi belirli marka, model ve ödül şablonunu, değer sınıfını, görünen fotoğrafı, 3D model kimliğini ve tam sayı olasılık ağırlığını taşır. Araç verilirken yıl, kilometre, kondisyon ve piyasa değerinin hangi aralıktan üretileceği şablonda açıkça belirlenir. Fiyat sınıfı, yalnızca marka adına göre değil, verilecek gerçek araç değerine göre doğrulanır.

Başlangıç dağılımı için öneri; gerçek araç listesi seçilince her araç için ayrı olasılığa bölünecektir:

| Sandık | Ana sınıf | Bir üst sınıf | En iyi sürpriz |
| --- | ---: | ---: | ---: |
| Şehir | %85 uygun fiyatlı | %14 orta | %1 üst |
| Garaj | %75 orta | %22 üst | %3 seçkin |
| Prestij | %75 üst | %25 seçkin | — |

Prestij sandığında alt sınıf araç çıkmaz. Üç sandık da bir araç garanti eder. Bunlar yalnızca ilk önerilen dağılımlardır; panelde araç başına yüzdeler kesinleşmeden oyuncuya açılmaz. Oyuncu satın alma öncesinde tüm olası araçları, araç başına gerçek yüzdeyi, aynı modelin tekrar çıkabileceğini ve sandığın bedelini görür. Aynı model tekrar çıkarsa yeni bir tam araç verilir; boş ödüle veya gizli telafi tutarına dönüşmez. Tekrarlı araçlar normal satış kurallarıyla elden çıkarılabilir.

Olasılıklar tam sayı ağırlıklarla tutulur; yayımlanan her sandıkta toplam tam olarak %100 olmalıdır. Havuza yeni araç eklemek veya ağırlık değiştirmek **yeni bir sürüm** yayımlar. Açılış makbuzu ödülü hangi sürümle çektiğini saklar. Fiyat, yüzde veya araç listesi değişince geçmiş açılışların sonucu değişmez.

## 3. Admin paneli

"Sandıklar" yönetim ekranı üç sandığı ayrı kart olarak gösterir. Her kartta taslak/yayında/kapalı durumu, TK bedeli, aktif araç sayısı, olasılık toplamı ve açılış istatistiği görünür. Admin şunları yapabilir:

- Sandık fiyatını, adını, görselini ve açık/kapalı durumunu değiştirmek.
- Araç havuzuna model/ödül şablonu eklemek veya çıkarmak; her araç için yüzdeyi belirlemek.
- Oyuncuya görünecek olasılık listesini ve farklı telefon boyutlarında önizlemeyi görmek.
- Yayımlamadan önce örnek çekiliş simülasyonu yapmak; beklenen araç değeri ve sınıf dağılımını incelemek. Simülasyon gerçek jeton harcamaz veya araç üretmez.
- Yayımlanmış sürümlerin tarihini, her açılışın oyuncu/bedel/sonuç kaydını ve hata oranlarını görmek.
- Bir sandığı diğer ikisine dokunmadan durdurmak.

Yayın denetimi: en az bir uygun araç olmalı; ağırlıklar pozitif ve toplam %100 olmalı; bütün araçlar aktif kataloğa ve doğrulanmış fotoğraf/3D kaynağına bağlanmalı; kazanan araç oyuncuya üretilebilir durumda olmalı. Fiyat negatif/sıfır olamaz. Yönetici yetkisi sunucuda doğrulanır; istemcide gizlenen düğme tek başına koruma sayılmaz. Henüz açılmamış sandık mağazada satın alınabilir görünmez.

## 4. Oyuncu akışı

1. Oyuncu TK Koleksiyon Mağazası'nda bakiyesini, mevcut sınırlı seri araçları ve üç sandığı görür. Sandık kartları malzeme ve ışık diliyle ayrılır: Şehir bronz/şehir, Garaj çelik/atölye, Prestij koyu zümrüt-altın/sahne.
2. Bir sandığa dokununca büyük ödül aralığı, tam araç/olasılık listesi ve 50/125/250 TK bedeli açılır. Bakiyesi yetmiyorsa haftalık marka görevlerine yönlendirilir.
3. Satın alma onayında bedel ve kalan bakiye gösterilir. Garaj doluysa ödeme yapılmaz; "Garajda yer aç" yönlendirmesi görünür.
4. Onaydan sonra sunucu jetonu düşer, sonucu çeker, aracı garaja aktarır ve makbuzu yazar. Ekran bu **kesinleşmiş** sonucu animasyonla açar. Animasyon çekilişi belirlemez.
5. Son ekranda marka, model, aracın temel bilgileri, kazandığı sandık ve "Garajımda gör" eylemi bulunur.

## 5. Açılma efekti

Oyunun kendine ait grafik ve sesleriyle sinematik, yaklaşık 5–6 saniyelik akış:

| Zaman | Görünüm |
| --- | --- |
| 0–1 sn | Sandık sahneye gelir, kapak ve ışık açılır. |
| 1–2 sn | Renk ve parçacıklar ödül sınıfına göre yükselir; **marka logosu önce** belirir. |
| 2–3,5 sn | Araç silueti, sonra model adı ve kısa ışık geçişi görünür. |
| 3,5–6 sn | Araç 3D sahnede döner; kazanç kartı ve garaja git düğmesi açılır. |

Bir saniye sonra "Geç" kullanılabilir; basılınca aynı kesinleşmiş ödülün sonuç ekranına gidilir. Ses kapatma, titreşim ve azaltılmış hareket tercihi desteklenir. Başka oyunun görselleri, logosu veya sesleri kopyalanmaz.

Mevcut 3D disk önbelleği kullanılır. Tüm sandık havuzundaki araçları önceden indirmek yerine, sunucudan sonuç gelir gelmez yalnızca **kazanan aracın** modeli hazırlanır. Model önbellekteyse açılışın logo/siluet aşamasında 3D sunuma hazır olabilir. İlk indirme uzarsa sonuç kartında araç fotoğrafı hemen görünür, 3D hazır olunca yerini alır; animasyon bir dosyayı bekleyip takılmaz. İnternetsiz kalma veya 3D hatasında sahiplik ve ödül bilgisi yine görünür.

## 6. Sunucu işlemi ve hata güvenliği

Her açılışta istemci tekil bir istek kimliği gönderir. Sunucu kimliği, etkin sandık sürümünü, bakiyeyi, garaj kapasitesini ve havuz uygunluğunu tekrar denetler. Tek atomik işlem içinde o sürümün ağırlıklarına göre bir ödül seçer, TK düşer, aracı oluşturup sahipliği verir, TK defterini ve sandık makbuzunu kaydeder. İşlemin herhangi bir adımı başarısızsa jeton düşmez ve araç oluşmaz.

Aynı istek kimliği tekrar gelirse önceki makbuz/araç döner; ikinci ödeme ve ikinci çekiliş yapılmaz. Bağlantı kesilirse uygulama son açılışı sorgular ve kesinleşmiş sonucu gösterir. Dolu garaj, yetersiz bakiye, kapatılan sandık ve güncellenen fiyat için ayrı, eyleme dönük mesajlar gösterilir. Sunucu kayıtları olası yüzde denetimi, destek incelemesi ve ekonomi raporu için saklanır.

## 7. Doğrulama ve yayımlama sırası

1. **Ekonomi ve havuz:** Katalogdan her sandığa uygun gerçek araçları seç; fiyat, minimum ödül değeri ve yüzdeleri admin taslağında kur; doğrudan satılan seri araçları dışarıda tut.
2. **Sunucu:** Sürümlü sandık tanımı, oyuncu açılışı/makbuzu ve TK defteri bağlantısını kur. Yetki, yarışan satın almalar, aynı isteğin tekrarı, dolu garaj ve bağlantı kopması testlerini yap.
3. **Admin paneli:** Fiyat/havuz/yüzde düzenleme, doğrulama, önizleme, simülasyon, yayın/durdur ve açılış raporunu tamamla.
4. **Mobil mağaza:** Üç sandık kartı, olasılık ayrıntıları, onay, eksik bakiye ve garaj yönlendirmelerini ekle.
5. **Efekt:** Orijinal üç sandık görseli, marka logoları, 3D sonuç ve fotoğraf yedeğiyle açılışı uygula. Soğuk/sıcak önbellek ile düşük performanslı Android ve iPhone üzerinde ölç.
6. **Kontrollü deneme:** Test hesaplarıyla gerçek jeton düşümü ve araç sahipliğini doğrula; çekiliş kayıtlarını ve simülasyon dağılımını karşılaştır. Ardından sandıkları ayrı ayrı açıp ilk haftalardaki açılma, değer ve hata verisine göre fiyat/yüzde ayarlarını güncelle.

Bu planın mobil ekran/animasyon ve Convex/admin işlevleri yerelde kodlandı. Buradaki fiyatlar ve yüzdeler henüz canlı ayar değildir; oyuncuların göreceği son değerler admin panelinden yayımlanan sürümde belirlenir.
