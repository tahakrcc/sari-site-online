# Stabilizasyon — Adım 2

Tarih: 10 Ekim 2026. Kapsam: test güvencesi ve ortak kalite kontrolleri.

## Yapılanlar

- Vitest kapsamına store testleri eklendi.
- İlan testlerindeki eski 20 kayıt beklentisi, mevcut 12 kayıt davranışına ve mevcut ilk-yükleme koruma testine uygun güncellendi. 12/13 kayıt sınırı eklendi. Ürün kodu değiştirilmedi.
- Git tarafından görülen takipli ve yeni test dosyaları, Vitest'in gerçekten keşfettiği dosyalar ve Node test çalıştırıcısıyla karşılaştırılıyor. Kapsam dışındaki test başarısız çıkış kodu oluşturuyor.
- Node test çalıştırıcısı scripts altındaki .test.mjs ve .test.cjs dosyalarını aynı envanterden keşfediyor. Güvenlik yamaları, yayın geçişi ve test keşif kontrolleri birlikte çalışıyor.
- Yerel npm run check ve GitHub kalite workflow'u aynı kontrol dizisini kullanıyor. Bağımsız kontroller hata sonrasında da tamamlanıyor; herhangi bir başarısızlık genel sonucu başarısız yapıyor.
- Üç düello hatası için doğru davranışı bekleyen kalıcı testler eklendi. Testler atlanmadı ve hatalı davranış başarı beklentisine dönüştürülmedi.

## Son doğrulama

- Test keşfi: 172 dosya; 169 Vitest ve 3 Node test dosyası.
- Vitest: 800 geçti, 3 başarısız; toplam 803 test. İlan testlerinin tamamı geçti.
- Node: 16/16 geçti. Kapsam dışına geçici bir test koyan negatif senaryo da geçti; geçici dosyalar temizlendi.
- TypeScript: geçti.
- Expo paket uyumluluğu: geçti.
- Expo Doctor: 21/21 geçti.
- Yönetim paneli derlemesi: geçti.
- Ölçek regresyonları ve yedekleme korumaları: geçti.
- Genel npm run check sonucu: başarısız (çıkış kodu 1); nedeni yalnızca üç bilinen düello hatası.
- GitHub üzerinde CI çalıştırılmadı; ortak komut yerelde çalıştırıldı.

## Açık regresyonlar ve sonraki adımlar

1. Adım 3: silinmiş oyuncunun sıfır bakiyesi düello sonuçlandırmasıyla 40.000 oluyor; beklenen sıfır kalması.
2. Adım 4: ilk 30 aday aynı markayken 31. aday uygun olsa da ilk oyuncuya erken bye veriliyor.
3. Adım 5: ilk 20 eşleşmeye oy verilmişken 21. eşleşme akışta görünmüyor.

Bu adım yalnızca test ve kontrol altyapısını tamamlar; üç ürün hatası henüz düzeltilmedi. Sonraki düzeltmeler ilgili testleri yeşile çevirmeli. Eşleştirme testi erken bye verilmemesini doğrular; bütün kuyruk tüketimi ve yük davranışı adım 4'te ayrıca test edilmelidir.

## Değişen dosyalar

- .github/workflows/quality.yml
- package.json
- vitest.config.mts
- store/listings.test.ts
- convex/dailyDuels.regression.test.ts
- scripts/test-inventory.mjs
- scripts/check-test-discovery.mjs
- scripts/run-node-tests.mjs
- scripts/test-discovery.test.mjs
- scripts/run-quality-checks.mjs

Mevcut kullanıcı değişiklikleri korundu. Canlı sunucuya, mağazalara veya uzak Git deposuna işlem yapılmadı.
