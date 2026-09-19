# Mobil performans değişiklikleri — 20 Eylül 2026

## Uygulananlar

- Ana sayfa kategori sayaçları ve bunların sorgusu kaldırıldı. İlan filtre sayaçları korunuyor.
- İlan sayfasında başlık/arama/filtreler ilk sorguyla bloke olmuyor; ilk sonuç gelene kadar kart iskeleti var.
- Aynı oturum ve filtre için son sayfalı sonuçlar kısa süreli bellekte tutuluyor (4 filtre, 30 saniye). Yeni canlı sonuç, boş olsa bile eskiyi değiştiriyor. Hesap değişiminde önbellek temizleniyor.
- Aramada sayfalı akış durduruluyor; öneri/promosyon sorguları yalnız kullanıldıkları modlarda çalışıyor.
- Liste yanıtları detay açıklaması, teknik özellikler ve ekspertiz beyanını taşımıyor. Detay sorguları değişmedi; kart kapağı ve favori durumu korunuyor.
- Taslak fotoğrafları yerelde erken hazırlanıyor; küçük görseller büyütülmüyor, uzun kenar en fazla 1600 piksel.
- Yayınlamada iki fotoğraf eşzamanlı yüklenip doğrulanıyor. Fotoğraf sırası korunuyor. Hata durumunda çalışan işler bitmeden tekrar denemeye izin verilmiyor; başarılı dosyalar 10 dakika yeniden kullanılabiliyor.
- Yayınlama aşamaları görünür; taslak hata halinde korunuyor. Tekrar basma kilidi ve sunucuda doğrulanmış medya üzerinde atomik istek makbuzu çift ücret/ilanı engelliyor.
- Stüdyo yalnız açılınca yükleniyor. Hazır sinyali URL bulunmasını değil, modelin sahneye yüklenmesini bekliyor. Galeri sinyali de araçlar tamamlanınca gönderiliyor.
- 3D hata/zaman aşımı ve yeniden deneme var; araç hazır değilken çekim kapalı. WebView kaynakları sabitlenerek küçük arayüz güncellemelerinde sahnenin tekrar yüklenmesi önleniyor.
- Sabit Türkçe dil için gereksiz açılış kapısı kaldırıldı. Oturum/profil/kurtarma güvenliği korunuyor. Tekrarlanan hata dinleyicisi kaldırıldı; başarı senkronizasyonu ve push kayıt işi ilk saniyeden sonraya bırakıldı (bildirim yönlendirme dinleyicisi hemen kurulur).
- Yerel, son 100 örnekle sınırlı performans kaydı ve Ayarlar > Hız raporunu kopyala eklendi. Hesap, token, URI veya görsel içeriği kaydedilmez; rapor kendiliğinden sunucuya gönderilmez.

## Ölçüm sınırları

Doğrulama: 123 test dosyasında 512 test, TypeScript kontrolü ve ölçek regresyon kontrolü geçti. Son kodla iOS ve Android üretim JavaScript/Hermes dışa aktarımları başarılı. Bunlar imzalı IPA/AAB derlemesi veya fiziksel cihaz testi değildir.

Kullanıcının bildirdiği ~4 saniye açılış ve ~8 saniye ilan yayınlama başlangıç gözlemidir; aynı cihaz/ağ koşullarında önce-sonra laboratuvar ölçümü değildir.
Rapor JS tarafındaki oturum/profil, sorgu bekleme, fotoğraf hazırlama/yükleme/doğrulama/yayınlama ve 3D ilk kare aralıklarını ölçer. İşletim sisteminin uygulamayı başlatmasından JS'e kadar geçen süreyi ölçmez.

Gerçek iPhone/Android release performansı henüz doğrulanmadı. Simülatör UI kontrolü Device Hub görüntü yakalama/etkileşim hatası nedeniyle tamamlanamadı. Otomatik testler veya Metro export süreleri mobil kullanıcı yükleme süresi yerine kullanılamaz.

## Yayına alma sırası

1. Önce Convex sunucu kodunu ve geriye uyumlu isteğe bağlı medya makbuzu alanlarını dağıt. Eski istemciler `requestId` göndermeden çalışmaya devam eder.
2. Sonra yeni iOS/Android istemciyi paketle ve test et. Yeni istemcinin `requestId` parametresi eski sunucuya gönderilmemeli.
3. Aynı cihaz/ağda en az 10 soğuk açılış, 10 sekmeye dönüş; 1/2/4 fotoğraf ile yayınlama; ilk ve ikinci 3D açılış ölçümlerini karşılaştır. Medyan ve en yavaş örnekleri raporla.
4. Yavaş/kapalı ağ, yüklemede kesinti ve yeniden deneme; çift dokunma; hesap değişimi; filtre/sıralama/sayfalama ve satılan ilanın kaybolması senaryolarını doğrula.
5. Onaydan sonra mağazaya gönder. Bu çalışma kapsamında canlı dağıtım veya mağaza gönderimi yapılmadı.

Önden sunucuya fotoğraf yüklemek, yeni thumbnail altyapısı veya tüm modelleri önceden indirmek eklenmedi: hazırlama/paralel yükleme sonrası ölçüm gerektirir; gereksiz trafik, depolama ve başlangıç maliyeti yaratılmamalı.
