# Alım talepleri düzeltmesi

- `maxMileage: 0` artık sıfır kilometre şartı olarak uygulanır ve kartta gösterilir. Araç seçim sorgusu ve teklif oluşturma aynı eşleştirme kuralını kullanır.
- Kendi talebinde teklif düğmesi yerine açıklama gösterilir. Doğrudan satış sayfası da kendi galerisini ve henüz yüklenmemiş/aktif olmayan talebi gönderime kapatır. Kendi talebine ait araç seçim sorgusu boş döner.
- Yeni taleplerin yedi günlük son tarihinde `expireOne` çalışacak şekilde zamanlama eklendi. Eski talepler için mevcut toplu kapanış görevi korunur.
- İstemci, talep listesini ve aktif talebi yerel dakika yenilemesiyle süzer; sorgu argümanına saat eklenmez. Süresi dolmuş talep en geç sonraki yerel dakika yenilemesinde gizlenir. Sunucu teklif kontrolü kesin son tarihi zaten denetliyordu; araç seçim sorgusu da şimdi denetler.
- Mevcut satış/para aktarımı mantığı değiştirilmedi.

## Doğrulama

- `npm run check`: 179 dosyada 868 uygulama testi, 20 Node testi; TypeScript, Expo 21/21, yönetim paneli derlemesi, ölçek ve diğer kalite kontrolleri başarılı.
- Son eklenen kendi talebine teklif testi dahil odaklı son çalışma: 2 dosyada 20/20 başarılı.
- Senaryolar: sıfır kilometrede kullanılmış aracı reddetme ve sıfır kilometre aracı kabul etme, cron çalışmadan süresi dolan talebi reddetme, yedi günlük zamanlanmış kapanış, kendi talebine araç/teklif engeli ve mevcut galeri satış testleri.
- `git diff --check` başarılı. Gerçek cihazda görsel test yapılmadı.

Değişiklikler yerel; canlıya dağıtılmadı. Zamanlanmış kapanış yeni sunucu sürümü yayınlandıktan sonra oluşturulan taleplerde devreye girer.
