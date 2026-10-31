# Galeri dönüşümü — 2 Ekim 2026

## Yerel uygulama

- Yeni galeri kuruluşu: seviye 25, mevcut 500.000 ₺ oyun parası bedeli.
- Galeri sahibi için profil, ticari kimlik ve yeni ilanlar galeriye bağlıdır.
- Galeri ilerlemesi oyuncu XP'sinden ayrıdır: kuruluş sonrası 5 başarılı satış ve 3 puanla ikinci; 20 satış ve 4 puanla üçüncü kademe. Kazanılmış kademe geri alınmaz.
- Eski galerilerin kapasite ve haftalık gider hakları korunur.
- Aynı ildeki galeriler altılı bloklarla 3D keşfedilir. Kaydırma seçim değiştirir; binaya dokunma yakınlaşma ve detay akışını başlatır. Tema ve takılı dekorlar sahneye yansır.
- Seviye 25 altındaki oyuncular ziyaret edebilir; yarışma/oylama erişimi kısıtlıdır.

## Doğrulama durumu

- 151 test dosyasında 689 test geçti.
- Uygulama tip kontrolü ve ölçek kontrolleri geçti.
- iOS ve Android Expo dışa aktarma derlemesi geçti. Bu, imzalı mağaza paketi üretildiği anlamına gelmez.
- Örnek verili yerel tarayıcı sahnesinde binalar, dekorlar, kaydırma ve yakınlaşma kontrol edildi; bu kontrol mobil köprü ve gerçek verili gezinmeyi kapsamaz.
- iPhone 17 simülatöründe seviye 7 hesabının kuruluş ekranında seviye 25 kilidi görüldü; profilde yarışma girişi görünmedi.
- Simülatörün ekran kontrolü aralıklı macOS ScreenCaptureKit hatası veriyor. Galeri sahibi, şehir listesi ve detay dönüşü için uçtan uca görsel kontrol tamamlanmadı.

## Yayın sırası

1. Simülatörde galeri sahibi profili, zorunlu galeri ilanı, şehir değiştirme, altılı bloklarda gezinme, bina detayı ve geri dönüş doğrulanır. Düşük seviyeli ziyaretçi ayrıca denenir.
2. Üretim hedefi `shocking-rabbit-956` için yedek ve dağıtılacak değişiklik kapsamı doğrulanır. Çalışma ağacındaki diğer değişiklikler bu galeri çalışmasının test kanıtıyla otomatik olarak onaylanmış sayılmaz.
3. Geriye uyumlu sunucu kodu ve şema dağıtılır; yeni istemci henüz yayımlanmaz.
4. `migrations/backfillGalleryProgression:run` mevcut galerilerin haklarını kalıcılaştırır. Her çağrı en fazla 100 oyuncu tarar ve kalan sayfaları zamanlar.
5. Önceki işin bütün sayfaları tamamlandıktan sonra `migrations/backfillListingGalleryFields:run` aktif ilan kimliklerini yeniler. Her çağrı en fazla 200 ilan tarar. Tamamlanmış ilanlar değiştirilmez; konsinye ilanlarda atanmış galeri korunur.
6. İlk çağrının başarılı dönmesi tüm geçişin tamamlandığı kabul edilmez. Zamanlanan sayfaların bitişi, hata kayıtları ve örnek eski galeri/aktif ilanlar kontrol edilir.
7. Yeni imzalı iOS ve Android sürümleri oluşturulur. Mağaza gönderiminden önce gerçek hedef kanal kontrol edilir; EAS varsayılan Android `internal` / `draft` ayarı üretim yayını değildir.

## Henüz yapılmayanlar

Bu galeri değişiklikleri için üretim dağıtımı, canlı veri geçişi, imzalı yeni sürüm oluşturma ve mağaza gönderimi yapılmadı.

## Geri dönüş

Veri alanları eklemelidir; sorun halinde eski alanları silerek geri dönüş yapılmaz. Yeni istemci yayını durdurulur ve önce sunucu davranışı düzeltilir. Kalıcılaştırılmış eski haklar korunur. Yedekten geri yükleme normal kod geri dönüşü yerine kullanılmaz.

## İl seçimi ve ortak bina düzeltmesi

- Profil ve galeri dizini girişi “Şehirler Galeri” olarak değiştirildi; başlıkta 3D yazmıyor.
- İlk ekran il seçimi; arama ve il değiştirme var. Profildeki il otomatik açılmıyor.
- Mobil galeri ve şehir sahnesi aynı bina çizimini kullanıyor; kademe, katlar ve takılı yükseltmeler ortak kaynaktan çiziliyor.
- Simülatörde il listesi, Adana seçimi ve boş şehir durumu doğrulandı. Yerel veride Adana galerisi bulunmadığından dolu şehir karşılaştırması örnek sahnede kontrol ediliyor.
- Önceki yayın sırası ve tamamlanmamış işler geçerlidir.

## 2 Ekim devam kontrolü

- Yerel iPhone 17 üzerinde 7 geçici galeriyle kaydırma, altıncıdan yedinci galeriye blok geçişi, binaya dokunarak doğru detaya giriş ve geri dönüşte konumun korunması doğrulandı.
- Yerel sahip görünümünde Galerim kimliği, işletme özeti ve zorunlu galeri ilanı açıklaması doğrulandı.
- Geçici 7 galeri silindi; test hesabının önceki galerisiz durumu geri yüklendi. Geçici sunucu işlevleri kaldırıldı.
- Tam testler yeniden 689/689; ölçek kontrolü geçti.
- Üretim dağıtım provası mevcut veride şema doğrulamasını geçti; silinen indeks yok. Üç ek indeks: players.by_city ve purchaseCelebrations için iki indeks. Gerçek dağıtım henüz bu kayıt yazılırken yapılmadı.
- Genel yayın kontrolü bu oturumda sağlanmamış hizmet doğrulamalarında durdu. Yerel ortamda anahtar bulunmaması, canlıda bulunmadığının kanıtı değildir. Gerçek cihaz, ödeme, push ve mağaza yetki kanıtları yenilenmeden yayın onayı verilmedi.
- 1.0.6 için imzalı EAS paket hazırlığı başlatıldı: Android 27, iOS 51. Oluşturulma ve gönderim sonuçları ayrıca doğrulanacak.

## Canlı geçiş sonucu

- `shocking-rabbit-956` veritabanı ve dosyaları `backup-artifacts/2026-10-02-gallery-prod.convex-backup.zip` olarak yedeklendi. 342.902.125 bayt, 1.637 arşiv girdisi; ZIP bütünlük kontrolü geçti. SHA-256 manifesti aynı klasörde tutulur; Git/EAS dışında.
- Sunucu dağıtımı başarıyla tamamlandı; üç indeks eklendi, silinen indeks yok.
- Galeri ilerlemesi geçişi: 58 oyuncu tarandı, 4 galeri güncellendi. Ayrı salt okunur kontrolde bekleyen galeri sayısı sıfır.
- Aktif ilan kimliği geçişi: tüm 1.972 ilan salt okunur sayfalı doğrulandı; 116 uygun aktif galeri ilanında kimlik uyuşmazlığı sıfır.
- Mağaza durumu: Google Play üretim 1.0.5 incelemede; açık test 1.0.5 gönderilmemiş. Bunlara bu turda dokunulmadı.
- EAS 1.0.6 Android 27: `e090926b-a6f4-4c29-bbba-dc8c7032a419`; iOS 51: `ccc711a3-b457-48da-8283-ea29889242ee`. Derleme sonucu bekleniyor; mağazaya gönderildi/yayımlandı olarak değerlendirilmez.
