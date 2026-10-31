# Stabilizasyon — Adım 5

Tarih: 10 Ekim 2026. Kapsam: günlük düello oy akışının sayfalanması. Değişiklikler yereldir; canlıya yayımlanmadı.

## Değişiklik

Yeni `feedPaged` sorgusu eşleşmeleri gün/oluşturulma zamanı indeksinden sayfalar. Oy verilen, oyuncunun kendisine ait veya engellediği eşleşmeler görünümün kurallarına göre elenir. Filtreleme sonucu boş kalan sayfalarda devam bilgisi korunur; ekrandaki “Sonraki eşleşmeleri getir” düğmesi sonraki sayfaya erişimi sağlar. Bütün sayfaları kendiliğinden tarayan bir döngü eklenmedi.

“Oy ver” ve “Oy verdiklerim” görünümleri ayrıldı. Oy verilen eşleşmeler sonuçlandıktan sonra da o günün listesinde kalır. Saat 22.05'te ertesi günün araç seçimi açılması, bugünkü oy geçmişini değiştirmez; liste İstanbul takvim gününü kullanır.

Canlı liste güncellemelerinde seçili eşleşme kimliği korunur. Seçili eşleşme listeden çıkarsa aynı sıradaki komşuya, son öğe kaldırılırsa önceki öğeye geçilir. Yüklenen eşleşmeler için sayısal konum gösterilir.

Oyuncu ve güne bağlı sabit artan/azalan sıralama, bütün oyuncuların sürekli aynı uçtan başlamasını azaltır. Bu yöntem her eşleşmenin eşit sayıda gösterilmesini garanti etmez.

Yeni istemci dashboard sorgusuna `includeFeed: false` göndererek eski akış okumasını kapatır. Eski istemcilerle uyumluluk korunur; eski sorguda ilk 60 eşleşme içindeki oy verilmemiş olanlar ilk 20 sonuçta önceliklendirilir. Eski istemcinin 60 sınırı devam eder; tam sayfalama yeni istemci gerektirir.

## Doğrulama

- 21 ve 65 eşleşmenin sayfalar boyunca tekrarsız erişilebilir olması.
- İlk 61 eşleşmeye oy verilmiş 65 eşleşmeli havuzda boş ara sayfalardan kalan dört eşleşmeye ulaşılması.
- Oy geçmişinin tamamının ve sonuçlanmış eşleşmelerin gösterilmesi; 22.05 sınırında günün korunması.
- Kendi eşleşmesi, engellenen oyuncu ve süresi dolmuş oylamanın oy verme listesinden çıkarılması; oturumsuz erişimin reddi.
- Oy sonrası eşleşmenin oy geçmişine taşınması, gösterilen tarafın korunması, tekrar oyda ikinci ödül verilmemesi.
- Seçili eşleşmenin ekleme/silme sırasında korunması ve boş liste davranışı.

Son `npm run check` başarıyla tamamlandı (çıkış kodu 0):

- Vitest: 173 dosyada 835 test geçti.
- Node kontrol testleri: 16 geçti, 0 başarısız.
- Tip kontrolü, test keşfi, Expo bağımlılık kontrolü, Expo Doctor (21/21), yönetim paneli derlemesi, ölçek ve yedekleme korumaları geçti.
- Son koruma açıklaması değişikliğinden sonra ölçek kontrolü ve `git diff --check` tekrar geçti.

3. adım öncesinde yakalanan üç düello regresyonu artık geçiyor. Yönetim paneli derlemesindeki büyük paket uyarısı devam ediyor; derleme hatası değil, performans adımında değerlendirilecek.

## Yayın ve doğrulama sınırları

`dailyDuelMatches.by_day_createdAt` indeksi eklendi. Yeni istemci yayınından önce backend ve indeks hazır olmalı; büyük üretim tablosunda indeks kurulum yöntemi yayın aşamasında değerlendirilmelidir.

Doğrulama otomatik yerel testlere dayanır. Simülatörde veya fiziksel cihazda görsel kontrol yapılmadı; üretim yükü ve canlı davranış doğrulanmadı. Sayfalama çağrı başına işi sınırlar, toplam okuma maliyetini ortadan kaldırmaz.
