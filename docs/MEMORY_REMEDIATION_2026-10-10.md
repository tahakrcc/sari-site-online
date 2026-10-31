# Mobil bellek birikmesi düzeltmeleri — 10 Ekim 2026

Sonraki ek tarama ve güncel test sonucu: [Mobil bellek ve performans raporu](./MOBILE_MEMORY_PERFORMANCE_2026-10-10.md). Aşağıdaki 981 test sonucu bu belgenin tamamlandığı önceki aşamaya aittir.

## Uygulanan sıra

1. Fotoğraf hazırlama, doğrulama ve hata kayıtlarına 32 kayıt sınırı eklendi. Aktif yüklemeler temizliğin dışında kalır; bitince sınır yeniden uygulanır. Kaldırılan taslak fotoğrafları işlem tamamlanınca bırakılır. Vitrin fotoğrafı araca başarıyla bağlanınca önbellek temizlenir. Aynı fotoğraf için arka plan/yayın yüklemesi paylaşılmaya devam eder.
2. Başarısız yükleme biletleri en fazla 32 kayıt tutulur. 14 dakikalık yeniden kullanım süresi dolan kayıtlar sonraki işlemde topluca temizlenir. Aktif transferler korunur. Kayıp yanıt, doğrulama tekrarı ve sunucuda devam eden işlem davranışları korunmuştur.
3. Satış kutlamasının yerel görüldü kimlikleri 128 kayıtla sınırlandı. Güncel sunucu bekleyenler listesinde bulunmayan kimlikler kaldırılır; eski abonelik yanıtında kalan kimlikler tekrar gösterilmez. Bu yalnız istemci belleğidir; sunucu işlem geçmişi silinmez.
4. Stüdyo modelinin Base64 önbelleğine aktif okuyucu sayacı eklendi. Son stüdyo kapandığında büyük metnin modül referansı bırakılır. Bir başka stüdyo aktifse kayıt korunur. Eski indirme tamamlanınca bırakılmış kayıt yeniden tutulmaz.
5. Ses kaynakları açık bir sahiplik düzenine alındı. Ses kapatma, uygulamanın aktif durumdan çıkması ve sağlayıcının kapanması oynatıcıları remove() ile bırakır ve çark ön yüklemesini temizler. Yeniden etkinleşince kaynaklar yeniden hazırlanır. Geç preload/seek tamamlanmaları kapatılmış kaynakları yeniden oluşturamaz veya oynatamaz. Hazırlama ve temizleme sırası korunur; ses hatası oyun akışına taşınmaz.

## Otomatik doğrulama

- Fotoğraf hattı: 1.000 başarılı ve 1.000 başarısız farklı fotoğraf, son fotoğrafı yeniden deneme, temizleme, kaldırılmış fotoğrafın geç tamamlanması.
- Yükleme bileti: 1.000 başarısız işlem ve süre dolması; önceki kayıp yanıt/kurtarma testleri.
- Satış kimliği: 1.000 kayıt, boyut sınırı, yinelenen kimlik, eski sunucu yanıtı ve sunucu uzlaştırması.
- Stüdyo: iki eşzamanlı okuyucu, tekrarlı release, son okuyucu kapanışı ve geç indirme sonucu.
- Ses: 1.000 tekrar, oynatıcı sayısı, bırakma/yeniden oluşturma, geç preload ve seek, hatadan sonra hazırlama.
- Android ve iOS yaşam döngüsü: her platformda 1.000 kurma/kapatma turu; AppState ve ayar aboneliklerinin sayısı kapanışta sıfır; ses ayarı ve arka plan geçişi doğrulanır.

Testler yerel kaynakların otomatik yaşam döngüsü ve kayıt sınırı kontrolleridir. Telefonun toplam RAM/GPU kullanımını veya tüm uygulamada sıfır sızıntı olduğunu kanıtlamaz. Diskteki kullanıcı fotoğrafları silinmedi, üretim işlemi ve dağıtım yapılmadı.

Ses API dayanağı: https://docs.expo.dev/versions/v57.0.0/sdk/audio/ (`createAudioPlayer`, `remove`, `clearPreloadedSource`).

## Kalan risklerin ikinci taraması

6. Yerel model önbelleğinin kullanım zamanları 128 kayıtla sınırlandı. İşletim sisteminin sildiği dosyalara ait kullanım kayıtları sonraki önbellek temizliğinde kaldırılır. Aktif okuyucu/indirme korumaları korunur; bu sınır dosya sayısına uygulanmaz.
7. Bildirim dokunuşlarını tekilleştiren sınırsız Set yerine 128 kayıtla sınırlı geçmiş kullanıldı. Dinleyici kapanışı mevcut temizleme davranışını korur.
8. Aktif ekspertiz listesinden çıkarılmış araçların yeniden deneme kayıtları temizlenir. Devam eden ekspertizlerin yeniden deneme zamanı korunur.
9. İki WebView galeri sahnesinde ortam ışığı üretiminde kullanılan geçici PMREM ve RoomEnvironment kaynakları işlem bitince bırakılır; üretim hatası da temizliği çalıştırır. Sahnenin kullandığı sonuç dokusu korunur.
10. Native VehicleCanvas yalnızca yer tutucu gösterdiği halde model kaynağı istiyordu. Android/iOS için bu istek devre dışı bırakıldı; web model isteği korunur.

Ek testler:

- İşletim sisteminin önbelleği temizlediği 1.000 farklı model döngüsünde eski kullanım kayıtları birikmez. Test düzeltmeden önce 1 yerine 1.000 kayıt görerek başarısız oldu.
- 1.000 ekspertiz yeniden deneme kaydından yalnızca aktif olan kalır; aktif liste boşalınca kayıtlar da boşalır.
- Ortam dokusu üretiminin 1.000 başarılı ve 1.000 hatalı çalışmasında geçici kaynaklar bırakılır, sonuç dokusu erken bırakılmaz. Gerçek GPU yerine kaynak sahipliği taklitleri kullanılır.
- VehicleCanvas her platformda 1.000 kez çağrılır: Android/iOS model istemez, web doğru modeli ister. İki mobil test düzeltmeden önce başarısız, düzeltmeden sonra başarılıdır. Model hook'u taklit edilmiştir; gerçek indirme/cihaz testi değildir.
- Bildirim geçmişinde kullanılan ortak sınırlı geçmiş yardımcısının mevcut testleri yeniden çalıştırıldı.

Bu tarama kaynak kodu ve otomatik testlere dayanır. Gerçek cihaz heap/GPU profili alınmadı; tüm sızıntıların bittiği iddia edilmez.

## Son sonuç

- Tam Vitest: 187 test dosyası / 981 test geçti.
- TypeScript: geçti.
- `git diff --check`: geçti.
- Son tam test kaydı: `/tmp/memory-remaining-tests.log` (önceki aşama: `/tmp/memory-remediation-final-tests.log`).
- Değişiklikler yerel; commit/push/yayın yapılmadı.
