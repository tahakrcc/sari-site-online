# Fotoğraf yükleme — ilk düzeltme grubu

## Yapılanlar

- `generateUploadUrl` içindeki günlük 40 yükleme sınırı kaldırıldı. Bu sınır başarılı fotoğrafları değil, açılan yükleme isteklerini sayıyordu. İlan ve vitrin bu ortak uç noktayı kullanıyor.
- Aynı anda açık 12 yükleme sınırı, 15 dakikalık yükleme izni, sahiplik ve dosya doğrulaması korundu. Günlük toplam fotoğraf sayısı artık bu kontrolü tüketmiyor.
- İlan oluşturma ekranında başarısız yüklemenin izin bilgisi aynı ekran/araç oturumu boyunca tutuluyor. Yeniden denemede yalnızca sahibinin erişebildiği `uploadState` sorgusu kontrol ediliyor. Dosya ulaşmışsa yeniden gönderilmiyor; doğrulama tamamlanmışsa mevcut dosya kullanılıyor. İşlem sürüyorsa yeni yükleme açılmıyor.
- Doğrulanmış fotoğrafların istemci tekrar kullanım süresi 10 dakikadan 23 saate çıkarıldı. Sunucunun kullanılmamış dosyaları 24 saatte temizlemesine karşı bir saat pay bırakıldı.

## Doğrulama

- `npm run check`: 178 dosyada 857 Vitest testi ve 20 Node testi geçti. TypeScript, Expo 21/21 kontrol, yönetim paneli derlemesi/boyut bütçesi, ölçek, paketleme ve yedekleme kontrolleri başarılı.
- Sonrasında eklenen üç hata senaryosu dahil fotoğraf odaklı son çalıştırma: 3 dosyada 31/31 test geçti.
- Senaryolar: kayıp yükleme yanıtı, kayıp doğrulama yanıtı, doğrulama bağlantı hatası, durum sorgusu hatası, işlem sürerken tekrar deneme, silinmiş/süresi dolmuş izin, başka hesaptan erişim, eski günlük kotayı aşma ve önbellek süresi.
- Kota testi 400 eski kullanım kaydı varken 60 ardışık izin üretimini ve tamamlanmış izinlerin yeni yüklemeyi engellemediğini kontrol eder; fiziksel kamerayla 60 fotoğraf çekildiği anlamına gelmez.
- `git diff --check` başarılı.

## Kapsam ve yayın durumu

Değişiklikler yerel; sunucuya veya mağazaya yayınlanmadı. Yeni istemci için `listings.uploadState` sunucuya istemci sürümünden önce dağıtılmalı. Gerçek cihaz/kamera ve canlı bağlantı kesintisi testi yapılmadı.

Tekrar deneme bilgisi bellekte tutulur; uygulama yeniden açılırsa korunmaz. İzin oluşturma yanıtı tamamen kaybolursa istemci henüz token almadığı için o izni geri kazanamaz. Vitrin ekranının fotoğraf kaydetme ve vitrine ekleme işlemlerini birleştirme, ekran kapanınca fotoğrafı koruma ve buton katman sorunları sonraki ayrı adımın konusudur.
