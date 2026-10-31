# Stabilizasyon — Adım 6

Tarih: 10 Ekim 2026. Kapsam: oturum temizliği ve hata raporlama dayanıklılığı. Değişiklikler yereldir; yayın yapılmadı.

## Düzeltilen davranışlar

Çıkış temizliği artık oyuncu profilinin yanında ilan ekranının arama/filtre/konum verisini, ekspertiz zamanlayıcılarını ve eğitim formunun araç/fotoğraf bilgisini sıfırlar. Oyuncu kimliği değiştiğinde de bu geçici kayıtlar temizlenir. Aynı hesabın profil güncellemeleri kayıtları korur. Cihazın ses, yazı boyutu gibi genel tercihleri bu temizliğe dahil değildir.

Oturum kapısı, Convex Auth'un sağladığı belirtecin varlığını dikkate alır. Belirteç silinmişse eski hesabı çevrimdışı koruma yoluyla açık tutmaz. Belirteci hâlâ bulunan doğrulanmış oturumda geçici bağlantı kesintisi ve kimlik yenilemesi sırasında mevcut ekran korunur. Yeni bir token deposu veya arka planda çıkış zamanlayıcısı eklenmedi.

Eski ekspertiz isteğinin geç gelen başarı/hata yanıtı, watcher kapanmışsa veya zamanlayıcı değiştirilmiş/silinmişse işlenmez. Böylece yeni oturumdaki zamanlayıcı silinmez ve eski rapora yönlendirme yapılmaz.

Hata raporlama artık:

- Raporlayıcının eşzamanlı hata fırlatmasını ve reddedilen Promise sonucunu yakalar; hata kurtarma ekranının kendisini bozamaz.
- Oturum, oyuncu profili ve bağlı soket olmadan gönderim başlatmaz. Çevrimdışı olayları başka hesapta göndermek üzere biriktirmez.
- Aynı olay için beş dakika içinde tek deneme yapar; toplamda beş dakikada en fazla beş deneme ve aynı anda bir istek sınırı uygular. Başarısız denemeler de sınıra dahildir.
- Mesaj, bağlam, hata adı ve yığını göndermeden önce boyutlandırır ve bilinen hassas veri biçimlerini maskeler. Sunucu aynı ortak yardımcıyla yeniden maskeler; password/token/secret gibi anahtar-değer biçimleri de kapsama alındı.
- Rapor gönderimi başarısızlığını kullanıcıya işlem hatası uyarısı olarak göstermez. Diğer işlem hataları normal uyarı yolunu kullanmaya devam eder.
- Native global hata işleyicisindeki fatal bilgisini korur. Beklenen Convex iş hatalarını elerken argüman doğrulama hatalarını artık topluca gizlemez.
- Global işleyicileri kaldırırken sonradan kurulmuş başka bir işleyicinin üzerine yazmaz.

## Test kanıtı

Önce iki regresyon üretildi: çıkış sonrası eski ekspertiz kaydının kalması ve operasyon raporu gönderim hatasının kullanıcı uyarısı üretmesi. İkisi de düzeltmeden önce başarısız, düzeltmeden sonra başarılı oldu.

Davranış testleri; çıkış/hesap değişimi, aynı hesapta profil yenileme, eski isteğin geç tamamlanması, belirteç silinmesi, çevrimdışı durum, tekrar ve hız sınırı, bekleyen istek, eşzamanlı/asenkron raporlayıcı hatası, hassas alan maskeleme, boyut sınırları ve fatal bilgisini kapsar. Mevcut backend raporlama yetki, hız sınırı ve kayıt testleri de çalıştırıldı.

`npm run check` başarıyla tamamlandı: tip kontrolü, test keşfi, 845 Vitest testi, 16 Node testi, Expo bağımlılık kontrolü, Expo Doctor 21/21, yönetim paneli derlemesi, ölçek ve yedekleme korumaları geçti. Son ekspertiz koruması ve ilave testlerden sonra tip kontrolü ve tüm Vitest paketi yeniden çalıştırıldı: **176 dosyada 847 test geçti**, çıkış kodu 0. `git diff --check` de geçti.

## Sınırlar

Kontroller yerel ve otomatik. Fiziksel cihaz/simülatör görsel doğrulaması ve üretimde olayın yönetim paneline ulaşması bu adımda sınanmadı. Native yakalanmamış Promise olaylarının cihaz motoruna bağlı teslimi ayrıca cihaz testi gerektirir. Raporlama best-effort çalışır: çevrimdışı, oturumsuz, bekleyen istek veya hız sınırı sırasında olaylar düşer; olay sayıları tüm hataların kesin sayımı değildir. Maskeleme bilinen biçimleri kapsar, serbest metindeki her kişisel bilgiyi tanıma garantisi vermez.

Yeni servis, ortam değişkeni, şema veya paket eklenmedi. Ortak maskeleme yardımcısındaki backend değişikliği canlıya henüz uygulanmadı. Yönetim panelinin mevcut büyük paket uyarısı sürüyor; performans adımında ele alınacak.

Expo sürüm talimatı için [SDK 57 belgeleri](https://docs.expo.dev/versions/v57.0.0/) incelendi.
