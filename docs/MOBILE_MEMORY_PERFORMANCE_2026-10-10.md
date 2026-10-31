# Android / iPhone ek bellek ve performans taraması

**Güncel son sonuç:** çoklu indeks birleşimi ve talep bazlı galeri eşleşmelerinde 206 Vitest dosyasında 1.117 test ve 20 Node testi geçti. Daha düşük sayılar önceki aşamalara aittir.

10 Ekim 2026. Önceki bellek düzeltmelerinin üzerine yapılan kaynak kodu taraması ve otomatik test çalışmasıdır. Mevcut çalışma ağacındaki diğer değişiklikler korunmuştur.

## Sırayla uygulanan düzeltmeler

| Alan | Bulgu | Düzeltme ve kanıt |
| --- | --- | --- |
| Fotoğraf hazırlama | `prepareListingImage` manipülasyon bağlamını ve oluşturulan yerel görüntü referansını açıkça bırakmıyordu. Büyük bitmap kaynaklarının bırakılması GC zamanlamasına kalıyordu. | İç içe `finally` bloklarıyla görüntü ve bağlam bırakılır. Kayıt tamamlanmadan bırakılmaz. Boyut okuma, yeniden boyutlandırma, render ve kayıt hatalarında da temizlik çalışır. 1.000 başarılı işlem ve hata yolları test edildi. |
| Geri sayımlar | `useClockValue` kullanan her bileşen ayrı aralık zamanlayıcısı kuruyordu; çok sayıda ilan rozeti ve geri sayımı bu sayıyı büyütüyordu. | Aynı sıklıktaki aboneler tek zamanlayıcı paylaşır. Son abone kapanınca zamanlayıcı ve kayıt kaldırılır. 1.000 saniyelik abone için 1 zamanlayıcı; kapanışta 0. Saniye/dakika zamanlayıcıları ayrıdır; yeniden açılışta güncel değer hemen okunur. |
| Kayan borsa şeridi | `LiveTicker` gezinme yığınında odak dışına çıktığında animasyonu sürdürüyordu; sürekli animasyon bir etkileşim olarak da kaydediliyordu. | Odak kaybında animasyon durur, yeniden odakta başlar. `isInteraction: false` kullanılır. 1.000 odak/kapatma döngüsünde başlatma ve durdurma sayıları eşittir. |
| Kurtarma kodunu kopyalama | Her dokunuş ayrı zamanlayıcı açıyor; kapanıştan sonra tamamlanan pano işlemi yeni zamanlayıcı oluşturabiliyordu. Eski zamanlayıcı yeni kopyalama geri bildirimini erken kapatabiliyordu. | Tek zamanlayıcı tutulur. Kapanışta temizlenir; nesil sayacı eski asenkron sonuçları yok sayar. 1.000 dokunuş, geç pano sonucu ve son dokunuşa göre iki saniyelik geri bildirim test edildi. Bu, kalıcı sızıntı kanıtından ziyade gereksiz geçici iş ve yaşam döngüsü hatasıdır. |
| İşlem Geçmişi | Sayfalar yüklendikçe ScrollView bütün işlem kartlarını ve fotoğraf bileşenlerini aynı anda oluşturuyordu. | FlatList kullanılır; ilk çizim ve parti boyutu 8, pencere boyutu 5. Filtre, takasın alınan tarafı, boş durum ve daha fazla yükleme korunur. |
| İlanlarım | Aktif ilanlar ve galeri talepleri ScrollView içinde topluca oluşturuluyordu. | İki bölümlü SectionList kullanılır. İki ayrı sayfalama düğmesi, kart eylemleri, özet ve boş durumlar korunur. Başlıklar yapışkan değildir. 1.000 kayıt testinde kart içeriği yalnız `renderItem` çağrıldığında hazırlanır. |

İlk dört alan için yeni testler önce eski davranış üzerinde başarısız oldu, düzeltmeden sonra geçti. Liste testleri kartların tembel oluşturulmasını ve mevcut davranışların korunmasını denetler; gerçek cihazın çizim süresini ölçmez.

## Tarama kapsamı ve sınırlar

- `app`, `components`, `hooks`, `providers`, `lib` içinde zamanlayıcı, animasyon, abonelik, modül önbelleği, fotoğraf işleme ve liste oluşturma yolları tarandı. Üretilmiş üçüncü taraf WebView paketleri değiştirilmedi.
- Model/disk/bridge önbellekleri, WebView galeri yükleme akışı, reklam dinleyicileri, AppState temizliği, hata raporlama sınırları, ekspertiz sayaçları ve mesaj sayfalaması incelendi. Önceki düzeltmelerin testleri tam çalışmada yeniden geçti.
- Her Map/Set veya tamamlanmamış Promise sızıntı sayılmadı. Aktif transferler ve ekranın kullanmaya devam ettiği veriler zorla silinmedi.
- Liste sanallaştırması ekrandaki kart/fotoğraf bileşeni sayısını azaltır; kullanıcının yüklediği sayfaların veri dizisini silmez. Yeni zamanlayıcı düzeni abonelerin gerekli güncellemelerini ortadan kaldırmaz; yalnız ayrı zamanlayıcı sayısını azaltır.
- Native API'ler ve React etkileri kontrollü taklitlerle sınanmıştır. Gerçek Android/iPhone heap, GPU belleği veya FPS ölçümü yapılmadı. Bu rapor tüm uygulamada sıfır sızıntı garantisi değildir.

API kontrolü: [Expo v57 ImageManipulator](https://docs.expo.dev/versions/v57.0.0/sdk/imagemanipulator/). Ayrıca kurulu paketin `ImageManipulator.ts` içindeki kaynak bırakma örneği ve `SharedObject.release()` tanımı incelendi.

## Test sonuçları

- Tam Vitest: **192 dosya / 997 test geçti**.
- Ayrı Node testleri: **20 test geçti**.
- TypeScript: geçti.
- Ölçek regresyon kontrolü: geçti.
- Test keşfi: 196 dosya doğrulandı; bunların 4'ü Node test dosyasıdır.
- `git diff --check`: geçti.
- Liste başlıklarının boşluk düzenlemesinden sonra ilgili 3 liste testi ve TypeScript tekrar geçti.

Yeni test dosyaları: `lib/listingImage.test.ts`, `hooks/useClockRefresh.lifecycle.test.ts`, `components/ui/LiveTicker.test.ts`, `components/auth/RecoveryCode.test.ts`, `lib/mobileVirtualizedLists.test.ts`.

Kayıtlar: `/tmp/mobile-memory-performance-tests.log`, `/tmp/mobile-memory-node-tests.log`. Önceki davranışı gösteren başarısız test kayıtları: `/tmp/mobile-perf-before.log`, `/tmp/mobile-ticker-before.log`, `/tmp/mobile-copy-before.log`.

Değişiklikler yereldir. Commit, push, backend yayını veya mağaza sürümü yapılmadı.

## Kalan sayfa ve pencerelerin devam taraması

### Doğrulanan ve düzeltilen sorunlar

1. **iPhone özel durum çubuğu: geç pil yanıtından sonra dinleyici sızıntısı.** `SystemStatusBar` kapandığında temizlik çalışsa bile bekleyen `isAvailableAsync` veya `getBatteryLevelAsync` sonradan tamamlanıp yeni pil dinleyicisi ekleyebiliyordu. Her iki bekleyişten sonra yaşam döngüsü kontrolü eklendi. İki gecikme senaryosu eski kodda başarısız, düzeltmeden sonra başarılıdır. Normal açılış/kapanış temizliği ve Android'in yalnız boşluk bırakan dalı da test edildi.
2. **Odak dışı sayfalarda zamanlayıcılar.** Canlı Piyasa (10 saniye), Garaj Yarışması (1 saniye), Liderlik (1 dakika), İlan Detayı ekspertiz sayacı (500 ms) ve Ekspertiz ekranı (200 ms) gezinme yığınında bağlı kaldıklarında çalışmaya devam ediyordu. Ortak `useScreenNow` ile ekran odağı kaybolunca saat aboneliği bırakılır. Geri gelince güncel zaman hemen okunur. Ekspertiz yokken ilgili sayaç başlamaz. İşlemin sunucu tarafındaki süresi veya merkezi ekspertiz tamamlama mekanizması değiştirilmedi.
3. **Başlıktaki mağaza simgesinin tekrarlayan animasyonu.** Canlı başlık sorguları zaten odakla sınırlandırılmıştı, fakat mağaza simgesi animasyonu sınırlandırılmamıştı. Odak dışındayken, düğme devre dışıyken veya azaltılmış hareket açıkken tekrar animasyonu kurulmaz. Aktif animasyon kapanışta iptal edilir.
4. **Favoriler listesi.** Sayfalar yüklendikçe bütün favori kartları ve fotoğraf bileşenleri oluşturuluyordu. FlatList kullanıldı. Özet, fiyat alarmı bilgisi, kapalı ilan durumu, kaldırma düğmesi, boş/yükleniyor durumu ve sayfalama korundu.
5. **Galeri Alım Talepleri listesi.** Aynı toplu kart oluşturma riski FlatList ile giderildi. Galeriye gitme ve teklif ekranına taşınan galeri/talep/bütçe parametreleri korundu.
6. **İşlem Değerlendirmeleri listesi.** Tamamlanan işlemler de FlatList üzerinden gerektiğinde oluşturuluyor. İtibar özeti, değerlendirme uygunluğu, puanlama bağlantısı ve daha fazla yükleme korundu.

Üç listede ilk çizim/parti boyutu 8, pencere boyutu 5'tir. Bu ayarlar veri kaybı veya yüklü sayfa sınırı oluşturmaz; kartların yerel görünüm ağacına topluca eklenmesini önler.

### İncelenen diğer yollar

- Fotoğraf stüdyosunun `visible=false` durumunda oturumu kaldırması, araç seçicinin mevcut FlatList sınırları, ödül pencerelerinin görünürlük/zamanlayıcı düzeni, AppModal'ın native pencere yapısı ve sabit içerikli destek ekranı kontrol edildi.
- Konum seçicinin sınırlı il/ilçe verisi ile sayfalandıkça büyüyen listeler ayrıştırıldı. Her ScrollView otomatik olarak hata sayılmadı.
- Tarama kaynak kodu üzerinden yapıldı. Bu kapsam listesi uygulamanın her olası durumunun cihazda çalıştırıldığı anlamına gelmez; gerçek RAM/GPU/FPS ölçümü yapılmadı. Diğer paketlerin veya henüz yeniden üretilmemiş akışların sızıntısız olduğu iddia edilmez.

### Ek test kanıtı

- `SystemStatusBar.test.ts`: 4 test; geç pil yanıtlarının dinleyici oluşturmaması, normal temizlik, Android dalı.
- `useScreenNow.test.ts`: 6 test; beş zaman aralığının her birinde 100 odak/kapatma/yeniden açma döngüsü ve etkin olmayan ekspertiz.
- `MarketHeader.test.ts`: 4 test; odak dışı, devre dışı, azaltılmış hareket ve 1.000 animasyon yaşam döngüsü.
- `mobileVirtualizedLists.test.ts`: 5 ek test; 1.000 favori/alım talebi/değerlendirme kaydında kartların gerektiğinde oluşturulması, kullanıcı eylemleri, boş/yükleniyor durumları ve sayfalama.
- Hook ve native kaynak davranışları kontrollü taklitlerle sınandı. Listelerin testleri FlatList'e veri/renderItem aktarımını ve kart eylemlerini doğrular; native liste motorunun gerçek FPS veya bellek kullanımını ölçmez.

**Son doğrulama:** 195 Vitest dosyası / 1.016 test, 20 Node testi, TypeScript, ölçek kontrolü, test keşfi ve `git diff --check` geçti. Test keşfi 199 dosya buldu; 4'ü ayrı Node testleridir.

Kayıtlar: `/tmp/remaining-mobile-pages-tests.log`, `/tmp/remaining-mobile-pages-node.log`. Yayın, commit veya push yapılmadı.

## Yeni ayrıntılı incelenen ekranlar ve seçim pencereleri

Bu tur, önceki düzeltmeleri tekrarlamak yerine şu altı sayfanın ilgili yollarına odaklandı:

| Sayfa / pencere | Doğrulanan sorun ve uygulama |
| --- | --- |
| `app/wanted.tsx` — Araç Aranıyor | Genel talepler ve kendi taleplerim sorguları aynı anda açıktı; yanıt penceresi kapalıyken garaj sorgusu da çalışıyordu. Sekme sorguları yalnız seçili sekmede, garaj sorgusu yalnız bir talep seçiliyken açılır. Ana talep listesi FlatList oldu; böylece tüm WantedCard bileşenleri ve kart başına teklif sorguları topluca oluşturulmaz. |
| `app/daily-duel.tsx` — araç seçimi | Araç kartları ScrollView içinde her üst bileşen çiziminde topluca hazırlanıyordu. FlatList ile yalnız gerekli kartlar oluşturulur; kapalı seçiciye boş veri verilir. Ekranın saniyelik saati de önceki ortak odak kontrollü saate geçirildi. |
| `app/gallery/deals.tsx` — galeri işlemleri | Gelen teklifler, alım talepleri ve gönderilen teklifler sayfalandıkça tüm kartlar bağlı kalıyordu. Üç bölümlü SectionList kullanılır. Üç veri kaynağının sayfalama düğmesi, kabul/ret ve tutar penceresi korunur. Karşı teklif fiyatı eksikse asıl fiyat kullanılır. |
| `app/auctions.tsx` — açık artırmalar | Sayfanın tamamı saniyede bir yeniden oluşturuluyordu. Canlı/yaklaşan/sonuçlanan listeleri SectionList'e, saat yalnız küçük geri sayım bileşenine taşındı. Sonuçlanmış açık artırmanın geri sayım aboneliği yoktur. Odak kaybında saat abonelikleri durur. |
| `app/conversation/[id].tsx` — mesajlaşma | Ertelenmiş otomatik kaydırma isteğinin açık bir iptal sahibi yoktu. Ortak animasyon karesi callback'i kapanışta iptal edilir; geç tamamlanan gönderme işlemi kapanmış ekranda yeni kare başlatamaz. |
| `app/support/[id].tsx` — destek konuşması | Aynı kare öncesi çok sayıda otomatik kaydırma isteği kuyruğa girebiliyordu. Yalnız en güncel istek tutulur; kapanışta iptal edilir. Eski mesajları okurken sona çekmeme ve eski sayfaları yükleme kuralları değiştirilmedi. |

**Davranış notu:** Araç Aranıyor sekmeleri artık arka planda sayfalama aboneliği tutmaz. Sekmeye geri dönülünce o sekmenin sayfalı sorgusu yeniden açılır; önceki sayfa sayısının korunması hedeflenmedi. Kullanıcı verisi silinmez ve sunucu işlemleri değiştirilmez. Başka `useMyVehiclesPaged` çağrıları varsayılan olarak etkin kalır.

Bu turda yeni bir kalıcı native bellek sızıntısı yeniden üretilmedi. Düzeltmeler gereksiz sorgular, toplu kart oluşturma, gereğinden geniş saniyelik çizim ve kısa süreli ertelenmiş işlerin temizliğiyle ilgilidir. Bir sonraki animasyon karesine kalan iş tek başına kalıcı sızıntı diye sınıflandırılmadı.

### Bu turun otomatik doğrulaması

- `mobileRemainingWindows.test.ts`: 7 test. Talep sekmesinin `skip` davranışı, kapalı/açık garaj, 1.000 talep ve araç, düello seçim mutasyonu, üç galeri bölümü/sayfalaması, teklif kabulü, açık artırma yönlendirmesi ve geri sayımın küçük bileşene ayrılması.
- `useMyVehiclesPaged.test.ts`: 2 test. Gerçek hook'un etkin/kapalı durumlarda sorguya doğru parametre veya `skip` vermesi.
- `useAnimationFrameCallback.test.ts`: 2 test. 1.000 isteğin tek bekleyen kareye indirilmesi, son argümanların kullanılması, kapanış ve Activity etkisi yeniden bağlanışı.
- Önceki destek otomatik kaydırma testleri de geçti.
- **Tam sonuç:** 198 dosya / 1.027 Vitest testi, 20 Node testi geçti. TypeScript, ölçek kontrolü ve `git diff --check` temiz. Test keşfi 202 dosyayı doğruladı; 4'ü ayrı Node test dosyasıdır.
- Kayıtlar: `/tmp/mobile-unreviewed-windows-tests.log`, `/tmp/mobile-unreviewed-windows-node.log`.

Native API ve liste davranışları testlerde taklit edildi; gerçek cihaz RAM/FPS ölçümü yapılmadı. Bu kapsamdaki test başarıları incelenmemiş tüm akışların sızıntısız olduğunu kanıtlamaz. Değişiklikler yerel; commit/push/yayın yapılmadı.


## Mobil ekranlar ve sunucu yükü — son devam taraması

Bu turda reklam doğrulama penceresi, galeri yönetimi/eşya önizleme akışı, mesajlaşmanın ekspertiz sorguları, açık artırma detayı ve marka piyasasının liste/portföy/detay sorguları incelendi. Convex yönergeleri ve reviewer rehberi kullanıldı. Önceki değişiklikler korundu.

| Alan | Doğrulanan sorun ve uygulanan düzeltme |
| --- | --- |
| Reklam doğrulama | Canlı Convex aboneliğine rağmen her 2 saniyede `refreshKey` değiştirilerek sorgu yenileniyordu. `useRewardIntentStatus` sabit `{ nonce }` aboneliği kullanır; tamamlanma/iptal sunucu değişikliğinden, süre dolması tek yerel zamanlayıcıdan gelir. 15 dakika boyunca bekleyen bir istek için yaklaşık 450 periyodik yenileme kaldırılır; ilk abonelik ve gerçek veri değişikliklerinin sorguları devam eder. Sunucu ödül yetkilendirmesi değişmedi. |
| Mesajlaşma | İlk 50 ekspertiz raporu indirilip tek ilan aranıyordu. Mevcut `by_listing_requester` indeksini kullanan tek-ilan sorgusuna geçildi. Daha eski raporlar artık ilk sayfanın dışında kaldığı için kaçırılmaz. Satıcı/hurda konuşmalarında gereksiz iki ekspertiz sorgusu atlanır. Rapor varlığına dayalı mevcut hazır mesaj davranışı korunur. |
| Galeri yönetimi | Galeri nesnesi her değiştiğinde idempotent eski eşya dönüşümü tekrar çağrılıyordu. Kontrol boş envanter durumuna ve kullanıcı kimliğine bağlıdır. Sunucu eski eksik envanteri `[]` olarak normalleştirdiğinden boş listede kontrol korunur; dolu listede çağrı yoktur. İsim/tema düzenleme aynı kontrolü tekrarlatmaz. |
| Açık artırma detayı — istemci | Tamamlanmış açık artırmalarda da saniyelik saat çalışıyordu. Saat yalnız planlı/canlı durumlarda ve ekran odaktayken çalışır. Canlı ekranın saniyelik yenilenmesi işlev için korunur. |
| Açık artırma detayı — sunucu | Detay, araç ve katılımcı önizlemesini ikinci kez okuyordu. Aynı sorguda yüklenen araç ve ilk üç katılımcı yeniden kullanılır. Son beş teklif ve son yirmi katılımcı için profiller benzersiz kimlik başına bir kez okunur. Önceden bu iki listede 25, ek önizlemede 3 profil okuması olabiliyordu; şimdi bu listelerdeki benzersiz kişi sayısı kadar okuma yapılır. Yetkili izleyicinin mevcut kimlik/kapasite kontrolleri ayrıdır ve korunur. Önbellek sorgu dışına taşmaz. |

Marka piyasasında ana tablo 80 marka/pozisyon/izleme, detay 49 mum/20 haber/8 işlem ile sınırlandırılmış ve indeksliydi. Bu tur bu limitleri veya piyasa ekonomisini değiştirmedi. Bu alanın sınırlı veri okuması, bütün uygulama için kapasite garantisi değildir.

### Otomatik doğrulama

- Yeni `hooks/useRewardIntentStatus.test.ts`: 5 test; 15 dakikalık sınır, değişmeyen sorgu argümanları, tamamlanmanın üstünlüğü, 1.000 temizlik döngüsü, yeni istek ve arka plandan dönüş.
- Yeni `lib/mobileServerLoad.test.ts`: 11 test; mesajlarda hedefli rapor/skip, galeri normalizasyonu ve sabit etki bağımlılıkları, beş açık artırma durumunda saat seçimi. Native bileşenler taklit edilir.
- `convex/auctions.test.ts`: kişi okumalarının tekilleşmesi, sonraki istekte yeni ismin görünmesi ve silinmiş kişi davranışı eklendi. Gerçek `convex-test` verisiyle isim maskeleme, katılımcı sırası, önizleme ve araç alanları doğrulandı.
- Tam çalışma: **200 Vitest dosyası / 1.044 test**, ayrıca **20 Node testi** başarılı.
- TypeScript, ölçek regresyon kontrolü, test keşfi (**204 dosya; 4 Node dosyası**) ve değişiklik biçim kontrolü geçti.
- Kayıtlar: `/tmp/mobile-server-full.log`, `/tmp/mobile-server-node.log`, `/tmp/mobile-server-types.log`, `/tmp/mobile-server-targeted.log`, `/tmp/mobile-server-ui.log`.

Bu tur yeni bir kalıcı native bellek sızıntısı kanıtlanmadı; gereksiz zamanlayıcı, yeniden sorgulama ve tekrarlı veri okuma azaltıldı. Gerçek cihaz heap/FPS veya eşzamanlı üretim kullanıcı kapasitesi ölçülmedi. Backend düzeltmesi yereldir: açık artırma okuma optimizasyonunun canlıya geçmesi için Convex dağıtımı, mobil düzeltmeler için uygulama güncellemesi gerekir. Yeni şema/indeks veya veri göçü gerektiren değişiklik eklenmedi; dağıtım yapılmadı.


## Kalan ekranlar — sorgu yükü devamı

İncelenen akışlar: marka piyasası listesi/portföyü/detayı, ana sayfa piyasa özeti, galeri kontrol merkezi, galeri yükseltme penceresi, galeriye satış ve araç seçimi, garaj, vitrin ve ilan oluşturma aramaları. Bu tur mevcut değişiklikler korunarak aşağıdaki düzeltmeler yapıldı.

| Bulgu | Uygulanan düzeltme ve kapsam |
| --- | --- |
| Haber göstermeyen piyasa ekranları haberleri de okuyordu | `brandMarket.board` için isteğe bağlı `includeNews` eklendi. Liste, portföy, ana sayfa ve piyasa özeti `false` gönderir. Böylece bu abonelikler haber tablosunu hiç okumaz; önceki en fazla 30 haber belgesinin okuması ve bu tablonun değişiklik bağımlılığı kalkar. Piyasa fiyatları, kişisel pozisyonlar, favoriler ve bakiye korunur. Eski `{}` çağrısı haberli cevabı almaya devam eder. Marka detayındaki haberler değişmedi. |
| Aktif talep olmadan araç eşleştirme taraması | Galeri paneli, aktif alım talebi yoksa 250 araçlık aday havuzunu okumaz. Aktif talepte aynı sınırlı havuz kullanılır; eşleşmeler iki kez filtrelenmek yerine bir kez hesaplanır. Fiyat yakınlığına göre ilk üç aday ve aday sayısı korunur. |
| Odak dışındaki galeri kontrol merkezi | Ekran odakta değilken ağır panel sorgusu `skip` olur; yükseltme penceresi de odak dışında açılmaz. Odak geri geldiğinde abonelik yeniden başlar. Diğer galeri özet bileşeninin zaten odak kontrolü yaptığı doğrulandı. |
| Her harfte yenilenen araç aramaları | Garaj, vitrin, ilan oluşturma ve galeriye satış, ortak iki hook üzerinden 300 ms beklemeli arama kullanır. Metin girişi anında güncellenir; sunucu argümanı yazmaya ara verilince değişir. İlk değer bekletilmez. Sayfalama ve talep kimliği korunur. |
| Seçimden sonra açık kalan aday araç sorgusu | Galeriye satışta bir araç seçilmiş ve seçim penceresi kapalıysa aday sorgusu `skip` olur. Pencere açıldığında tekrar başlar. Henüz seçim yokken ilk sorgu ve alım talebine göre otomatik seçim akışı korunur. Seçili araç formda kalır; fiyat/teklif yetkilendirmesi sunucuda devam eder. |

Galeri yükseltme penceresi zaten koşullu bağlanıyordu; kapalıyken sorgu açtığı varsayılarak gereksiz değişiklik yapılmadı.

### Test kanıtı

- `convex/brandMarket.test.ts`: gerçek test verisiyle hafif/önceki cevap eşitliği; haber atlandığında `brandMarketNews` sorgu çağrısı **0**. Önceki yetki, seviye ve işlem testleri de geçti.
- `convex/dashboardMetrics.test.ts`: talep yok/kapalı/süresi dolmuş/aktif durumlarında aday taraması sırasıyla **0/0/0/1**. Aktif durumda iki adayın sayısı ve fiyat sırası korundu. Okumalar gerçek `convex-test` bağlamını saran sorgu sayacıyla kontrol edildi; üretim maliyeti ölçülmedi.
- `hooks/useMyVehiclesPaged.test.ts`: iki arama yolunda hızlı yazım boyunca değişmeyen sorgu argümanları, bekleme sonrası son metin, zamanlayıcı temizliği ve açık/kapalı sorgular.
- `lib/mobileServerLoad.test.ts`: galeri odağı ve araç seçiminin üç durumu gerçek ekran fonksiyonlarının kontrollü hook/native taklitleriyle sınandı.
- Son tam çalışma: **200 dosyada 1.058 Vitest testi**; ayrıca **20 Node testi** geçti. **TypeScript**, **ölçek kontrolü**, **test keşfi (204 dosya, 4 Node dosyası)** ve **diff biçim kontrolü** başarılı.
- Kayıtlar: `/tmp/mobile-query-full.log`, `/tmp/mobile-query-node.log`, `/tmp/mobile-query-types.log`, `/tmp/mobile-query-targeted.log`, `/tmp/mobile-query-picker.log`.

### Yayın ve ölçüm sınırı

Dağıtım yapılmadı. Yeni `includeNews` argümanını gönderen uygulama sürümünden **önce backend güncellenmeli**; eski istemciler yeni backend ile uyumludur. Yeni indeks veya veri göçü gerekmez. Aktif taleplerin mevcut 250 araçlık aday havuzu bütün pazarı temsil etmez; bu tur bu örnekleme davranışını veya panelin tarihsel metrik limitlerini genişletmedi. Kazanç gereksiz okuma/aboneliklerin kaldırılmasıdır; gerçek eşzamanlı kullanıcı kapasitesi, native heap veya FPS ölçümü değildir.


## Nadir araçlar ve değerlendirmeler — satır bazlı sorgular

Bu tur koleksiyon, oyuncu profili, vitrin, işlem geçmişi ve değerlendirme ekranlarının veri bağımlılıkları incelendi. Yeni doğrulanan üç sorun düzeltildi:

1. **Nadir araçlar:** Bütün koleksiyon kimlikleri `activeByVehicleIds` sorgusuna gönderiliyordu; sunucu en fazla 50 kimlik kabul ettiğinden daha büyük koleksiyon ekranı hata veriyordu. İlan sorgusu FlatList'in bağladığı `CollectionRow` içine taşındı. Yalnız bağlanan satır kendi araç kimliğiyle sorgu açar. Liste dışındaki araçların ilanları önceden topluca okunmaz; satır kaldırılınca aboneliğin yaşam döngüsü de biter. Mevcut ilan/araç/sahip yönlendirmeleri korundu.
2. **İşlem değerlendirmeleri:** Ekran, oyuncunun ilk 250 değerlendirmesini çekiyordu. Bu sınırdan sonraki gönderilmiş değerlendirmeler yanlışlıkla PUANLA görünebiliyordu. Satırdaki `ReviewButton`, mevcut `mineForTransaction` indeksli sorgusunu kullanır. Satıcı tarafında bu sorgu yoktur. Sonuç yüklenirken düğme kapalı, gönderilmişse GÖNDERİLDİ, gönderilmemişse PUANLA görünür. Eski endpoint eski istemciler için korundu.
3. **Boş araç sorguları:** Ortak `useVehiclesByIds` ve `useVehiclesByIdsBatch`, boş kimlik dizisinde bile sorgu açıyordu. Artık `skip` kullanırlar; dolu dizide mevcut limitler ve davranış korunur.

### Kanıt ve sınırlar

- `mobileVirtualizedLists.test.ts`: 300 koleksiyon aracı ilk oluşturulduğunda ilan sorgusu yok; 300. satır bağlandığında yalnız onun kimliği sorgulanır. İlan ve sahip bağlantıları doğrulandı. Değerlendirmede 1.000 satırın sorguları topluca açılmaz; yükleme/gönderilmiş durumlarında yönlendirme engellenir.
- `convex/reviews.test.ts`: 251 eski değerlendirmeden sonraki kaydı genel 250'lik sorgu kaçırırken hedefli sorgu bulur. Başka oyuncunun aynı işlem için değerlendirmesi varmış gibi gösterilmez. Gerçek `convex-test` verisi kullanıldı.
- `useMyVehiclesPaged.test.ts`: iki ortak araç hook'unda boş/dolu kimlik davranışı test edildi.
- **Tam sonuç: 201 dosya / 1.068 Vitest testi; 20 Node testi başarılı.** TypeScript, ölçek korumaları, test keşfi (205 dosya, 4 Node dosyası) ve diff kontrolü geçti. Mağaza bağlantısı testleri de tam pakete dahildir.
- Kayıtlar: `/tmp/mobile-row-full.log`, `/tmp/mobile-row-targeted.log`, `/tmp/mobile-row-types.log`, `/tmp/mobile-row-node.log`.

Bu düzenleme görünür pencere dışındaki ayrıntı okumalarını azaltır; satır başına abonelik kullanıldığı için toplam sorgu çağrısı sayısının her senaryoda daha düşük olduğu iddia edilmez. FlatList görünür alanın çevresindeki satırları da bağlayabilir. Koleksiyon araçlarının mevcut ana sorgusu ve ilk sayfalık galeri özeti bu tur değiştirilmedi. Üretim eşzamanlı kullanıcı kapasitesi/heap/FPS ölçülmedi. Yeni backend endpoint'i, indeks veya veri göçü eklenmedi; mevcut endpoint'leri kullanan istemci düzeltmeleridir. Dağıtım yapılmadı.


## Takas ve mağaza devam taraması

Takas, mağaza, bildirim, etkinlik, favori ve ortak ödül sağlayıcısının sorgu kullanımına bakıldı. Yeni doğrulanan düzeltmeler:

- **Takas aday sorgusu:** Satıcı için, mevcut aktif teklif nedeniyle yeni teklif verilemiyorken, ekran odak dışında veya araç seçilmişken seçim penceresi kapalı olduğunda aday sorgusu durur. İlk araç seçimine hazırlanırken ilk sayfa sorgusu korunur; böylece uygun araç var/yok bilgisi ve seçim düğmesi kaybolmaz.
- **Takas araması:** Arama 300 ms duraklamada sorguya aktarılır. Yeni metin beklenirken önceki aramanın otomatik sayfa taraması ilerletilmez. Devre dışı durumda da otomatik yükleme yapılmaz. Aktif arama/değer sıralamasının tam sonuç taraması mevcut sıralama davranışını korumak için devam eder; bu tur sunucu taraflı yeni sıralama indeksi eklenmedi.
- **Takas araç penceresi:** ScrollView/map yerine FlatList; ilk çizim ve parti boyutu 8, pencere boyutu 5. Kapalı pencerede veri dizisi boştur. Araç seçimi ve daha fazla yükleme korunur. Bu çizim optimizasyonudur; açılmış sıralı aramanın bütün sonuç verilerini bellekten silmez.
- **Mağaza geçmişi:** Ekranda yalnız 5 kayıt gösterilirken sunucu 50 kayıt okuyordu. Yeni `previewOnly: true` isteği mevcut kullanıcı/zaman indeksinden doğrudan son 5 kaydı okur. Parametresiz eski istemciler için 50 kayıtlık davranış korunur. Satın alma doğrulama ve hak verme akışları değiştirilmedi.

### Testler

- Yeni `hooks/useTradeCandidates.test.ts`: 4 test; kapalı sorgu, bekleyen metinde eski sayfalamanın durması, aktif arama/sıralamanın devamı ve elle sayfalama.
- `lib/mobileServerLoad.test.ts`: 7 ek test; satıcı/seçim/odak durumları ve açık-kapalı 1.000 araçlık pencerede tembel çizim, seçim ve sayfalama.
- Yeni `hooks/useStoreHistory.test.ts`: önizleme argümanı ve yükleme geri dönüşü.
- `convex/store.test.ts`: 60 satın alma üzerinde son 5/varsayılan 50 kayıt, sıralama, başka kullanıcı kaydının dışarıda kalması ve oturumsuz erişimin reddi.
- **203 dosyada 1.081 Vitest testi ve 20 Node testi başarılı.** TypeScript, ölçek kontrolleri, test keşfi (207 dosya; 4 Node dosyası) ve diff kontrolü geçti.
- Kayıtlar: `/tmp/trade-store-full.log`, `/tmp/trade-store-targeted.log`, `/tmp/trade-store-types.log`, `/tmp/trade-store-node.log`.

Yeni istemcinin `previewOnly` argümanından önce backend güncellenmeli. Yeni indeks/veri göçü gerekmez. Değişiklikler yereldir; dağıtım yapılmadı. Aktif takas arama/sıralaması hâlâ bütün uygun sayfaları tarayabilir; büyük garajlarda bu maliyet bütünüyle çözülmüş değildir. Ölçülenler otomatik test davranışlarıdır; üretim kullanıcı kapasitesi, Android/iPhone heap veya FPS ölçümü değildir.


## Takas: otomatik tam garaj taramasının kaldırılması

- `useTradeVehicleCandidates` arama, değer sırası veya boş sonuç nedeniyle artık otomatik `loadMore` çağırmaz. İlk istek 24 kayıt ister; devamı kullanıcının düğmesine bağlıdır. Eski aramanın debounce süresinde, kapalı sorguda veya devam sayfası yokken yükleme başlatılmaz.
- Arama mevcut `vehicles.search_owner` indeksinde oyuncu ve arşiv durumu ile daraltılır. Arşiv araçları arama veya liste sayfalarına girmez. İstemciye tüm garaj indirilmez.
- Arama yokken değer sırası yeni `by_owner_marketValue` (`ownerId`, `deletionArchiveState`, `marketValue`) indeksinden gelir; sonraki sayfalarda da global sıra korunur. Uygun adaylar onarılmamış hasar taşıyamadığı için takas değeri piyasa değeridir. Onarılmış hurdalık geçmişli araçlar da bu kurala dahildir. Değer değişimleri indeks tarafından doğrudan izlenir; ayrı türetilmiş değer alanı eklenmedi.
- **Davranış değişikliği:** arama aktifken sonuçlar arama indeksinin eşleşme sırasındadır. Değer/en yeni sıralama seçenekleri arama temizlenince görünür; bu durum seçim penceresinde açıklanır. Arama ve global değer sırası birlikte desteklenmez. Arama artık garajın kelime/önek ve model kodu normalizasyonunu kullanır; eski rastgele alt dize eşleşmesiyle aynı değildir.
- İşlemde/hasarlı araçlar yalnız getirilen sayfada elenir. Bu yüzden boş ara sayfa olabilir; ekran tüm sonuçlar bitmiş gibi davranmaz, araç seçimi ve sonraki sayfa düğmesi erişilebilir kalır. Sonraki sayfa kendiliğinden taranmaz.
- Sunucuda istenen `numItems` en fazla 100 olacak şekilde sınırlandırılır; Convex reaktif sayfalama cursor sözleşmesi korunur. Fotoğraflar yalnız getirilen uygun adaylar için çözülür.

### Doğrulama

- 1.000 arşiv aracı + 126 aktif aday içeren garajda tek aramayla uzaktaki Türkçe/model kodu eşleşmesi bulundu; başka oyuncunun eşleşmesi dışarıda kaldı.
- Düşük/yüksek değer sırası bütün devam sayfalarında doğrulandı; aynı değerli kayıtlar tekrarlanmadı/kaybolmadı. Değer ve sahiplik değişimleri sonuçlara yansıdı.
- Hasarlı ilk 24 kayıt boş sayfa ürettiğinde sonraki uygun araca elle sayfalama düğmesiyle erişim, istemcide otomatik tarama yapılmaması ve sunucu sırasının korunması test edildi.
- TypeScript kontrolü geçti; testteki cursor döngüsüne açık sonuç tipi eklendikten sonra ilgili backend testleri tekrar geçti.
- Hedefli 3 dosya: 42 test geçti. Tam Vitest: 203 dosya / 1.089 test. Node: 20 test. Ölçek ve test keşfi kontrolü geçti (207 dosya, 4 Node dosyası).
- Test kayıtları: `/tmp/trade-index-targeted.log`, `/tmp/trade-index-full.log`, `/tmp/trade-index-types.log`, `/tmp/trade-index-node.log`.

**Yayın bağımlılığı:** önce yeni indeks ve isteğe bağlı `sort` argümanını içeren backend yayımlanmalı. Mevcut `backfillVehicleSearchText` / `vehicleSearchReadyAt` kontrolü tamamlanmış olmalı; eski arama alanı eksik araçlar indeksli aramada görünmez. Bu turda yayın veya canlı backfill yapılmadı. Yerel otomatik testler üretimde okunan bayt, gecikme veya eşzamanlı kullanıcı kapasitesi ölçümü değildir.


## İlan Ver: ilk açılışta eksik uygun araç sayısı

İlk sorgu 40 garaj aracı getiriyordu. Ekran bu sayfadaki uygun araç sayısını toplam gibi gösteriyor; seçim penceresi açıldığında bir etki bütün devam sayfalarını otomatik yükleyerek sayıyı değiştiriyordu.

- Sayfalama bitmeden seçicide `yüklenenlerde … uygun`, sonuçlarda `… araç yüklendi · devamı var` gösterilir. Kategori rozetleri `+` ile kısmi sayıyı belirtir. Sayılar ve sıralamanın yüklenen araçlara ait olduğu açıklanır.
- Pencere açılmasına bağlı bütün sayfaları tarayan etki kaldırıldı. Devam yükleme liste sonuna ilerlemeyle veya `DAHA FAZLA ARAÇ YÜKLE` düğmesiyle yapılır.
- İlk 40 araç uygun değilken garajın tamamı boşmuş gibi gösterilmez; seçiciye ve devam sayfasına erişim korunur. Arama sıfır sonuç döndürse de aramayı değiştirmek için seçici erişilebilir kalır.
- Bu düzeltme toplam uygun araç sayısını ayrıca hesaplamaz; tüm garajı saymak için sunucu taraması eklenmedi.

Test: seçici kapalı/açık durumda otomatik tarama olmaması, kısmi/tamamlanmış sayı gösterimi ve ilk 40 araç uygun değilken devam düğmesine erişim için 4 ekran regresyon testi eklendi. Hedefli dosya 29 test, tam çalışma 203 dosya / 1.093 test geçti. Ölçek, test keşfi ve diff kontrolü geçti. Kayıtlar: `/tmp/create-pagination-tests.log`, `/tmp/create-pagination-full.log`, `/tmp/create-pagination-types.log`. Değişiklikler yereldir; yayın yapılmadı.


## Ölçek çalışması 1: filtre sayacı ve sınırlı liste okumaları

- Fiyat/konum içeren `activeFilteredCount`, yalnız başlık veya filtre düğmesi için 5.001 ilan belgesi okumaz; doğrudan `null` döndürür. Mevcut arayüz bunu kesin sayı yerine “İlanları Göster” ve yüklenen sonuç adedi olarak gösterir. Bilinmeyen toplam sıfır kabul edilmez.
- Marka/model/kategori sayacı en fazla 257 küçük özet okur. Tek marka veya marka/model seçiminde mevcut indeksin ilgili aralığına gider; ilgisiz binlerce marka/modeli gezmez. Sınıra ulaşırsa kesin toplam bildirmez. Yeni indeks veya backfill eklenmedi.
- `listActivePaged` için sunucu tarafından 128 kayıt / 1 MiB okuma bütçesi uygulanır. Daha düşük istemci bütçesi korunur; sıfır/negatif/NaN/sonsuz/yüksek değerlerle bütçe aşılamaz. Native `cursor`, `endCursor`, `id`, `splitCursor`, `pageStatus` davranışı korunur. Byte sınırı belge okunduktan sonra devreye girebilir; bu bir ağ cevap boyutu garantisi değildir.
- Seyrek birleşik filtreler boş bir ara sayfa döndürebilir. Arayüz devam sayfası varken “ilan bulunamadı” demez; sonraki sayfa düğmesi kalır. Boş sonuçta listenin sonuna ulaşıldı olayıyla otomatik tarama zinciri başlatılmaz.

Kanıt: fiyat/konum sayacı için veritabanı sorgusunun hiç çağrılmadığı test edildi. 310 ilgisiz kayıt arkasındaki eşleşmeler, yeni/yüksek fiyat/düşük fiyat sıralarında devam sayfalarıyla eksiksiz bulundu. Reaktif endCursor, daha düşük okuma bütçesi ve eksik özet havuzunda yanlış sıfır gösterilmemesi test edildi. Hedefli 22 test; tam 204 dosya / 1.106 Vitest testi; ayrıca 20 Node testi geçti. Kayıtlar `/tmp/market-bounds-tests.log`, `/tmp/market-bounds-full.log`, `/tmp/market-bounds-types.log`, `/tmp/market-bounds-node.log`.

**Kalan işler:** Bu aşama istek başına yükü sınırlar; çoklu marka/model sorgularını ayrı indeks akışlarına bölüp birleştirme henüz yapılmadı. Kullanıcı bütün devam sayfalarını yüklerse toplam tarama maliyeti sürebilir. Genel `activeCount` hâlâ marka/model özetlerini okur. Galeri 250 aday havuzu, ek eşzamanlı işlem testleri ve gerçek yük ölçümü sonraki aşamalardır. Üretime yayın yapılmadı; kapasite garantisi verilmez.


## Ölçek çalışması 2: çoklu indeks birleşimi ve galeri aday sayfalaması

### Çoklu ilan filtreleri

Yeni istemci `mergeFilters: true` gönderir. Birden fazla marka/model seçildiğinde her benzersiz marka/model çifti kendi mevcut indeks aralığından okunur; `convex-helpers@0.1.128` içindeki `mergedStream` bunları fiyat/yayın tarihi, oluşturulma zamanı ve kimlik sırasıyla birleştirir. Aynı seçimin tekrarı ikinci sorgu oluşturmaz. İlgisiz bütün markaları gezerek eşleşme bulma gereği bu yol için kalkar.

Birleştirme en fazla 16 marka/model kolu açar. Daha büyük seçimlerde hiçbir filtre atılmaz; önceki bütçeli native sorgu kullanılır. Yeni akışta 128 ilerleme / 1 MiB bütçesi ve en fazla 16 kolun başlangıç okumaları vardır; kol başı ön okumalar nedeniyle 128'i mutlak toplam DB belge okuması diye yorumlamamak gerekir. Konum ve en-yeni sırasındaki fiyat koşulları gerekirse kalan filtreler olarak uygulanır.

Yeni istemci `convex-helpers/react` sayfalama hook'unu kullanır: sonraki sayfa istenince önceki sayfanın `endCursor` sınırı sabitlenir. Eski istemciler `mergeFilters` göndermediği için kendi native cursor davranışını korur. Yardımcıların sınır davranışı [Convex'in stream açıklaması](https://stack.convex.dev/merging-streams-of-convex-data) ve kurulan paketin kaynak koduyla kontrol edildi.

Testler: 600 ilgisiz ilan arasındaki altı eşleşme ilk sayfadan bulunur; üç sıralama, tekrar eden seçimler, aynı fiyatlı kayıtlar, devam sayfaları, araya ilan ekleme/silme ve 16 kol üstündeki seçimlerin kaybolmaması doğrulandı.

### Galeri eşleşmeleri

Yeni dashboard `includeCandidates: false` kullanır; panel açılışında 250 araçlık ortak aday havuzu okunmaz. Talep kartından açılan pencere `candidatesPaged` sorgusuyla 12'şer araç getirir; kapanınca/odak kaybolunca pencere kaldırılır ve abonelik sonlanır. Liste sanallaştırılır; boş ara sayfada daha fazla yükleme düğmesi korunur. Toplam bilinmediği için yalnız yüklenen araç sayısı gösterilir.

Marka/model talebinde yeni `search_market` metin indeksi; serbest talepte yeni `by_ownerType_and_deletionArchiveState_and_marketValue` indeksi kullanılır. Yalnız arşivlenmemiş oyuncu araçları adaydır. Talep sahibinin kendi aracı, engellenen oyuncu, işlemde/hasarlı/parçalık araç, yıl/km koşuluna uymayan ve bütçe üstündeki araç elenir. Yetkisiz/kapalı/süresi dolmuş talep aday döndürmez. **Davranış:** yeni pencere bütçeye uygun araçları gösterir; marka/model araması eşleşme sırasındadır, serbest talep bütçe altındaki en yüksek değerden başlar. Eski bütçe üstü araçlara düşük teklif öneren önizlemeyle aynı sıralama/havuz değildir.

Eski istemcilerin panelini kırmamak için `overview` varsayılanındaki 250 araçlık eski önizleme uyumluluk yolu tutuldu; yeni ekran bunu kullanmaz. Bu yüzden eski mağaza sürümlerindeki maliyet ancak istemci güncellemesiyle kalkar. Aktif talep listesinin mevcut 100 kayıt ve tarihsel dashboard metrik sınırları bu değişiklikte ele alınmadı.

Testler: 300 ilgisiz araçtan sonraki 15 eşleşme sayfalandı; bütçe, arşiv, sahiplik, sistem aracı, yıl/km, aktif ilan, engel ve talep yetkisi/sona ermesi kontrol edildi. 1.000 satırlı pencere testinde yalnız görünür satırların çizim yolu kullanılır; açıkça yükleme ve Android geri kapatma callback'i doğrulanır. Gerçek cihaz bellek/FPS ölçümü değildir.

### Yayın bağımlılıkları ve sonuç

- `convex-helpers` bağımlılığı eklendi. Backend yeni argümanları ve endpoint'i desteklemeli; iki yeni araç indeksi hazır olduktan sonra yeni istemci yayımlanmalı.
- Büyük canlı tabloda indeksleri önce **yalnız şema aşamasında `staged: true`** ile oluşturup arka plan hazırlığının bitmesini bekleyin; ardından bayrağı kaldırıp bu sorguları/istemciyi etkinleştirin. Çalışma ağacındaki şema son etkin hedefi temsil eder. Bu tur canlı indeks hazırlığı veya deploy yapılmadı.
- Mevcut `backfillVehicleSearchText` / `vehicleSearchReadyAt` kontrolü tamamlanmalı; arama alanı eksik eski araçlar metin indeksinde bulunmaz.
- Tam Vitest: **206 dosya / 1.117 test**, Node: **20 test**. Hedefli ilk çalışma 27 test; ekleme/silme ve yetki testleri güçlendirildikten sonraki ilgili dosyalar tekrar geçti. Ölçek ve test keşfi kontrolü başarılı (210 dosya; 4 Node dosyası).
- Kayıtlar: `/tmp/scale-next-tests.log`, `/tmp/scale-next-retest.log`, `/tmp/scale-next-full.log`, `/tmp/scale-next-types.log`, `/tmp/scale-next-node.log`.

Gerçek eşzamanlı kapasite ölçülmedi. Genel ilan sayacının özet okuması ve kalan tarihsel metrik sınırları ayrı optimizasyon konularıdır.

## Genel sayaç, galeri talepleri ve satış atomikliği — devam

- `listings.activeCount` artık 5.000 marka/model özeti yerine mevcut `marketCategoryCounts` kayıtlarını (en fazla 64) okur. Yeni ortak yazma noktası eklenmedi; aynı ilan yaşam döngüsünün kategori sayaçları kullanılıyor. Katalog büyüklüğüne bağlı 5.000 model kesilmesi kaldırıldı. Bu yol, ana sayfa kategori özetindeki gibi kategori sayaçlarının tamamlanmış/doğru olmasına bağlıdır. Canlı sayaçlar bu tur doğrulanmadı. Eksik eski veriler için mevcut kategori backfill'i vardır; aktif ticaret sırasında çok parçalı sıfırlama/yeniden toplama tutarlılığı doğrulanmadan çalıştırılmamalıdır.
- Galeri paneli açık talepleri yeni `by_gallery_status_createdAt` indeksinden okur. 120 yeni kapalı talebin daha eski açık talebi gizlemesi regresyon testiyle kapatıldı. Eski hızlandırılmış süreli taleplerin yedi günlük geçerlilik kuralı korundu. Açık taleplerde 100 kayıt önizleme sınırı ve tarihsel işlem/teklif metriklerinin örneklem sınırları devam ediyor.
- Sıfır değişim içeren `adjustSystemMetrics` ve `updateSystemStats` çağrıları ortak kaydı okumadan döner. Gerçek değişimlerin global sayaç yazmaları hâlâ aynı kayıt üzerinde birleşiyor; yoğun ticaret için parçalı sayaç tasarımı ve mevcut metrik tüketicilerinin/migrasyonlarının birlikte taşınması kalan iştir. Bu tur global yazma darboğazı tamamen çözülmüş sayılmaz.
- Satın alma hazırlık sorgusu araç sahibini ilanın beklenen sahibiyle (emanet sahibi dahil) karşılaştırır. Sahiplik değişmiş eski ilan artık yanlış “hazır” göstermez; satış mutation'ındaki mevcut atomik kontrol korunur.
- Yayınlama testinde aynı istek eşzamanlı gönderildi: aynı ilan kimliği, tek ücret ve tek sayaç artışı doğrulandı. Satın alma testlerinde aynı alıcının yinelenen isteği ve iki farklı alıcının tek ilana talip olması tek satış/tek sahiplikle sonuçlandı; kaybeden alıcının bakiye ve alım sayısı değişmedi. Dolu garaj ve eski sahiplik reddi kontrolleri geçti. Convex-test bu işlemleri yerel ortamda yürütür; üretimde OCC yeniden deneme oranını veya eşzamanlı oyuncu kapasitesini ölçmez.

Yeni buyRequests indeksi backend sorgularından önce hazır olmalıdır; büyük canlı tabloda önce yalnız şema ile staged indeks hazırlama, sonra etkinleştirme gerekir. Deploy/backfill/canlı yük testi yapılmadı.

Doğrulama: hedefli testler, tüm Vitest paketi, TypeScript, ölçek koruması, test keşfi ve 20 Node testi başarılı. Son tam paket sonucu aşağıda kaydedildi. Loglar: `/tmp/gallery-next-tests.log`, `/tmp/gallery-race-tests.log`, `/tmp/gallery-next-final.log`.

Son tam sonuç: **207 Vitest dosyası / 1.121 test geçti**, ayrıca **20 Node testi geçti**. Test keşfi 211 dosyayı (4 Node dosyası dahil) doğruladı. Son TypeScript ve `git diff --check` başarılı.

## Parçalı global sayaçlar ve eksiksiz galeri geçmişi — 10 Ekim devamı

Bu bölüm önceki turdaki global sayaç ve tarihsel metrik açıklarını ele alır. Değişiklikler yerelde; canlıya uygulanmadı.

### Yazma yükünün dağıtılması

- `@convex-dev/sharded-counter` 0.2.3 kuruldu; genel toplamlar, oyuncu rehberi sayısı, günlük işlem/mağaza/yeni oyuncu toplamları, sistem ücret/hurda istatistikleri ve kategori ilan sayıları **32 parça** üzerinden güncelleniyor.
- Eski `systemMetrics`, `dailyMetrics`, `systemStats` ve kategori toplamları başlangıç değeri olarak korunuyor. Okuyucular eski değer + parçaların toplamını alıyor. İşaretli farklar parça bazında sıfıra kırpılmıyor; aksi halde ayrı parçalardaki artış/azalış birbirini doğru dengeleyemezdi. Genel toplam gerekiyorsa okuma sonunda sıfır altı değer engelleniyor.
- Normal işlem toplamı okuyup ortak global belgeyi tekrar yazmıyor. İlk kullanım işareti atomik bir alt işlemde bir kez oluşturuluyor; sonraki işlemler yalnız sabit başlangıç/metadata belgesini okuyor. Sayaç yazıcısı çağrı başına oluşturulduğu için uzun ömürlü anahtar/shard önbelleği tutulmuyor.
- Admin paneli, sistem istatistikleri, oyuncu rehberi, marka fiyat hesaplaması ve güvenli geçiş karşılaştırmaları yeni okuyuculara geçirildi. Sıfır farklar yine sıfır DB işiyle geçiyor.
- Satışların ortak `__all_brands__` saatlik piyasa hareketi kaydı da 32 parçaya ayrıldı. Eski saatlik kayıtlar başlangıç olarak toplanıyor. Yedi günlük okuma, 169 saat × (32 parça + 1 eski kayıt) ile sınırlı; bu okuma istemci ekranında değil dönemsel fiyat işinde yapılıyor. Eski global parçaların temizleme partisi artırıldı.
- İkmal alt işleminin dar limiti yeni component yazmalarını kapsamıyordu. Regresyon bunu ortaya çıkardı. Slot başına sınır 64 belge okuma / 24 yazma / 32 sorguya ayarlandı; sekiz slotluk ana parti korundu ve kapanış sonrası tek ikmal testi geçti.
- Galeri talebi iptal ücretinde alıcının bakiyesine doğrudan eklenen para, para arzı yardımcısına geçirildi; iki tarafın bakiye hareketi artık aynı metrik yolundan geçiyor.

### Galeri geçmişi

`@convex-dev/aggregate` 0.3.2 ile her galeri/oyuncu ayrı ad alanında tutuluyor. Sistem satıcısı teklifleri ve sistemin kendi satış geliri galeri özetine eklenmiyor; aksi halde sistem pazarı yeniden ortak bir yazma noktası olurdu.

Ciro, komisyon, teklif dönüşümü, bekleyen/sonuçlanan anlaşma sayıları, satış/yanıt süresi ve marka uzmanlıkları artık son 40/200/250 belge örnekleminden hesaplanmıyor. İşlem/teklif/anlaşma belgelerinin tamamı özet indeksine dahil ediliyor. Marka sıralaması ayrı satırlarda tutulup indeksle ilk üç marka okunuyor. Ekrandaki **son satışlar** önizlemesi için satıcı ve galeri başına yalnız beş belge okunuyor; bu beş belge toplamların kaynağı değil.

Gelir penceresinin tanımı açıklaştırıldı: **bugün dahil son 7/30 UTC takvim günü**. Komisyon satırı 30 günlük komisyonu gösteriyor. Ortalama süreler ve dönüşüm mevcut tüm geçmiş üzerinden. Süre/marka bilgisi eski işlemde yoksa uydurulmuyor; ilgili ortalama/uzmanlık yalnız bu alanı bulunan kayıtlardan gelir. Gerekliyse mevcut işlem denormalizasyon backfill'i de tamamlanmalıdır.

`convex/functions.ts` ortak mutation girişinde transactions/offers/galleryDeals tetikleyicileri var. Bu nedenle 82 dosyadaki mutation kayıt importları bu girişe taşındı; çoğunda iş mantığı değişmedi. Silme, anonimleştirme, yönetici müdahalesi ve zamanlanmış işler de aynı atomik özet güncellemesini kullanır. Ölçek koruması, yeni bir mutation'ın doğrudan ham girişe bağlanıp bu yolu atlamasını engeller. Component verisi public endpoint olarak açılmadı; dashboard hâlâ kimlikten galeri sahibini bulur.

`migrations/backfillGalleryHistory:run` eski veriyi 25 kayıt / 512 KiB sayfalarla işler, cursor saklar, tekrar güvenlidir. Canlı değişiklikler ve silmeler aynı indeks girdilerini günceller. Tamamlanana kadar yeni ekran geçmiş metriklerini “hazırlanıyor” gösterir. Ekranlar cursor belgesine abone olmaz; yalnız son partide oluşturulan hazır işaretini okur. Böylece her migration partisi bütün galeri ekranlarını yenilemez.

### Geçiş şartları

1. Mevcut global ve kategori başlangıç toplamları doğru ve eski backfill'ler tamamlanmış olmalı. Bu tur canlı doğrulukları ölçülmedi. Eski sıfırla/tara/topla backfill'leri aktif ticaret sırasında tutarlı bir anlık görüntü garantisi vermez; kesintisiz geçiş öncesinde doğrulanmış bir başlangıç gerekir.
2. Yeni `brandMarketActivityBuckets.by_brand_and_bucketAt_and_shard` indeksi büyük tabloda önce yalnız şema dağıtımıyla `staged: true` hazırlanmalı; hazır olunca bayrak kaldırılıp okuyucu/yazıcılar etkinleştirilmeli. Component tanımları ve yeni tablolar backend ile birlikte kurulmalı; generated tipler normal Convex codegen ile yenilenmeli. Çalışma ağacı son etkin şemayı temsil eder.
3. Yeni backend ile ilk sayaç farkından sonra eski global/kategori backfill'leri kod tarafından reddedilir; başlangıç toplamını yeniden hesaplayıp mevcut farklara eklemek çift sayım yaratır. Bu koruma otomatik testte doğrulandı. Eski sayaç yazıcılarına doğrudan sürüm geri dönüşü yapılmamalı; eski başlangıç + fark modeli korunmalıdır.
4. Galeri geçmişi backfill'i tamamlanıp `galleryHistoryReady` oluşmadan geçmiş rakamlar hazır kabul edilmez. Yeni veriler işlemle aynı anda indekse yazılır; canlıya backfill veya deploy bu tur çalıştırılmadı.

### Testler ve sınırlar

- **210 Vitest dosyası / 1.129 test geçti**, ayrıca **20 Node testi geçti**. TypeScript, ölçek koruması, 214 dosyalık test keşfi (4 Node dosyası dahil) ve diff boşluk kontrolü başarılı.
- Yeni senaryolar: 20 eşzamanlı başlatılan işlemin eski başlangıç üstüne doğru eklenmesi; tek mutation içindeki 50 paralel artış; ilk kullanımda paralel çağrıların tek başlangıç belgesi oluşturması; hata durumunda kaynak ve component farklarının birlikte geri alınması; eski migration'ın çift sayım yaratmasının engellenmesi; 310 satış/teklif/anlaşma ve 7/30 gün sınırları; yeniden başlatma, canlı sahiplik/fiyat değişimi ve silme; eski global saatlik hareketin iki farklı parçayla doğru birleşmesi.
- Test altyapısı component davranışlarını taklit etmiyor; paketlerin gerçek Convex test uygulamalarını her izole test ortamına kaydediyor.
- Aynı ilan, oyuncu veya marka/model üzerinde gerekli atomik işlemler hâlâ ortak kayıtlar kullanır. Bu çalışma ilgisiz işlemlerin genel sayaçlarda çarpışmasını azaltır; üretim kapasitesi, OCC tekrar oranı veya kaç eşzamanlı oyuncu kaldırdığı ölçülmedi. Yerel Promise.all testleri üretim yük testi yerine geçmez.
- Önceki aktif talep önizlemesindeki 100 kayıt sınırı bu tarihsel metrik değişikliğinin konusu değildir.

Son kayıtlar: `/tmp/metrics-verified-full.log`, `/tmp/metrics-final-node.log`, `/tmp/history-third-tests.log`, `/tmp/sharded-init-tests.log`. Tasarım referansları: [Sharded Counter](https://github.com/get-convex/sharded-counter), [Aggregate](https://github.com/get-convex/aggregate).

## 2026-10-10 — Günlük düelloda otomatik araç seçimi (ilk adım)

- Manuel araç seçici kaldırıldı. Seviye 10+ aktif oyuncuların otomatik katılım tercihi tutuluyor; katılım kapatılabilir. Eski istemcilerin `setVehicle` çağrısı araç tercihini yok sayarak aynı otomatik kaydı kullanıyor.
- Oyuncu/gün kaydı idempotent. Günlük 22.05 İstanbul cron'u açık profilleri 20'li sayfalarla işler; oyuncu başına ayrı görev çalışır. Uygulama kapalıyken de daha önce etkinleştirilmiş katılım sürer. İlk kayıt ve araç edinme de otomatik katılımı başlatır. 00.05 eşleştirme, 22.00 kapanış ve mevcut 22.05 gün geçişi korunur.
- `duelGarage` mevcut `galleryHistory` aggregate bileşeninde ayrılmış oyuncu namespace'lerini kullanır. Garaj başına ilk kurulum 25 araç / 256 KiB sayfalıdır, cursor kalıcıdır. Sonraki seçim count/rank üzerinden yapılır; ilk 100 araç sınırı ve günlük tam garaj taraması yoktur. Araç mutation trigger'ı sahiplik, uygunluk, model değişimi ve silme işlemlerinde aynı transaction içinde indeksi günceller; geri alınan işlem indeksi değiştirmez.
- Önceki katılımdan farklı model varsa o gruptan rastgele seçilir. Tüm modeller aynıysa önceki fiziksel araç dışlanır; tek araç yeniden kullanılabilir. Araçsız oyuncu adına katılım/para üretilmez, mevcut oy hakkı korunur.
- Eşleşmeden önce araç satılmışsa yalnızca bir otomatik yedek seçilir ve eski eşleştirme cursor'u sıfırlanır. Uygun araç kalmaması/katılımın kapanması durumunda bekleme ödülü verilmez. Başlamış eşleşmenin araç snapshot'ı satıştan etkilenmez.
- Dashboard yalnızca seçilmiş aracın bilgilerini/fotoğraflarını okur. Garaj hazırlık durumu kullanıcıya gösterilir. Hesap silme akışına garaj hazırlık kaydı temizliği eklendi.
- Yeni `dailyDuelAutomatic.test.ts`: 9 davranış testi; eşzamanlı kayıt, eski istemci, araçsız/düşük seviye, model/araç rotasyonu, 131 araçlık garaj, rank uçları, canlı transfer/silme/rollback, çevrimdışı günlük kayıt, katılım tercihi, satış sonrası yedek ve snapshot, geçersiz katılım ödülü, ilk araç edinme.
- Tam otomatik test çalışması: 211 Vitest dosyasında 1136 test geçti. Node testleri: 20/20. Ölçek koruması ve test keşfi geçti (215 dosya, 4 Node dosyası).
- Yayın yapılmadı. Backend yayını yeni `dailyDuelGarageState` tablosunu ve `dailyDuelProfiles.by_enabled` indeksini içermeli; büyük mevcut profile tablosunda indeks staged iki aşamalı hazırlanmalı. Garajlar ilk kullanımda otomatik doldurulur; ayrı toplu üretim backfill'i çalıştırılmadı. Mevcut katılım/eşleşme kayıtları korunur. Yerel otomatik testler gerçek çok oyunculu kapasite ölçümü veya üretim doğrulaması değildir.

## 2026-10-10 — Aracı Bil: soru / oturum / ödül altyapısı

- `convex/carQuiz.ts`, `shared/carQuiz.ts`: günlük beş soruluk ücretsiz tur; dört marka-model şıkkı, doğru cevap başına 2.000 oyun parası. Araç/seviye 10 koşulu yok; girişli aktif oyuncu gerekiyor. Yönetici hesaplarına para eklenmiyor.
- Gün İstanbul 00.00'da değişir. Başlamış tur eski güne bağlı kalır ve ertesi gün 01.00'e kadar devam edebilir; aynı oyuncunun tek aktif turu vardır. Süre/cevap/ödül kontrolü sunucu zamanıyla yapılır. Query zaman parametresi sadece görüntü içindir.
- Günlük soru paketi `internal.carQuiz.publishPack({dayKey, slugs})` ile güncel gün veya gelecek yedi gün için hazırlanabilir. Tam 15 benzersiz katalog modeli/dosyası gerekir. Set yayınlandıktan sonra değiştirilemez. Görsel doğruluk/onay işlemi yayınlayıcının ön koşuludur; dosya varlığı görsel kalite onayı sayılmaz. Üretimde paket oluşturulmadı ve model yüklenmedi.
- Her oyuncuya yalnızca mevcut soru ve cevaplanmış soruların sonuçları döner; cevap anahtarı/gelecek sorular dönmez. Şıklar tur başında karıştırılıp sabitlenir. Her tur farklı beş araç dilimini kullanır. Mevcut açık model kataloğundan model kimliğinin araştırılmasını bu mekanizma engellemez.
- Başlatma, cevap kaydı ve bakiye değişiklikleri atomiktir. Yinelenen cevap aynı makbuzu döndürür; değiştirilmiş cevap reddedilir. Sonraki soruya atlama ve başka hesaba ait tur erişimi engellenir. Ödül mevcut para arzı metrik yardımcısıyla işlenir; tüm oyuncuların yazdığı yeni bir global sayaç yoktur.
- Model dosyası başlamadan eksikse hak tüketilmez. Başladıktan sonra dosya erişilemezse soru ilerlemez; eski dosya model güncellemesiyle kaldırılmışsa aynı katalog slug'ının yeni dosyasıyla devam edilir. Ağ/görüntüleyici yükleme hatasının mobil gösterimi sonraki ekran adımına aittir.
- Oyuncu/gün kotası ücretsiz bir turla başlar. Ek hak açan public endpoint yoktur. İleride doğrulanmış reklam hakları için toplam üç tur sınırı hazırdır; bu adım reklam entegrasyonu yapmaz.
- Eski kayıtlar 30 günlük saklama sonrasında saatlik görevle sınırlı partilerde temizlenir; dolu parti devam görevi başlatır. Hesap silme akışı kişisel tur/gün kayıtlarını da siler.
- Doğrulama: 10 yeni davranış testi; tüm 212 Vitest dosyasında 1.146 test ve 20 Node testi geçti. Ölçek/test keşfi kontrolleri geçti. Testteki dosyalar sentetiktir; gerçek GLB render testi yapılmadı.
- Mobil ekran, sağ alt kısayol ve iki reklamlı tur bağlantısı sonraki aşamalardır. Canlıya yayın yapılmadı; yeni tablolar/fonksiyonlar/backend cron'u yayınlanmadan uygulamada kullanılamaz. Gerçek günlük içerik için onaylı 15 modelden paket hazırlanması gerekir.

## 2026-10-10 — Aracı Bil: mobil ekran, reklam hakları ve günlük içerik

- Android/iPhone için `app/car-quiz.tsx`: beş soruluk tur, dört şık, soru başına geri bildirim, toplam kazanç, kaldığı yerden devam ve günlük tur sınırı. Safe-area içinde kaydırılabilir düzen; model hazır olmadan cevap verilemez. Yükleme zaman aşımı/tekrar deneme var. Web'de mobil uygulama açıklaması gösterilir.
- Native 3D görüntüleyici yalnızca görünen soruda çalışır. Ekran odağı kaybında, uygulama arka planında ve reklam sırasında kaldırılır; gizli ekranın quiz sorguları durdurulur. Model yükleme zamanlayıcısı temizlenir.
- Sağ altta dört ayrı düğmenin dikey olarak içeriği kapatması yerine `HomeShortcuts` açılıp kapanan iki sütunlu yuvarlak düğme grubu eklendi. Aracı Bil, düello, borsa ve acil ilan bağlantıları burada; kapalı grubun sorguları çalışmaz. Seviye açılış animasyonunun hedefi ve açıklamaları yeni Keşfet girişine uyarlandı.
- `carQuizAds`: ilan reklam kotasından ayrı iki doğrulanmış reklam hakkı. Günlük tur sayısı 1 ücretsiz + 2 reklam = 3. Devam eden/açılmış tur varken yeni reklam istenmez. Ek turun beş model dosyası da reklam rezervasyonundan önce doğrulanır.
- Mevcut AdMob imza doğrulama HTTP akışı doğrulanmış nonce'un `quiz:` önekine göre yeni grant'e yönlenir. Aynı provider transaction başka amaç için kullanılamaz. Tekrarlı onay, hesap/nonce uyuşmazlığı, kapanmış hesap ve zaman kontrolleri uygulanır. İstemci EARNED_REWARD olayı tek başına hak kazandırmaz.
- Mevcut native reklam bileşeni `purpose="quiz"` ile tekrar kullanılır. SSV reklam kapanmadan gelirse close listener korunur. Arka plana geçiş sırasında reklam bileşeni kaldırılmaz. Bekleyen nonce ekran yeniden açılınca izlenir; aynı rezervasyon için ikinci reklam gösterilmez. Örnek geliştirme reklamları gerçek hak vermez.
- Reklam rezervasyonu 10 dakika; o aralıkta tamamlanmış reklamın imzalı bildirimi 15 dakikalık gecikme içinde kabul edilebilir. Bekleme görünümü bu onay süresini kapsar. Gece yarısına taşan onay eski günün hakkını açar; kullanılmamış eski hak 01.00'e kadar kullanılabilir, yeni günün üç tur kotasına eklenmez.
- `prepareDailyPacks` saatlik görevle bugün/yarın için hazır dosyası bulunan mevcut sabit araç kataloğundan 15 farklı araç seçer. Hazır paketleri değiştirmez. Her oyuncuda katalog taraması yapılmaz. Yeterli model yoksa oyun hazırlık durumunda kalır, hak tüketmez. Bu işlem dosyanın varlığını doğrular; gerçek GLB'nin görünüşü/ayırt edilebilirliği otomatik testle doğrulanmış değildir.
- Quiz reklam kayıtları sınırlı partilerle temizlenir ve hesap silme akışına dahil edilir. iOS SSV reklam birimi ortam değişkeninin config bildirimi eklendi; değerler değiştirilmedi.
- Doğrulama: 214 Vitest dosyasında 1.158 test; 20 Node testi. Yeni reklam senaryoları 5 test, mobil ekran/yaşam döngüsü 6 test, amaç ayrımı için 1 hook testi. Gerçek reklam gösterimi/AdMob callback'i çalıştırılmadı; doğrulanmış callback sonrası sunucu davranışı test dosyalarıyla çalıştırıldı. Tip, ölçek ve test keşfi kontrolleri tamamlandı.
- Yayın yapılmadı. Backend şema/fonksiyon/cron güncellemesi ve mobil sürüm yayını gerekiyor. İlk içerik yayında `carQuiz:prepareDailyPacks` ile veya saatlik görevle hazırlanır. Android/iOS reklam birimlerinin mevcut SSV callback ve ödül alanlarıyla eşleştiği canlı ortamda henüz doğrulanmadı. Önceki bölümde sonraki aşama olarak belirtilen ekran/kısayol/reklam bağlantıları artık yerel kodda tamamlandı.
