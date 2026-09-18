# Sarı Araba

Expo ve React Native ile geliştirilen, Convex tabanlı gerçek zamanlı araç al-sat ve galeri oyunu.

## Çalıştırma

```bash
npm install
npm run dev
```

Ardından Expo terminalinden iOS, Android veya web hedefi seçilebilir.

## Kalite kontrolleri

```bash
npm run typecheck
npm run test:once
npm run doctor
npm run check
```

`npm run check`, TypeScript ve Expo kontrollerine ek olarak kritik ekonomi, seviye, araç uygunluğu, avatar ilerlemesi, yerelleştirme ve sistem ilan görselleri testlerini de çalıştırır.

Oyuncu bakiyesi, araç sahipliği, ilanlar, teklifler ve işlemler Convex üzerinde sunucu otoritesiyle tutulur. Statik kataloglar yalnızca admin seed işlemi ve sunum yardımcıları için kullanılır.

Aktif pazar yalnızca vasıta alım-satımına odaklanır. Kiralama, emlak, ikinci el eşya ve eski sınıflandırılmış ilan akışları uygulamadan kaldırılmıştır.

Başlıca özellikler: sabit fiyatlı ilanlar, teklifler, güvenli hazır mesajlar, ekspertiz, favori/fiyat alarmı, galeri yönetimi, alım talepleri, haftalık galeri oylaması, değerlendirme, başarımlar, görevler, günlük ödül ve ilk ziyaret rehberidir. Profil/galeri içerikleri ile ilanlar moderasyon kuyruğuna şikâyet edilebilir; engellenen oyuncuların içerik ve etkileşimleri iki yönlü gizlenir.

Yeni profiller her zaman `player` rolüyle oluşur. İlk `owner`, kullanıcı adından bağımsız immutable oyuncu kimliğiyle internal olarak provision edilir. Owner yönetim panelinden admin atayabilir. Yönetici paneli, mobil uygulamada üretilen tek kullanımlık 8 haneli kodla açılır ve doğrulanan web oturumu 30 dakika sürer.

## Mağaza derlemeleri

Yerel native yapılandırma ve üretim bundle kontrolü:

```bash
npx expo prebuild --clean
npx expo export --platform all
```

EAS profilleri `eas.json` içinde tanımlıdır. Depo ilk kez bir EAS projesine bağlandıktan sonra mağaza derlemeleri şu komutla alınabilir:

```bash
npx eas-cli init
npx eas-cli build --profile production --platform all
```

`eas init` hesap üzerinde proje oluşturduğu veya mevcut projeye bağlandığı için yalnızca yetkili hesapla bir kez çalıştırılmalıdır. Mağaza gönderiminden önce sürüm numarası, mağaza metinleri, ekran görüntüleri, gizlilik beyanları ve imzalama bilgileri ayrıca doğrulanmalıdır.
