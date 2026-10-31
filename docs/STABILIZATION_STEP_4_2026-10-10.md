# Stabilizasyon — Adım 4

Tarih: 10 Ekim 2026. Kapsam: sayfalı düello eşleştirmesi. Canlıya yayımlanmadı.

## Değişiklik

Eşleştirme artık ilk 30 adayda durup erken katılım ödülü vermiyor. Her çağrı bir oyuncunun en fazla 30 adaylık tek sayfasını değerlendirir. Uygun rakip bulunamazsa tarama konumu katılım kaydında saklanır ve zamanlanmış devam çağrısı oluşturulur. Periyodik kurtarma da aynı kayıt üzerinden devam eder.

Adaylar durum değişikliklerinden etkilenmeyen gün/oluşturulma zamanı indeksinden okunur. Eşleşmiş adaylar atlanır. Geçerli oyuncuya eşleşemedi sonucu ancak son sayfa da taranınca verilir. Geçersiz hesap veya artık oyuncunun olmayan araç için tarama erken sonlandırılabilir; mevcut hesap/ödül kuralları uygulanır.

Aynı marka, engelleme, güncel araç sahipliği, hesap durumu ve son yedi gündeki eşleşme kontrolü korunur. Puanlama ilk uygun rakip bulunan sayfanın adayları arasında uygulanır; bütün havuzda küresel en iyi eşleşme garantisi verilmez. Eşleşme/bye tamamlanınca tarama konumu temizlenir.

Convex'in çağrı başına tek paginate sınırı nedeniyle eskiden tek çağrıda yapılan çoklu oyuncu işlemi devam çağrılarına bölündü.

## Doğrulama

- 31. ve 61. adaydaki uygun rakibe erişim ve ara sayfalarda waiting durumunun korunması.
- Havuzun tamamının bitirilmesi, tekrar çağrıda çift maç oluşmaması.
- 61 aynı marka katılımcıda son sayfadan önce bye verilmemesi.
- İlk sayfadan sonra rakibin engellenmesi, aracın satılması, hesabının yasaklanması veya yakın tarihli eşleşmenin bulunması durumunda eşleşmenin reddi.
- Önceki düello ve hesap yaşam döngüsü kontrollerinin korunması.

Hedefli test: 29/29 geçti.
Son tam Vitest: 826 geçti, 1 başarısız (827 test / 171 dosya). Kalan tek hata adım 5'teki 21. eşleşmenin oy akışında görünmemesi. Test atlanmadı; genel kalite komutu başarısız sonuç vermeye devam eder.

## Yayın ve ölçek sınırları

`dailyDuelEntries.matchingCursor` isteğe bağlı alanı ve `by_day_createdAt` indeksi eklendi. Yayın öncesinde indeks kurulumu planlanmalı; büyük üretim tablosunda aşamalı indeks kurulumu değerlendirilmeli. Yereldeki şema değişikliği canlıya uygulanmadı.

Sayfa başına iş sınırlandı; toplam maliyetin sabit olduğu iddia edilmiyor. Hiçbir adayın eşleşemediği büyük havuzlarda her oyuncu tüm havuzu tarayabileceğinden toplam tarama karesel büyüyebilir. 7. adımda gerçek hacim ölçümü ve gerekirse marka/kategori bazlı aday grupları değerlendirilmelidir. Bu testler üretim kapasitesi kanıtı değildir.

## Dosyalar

- convex/dailyDuels.ts
- convex/schema.ts
- convex/dailyDuelMatching.test.ts
- convex/dailyDuels.test.ts (devam çağrısı davranışına uyum)
- convex/dailyDuels.regression.test.ts (açık hata açıklaması)
