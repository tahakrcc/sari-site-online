# Modüler galeri: oyuna geçiş

## Durum

İlk aşama: mevcut akış incelendi; ortak bina, fotoğraf alanı ve araç yerleşimi kuralları yazıldı. Bu kurallar henüz sunucu işlemlerine veya mobil ekranlara bağlı değil. Yerel 3D önizleme, oyunda kullanılabilen bir özellik olarak kabul edilmiyor. Canlıya yayın yapılmadı.

## Sabit kararlar

- En fazla üç kat. İşletme kademesi ile fiziksel kat sayısı ayrı tutulacak.
- Yan bina ve garajın üst bölümleri ana binanın kat sayısını izleyecek. Garaj araç alanı yalnızca zeminde ve tek araçlık olacak.
- Yan bina satın alınmadan garaj satın alınamayacak. Garaj oyun parasıyla kalıcı açılacak.
- Mevcut yan binanın +5 ilan hakkı ve kapasite yükseltmeleri korunacak. Kat satın almak ek kapasite vermeyecek.
- Mevcut “Depo genişletme” kapasite ürünü değişmeyecek; yeni özellik “Garaj” adıyla ayrılacak.
- Ön vitrin üç araçlık. Aynı araç iki konumda bulunamayacak. Garajdaki seçimi değiştirmek önceki aracı silmeyecek.
- Yan binayı görünümden gizlemek satın alınan hakları veya seçilen aracı silmeyecek. Garaj fotoğraf sahnesi sahiplik varsa bağımsız gösterilebilecek.
- Fotoğraf çekiminde seçilen ilan aracı geçici gösterilecek; kayıtlı yerleşim değişmeyecek.
- Galerisi olmayan mevcut stüdyoyu kullanacak. Galerisi olan “Galeri önünde”; garajı da olan ayrıca “Garajda” seçebilecek.
- Tabela oyuncunun galeri adını taşıyacak; iki/üç katta aktif bina genişliğine göre ortalanacak. Uzun Türkçe adlar taşmayacak.
- Çatı otomatik, borular yalnızca en üst çatıda. Mobilde görünmeyen detaylar ayrı kalite seçimiyle çıkarılabilir. İç mobilyalar yüklenmeyecek. Otomatik gezinti olmayacak.

## Uygulama sırası ve bitiş koşulları

1. **Ortak kurallar — hazır, bağlantılar bekliyor.** `shared/galleryBuilding.ts`: yapı görünümü, sahipliğe göre fotoğraf alanları, tekil araç yerleşimi ve satışta temizleme. Kuralların testleri mevcut kapasite testleriyle birlikte çalıştırıldı.
2. **Modeli temizle ve paketle.** Önizlemedeki özgün ana bina/üst kat/yan kanat/garaj/çatı/tabela parçalarını sürümlü varlıklara dönüştür. Açık yüz, birleşim, üst üste çatı, gereksiz mobilya ve marka kalıntılarını denetle. Bir/iki/üç kat × yan bina açık/kapalı × garaj durumlarını ön/arka/üst açılardan kontrol et. Kaynak dosyaları koru. Bu adımın çıktısı mobil renderer için tek parça manifesti olacak.
3. **Veri ve satın alma.** Galeriye isteğe bağlı kat sayısı, garaj sahipliği ve araç seçimi ekle; eski kayıtları bir kat ve garaj kapalı olarak yorumla. Fiyatları mevcut ekonomiyle belirleyip merkezi katalogda tut. Para, sahiplik ve ön koşul kontrolünü tek sunucu işleminde yap. Aynı satın alma tekrarında ikinci tahsilatı engelle. İşletme kademesinden otomatik kat türetme.
4. **Araç yerleşimi ve yaşam döngüsü.** Kimliği doğrulanmış oyuncunun mevcut aracını kontrol ederek ortak yerleşim kuralını sunucuya bağla. Vitrin/garaj arası taşımayı kullanıcıya açıkça göster. Satış, takas, devir ve silmede seçimi temizle. Garajda duran aracı günlük kullanım simülasyonunda park halinde say.
5. **Mobil galeri görünümü.** Sahiplik ve kayıtlı kat sayısından aynı sahne tanımını oluştur. Web ve native ayrı kurallar üretmesin. Satın alma ekranını ancak sunucu kontrolleri hazır olduğunda aç. Yeni garaj konumunu vitrin düzenleme ekranına ekle.
6. **İlan fotoğrafı.** Fotoğraf alanı seçimini ilan akışına ekle; sunucudan gelen hakları kullan. İlan aracını geçici yerleştir. Araç boyutuna ve seçilen alana göre kamera/zemin merkezi hesapla. Ekran kapanınca geçici sahneyi temizle; gerçek vitrin değişmesin.
7. **Dosya dağıtımı.** Temizlenen modellerin boyutunu ve görsel sonucunu doğrula. Sürümlü R2 adresleri, önbellek ve mevcut geri dönüş yoluyla bağla. Eski dosyaları silme; uygulamanın hangi sürümü kullandığı izlenebilir olsun.
8. **Sunucu ve entegrasyon testleri.** Yetersiz bakiye, yinelenen satın alma, yan binasız garaj, başkasının/silinmiş aracının seçimi, dolu vitrin, eşzamanlı satış-yerleşim, takas temizliği, eski haklar ve fotoğrafın yerleşimi değiştirmemesi doğrulansın.
9. **Android/iPhone.** Otomatik kurallardan ayrı olarak native sahne açılması, satın alma ve fotoğraf akışları çalıştırılsın. Küçük ekran/büyük yazı, uzun ad, soğuk/sıcak yükleme ve tekrar aç/kapat belleği kontrol edilsin. Cihaz veya hesap eksikse sonuç açıkça çalıştırılmadı olarak yazılsın.
10. **Kontrollü geçiş.** Geliştirme ortamında gerçek akışı görsel olarak incele; eski oyuncu haklarını doğrula. Yayın hedefini belirleyip sürümlü model ve özellik anahtarıyla geri dönüşü hazırla. Test sonucu olmayan aşamayı tamamlandı sayma.

## Mevcut kodda bağlanacak noktalar

- Satın alma: `convex/players.ts` özelleştirmeleri ve `convex/galleryUpgrades.ts` kapasite satın alması.
- Şema/istemci: `convex/schema.ts`, oyuncu dönüş doğrulayıcıları ve `types/gallery.ts`.
- Yerleşim: `convex/players.ts` içindeki `toggleShowcase`, `app/profile/showcase.tsx`.
- Temizleme: `convex/lib/trade.ts`, `convex/tradeOffers.ts`, `convex/listings.ts`; ayrıca diğer sahiplik/silme yolları taranacak.
- Park edilmiş araç: `convex/lib/vehicleLifecycle.ts`.
- Fotoğraf: `app/(tabs)/create.tsx`, `components/vehicle/PhotoStudioModal.tsx`.
- Sahne: `components/3d/GalleryBuilding.tsx`, `galleryBuildingScript.ts`, `WebViewGalleryViewer.tsx` ve ilgili stüdyo görünümü.

## Paketleme aşaması — 11 Ekim güncellemesi

- `scripts/package-gallery-building.mjs` ile önizleme dosyalarından tekrar üretilebilir yerel paket hazırlandı. Çıktı `models-dist/gallery-building/v1/manifest.json`; izlenen rapor `docs/GALLERY_BUILDING_ASSETS_V1.json`. Yalnızca manifestte listelenen dosyalar kullanılmalı.
- Kaynak toplamı 60.055.736 bayt; doğrulanan paket 45.306.088 bayt. Görsel doku çözünürlüğü düşürülmedi. Korunan geometri, UV ve dönüşümler karşılaştırıldı; orijinal dosyaların özetleri değişmedi.
- Taban içindeki ana bina/yan bina/garaj/tabela grupları korundu. Önizlemede gizlenen çatı parçaları çıkarıldı; çatı boruları ayrı dosyada. Kaynakta mobilya koleksiyonu boş; materyal adına göre rastgele yüz silinmedi.
- `shared/galleryBuildingScene.ts` ortak sahne tarifini oluşturuyor: üst kat kopyaları, aktif kanatlar, tek üst çatı, kapanacak yan yüzler, tabela merkezi, vitrin/garaj/fotoğraf noktaları. Bu tarif henüz renderer tarafından tüketilmiyor.
- 30 kural/kapasite/sahne testi ve TypeScript kontrolü geçti. Dosyalar yeniden açılarak gerekli düğümler ve geometri doğrulandı. Native veya yeni paket üzerinde görsel doğrulama yapılmadı.
- Paket hâlâ mobil için büyük; bu yüzden yayınlanmadı. Bir sonraki aşamada ortak tariften önizleme oluşturulup yeni paket görsel olarak doğrulanacak; ardından dokular için ayrı küçültme adayı hazırlanacak.

## Sonraki somut iş

2. adımın kalanı: ortak sahne tarifini renderer’a bağlayıp temizlenen paketi görsel olarak doğrulamak ve mobil boyutunu azaltmak; ardından 3. adımda şema/satın alma bağlantısını kurmak. Yeni fiyatlar henüz belirlenmedi ve tahsilat kodu eklenmedi.

## Görsel karşılaştırma ve doku adayı

- `scripts/prepare-gallery-review.mjs` ayrı bir inceleme sayfası oluşturuyor: http://127.0.0.1:4623/review/?quality=2048 . Kaynak 4621 önizlemesi değiştirilmedi. Sayfadaki bağlantılar tam boy/küçültülmüş paketi seçtiriyor. Ortak sahne tarifinin aktif bölümleri, sınırları ve tabela ölçüleri bu önizlemede kullanılıyor; kalan sahne kurulum kodu henüz tamamen ortak renderere taşınmadı.
- `scripts/optimize-gallery-building.mjs`: dokular en fazla 2048 piksel, kayıpsız WebP kodlama; yeniden boyutlandırma ayrıntıyı azaltabilir. Geometri ve malzeme bağları karşılaştırmayla korundu.
- Aday toplamı 28.844.492 bayt (taban 16.096.652, üst kat 12.323.868, çatı 423.972). Bu henüz mobil performans onayı değildir; taban dosyası mevcut 12 MiB araç yükleme sınırını aşıyor. Araçlar için varsayılan sınır değişmedi; yerel bina adayında açıkça 32 MiB kontrol sınırı kullanıldı. Canlı yükleme yapılmadı.
- Tarayıcıda tam boy ve küçültülmüş üç katlı görünüm karşılaştırıldı; küçültülmüş iki kat arka cephe ve yan bina kapalı üç kat görünümü incelendi. Belirgin doku kaybı görülmedi. Android/iPhone uygulama testi yapılmadı.
- 27 ortak kural/sahne testi, 4 optimizasyon testi ve TypeScript kontrolü geçti. Ayrıntılı dosya raporu `docs/GALLERY_BUILDING_TEXTURE_REVIEW.json`.
- Sıradaki iş: tüm sahne kurulumunu ortak renderer'a taşımak; varlıkları mobil yükleme sınırına uygun parçalamak veya hafifletmek. Sonrasında satın alma/araç yerleşimi sunucu bağlantıları.

## Tamamlanan aşama: parçalı dağıtım ve ortak bina sahnesi

- `scripts/split-gallery-assets.mjs` küçültülmüş üç GLB'yi dış kaynaklı glTF paketine dönüştürüyor. Aynı dokular içerik özetleriyle tek dosyada tutuluyor. Toplam benzersiz kaynak 16.319.898 bayt; en büyük kaynak 3.262.142 bayt. Üç küçük glTF tanımı bu toplama ayrıca eklenir.
- Manifest `docs/GALLERY_BUILDING_ASSETS_V2.json`. Kaynaklar 8 MiB bütçesine göre sınırlı; her çıktı yeniden açılarak geometri ve doku baytları doğrulandı. Eski GLB'ler ve özgün dosyalar korundu. Bu dış kaynaklı glTF, tek GLB varsayan mevcut araç önbelleğine doğrudan verilemez; galeri yükleyicisinde manifest kaynaklarının birlikte önbelleğe alınması gerekecek.
- `components/3d/modularGalleryScene.ts` artık bina kurulumunu ortak sahne tarifinden yapıyor. Önizleme bu renderer'ı kullanıyor: http://127.0.0.1:4623/review/modular.html . Ana bina, yan kanatlar, garaj, üst katlar, yüz kapamaları, tabela panosu ve çatı parçaları bağlı. İsim metni çizimi/örnek araçlar/kamera kontrolleri hâlâ önizleme arayüzünde; gerçek mobil fotoğraf akışı sonraki aşamada bağlanacak.
- 29 sahne/yerleşim testi, 2 dosya bölme testi ve TypeScript kontrolü geçti. Tarayıcıda üç kat ve yan bina kapalı arka görünüm doğrulandı.
- Bu aşama yerel hazırlık için tamamlandı. Android/iPhone uygulama entegrasyonu veya cihaz performans testi yapılmadı; canlı dosya yüklenmedi.
- Sıradaki plan adımı: şema ve satın alma işlemleri; sonra araç yerleşimi, mobil galeri yükleyicisi/önbelleği ve fotoğraf seçimi.

## Sunucu satın alma temeli — yerel doğrulandı

- Galeri şemasına isteğe bağlı `floorCount`, `garageOwned`, `garageVehicleId` eklendi. Eski galeriler bir kat/garaj yok varsayımıyla çalışıyor.
- `galleryUpgrades.buildingOffers` ve `purchaseBuilding` kimliği oturumdan alıyor. Sabit ürün kimlikleri tekrar/eşzamanlı istekte çift tahsilatı önlüyor; fiyat istemciden alınmıyor. Katlar sırayla, garaj ise sahip olunan yan bina şartıyla satın alınabiliyor. Yan binanın gizlenmiş olması sahiplik hakkını kaldırmıyor.
- Yerel başlangıç fiyatları: ikinci kat 750.000, üçüncü kat 1.500.000, garaj 250.000 oyun parası. Tek katalogdan değiştirilebilir; canlıya yayımlanmadı.
- Eski ek kapasite ve dekorasyon hakları korunuyor; kat/garaj alımı kapasite eklemiyor.
- 36 test (satın alma, mevcut kapasite, yerleşim kuralları ve sahne) ve TypeScript kontrolü geçti. Sunucu testlerinde sıralama, tekrarlı/eşzamanlı alım, bakiye, kimlik, galeri yokluğu, geçersiz ürün ve eski hakların korunması çalıştırıldı.
- Bu aşama yerel backend kodudur; Convex dağıtımı, satın alma ekranı bağlantısı ve Android/iPhone cihaz testi yapılmadı.
- Sıradaki somut adım: gerçek araç yerleşimi mutation'ı, vitrin/garaj arasında taşıma ve satış/devir/silme sırasında seçimin temizlenmesi. Ardından mobil yükleyici, satın alma arayüzü ve fotoğraf seçenekleri.

## Araç yerleşimi sunucu bağlantısı — yerel doğrulandı

- `players.placeGalleryVehicle` oturumdaki oyuncunun mevcut araç sahipliğini doğrulayıp vitrin/garaj/yerleşimden çıkarma işlemini atomik yapıyor. `players.galleryPlacement` kendi kayıtlı yerleşimini döndürüyor.
- Mevcut `toggleShowcase` ve fotoğrafla açıkça vitrine ekleme aynı yerleşim kuralına bağlandı. Fotoğraf güncellemesi tek başına yerleşimi değiştirmiyor. Garajdaki aracı değiştirmek eski aracı silmiyor.
- Ortak araç değişiklik tetikleyicisi eski sahibin seçimini sahiplik değişimi, sistem sahibine geçiş, arşivleme veya silme sırasında temizliyor. Başarısız işlemde temizlik de geri alınıyor. Satın alınmış garaj hakkı korunuyor.
- Garajda seçili araç, yan bina gizlenmişken de günlük kilometre/kaza simülasyonuna katılmıyor.
- 9 test dosyasında 68 test geçti: yeni yerleşim, eşzamanlı devir/yerleşim, fotoğraf davranışı ve mevcut satış/takas/sahiplik/oyuncu/araç testleri. TypeScript kontrolü geçti.
- Canlı dağıtım ve Android/iPhone cihaz testi yapılmadı. Sonraki adım: mobil bina paket yükleyicisi/önbelleği ve satın alma/araç seçimi ekranlarının bağlanması; ardından fotoğraf konumu seçimi ve native akış testleri.

## Satın alma ve seçim ekranları — yerel hazırlık

- Galeri kontrol merkezine `GalleryBuildingUpgrades` eklendi: sunucudan fiyat/şart/bakiye, satın alma onayı, işlem sırasında çift dokunma ve geri kapatma koruması, hata sonrası tekrar deneme.
- Vitrin ekranına garaj sekmesi eklendi. `destination=garage` bağlantısı garajı açar; tek araç seçimi, değiştirme ve çıkarma sunucu yerleşim işlemine bağlıdır. Eski vitrin fotoğraf zorunluluğu korundu.
- `EXPO_PUBLIC_MODULAR_GALLERY_ENABLED=true` olduğunda bu arayüzler açılır. Varsayılan kapalıdır; yeni sunucu uçları ve native bina paketi birlikte hazır olmadan canlı istemci bu sorguları yapmaz. Mevcut 4623 önizlemesi değişmedi.
- 51 test geçti (satın alma bileşeni, backend satın alma/yerleşim, mevcut mobil düzen/yazı ölçekleme kontrolleri); TypeScript kontrolü geçti. Bileşen testleri native cihaz render testi değildir. Android/iPhone cihaz testi ve canlı dağıtım yapılmadı.
- Sıradaki iş: manifest tabanlı bina yükleyicisi/önbelleği, gerçek galeri sahnesine ve ilan fotoğraf konumlarına bağlantı. Bu tamamlanmadan yayın anahtarı açılmayacak.

## Native WebView yükleyicisi ve bina önbelleği — yerel bağlantı

- `galleryAssetPackage` v2 manifestini sabit sürüm olarak kullanır. `EXPO_PUBLIC_GALLERY_ASSET_BASE_URL` HTTPS dizinine çözülür; adres eksik/geçersizse mevcut bina kullanılır. Yerel 4623 adresi üretim adresi olarak yazılmadı.
- Bina kaynakları araç GLB doğrulayıcısından ayrıldı. Native dosya önbelleği her kaynakta boyut + SHA-256 doğrular, eşzamanlı indirmeyi birleştirir, geçici dosyayı doğrulamadan kullanmaz; 64 MiB eski bina kaynak bütçesi ve kullanım kilidi vardır. Bu bütçe mevcut 512 MiB araç önbelleğinden ayrıdır.
- Mevcut parçalı WebView köprüsü kaynak edinme fonksiyonu alabiliyor. JSON/bin/WebP kaynakları köprüden geçer; glTF içindeki dosya adresleri yalnızca manifestteki kaynaklara izin verilerek blob adreslerine çevrilir. Tüm paket açılmadan eski bina kaldırılmaz.
- Ortak renderer native WebView için `build-modular-gallery-webview.mjs` ile derleniyor. Katlar, kanatlar, tabela yazısı, vitrin ve tek garaj aracı konumları gerçek galeri ekranına bağlı. Oyuncu profil dönüşlerine bina alanları eklendi.
- 49 test ve TypeScript kontrolü geçti. Soğuk/sıcak/bozuk önbellek, eşzamanlı indirme, kaynak izin listesi, eksik paket, kaynak imhası ve mevcut köprü/oyuncu/yerleşim testleri çalıştırıldı. Taşınan geçici dosyanın yanlışlıkla silinmesi testi hata yakaladı ve düzeltildi.
- Yayın anahtarı hâlâ kapalıdır. Paket R2'ye yüklenmedi; Convex dağıtımı, Android/iPhone cihaz doğrulaması ve ilan fotoğrafındaki konum seçimi tamamlanmadı. Web R3F ekranı hâlâ eski binayı kullanıyor; bu aşama native WebView içindir.
- Sıradaki iş: sürümlü bina paketinin yayın adresini hazırlama ve geliştirme cihazında yükleme/görsel kontrol; ardından ilan fotoğraf seçenekleri ve kontrollü açılış.

## Bina paketinin R2 yayını — 11 Ekim 2026

- Hazırlama aracı tüm bağımlılıkları, boyutları ve SHA-256 özetlerini doğruladıktan sonra değişmez sürüm klasörü üretir: `gallery-building/v2-769e2d63e918ffe7/`.
- Paket mevcut `sariaraba-models` alanına yüklendi. Eski araç modelleri ve yerel özgün bina dosyaları korundu. İlk aktarımda eksik kalan beş kaynak yeniden yüklendi.
- Yayın adresi: https://models.sariaraba.com.tr/gallery-building/v2-769e2d63e918ffe7/ . Üç glTF, 13 ortak kaynak ve manifest olmak üzere 17 dosyanın tümü HTTPS üzerinden indirildi; boyut ve SHA-256 eşleşti. Geometri/doku/tanım toplamı 16.386.755 bayt, manifest ayrıca 3727 bayttır. Kesin manifest boyutu upload-plan.json içindedir.
- Kanıt: `artifacts/gallery-release-2026-10-11/verified-downloads.json`, `upload-plan.json`, `r2-resources.png`.
- Bu aşamada 13 önbellek/yükleyici/köprü testi + 2 paket testi ve TypeScript kontrolü geçti. Bunlar native cihaz render testleri değildir.
- Doğrudan web Origin isteğinde Access-Control-Allow-Origin başlığı gelmedi; native yükleme köprüsü dosyaları uygulamadan indirir. Doğrudan web yüklemesi açılmadan önce CORS ayrıca doğrulanmalı/düzenlenmelidir. Bin dosyalarını Chrome application/macbinary olarak yükledi; bayt doğrulaması başarılıdır ve native köprü application/octet-stream kullanır.
- Yayın anahtarı kapalı kaldı, canlı Convex dağıtımı yapılmadı. Bağlı Android cihazı ve açık iPhone simülatörü bulunmadı; cihaz testi henüz tamamlanmadı.
- Sıradaki adım: geliştirme iPhone simülatöründe bina paketinin gerçek native köprüyle soğuk/sıcak yüklemesi, kat/yan bina/garaj durumları ve uzun tabela adı; Android cihaz ortamının hazırlanması. Ardından ilan fotoğrafı için Galeri önünde/Garajda seçiminin bağlanması ve kontrollü açılış.
