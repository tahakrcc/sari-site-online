# Android ve iPhone 3D önbellek ilerleme kaydı

Güncelleme: 10 Ekim 2026. Kapsam: ihtiyaç oldukça indirilen 3D dosyaları;
tüm kataloğu başlangıçta indirme veya başka depoya taşıma yok.

## Tamamlanan uygulama değişiklikleri

- Ortak cihaz önbelleği ve WebView'e 192 KiB parçalarla dosya aktarımı.
- Önbellek hedefi 512 MiB (536.870.912 bayt). Aktif okuyucular korunur;
  geçici aşım son okuyucunun bırakmasından sonra temizlenir.
- Geçici dosyaya indirme, GLB başlık/sürüm/uzunluk kontrolü, doğrulama sonrası taşıma.
- Aynı dosya için eşzamanlı indirmelerin paylaşılması; dosya kimliği değişince yeni kaynak.
- Aracı Bil: mevcut model hazır olduktan sonra yalnızca bir sonraki modeli hazırlama.
- Sayfa kapanışı, iptal ve geç tamamlanan işlemlerde kaynak bırakma.

## 1. Yayın hazırlığı — yerel doğrulama tamamlandı, yayın yapılmadı

Bu aşama mağaza yayını veya gerçek cihaz performansı onayı değildir.

Doğrulamalar:

- 227 Vitest dosyası, 1.263 test başarılı.
- 20 Node testi başarılı.
- TypeScript, ölçek, test keşfi ve paketleme kontrolleri başarılı.
- Üretim build yapılandırma kontrolü başarılı.
- Expo export, üretim profilindeki açık ortam değerleriyle ve .env.local
  yüklenmeden Android/iOS için başarılı. Yerel çıktı: /tmp/sari-3d-release-export.
  Bunlar Hermes JS/asset çıktılarıdır; imzalı AAB/IPA değildir.
- Mevcut bağımlılıklar kullanılıyor; bu özellik için yeni native paket eklenmedi.

Uyumluluk ve yayın sırası:

1. Sunucu tarafında `carQuiz.ts` ve `lib/carQuizValidators.ts` değişiklikleri
   incelenir. `nextModelUrl` ek bir yanıt alanıdır; şema/backfill gerektirmez.
2. Yeni istemci eski sunucudan bu alan gelmezse ön yüklemeyi atlar; mevcut
   soruyu açma/cevaplama akışı çalışmaya devam eder. Eski istemci de mevcut
   soru alanlarını kullanmaya devam edebilir.
3. Gerçek dağıtım aşamasında hedef tekrar doğrulanır. Üretim profilindeki hedef
   `shocking-rabbit-956`dır; yerel `.env.local` yayın hedefi olarak kullanılmaz.
4. Önce uyumlu sunucu sürümü, sonra Android/iPhone uygulama güncellemesi yayımlanır.
   Çalışma ağacında başka değişiklikler bulunduğundan tüm çalışma ağacı körlemesine
   dağıtılmaz; yayın kapsamı ayrıca ayrılıp incelenir.
5. İmzalı paket, mağaza işlemleri ve mevcut genel yayın kapıları ayrı tamamlanır:
   [yayın runbook'u](RELEASE_AND_ROLLBACK_RUNBOOK.md).

Geri dönüş:

- Dosyalar mevcut Convex deposunda kalır; bu çalışma dosya silmez veya taşımaz.
- Mobil sorununda dağıtım durdurulur ve önceki doğrulanmış istemciye uygun bir
  düzeltme hazırlanır. Mobil mağaza geri dönüşünün anlık olduğu varsayılmaz.
- Sunucunun ek ön yükleme alanı kaldırılırsa yeni istemci normal soru yüklemeye
  devam eder. Bu alanın kaldırılması istemcideki önbelleği kapatmaz.

## 2. Yükleme ölçümü — yerel uygulama tamamlandı, üretime yayımlanmadı

- `lib/modelLoadMetrics.ts`: cihaz oturumu boyunca sabit boyutlu toplu sayaçlar.
  URL, oyuncu kimliği, olay listesi veya sunucuya ölçüm isteği tutulmaz/gönderilmez.
- İlk indirme/dosya hazırlama, önbellekten dosya hazırlama ve WebView hazır
  bildirimi süreleri ayrı tutulur. Ortalama yalnızca başarılı işlemlerden oluşur.
- Aynı indirmeyi bekleyen istekler ayrı sayılır; dosya baytları tekrar sayılmaz.
- İndirme/dosya hazırlama hataları ile görünüm hataları ve hazır olmadan kapanan
  görünümler ayrıdır. Yarım indirme ve protokol baytları başarılı dosya baytına dahil değildir.
- Galeri şehrinin sahne hazır bildirimi araçlar yüklenmeden geldiğinden bu ekranın
  hazır olma süresi ortalamaya dahil edilmez; dosya indirme/önbellek ölçümleri dahildir.
- Yönetici/owner hesabı: Ayarlar → Yönetici → 3D yükleme ölçümü. Anlık özet açılır;
  normal oyunculara teknik ölçüm menüsü gösterilmez.
- Ölçüm sıfırlanınca önceki işlemlerin geç sonuçları yeni ölçüme karışmaz.
  Uygulama yeniden başlatılınca ölçümler sıfırlanır; günlük üretim trafiği değildir.
- 229 dosyada 1.276 otomatik test başarılı; cihazda gerçek performans sonucu
  henüz toplanmadı. Önceki bölümdeki export çıktıları bu yeni ölçüm değişikliğinden öncedir.

## 3. Büyük model optimizasyonu — yerel adaylar tamamlandı, yayımlanmadı

- Kaynaklar `models-dist` altında korundu. SHA-256 kontrolleri değişmediklerini doğruladı.
- `node scripts/optimize-large-models.mjs [yeni-çıktı-klasörü]` yalnızca iki model için
  ayrı 1024 ve 2048 WebP adayları üretir; mevcut dosyaların üzerine yazmaz, yükleme yapmaz.
- Sonuçlar: `artifacts/model-optimization-2026-10-10/report.json`.
  Karşılaştırma: aynı klasörde `compare.html` (proje kökünden yerel HTTP sunucusuyla açılır).

| Model | Kaynak (bayt) | 1024 aday (bayt) | Azalma | 2048 alternatif (bayt) |
| --- | ---: | ---: | ---: | ---: |
| Corvet C7 | 22.997.688 | 5.880.260 | %74,43 | 10.215.756 |
| BMV 320i | 20.419.612 | 4.718.556 | %76,89 | 8.406.356 |

- Mevcut mobil yükleme profiline uygun 1024 adaylar toplamda 43,42 MB yerine
  10,60 MB: yaklaşık %75,6 daha az dosya verisi. Bu ölçüm indirme süresi tahmini değildir.
- Geometri/UV/indeks baytları, sahne yapısı, malzeme özellikleri ve bağlantıları
  otomatik karşılaştırıldı; mesh sadeleştirme, Draco veya meshopt eklenmedi.
- WebP kodlaması kayıpsız; çözünürlük küçültme kayıplıdır. Yeniden boyutlandırılmış
  referansa karşı görünen RGB ve tüm alfa pikselleri birebir doğrulandı.
- Yerel mevcut model-viewer ile altı dosya da yüklendi. Aynı ışık ve kamera açısında
  orijinal/2048/1024 yan yana incelendi; bu görünümde belirgin görsel bozulma görülmedi.
  Bu kontrol Android/iPhone cihaz performansı veya tüm yakın planlar için kalite garantisi değildir.
- Doğrulama: 5 mobil önbellek/görüntüleyici test dosyasında 32 test ve 18 Node
  testi başarılı (3 yeni optimizasyon testi dahil). Test keşfi kontrolü başarılı.
- Üretimdeki model referansları değiştirilmedi. Yayında eski dosyalar korunmalı;
  mevcut quiz oturumlarının dosya referansları silinmemeli. Gerçek cihazda açılma ve
  yakın plan kontrolü yayın kapısıdır. 2048 alternatif seçilirse mevcut yönetici
  optimizasyon hattının tekrar 1024'e küçülttüğü hesaba katılmalıdır.

## 4. Ayarlarda önbellek yönetimi — yerel uygulama tamamlandı, yayımlanmadı

- Android/iPhone: Ayarlar → Depolama altında gerçek dosya boyutu ve 512 MiB hedefi.
  Sayfa odaklandığında, bilgi satırına dokunulduğunda ve temizleme sonrasında yenilenir;
  sürekli disk taraması veya sunucu sorgusu eklenmedi. Web'de bu bölüm gösterilmez.
- “3D önbelleğini temizle” önce tekrar indirme gerekeceğini ve oyun ilerlemesinin
  silinmeyeceğini açıklar. Sadece kullanılmayan `.glb` ve eski `.part` dosyaları silinir.
- Aktif okuyucular, birden fazla görüntüleyicinin paylaştığı dosyalar ve devam eden
  indirmeler korunur. Son görüntüleyici kapansa bile süren indirme tamamlanabilir.
  Korunan dosyalar için daha sonra zorunlu silme planlanmaz; normal boyut sınırı geçerlidir.
- Temizleme, indirme/okuyucu kayıtlarıyla aynı senkron bölümde korunarak yürütülür;
  klasör bütünü silinmez. İçerikler belleğe alınmadan yalnızca dosya metaverisi okunur.
- Sonuçta boşaltılan ve kalan alan gösterilir; kısmi silme hataları ve depolamaya
  erişememe durumu kullanıcıya bildirilir. Bilinmeyen dosyalar silinmez.
- Genel paket: 229 dosyada 1.285 test başarılı. Ardından eklenen iki Android/iOS
  indirme-kapanış senaryosuyla önbellek dosyasındaki 22 test ayrıca başarılı geçti.
  Ortak Node test çalıştırıcısındaki 23 test de başarılı.
  TypeScript, test keşfi ve ölçek kontrolleri başarılı. Gerçek cihaz testi/yayın yapılmadı.

## 5. R2/CDN ön değerlendirmesi — tamamlandı, yayın sonrası karar bekliyor

- [Güncel kullanım, maliyet senaryosu ve geçiş koşulları](3D_STORAGE_DECISION_2026-10-10.md).
- Üretim salt okunur ölçüm: 82 model / 339,31 MB; ay başından beri toplam
  egress 4,036 GB, veritabanı I/O 51,191 GB. Bunlar ayrı maliyet kalemleri.
- Bugün toplu taşıma önerilmiyor. Önce mobil değişiklikler ve iki model güvenli
  biçimde yayımlanmalı; en az 7 temsili günlük yayın sonrası veriyle tekrar değerlendirilmeli.
- R2 hesabı/bucket/DNS oluşturulmadı, ücretli işlem veya üretim değişikliği yapılmadı.
- Maliyet senaryoları hesaplandı; gerçek CDN hız/pilot testi veya model bazında
  üretim trafik ölçümü yapılmadı. Yayın sonrası veri olmadan son karar verilmiş sayılmaz.

## 6. Eski model koruması ve R2 desteği — yerel olarak tamamlandı

- Kullanıcının ileriye yönelik kararı: oyun verileri Convex'te, modeller aşamalı R2'de.
  Önceki maliyet raporu tarihsel değerlendirmedir; yeni hedef kontrollü R2 pilotudur.
- `register` / `commitProcessed` eski dosyayı silmek yerine indeksli
  `vehicleModelVersions` tablosunda saklar. Geçici yükleme temizliği aktif/arşivlenmiş
  dosyaları korur. Eski quiz oturumuyla devam etme ve geri dönüş testleri geçti.
- Katalog kaldırmada da kullanılmayan 3D dosyası silinmez; bağlantı arşivlenir.
- Native indirme katmanı yalnız açıkça seçilmiş storageId'lerde R2'yi önce dener;
  hata/bozuk GLB durumunda Convex kopyasına döner. Kaynak değişimi önbellek kimliğini bozmaz.
- Pilot dosya listesi üreticisi ve [geçiş yönergesi](R2_MODEL_PILOT.md) hazır.
  İki mevcut orijinalin boyut/SHA-256 değerleri üretim envanteriyle eşleşti.
- 230 dosyada 1.311 Vitest testi ve 25 Node testi başarılı. Android/iOS indirme,
  fallback, yeniden deneme ve önbellek senaryoları taklit edilen ağ/diskle çalıştırıldı.
- TypeScript, ölçek/test keşfi kontrolleri ve mevcut yerel Convex sunucusuna
  derleme/yükleme başarılı. Üretim ve mağazaya dağıtım yapılmadı.

## SIRADAKİ İŞ: 7. R2 canlı pilotu için yayın ve altyapı hazırlığı

- Ayrılmış saklama değişikliklerini sunucuya yayımla; sonra iki küçültülmüş modeli
  yeni storageId'lerle kaydet. Eski dosyalar korunmalı.
- R2 hesabı/Standard bucket/özel domain, GLB cache/CORS kuralları hazırlanmalı.
  Ücretli kaynak veya DNS değişikliği şu ana kadar yapılmadı.
- Yeni envanterden manifest üret; kopyaları yükleyip gerçek CDN GET hash/boyutlarını
  doğrula. Eski storageId anahtarına farklı/optimize içerik yazma.
- Yalnız doğrulanmış iki dosya için istemci pilotunu aç. Gerçek Android/iPhone ağ
  ve WebView doğrulamasından sonra kapsamı artır. R2 şu anda kapalıdır.
