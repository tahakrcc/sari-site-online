# Galeri, fotoğraf stüdyosu ve reklam hızı — adım adım uygulama raporu

**Tarih:** 15 Ekim 2026  
**Durum:** Yerel kod iyileştirmeleri ve iPhone simülatöründe ilk galeri doğrulaması yapıldı. Gerçek cihaz ölçümü ve canlı dağıtım yapılmadı.  
**Kapsam:** İl seçerek girilen galeri bölgesi, galeri 3D binası ve oklarla geçiş, albümde çekim bekleyen araç kartı, albümün otomatik fotoğraf stüdyosu, ilan/vitrin fotoğraf stüdyosunun aynı üst çubuk sorunu ve ödüllü reklam düğmesi.

## 1. Oyuncunun gördüğü sorunlar ve mevcut akış

| Oyuncunun gördüğü | Kodda bugün görülen akış | Doğrulanması gereken nokta |
| --- | --- | --- |
| İl seçince galeriler ve 3D geç açılıyor | `usePlayerGalleriesState` ilk seferde 30 kayıt ister. `galleriesPaged` her kayıt için galeri puanı ve vitrin araç sayısını hesaplar. Galeri sahnesi WebView içinde ortak bina dosyalarını açıp modeli kurar. | Sürenin ne kadarı Convex cevabı, ağ/disk, WebView başlangıcı, dosya doğrulaması ve ilk çizim? |
| Oka basınca diğer galeri gelmiyor veya çok bekletiyor | `district.tsx` geçiş sırasında okları kapatır; kilit ancak 3D taraftan `arrived` gelince kalkar. `visitGallery` hedef binayı yeniden kurar ve hazır olmasını bekler. Sayfa sonundaki ileri hareket ayrıca yeni metadata sayfasını bekleyebilir. | İki farklı bekleme yolunda hata/timeout var mı? Hızlı dokunuşlar neden kayboluyor? |
| Fotoğrafı bekleyen kart fark edilmiyor | Albümde bekleyen yer, açık krem zemin üzerinde altın tonlu `◉` ve küçük `FOTOĞRAFLA` yazısıyla gösteriliyor. | Gerçek telefon boyutunda kontrast ve dokunma alanı yeterli mi? |
| iPhone'da stüdyonun üst alanı çakışıyor, çıkış zor | Albüm çekimi `AppModal` içinde `ScreenSafeArea` kullanıyor; bu bileşen üst kenarı güvenli alana dahil etmiyor. İlan/vitrin stüdyosu ayrı `SafeAreaView` kullanıyor. | Sorun albümde mi, ilan/vitrin stüdyosunda mı, ikisinde mi? iPhone ekran görüntüsü ve dokunma testiyle doğrula. |
| Fotoğraf geç çekilip albüme ekleniyor | Albüm, model `ready` olduktan sonra 450 ms bekleyip WebView'den fotoğraf ister; görüntü base64 olarak uygulamaya döner, dosyaya yazılır, hazırlanır, yüklenir, doğrulanır, albüme kaydedilir; ardından 650 ms daha beklenir. | Model yükleme, görüntü yakalama, hazırlama, ağ yüklemesi ve kayıt süreleri ayrı ölçülmeli. |
| Reklam İzle'ye basınca uzun süre bekleniyor | Düğmeye basıldıktan sonra izin kontrolü, reklam sisteminin başlatılması, sunucuda ödül niyeti oluşturulması ve reklam yüklemesi sıralı çalışır. Reklam yüklemesinin zaman aşımı 30 sn'dir. | Gecikme izin ekranı, SDK başlatması, ağ, reklam bulunmaması veya ödül niyetinden hangisi? |

**Dosya haritası:** `app/gallery/district.tsx`, `hooks/api/usePlayers.ts`, `convex/players.ts` (`galleriesPaged`), `components/3d/GalleryDistrict.native.tsx`, `components/3d/galleryDistrictScene.ts`, `components/3d/CachedModelWebView.tsx`, `lib/galleryAssetCache.ts`, `app/album.tsx`, `components/album/AlbumBook.tsx`, `components/vehicle/PhotoStudioModal.tsx`, `components/ui/AppModal.tsx`, `components/ui/ScreenSafeArea.tsx`, `components/3d/WebViewVehicleStudio.tsx`, `components/ads/RewardedPromotionButton.native.tsx`.

Mevcut galeri paketinin manifestinde ortak dosyalar **16.319.898 bayt** olarak kayıtlıdır. Bu sayı telefona her geçişte gerçekten indirilen bayt demek değildir; önbellek ve indirme davranışı ölçülmelidir. `CachedModelWebView` galeri bölgesinde hazır olma ölçümünü kapatıyor (`measureReady={false}`); bölgeye özel ölçüm gereklidir. Disk önbelleği dosyanın SHA-256 doğrulamasını yapar. Doğrulama maliyeti ve tekrar sıklığı ayrıca gözlenmelidir; güvenlik kontrolü ölçüm yapılmadan kaldırılmayacaktır.

## 2. Çalışma kuralı ve performans hedefleri

Önce iPhone ve Android gerçek cihazlarında, Wi-Fi ve yavaş mobil bağlantıda **en az 10'ar denemelik** başlangıç ölçümü alınacak. Her ölçümde uygulama sürümü, cihaz sınıfı, ilk/tekrar açılış, ağ türü ve önbellek durumu kaydedilecek. Oyuncu adı, galeri adı, plaka, fotoğraf veya reklam kimliği telemetriye yazılmayacak. p50 ve p95 birlikte raporlanacak; tek başarılı deneme yeterli sayılmayacak.

| Ölçüm | Başlangıç olayı | Bitiş olayı | İlk kabul hedefi* |
| --- | --- | --- | --- |
| İl → ilk galeri kartı | İle dokunma | İlk kart/oklar kullanılabilir | sıcak durumda p95 ≤ 1,5 sn |
| İl → ilk 3D bina | İle dokunma | Bina ilk kez görünür | sıcak durumda p95 ≤ 3 sn |
| Ok → hedef galeri | Oka dokunma | Doğru galeri adı ve binası görünür | hazır komşuda p95 ≤ 2 sn |
| Stüdyo → çıkış | Kapat'a dokunma | Albüm/önceki sayfa görünür | p95 ≤ 0,5 sn |
| Otomatik çekim geri bildirimi | Model hazır / çekim başlar | Flaş ve fotoğraf önizlemesi görünür | p95 ≤ 1 sn |
| Fotoğrafın kalıcı kaydı | Fotoğraf oluşturulur | Sunucu albüm durumunu doğrular | normal ağda p95 ≤ 5 sn |
| Hazır reklam → gösterim | İzle'ye dokunma | Tam ekran reklam açılır | p95 ≤ 1 sn |

\* Bunlar mevcut ölçüm sonucu veya garanti değil, ilk doğrulama hedefidir. Başlangıç ölçümünden sonra cihaz ve ağ sınıfına göre nihai eşik yazılır. İlk açılış ve zayıf ağ ayrıca raporlanır; sıcak önbellek hedefiyle karıştırılmaz.

## 3. Uygulama sırası

### Adım 0 — Başlangıç ölçümü ve tekrar üretilebilir senaryolar

- [ ] Geliştirme/üretim yapılandırmasını, iOS/Android uygulama sürümünü ve kullanılan galeri paket sürümünü kaydet.
- [ ] Galeri için şu zamanları ayrı işaretle: şehir seçimi, metadata cevabı, WebView hazır, ortak kaynakların indirilmesi/önbellekten açılması, ilk bina çizimi, ok basışı, hedef binanın hazır olması, `arrived`, vitrin araçlarının tamamlanması.
- [ ] İlk il açılışı, aynı ile dönüş, şehir değiştirme, aynı ilde 1/10/30+ galeri ve sayfa sonu senaryolarını ölç. Oklara art arda basıldığında hedef sırası ve kilit süresini kaydet.
- [ ] Albüm için model URL çözümü, 3D hazır olma, çekim, base64 dönüşü, dosya hazırlama, yükleme, doğrulama ve `completePhoto` sürelerini ayrı kaydet.
- [ ] Reklam için izin durumu, SDK hazırlığı, ödül niyeti, reklam `LOADED`, `show`, `CLOSED` ve sunucu ödül onayı sürelerini ayrı kaydet. Reklam bulunamaması ayrı sonuçtur.
- [ ] iPhone'da stüdyonun üst çubuğunu ve Kapat/Bitti dokunma alanlarını gerçek ekranda kaydet; Android'de üst/alt sistem çubuklarını kontrol et.

**Çıkış:** En yavaş iki aşama ve tekrar üretim adımları belli olmadan varlık sıkıştırma, sunucu sorgusu veya reklam akışı rastgele değiştirilmez.

### Adım 1 — Stüdyodan çıkış ve bekleyen kartın görünürlüğü

- [ ] Albüm modalinde **modalin kendi güvenli alan ölçümünü** kullanarak üst inset'i uygula; Kapat düğmesini iPhone durum çubuğunun altında, en az 44×44 pt dokunma alanında tut. İlan/vitrin `PhotoStudioModal` için aynı cihaz testini yap; yalnız sorunlu akışı değiştir.
- [ ] Kapat ve sistem geri eylemini çekim/yükleme durumlarında tanımla. Kalıcı kayıt sürerken çıkış istenirse oyuncunun fotoğraf hakkı kaybolmamalı; tekrar girişte sunucudaki gerçek durum gösterilmeli.
- [ ] Bekleyen albüm kartına zeminden ayrılan koyu mavi veya mercan renkli, beyaz kamera simgeli köşe işareti ekle. Sadece renge dayanmamak için erişilebilir etiketi “Fotoğraf çekimi bekliyor” olarak tut. Tamamlanan/henüz alınmayan kartlara işaret koyma.
- [ ] Kartın dokunma ve ekran okuyucu davranışını dört kartlık sayfada, küçük ekranda ve büyük yazı boyutunda doğrula.

**Çıkış:** iPhone ve Android'de stüdyodan her aşamada geri dönülebilir; bekleyen kart ilk bakışta ayırt edilir. Var olan ilan fotoğrafı akışı bozulmaz.

### Adım 2 — Galeri listesinin veri yolunu hafifletme

- [ ] Adım 0 ölçümü sunucu sorgusunu yavaş gösterirse bölge için ayrı, yalnız gereken alanları döndüren sayfalı sorgu tasarla. İlk ekranda 30 galerinin puan/vitrin hesabını beklemek yerine seçili galeri ile 1–2 komşusunu hızlı getir; diğer sayfayı ileri ok yaklaştığında yükle.
- [ ] Mevcut galeri sırasını, engelleme/uygunluk kurallarını ve cursor davranışını koru. Puan ve vitrin sayısı ilk 3D görünmesini geciktiriyorsa sonradan doldur; boş/geç gelen alanları doğru ve dürüst göster.
- [ ] İleri okun sayfa sonunda “çalışmıyor” gibi görünmesini önle: dokunma hemen kabul edilsin, yalnız gerekli metadata beklenirken kısa durum gösterilsin; yeni kayıt yoksa ok doğru biçimde pasifleşsin.
- [ ] Sunucuda belge okuma sayısı, query p95 süresi ve sonuç boyutunu eski/yeni akışta karşılaştır. Bu değişiklik Convex koduna girerse önce `convex/_generated/ai/guidelines.md` okunacak; eski istemciyle uyum ayrıca kontrol edilecek.

**Çıkış:** 1, 10 ve 30'dan fazla galeride sıra atlama, tekrar eden galeri ve yanlış “son galeri” yok; ilk kart hedef süreye yaklaşır.

### Adım 3 — 3D ilk açılış ve okla geçiş

- [ ] Ortak galeri dosyalarının ağ/disk önbelleği, SHA doğrulaması, WebView köprü aktarımı, GLTF ayrıştırması ve GPU'ya yüklenmesini ayrı ölç. Yaklaşık 16 MB manifest toplamını yalnız gerektiği zaman indir; aynı dosyanın gereksiz yeniden açılıp doğrulanmasını güvenlikten ödün vermeden azalt.
- [ ] Sadece seçili binanın 3D sahnede olduğu mimariyi koru. Seçili bina görünürken **en fazla bir sonraki komşunun** hafif metadata ve gerekli ortak dosyalarını hazırla; tüm şehrin 3D binalarını belleğe alma.
- [ ] İlk görünür bina, vitrin araçlarının 3D modellerinden bağımsız açılsın. Araçlar sonra yüklenirken binanın tıklanması ve oklar çalışmaya devam etsin.
- [ ] Geçiş animasyonunun başlangıcı dokunma anında görülsün. Yeni bina hazır değilse gökyüzü/bulut yolculuğu kısa bir yükleme durumunda kalsın; uzun belirsiz donma olmasın. Hazır gelince animasyon tamamlanıp **doğru** galeri kartı/binası birlikte değişsin.
- [ ] `transitioning`/`visiting` kilidine hata ve zaman aşımı yolu ekle. Art arda ok basışlarında en son geçerli yön isteği kuyruğa alınsın veya belirgin biçimde reddedilsin; eski 3D sonucu son seçimi geri çevirmesin. Şehir değiştirildiğinde eski istekler iptal/etkisiz kılınsın.
- [ ] Kaynak bırakma, WebView kapanması, önbellek sınırı ve düşük bellek davranışını denetle. Hareket azaltma açıkken geçiş süresi kısalsın, seçim ve yükleme güvenliği aynı kalsın.

**Çıkış:** Soğuk ve sıcak açılış, ileri/geri, sayfa sonu, hızlı 10 dokunuş, şehir değiştirme, çevrimdışı/yeniden çevrimiçi ve 3D hata durumlarında kalıcı kilit veya yanlış galeri yok.

### Adım 4 — Albümün otomatik fotoğraf çekimini hızlandırma

- [ ] Adım 0'a göre gecikme model yüklemesindeyse yalnız **sıradaki bekleyen modelin** kaynağını önceden çöz; aynı anda çok model indirme. Çekim ekranı açılınca kullanılan 3D sahneyi gereksiz tekrar kurma.
- [ ] Görüntü üretimi pahalıysa hedef fotoğraf çözünürlüğünü telefon ekranı ve albüm baskısı için yeterli düzeye indir; JPEG kalite/boyut karşılaştırmasını görsel kontrolle yap. Büyük PNG/base64 verisini gereksiz kopyalamayı azalt; mümkün olan yerel dosya yolunu kullan.
- [ ] Model hazır olur olmaz çekim efekti başlasın; mevcut sabit 450 ms ve kayıt sonrası 650 ms beklemeleri süre ölçümü ile yeniden ayarla. Oyuncu fotoğraf önizlemesini hemen görsün; sunucu kaydı bitene kadar durum “Kaydediliyor” olarak kalsın.
- [ ] Ağ yüklemesi, doğrulama veya `completePhoto` hata verirse çekim hakkı korunmalı. Tekrar denemede aynı model için ikinci fotoğraf/ikinci ödül oluşmamalı. Modal kapanır veya uygulama arka plana giderse gerçek sunucu durumu yeniden okunmalı.
- [ ] İlan/vitrin fotoğrafı manuel akışının ayrı olduğunu koru; ortak çekim bileşenindeki değişikliklerin onu yavaşlatmadığını ve fotoğraf sayısını bozmadığını test et.

**Çıkış:** Çekim görsel geri bildirimi hızlıdır; fotoğraf ancak kalıcı kayıt onayından sonra albümde tamamlanmış sayılır. Zayıf ağ/tekrar/arka plan koşullarında hak ve ödül kaybolmaz veya çoğalmaz.

### Adım 5 — Ödüllü reklamın hazır olma ve bekleme akışı

- [ ] Gecikme hangi aşamadaysa ona odaklan: izin kontrolünü ve SDK başlatmasını uygun ekrana girişte hazırlamak mümkün mü ölç; reklam isteğini kullanıcı eylemiyle ve mevcut sunucu doğrulamasıyla uyumlu tut.
- [ ] Önden reklam hazırlama kullanılacaksa sunucudaki **tek kullanımlık niyet ve SSV verisi** reklam isteğine doğru bağlanmalı. Kullanılmayan niyetler iptal edilmeli/süre dolmalı; ekran kapanınca dinleyiciler temizlenmeli. Hazır reklam başka kullanıcı, ilan veya ödül amacı için kullanılamaz.
- [ ] Düğmede “Hazırlanıyor”, “İzle” ve “Şu anda reklam yok · Tekrar dene” durumlarını ayır. 30 saniyelik sessiz bekleme yerine ölçüme dayalı erken geri bildirim ve kontrollü yeniden deneme göster; reklam sağlayıcısının no-fill yanıtını uygulama arızası diye sunma.
- [ ] `EARNED_REWARD` ve sunucu SSV onayı gelmeden ödül verme. Reklam gösterildikten sonra ekran kapansa bile mevcut ödül niyetinin sonucunu yeniden bağla; ikinci reklamı kazara başlatma.

**Çıkış:** Hazır reklam hızlı açılır; hazır olmayan reklamın durumu anlaşılır; no-fill/izin reddi/ağ kopması/erken kapatma/SSV gecikmesinde ödül yanlış verilmez ve düğme takılı kalmaz.

### Adım 6 — Birleşik test, performans karşılaştırması ve sürüm kararı

- [ ] Hedefli testler: galeri sayfalama ve sıralama; hızlı ileri/geri ve iptal; WebView `ready/arrived/error`; önbellek doğrulaması; albüm tekil kayıt/tekrar; reklam niyeti/SSV ve dinleyici temizliği.
- [ ] Projenin tür kontrolü ve ilgili testleri çalıştır. Testler gerçek cihaz performansı yerine geçmez.
- [ ] Gerçek iPhone ve Android'de, en az bir düşük/orta sınıf cihazda, Wi-Fi ve kısıtlı bağlantıda Adım 0 senaryolarını tekrar et. p50/p95, başarısızlık ve bellek değerlerini **önce/sonra** tablosuna işle.
- [ ] Erişilebilirlik: büyük yazı, ekran okuyucu, hareket azaltma, iPhone üst güvenli alanı ve Android gezinme çubuğu. Görsel geçiş sırasında düğmelerin yanlışlıkla alttaki sahneye dokunmamasını kontrol et.
- [ ] Dağıtım paketini ayır: sunucu sorgusu değişikliği için Convex dağıtımı, R2 varlık değişikliği için eski URL'leri koruyan sürümlü varlık yayını, mobil arayüz/WebView/reklam akışı için mevcut uygulama güncelleme yönteminin uygunluğu. Mağazadaki eski istemcinin sunucu değişikliğinden bozulmaması ayrı kapıdır. Gerçek cihaz testi ve geri alma planı olmadan “herkese hazır” işaretlenmez.

**Çıkış:** Adım 0 ölçümlerine karşı yazılmış önce/sonra sonuçları, geçen testler, kalan riskler ve iOS/Android dağıtım kararı rapora eklenir.

## 4. Öncelik ve ilerleme kaydı

| Sıra | İş | Neden önce? | Durum |
| --- | --- | --- | --- |
| 0 | Ölçüm | Yavaşlığın gerçek kaynağını ayırır | Oturum içi ölçüm kodu eklendi; gerçek cihaz başlangıç değerleri bekliyor |
| 1 | Stüdyo çıkışı ve kart işareti | Oyuncunun çıkamaması doğrudan kullanılabilirlik hatasıdır | Yerel kod ve tür kontrolü tamam; iPhone/Android ekran testi bekliyor |
| 2 | İl listesi veri yolu | 3D açılmadan önceki beklemeyi azaltır | İlk şehir isteği 30'dan 4 galeriye indirildi; cihaz ölçümü bekliyor |
| 3 | 3D geçişi | Okların takılması ve uzun indirme hissini giderir | Sayfa bekleme durumu, hedef doğrulaması ve 3D hata yolu eklendi; vitrin araçları ilk binadan sonraya ertelendi; cihaz testi bekliyor |
| 4 | Albüm çekimi | Efekti hızlandırırken kalıcı kaydı korur | Sabit çekim beklemesi ve son bekleme kısaltıldı; kayıt/ağ ölçümü bekliyor |
| 5 | Reklam açılışı | Sağlayıcı gecikmesini uygulama gecikmesinden ayırır | İzin, SDK, sunucu niyeti ve reklam ağı süreleri ayrıldı; cihaz ölçümü bekliyor |
| 6 | Cihaz testi ve sürüm | İyileşmenin gerçekten görüldüğünü kanıtlar | iPhone 17 Pro simülatöründe iki galerili Adana akışı geçti; gerçek iPhone/Android ve mağaza sürümü kararı bekliyor |

Her adım sonunda bu tablo, ölçüm, değişen dosyalar, test sonucu ve açık risk güncellenecek. Bir adım yalnız kod yazıldığı için “tamamlandı” sayılmayacak.

### 15 Ekim 2026 — İlk uygulama kaydı

- Albüm çekim modalinin üst güvenli alanı kendi `SafeAreaView` bileşeniyle ayrıldı; Kapat düğmesinin dokunma alanı büyütüldü. İlan/vitrin fotoğraf modalinin zaten dört kenarı kullandığı görüldü, bu tur değiştirilmedi.
- Albümde çekim bekleyen kartlara koyu mercan bildirim işareti, daha belirgin merkez simgesi ve kontrastlı eylem rengi eklendi. Durum ekran okuyucu etiketinde de belirtiliyor.
- Galeri metadata/ilk bina/geçişi, albüm model/çekim/kayıt aşamaları ve reklam hazırlığı/yüklemesi için kimliksiz, yalnız cihaz oturumunda yaşayan p50/p95 ölçümü eklendi. Yönetici hesabı Ayarlar ekranından özeti açıp sıfırlayabiliyor. Bu istatistikler henüz gerçek cihazdan toplanmadı ve üretime gönderilmedi.
- `npm run typecheck` geçti. İlgili 4 test dosyasında 46 test geçti. iPhone 17 Pro simülatöründe yeni kod Metro üzerinden açıldı; fakat bu çalışma kopyasının yerel Convex bağlantısı reddedildi (`WebSocket 1006 / Connection refused`). Giriş gerektiren galeri/albüm akışları bu nedenle cihazda tamamlanamadı. Deneme sonrası Metro ve simülatör kapatıldı. Gerçek iPhone/Android testi yapılmadı.
- Sonraki çalışma: Adım 0 ölçümlerini cihazlarda almak; ardından Adım 2'deki il sorgusu ile Adım 3'teki 3D geçişi en yavaş aşamaya göre değiştirmek. Kodun mevcut çalışma ağacında çok sayıda başka değişiklik bulunduğundan sürüm paketi hazırlanırken kapsam ayrıca ayrılmalı.

### 15 Ekim 2026 — İl listesi ve geçiş için ilk yerel iyileştirme

- Galeri bölgesi ilk istekte 30 yerine 4 galeri ister; sonraki dörtlü gruplar okla ilerlerken yüklenir. Genel galeri arama ekranı eski 30'luk sayfalama davranışını korur. Sıra, görünürlük ve sunucu dönüş biçimi değiştirilmedi.
- 3D sahneden geçişin tamamlandığı yanıtı hiç gelmezse 20 saniye sonra ok kilidi kalkar ve yeniden deneme gösterilir. Bu süre bir hız hedefi değil, süresiz kilidi önleyen hata sınırıdır.
- Tür kontrolü ve mevcut galeri sayfalama/sıralama testleri geçti. Gerçek cihaz p50/p95 ölçümü, yavaş ağ ve art arda ok denemesi hâlâ yapılmalı; bu yüzden Adım 2 ve 3 tamamlandı sayılmıyor.
- Albüm stüdyosunda 3D hazır olduktan sonraki sabit çekim beklemesi 450 ms'den 120 ms'ye, sunucu kaydı doğrulandıktan sonraki bekleme 650 ms'den 250 ms'ye indirildi. Polaroid giriş animasyonu 850 ms yerine 450 ms sürüyor. Bekleme zamanlayıcıları stüdyo kapanınca temizleniyor. Yükleme ve sunucu doğrulama sırası değiştirilmedi; gerçek cihazda animasyon ve fotoğraf bütünlüğü doğrulanmalı.

### 15 Ekim 2026 — Reklam beklemesinin aşamalara ayrılması

- Reklam düğmesi izin kontrolü, reklam sistemi, sunucuda ödül niyeti ve reklam ağından yükleme aşamalarını ayrı gösterir. Her aşamanın süresi yalnız cihaz oturumunda ve kimliksiz ölçülür.
- İzin alındıktan sonra reklam sistemi aynı JS oturumunda tekrar başlatılmaz; başlatma başarısız olursa sonraki deneme yeniden deneyebilir. Tek kullanımlık ödül niyeti, SSV ve iptal sırası değişmedi.
- Tür kontrolü ve ilgili reklam/performans testleri geçti. Hazır reklam süresi, no-fill oranı ve izin ekranı gerçek cihazda ölçülmedi. Bu aşama ve tüm rapor henüz tamamlanmış değildir.

### 15 Ekim 2026 — Galeri oklarının bekleme ve hedef doğrulaması

- İleri ok henüz gelmemiş sayfa verisini beklerken yükleme durumu görünür. Veri 15 saniye içinde gelmezse bekleme kilidi açılır ve oyuncu yeniden deneyebilir; arkadaki sorgunun geç yanıtı eski dokunmayı kendiliğinden uygulamaz.
- 3D sahnesinin `arrived` yanıtına hedef galeri kimliği eklendi. Uygulama yalnız beklenen galeriye ait yanıtla geçişi tamamlar; eski veya gecikmiş yanıt yanlış kartı onaylamaz.
- 3D sahne testinde iki ardışık geçişin doğru galeri kimliklerini döndürdüğü doğrulandı. Gerçek iOS/Android cihazında hızlı dokunuş ve zayıf ağ denemesi hâlâ gerekiyor.

### 15 Ekim 2026 — İlk bina ve vitrin araçlarının yükleme sırası

- İlk 3D bina hazır olmadan vitrin araçlarının `updateCars` isteği WebView sahnesine gönderilmiyor. Bina hazır mesajından sonra güncel vitrin listesi gönderiliyor; araçlar daha sonra yüklenebiliyor.
- WebView yeniden yüklenirse hazır durumu sıfırlanıyor. Böylece eski bir hazır bayrağı, yeni sahnede araç isteklerini yeniden erken başlatmıyor.
- Bu sıralamayı doğrulayan yeni birim testi ve mevcut 3D sahne testleri geçti. Gerçek cihazda ilk bina süresi ve vitrin araçlarının sonradan düzgün görünmesi ölçülmeli.

### 16 Ekim 2026 — Yerel iPhone simülatörü doğrulaması

- Yerel Convex ve Expo sunucusu birlikte açıldı; iPhone 17 Pro (iOS 26.5) geliştirme istemcisi yerel Convex'e bağlandı. Önceki bağlantı engeli bu oturumda tekrar etmedi.
- Adana ilinden iki galerili bölge açıldı. İlk `TK Galeri` binası göründü. İleri ok `Adana Test Galerisi` binasına, geri ok yeniden `TK Galeri` binasına geçti; ek bir ileri geçiş de tamamlandı. Geçiş sırasında ok ve inceleme düğmesi pasifleşti, hedef bina gelince yeniden kullanılabilir oldu. Gözlenen üç geçişte yanlış galeri adı/binası veya kalıcı kilit yoktu.
- Yönetici hesabının oturum içi ölçümü: il metadata 1 başarıda 66 ms; ilk 3D bina 1 başarıda 2.477 ms; galeri geçişi 3 başarıda p50 1.770 ms, p95 1.864 ms. Örnek sayısı azdır; bunlar yalnız simülatör ve yerel ağ sonucudur, gerçek cihaz performansı ya da eski sürüme göre iyileşme kanıtı değildir.
- Albüm ekranı açıldı ve 1/80 ilerleme ile ilk sayfadaki kazanılmış fotoğraf görüntülendi. Çekim bekleyen model bu sayfada bulunmadığından fotoğraf yakalama/kayıt süresi ve stüdyo çıkışı bu denemede ölçülmedi. Reklam akışı da denenmedi.
- Açık kapılar: gerçek iPhone ve Android'de en az 10'ar soğuk/sıcak deneme; 10/30+ galerili il, sayfa sonu ve art arda dokunuşlar; zayıf ağ/çevrimdışı; albümde bekleyen fotoğrafın çekimi ve kaydı; reklam no-fill/SSV; üst güvenli alan ve Android gezinme çubuğu. Bu sonuçlarla sürüm veya canlı dağıtım kararı verilmez.
