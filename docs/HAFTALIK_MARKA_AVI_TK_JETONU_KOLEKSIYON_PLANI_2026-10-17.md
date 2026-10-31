# Haftalık Marka Avı ve TK Jetonu — uygulama planı

Durum (17 Ekim 2026): Yerel ilk sürüm kodlandı; canlıya alınmadı. Haftalık dört marka seçimi, oyuncuya göre sabit hedef/ödül, tekil satın alma kaydı, jeton cüzdanı ve mühür, üç görev bonusu, geçmiş haftanın tamamlanmış ödülünü sonraki girişte işleme, özellik aç/kapa anahtarı ve jetonla atomik araç devri mevcut. Admin paneli jeton serisi/taslağı, stok, fiyat, mühür, başlangıç-bitiş, yayın kontrolü, satış oyuncusu ve seri numarası raporunu yönetiyor. Araçlar stok tanımından satın alma anında üretiliyor; eşzamanlı son stok testi tek satışla sonuçlanıyor. Hafta içi marka değişimi gerekçeli ve denetlenebilir; eski markadan alınmış ödül korunup yeni markada ikinci ödeme engelleniyor. Mobil görev ve mağaza ekranları eklendi. Mevcut ücretli paketler değişmedi.

Yayına hazırlıkta kalanlar: Son dört haftanın canlı ekonomi verisiyle hedef/fiyat kalibrasyonu; özellik bayrağını test grubundan başlayarak açma; gerçek iPhone/Android cihaz doğrulaması ve canlı performans ölçümü. Aşağıdaki bölümler tam hedef tasarımı anlatır; canlı ölçüm ve kontrollü açılış tamamlanana kadar özellik herkese açılmış kabul edilmemelidir.

## Oyuncunun gördüğü akış

1. Her pazartesi İstanbul saati 03.00'te (mevcut haftalık görev takvimindeki pazartesi 00.00 UTC sınırı) dört marka görevi açılır. Oyuncu dört markayı, kendi hedeflerini, kalan süreyi ve seviyesine uygun jeton ödülünü aynı ekranda görür. Mevcut para/XP veren haftalık görevler korunur; marka avı ayrı bir sekmedir.
2. Oyuncu seçili markadan uygun bir aracı gerçekten satın alınca ilerleme sunucuda artar. Karttaki sayaç ve küçük jeton simgesi güncellenir. Görev tamamlanınca kartta “Al” düğmesi belirir; ödül kendiliğinden kaybolmaz.
3. Üç farklı görevin ödülünü alan oyuncu kendi kademesinin haftalık bonusunu ve bir mühürü alabilir. Dördüncü görev de kendi jeton ödülünü verir. Başlangıç oyuncusunun haftalık üst sınırı 25, uzmanınki 50 TK Jetonudur; mühür en fazla bir defa verilir.
4. Koleksiyon mağazasında araçlar jeton fiyatı, gereken farklı hafta mührü, varsa seri limiti ve mevcut stok ile görünür. Yetersiz koşulda düğme hangi koşulun eksik olduğunu söyler. Satın alma onayında jeton düşüşü, araç adı/seri numarası ve garaja aktarım açıkça gösterilir.
5. Alışveriş tamamlandığında seri numaralı araç garaja geçer. Koleksiyon ekranında sahiplik görünür. Albümün mevcut “araç sahibi olunca fotoğraf çekimi” davranışı bu araçlar için de korunur; ödül animasyonu fotoğraf çekimini bekletmez.

## Görev üretimi ve erişilebilirlik

- Haftalık dört marka herkes için aynı, sunucuda tek bir hafta kaydıdır. Rastgele seçim hafta başlangıcında bir kez yapılır ve sonuç saklanır; ekran açıldıkça değişmez. Son dört haftada seçilen markalara düşük ağırlık verilir.
- Havuz, yayındaki katalogdan çıkarılır; pasif/test modeli, yalnızca tekil koleksiyon modeli ve yeterli arzı olmayan marka seçilmez. Marka başına son günlerde tamamlanan satış ve aktif ilan sayısı ölçülür. Dört marka farklı fiyat/erişilebilirlik bandından seçilir.
- Hedef satın alma adedi oyuncunun haftadan önceki işlem kademesine göre sabitlenir. Başlangıç: marka başına 1/1/1/2; gelişen: 1/1/2/2; deneyimli: 1/2/2/3; uzman: 2/2/3/5. Bunlar ilk denge önerisidir; gerçek piyasadaki haftalık alış verisiyle yayından önce kalibre edilir.
- Ödül de aynı haftalık kademe ile sabitlenir; hafta içinde kademe atlansa bile mevcut görevlerin ödülü değişmez. Böylece düşük hedefli başlangıç görevleri uzman jetonu vermez. Oyuncu sonraki hafta yeni kademesinin hedef ve ödülünü görür. Kademe, yalnızca uygulama istemcisinde değil sunucudaki hafta kaydında tutulur.
- Görev şartı görev ekranında önceden görünür. Seçilen markanın arzı hafta içinde sıfırlanırsa yönetici o haftalık görevi eşdeğer hedefli başka markayla değiştirebilir; ilerlemesi olan oyuncuların kayıtları veya kazanılmış ödülleri silinmez. Değişim kaydı denetlenebilir olmalıdır. Arzı sıfır bir görev yüzünden haftalık mühür kilitlenmemesi için mühür eşiği 3/4'tür.
- Hafta sınırı mevcut sunucu haftalık takvimiyle aynıdır. Hafta bitince tamamlanmış ama alınmamış ödüller oyuncunun sonraki açılışında bir defa cüzdana işlenir ve bir özet gösterilir; tüm oyuncuları aynı anda tarayan ağır bir dağıtım gerekmez. Yarım kalan ilerleme yeni haftaya taşınmaz. Kazanılmış TK Jetonları ve mühürler kalıcıdır.

## Hangi satın alma sayılır

- Yalnızca hafta başladıktan sonra tamamlanan ve alıcısı gerçek oyuncu olan araç işlemi sayılır. Marka adı, işlem anındaki araç/katalog kaydından okunur; sonradan katalog adı değişince eski ilerleme değişmez.
- İlan sayfası, kabul edilmiş teklif ve diğer gerçek satın alma yolları aynı merkezi işlem kaydına bağlanır. Görevin tıklanması veya istemcinin göndereceği sayaç değeri ödül üretemez.
- Aynı fiziksel araç (`vehicleGameId`) aynı oyuncunun aynı haftadaki marka görevine yalnızca bir kez katkı sağlar. Kendi hesapları arasında al-sat, ücretsiz transfer, admin test işlemi, ödül aracı ve jeton mağazası işlemi ilerleme üretmez. Sistem Pazarı alımlarının sayılıp sayılmayacağı ilk sürüm öncesi ölçülür; öneri, en azından başlangıçta gerçek oyuncu ve normal Sistem Pazarı satışlarının sayılması, admin tarafından özel/seri araç üretiminin sayılmamasıdır.
- Tamamlanan satın alma kaydı, görev sayacı ve tekil olay anahtarı aynı sunucu işleminde yazılır. Tekrar deneme veya eşzamanlı ekran açılması çift sayım yapmaz. Şüpheli al-sat döngüleri için aynı iki oyuncu arasında kısa sürede gidip gelen araçlar ayrıca işaretlenir.

## Jeton ekonomisi

| Haftalık kademe | Marka hedefleri | Görev başına jeton | 3/4 bonusu | Haftalık azami |
| --- | --- | ---: | ---: | ---: |
| Başlangıç | 1 / 1 / 1 / 2 | 5 TK | 5 TK | 25 TK |
| Gelişen | 1 / 1 / 2 / 2 | 7 TK | 7 TK | 35 TK |
| Deneyimli | 1 / 2 / 2 / 3 | 9 TK | 9 TK | 45 TK |
| Uzman | 2 / 2 / 3 / 5 | 10 TK | 10 TK | 50 TK |

Yeni oyuncu az araç alabildiğinden daha az jeton kazanır. Her kademe için ödül/hedef oranı ekonomiye göre yeniden ölçülür; tabloda görülen miktarlar ilk deneme ayarıdır. Yeni oyuncunun bir haftada uzmanla aynı jetonu alması veya uzman ödülünü yalnızca kolay başlangıç hedefleriyle kazanması mümkün değildir.

| Koleksiyon kademesi | Örnek bedel | Gerekli farklı hafta mührü | En erken erişim |
| --- | ---: | ---: | ---: |
| Giriş | 160 TK | 4 | Uzmanda en erken 4, yalnız başlangıç kademesinde kalınırsa en erken 7 hafta |
| Orta | 350 TK | 8 | 8 hafta |
| Prestij | 700 TK | 12 | 14 hafta civarı |

Bu değerler taslak denge noktalarıdır, bütün araçların zorunlu fiyatı değildir. Haftalık üst sınır oyuncunun kademesine göre 25–50 jetondur. Dört mühür alsa bile jetonu yetersiz olan oyuncu biriktirmeye devam eder; örneğin hep başlangıç kademesinde kalsa dört görevi her hafta bitiren biri 160 TK'ye yedinci haftada ulaşır. Kademesi yükselen oyuncunun süresi kazandığı ödüllere göre değişir. Kalıcı mühür koşulu ödeme veya promosyonla ilerleme atlamayı engeller. Mühür harcanmaz, yalnızca erişim şartıdır. Jeton harcanır. Jeton, oyun parası ve mevcut “öne çıkarma hakkı” birbirinden farklı cüzdanlarda tutulur; adlandırmada “TK Jetonu” kullanılır. Gerçek paraya dönüştürme veya oyuncudan oyuncuya jeton transferi ilk sürümde yoktur.

Ekonomiyi açmadan önce son dört haftalık aktif oyuncu, marka başına normal satın alma, ilan arzı ve ortalama tamamlama verisi ölçülür. İlk iki hafta yönetici panelinden yalnızca ileri haftaların hedef ve fiyatı değiştirilebilir. Kazanılmış jeton ve mevcut mağaza fiyatıyla başlatılmış satın alma işlemi geriye dönük değiştirilmez. Hedef: aktif oyuncuların çoğunun en az bir görevi, düzenli oyuncuların yaklaşık üç görevi tamamlayabilmesi; ilk koleksiyon aracının dört haftadan önce gelmemesi.

## Admin paneli: koleksiyon aracı oluşturma

Mevcut “Araç / İlan Oluştur” ekranı nadirlik, özel isim, üretim adedi ve “ilan olarak yayınla” alanlarına sahip. Yeni alan **Satış kanalı** olmalı: `TL ile Sistem Pazarı`, `TK Jetonu Koleksiyon Mağazası`, `Şimdilik yayınlama`. Aynı seri aracı iki satış kanalında aynı anda aktif tutmak yasaktır.

TK Jetonu kanalı seçilince yönetici jeton fiyatını, gerekli haftalık mühür sayısını, mağaza başlangıç/bitişini, görünürlük durumunu ve seri stoğunu görür. Fiyat pozitif tam sayı; mühür şartı desteklenen aralıkta olmalı. Seri üretim adedi ve numarası mevcut nadir/tekil korumasını kullanır. Yalnızca adı, 3D/fotoğrafı ve satın alma akışı doğrulanmış araç yayınlanabilir. Admin araç taslağını kaydedip oyuncuya görünmeden önizleyebilir. Yayınlandıktan sonra fiyat değişimi mevcut işlem için geçerli olmaz; alıcıya onayda gösterilen bedel sunucuda yeniden doğrulanır.

Tekil fiziksel araç üretmek yerine, sınırlı seri için bir **mağaza teklifi/tanımı** ile kalan stok tutulur; başarılı satın almada bir araç örneği ve seri numarası atomik olarak tahsis edilir. Mevcut admin üretimindeki `collectionKey`, `editionSize` ve tekil seri kontrolleri korunur. Önceden TL ile ilan edilmiş koleksiyon araçları otomatik olarak jetonluya çevrilmez; yönetici açıkça taşımalı ve aktif TL ilanı kapanmalıdır. Kontrol panelinde satış adedi, kalan stok, harcanan jeton ve işlemlerin oyuncu/seri kayıtları görünür.

## Sunucu ve satın alma güvenliği

- Ayrı TK cüzdanı ve değişmez hareket defteri: `weekly_mission`, `weekly_bonus`, `collectible_purchase`, `admin_adjustment` gibi nedenler; oyuncu, tutar, kaynak kimliği, önce/sonra bakiye ve zaman. Aynı kaynak kimliği ikinci kez kredi oluşturamaz.
- Haftalık görev durumu ve mühürler sunucuda tutulur. Ödül alma tekil işlem anahtarıyla idempotenttir. Güncel haftanın görevleri önceden hesaplanır, sorgularda tüm işlem geçmişi taranmaz.
- Jetonla araç alma tek bir sunucu transaction'ında yapılır: kimlik ve mührü doğrula, stok/seri ayır, jetonu düş, aracı üret/sahipliği aktar, işlem makbuzu yaz. Yetersiz bakiye, dolu garaj veya bitmiş stokta hiçbir kısmi değişiklik kalmaz. Garaj doluysa kullanıcıya yer açma/depoyu geliştirme yönlendirmesi gösterilir; ödeme yapılmaz.
- Jeton mağazası işlemi mevcut TL ilan satın alma akışı gibi gösterilse de TL bakiyesine, IAP raporuna veya normal piyasa satış hacmine karışmaz. Ödül aracı görevde yeni satın alma olarak sayılmaz. İlk sürümde bu araçlar tekrar ilana, takasa veya sistem alıcısına verilemez; bu kural araç kartında açıkça görünür. Daha sonra alınıp satılabilir koleksiyon pazarı ayrı ekonomi incelemesi gerektirir.
- Özellik bir bayrakla kapatılabilir; yeni ödül dağıtımı ve yeni satın alma durur, mevcut bakiyeler/sahiplikler korunur. Admin düzeltmeleri gerekçeli ve denetlenebilir olur.

## Mobil tasarım ve animasyon

- TK Jetonu için tek bir yüksek çözünürlüklü ana görsel üretildi: siyah metal çekirdek, altın çerçeve, mavi emaye, kabartma TK ve teker izi. Dosya: `assets/images/currencies/tk-token-concept.png`. Bu bir konsepttir; oyuna eklerken gerçek alfa kenarı, 48/96/192 px okunurluk ve uygun sıkıştırma ayrıca doğrulanır.
- Görev kartı: marka logosu veya araç silueti, büyük `2/3` sayacı, ince ilerleme çizgisi, sağda jeton görseli ve kademeye uygun `+5`, `+7`, `+9` veya `+10`. Dört kart tek ekranda kaydırılabilir; ayrı bir haftalık mühür şeridi altta. Uzun açıklama yerine göreve dokununca açılan kısa kural paneli.
- Ödül alma: basış geri bildirimi; jeton kartın içinden hafifçe yükselir ve 500–800 ms boyunca cüzdan simgesine kavisle gider; sayı kazanılan gerçek miktar kadar artar. Haftalık mühür için ayrı 600 ms basma/ışık efekti. Ses ve titreşim tercihe/sistem ayarına bağlı. Düşük hareket tercihinde yalnızca kısa solma ve sayı güncellemesi vardır. Sunucu sonucu gelmeden görsel bakiye kesinleşmiş gibi gösterilmez; hata durumunda animasyon geri alınır.
- Satın alma: araç kartı döner veya spot altında belirir, fiyat ve mühür eşikleri görünür, onay sonrası jeton sayısı azalır ve araç kartı seri numarasıyla garaja kayar. 3D indirme animasyonu bloklamaz; düşük güçlü cihazda statik fotoğrafla aynı bilgi verilir.
- Animasyon varlıkları küçük tutulur: tek raster jeton varlığı, hareketler uygulama koduyla; ana listelerde sürekli parçacık/3D efekti yok. Erişilebilir etiketler ve renk dışı durum işaretleri korunur.

## Kademeli teslim ve doğrulama

1. **Ekonomi ölçümü ve kurallar:** Marka arzını ve oyuncu alım ritmini ölç, net sayılan işlem türlerini kilitle, hedefleri test verisiyle kalibre et. Çıktı: doğrulanmış haftalık sınırlar.
2. **Sunucu altyapısı:** Hafta/marka tanımı, sabit oyuncu hedefi, tekil alım olayları, ödül ve jeton defteri, mühür; eski haftalık görevleri bozmadan test et. Yarışan ödül talepleri, hafta değişimi, tekrar al-sat ve eski istemci davranışı test edilir.
3. **Admin koleksiyon mağazası:** Ayrı satış kanalı, teklif/taslak, stok, seri, fiyat, mühür ve yayın kontrolü. Çift kanal ve stok yarışları test edilir. Eski koleksiyon araçları otomatik taşınmaz.
4. **Mobil akış ve varlık:** Görevler, cüzdan, koleksiyon mağazası, satın alma onayı, makbuz, jeton/araç animasyonları. Gerçek iPhone ve Android cihazda performans, güvenli alan, çevrimdışı/tekrar deneme ve düşük hareket seçeneği doğrulanır.
5. **Kontrollü açılış:** Önce admin/test hesapları, sonra küçük oyuncu grubu, ardından herkese. İlk dört hafta görev tamamlama, jeton birikimi, mağaza dönüşümü, stok hatası ve kötüye kullanım izlenir. Ücretli paketlere jeton ekleme bu veriden sonra ayrı karar olur.

## Sonraki aşama: ücretli paketler

İlk sürümde beş mevcut IAP ürününün içeriği ve App Store/Play Store metni değişmez. Daha sonra jeton bonusu istenirse önce mühür kilidinin çalıştığı doğrulanır, sonra net bonus miktarı belirlenir. Mevcut satın alma doğrulaması, işlem anındaki paket içeriğini saklayan kayıt, iade halinde yalnızca o işlemin jetonunu geri alma, mağaza açıklamaları ve iOS/Android sürüm uyumluluğu birlikte ele alınır. Ücretle alınan jetonların son kullanma tarihi olmaz. İçerik açıkça gösterilmeden mevcut paketin arka plandaki ödülü değiştirilmez.
