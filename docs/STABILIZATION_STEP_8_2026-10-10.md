# Stabilizasyon — Adım 8

Tarih: 10 Ekim 2026. Kapsam: bağımlılık uyumu, tekrarlanabilir kurulum ve mobil derleme paketlemesi. Yerel doğrulama; bulut derlemesi, yükleme veya yayın yapılmadı.

## Düzeltmeler

- Kök proje ve yönetim panelinin Node alt sınırı `>=22.13.0` olarak düzeltildi. Önceki kök sınır `>=20.9.0`, [Expo SDK 57 tablosundaki](https://docs.expo.dev/versions/v57.0.0/) minimumla uyuşmuyordu. `.nvmrc` mevcut doğrulama ortamı olan `22.23.1` sürümünü belirtir; CI bu dosyayı okur, EAS preview/production profilleri aynı sürümü kullanır. Production'dan türeyen profiller bunu devralır.
- Yönetim panelinin ayrı bağımlılık ağacındaki `source-map-js` sürümü override ile `1.2.2`'ye sabitlendi; kilit dosyası ve kurulum güncellendi. Bu sürüm [ilgili güvenlik duyurusunda](https://github.com/advisories/GHSA-68fv-2mgg-jv7q) düzeltme sürümüdür. Son admin denetimi: **0 bulgu**.
- `.easignore` içine ham video/tasarım çıktılarının bulunduğu `/artifacts/` eklendi. Gerçek uygulama kaynaklarında bu klasöre çalışma zamanı referansı bulunmadı. `.env` ve `.env.*` de dışarı alındı; örnek yapılandırma dosyası istisnası korunur.
- Paketleme kuralları, gerekli build hook/yama dosyaları, kilit dosyalarının üst seviye bağımlılık tanımları ve Node profilleri için `check:packaging` eklendi. Kontrol genel kalite komutunda çalışır. Gitignore kurallarını doğru değerlendirmek için `ignore@7.0.5` doğrudan geliştirme bağımlılığı olarak eklendi.

## Kaynak arşivi ölçümü

EAS CLI'nin yerel `build:inspect --stage archive` çıktıları incelendi. VCS metadata (`.git`) hariç kaynak dosyalarının toplamı başlangıçta **250.033.218 bayt** idi. İlk düzeltme sonrası ölçüm **15.377.800 bayt**, yaklaşık %93,8 azalma. Ham tanıtım videosunun tek başına boyutu 184.104.272 bayttı. Bu değerler sıkıştırılmamış kaynak dosyası toplamıdır; EAS yükleme sıkıştırması veya kullanıcıların mağazadan indirdiği IPA/AAB boyutu değildir.

`app/admin/access.tsx`, paket kilidi, release build hook'u ve güvenlik yaması kaynakları arşivde kalır. Yönetim web paneli, ham modeller, mağaza görselleri, native derleme klasörleri ve yedek içerikleri arşivde dosya olarak bulunmaz. Inspector boş klasörleri ve Git metadata'sını tutabildiğinden sadece klasörün varlığı dışlama başarısızlığı sayılmadı; içindeki dosyalar kontrol edildi.

Yeni kontrol betikleri eklendikten sonraki son arşiv tekrar doğrulandı: **814 kaynak dosyası, 15.381.355 bayt** (Git metadata hariç). Gerekli dosyaların varlığı ve dışlanacak klasörlerin dosya içermemesi başarılı.

## Kalan güvenlik denetimi bulguları

Kök `npm audit` sonucu **23 high, 0 critical**. Bunlar 23 bağımsız kök açık anlamına gelmiyor: mevcut raporda iki doğrudan duyuru ve bunlardan etkilenen üst bağımlılıklar bulunuyor:

- [braces iç içe desenlerde stack exhaustion](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm)
- [node-forge RSA DigestAlgorithm doğrulaması](https://github.com/advisories/GHSA-86w9-cpqp-85rv)

Projede zaten bulunan hash kontrollü postinstall yamaları korundu. Temiz kurulumda uygulanmaları ve beş güvenlik regresyon testi doğrulandı: normal brace işlemleri, aşırı derin desen/AST reddi, geçerli RSA imzaları, fazladan iç içe DigestAlgorithm reddi ve standart imza algoritmalarının çalışması. Yerel yamalar paket sürümünü değiştirmediğinden npm audit uyarıları devam eder. Bu doğrulama bütün olası saldırıların kapandığı veya dağıtılan eski sürümlerin düzeltildiği anlamına gelmez. Audit'in önerdiği eski Expo/React Native sürümlerine zorunlu geri dönüş uygulanmadı.

## Test sonuçları

- Bağımsız geçici klasörde kök `npm ci`: **802 paket**, başarılı; postinstall yama doğrulaması başarılı. Ardından güvenlik testleri **5/5** geçti.
- Bağımsız geçici klasörde admin `npm ci`: **110 paket**, başarılı ve audit 0.
- `npm run check`: **852 Vitest testi / 177 dosya**, **20 Node testi**, tip kontrolü, test keşfi, paketleme, Expo bağımlılık kontrolü, Expo Doctor 21/21, admin derlemesi/paket bütçesi, ölçek ve yedekleme korumaları geçti. Çıkış kodu 0.
- Paketleme negatif testleri: ham videonun yanlışlıkla tekrar dahil edilmesi, mobil admin ekranının dışlanması ve güvenlik yama dosyasının dışlanması yakalandı.
- `expo export --platform all`: iOS ve Android Hermes çıktıları başarılı. iOS bytecode **9.514.369 bayt**, Android **9.718.686 bayt**. Çıktı `/tmp/sari-step8-mobile-export`; bu yerel paketleme testidir, native Xcode/Gradle derlemesi veya cihaz çalıştırma testi değildir. Yerel ortam değişkenleriyle üretildi, dağıtım için hazırlanmadı.
- `git diff --check` geçti.

Mağaza sürümü, build numarası ve üretim backend'i değiştirilmedi. Sonraki adım cihaz üzerinde uçtan uca akış doğrulamasıdır.
