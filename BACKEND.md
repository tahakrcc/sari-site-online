# Backend & Çok Oyunculu (Convex)

Sarı Site Online artık **Convex** üzerinde çalışan gerçek zamanlı, çok oyunculu
bir arka uca sahiptir. Tüm otoriter durum (oyuncu bakiyesi, araç sahipliği,
ilanlar, teklifler, işlemler) sunucuda tutulur; `useQuery` reaktif olduğundan bir
oyuncunun yaptığı işlem diğer oyuncularda anında görünür.

## Mimari

```
convex/
  schema.ts          Oyuncu, araç, ilan, teklif, işlem, mesaj, galeri,
                     moderasyon ve Convex Auth tabloları
  auth.ts            E-posta/şifre kimlik doğrulama (Convex Auth - Password)
  auth.config.ts     JWT sağlayıcı yapılandırması
  http.ts            Auth HTTP route'ları
  players.ts         profil, tercih, takip/engelleme, galeri ve hesap silme
  vehicles.ts        list, get, mine
  listings.ts        listActive, get, mine, create, updatePrice, remove
  offers.ts          mine, forListing, submit, respond (accept/reject/counter)
  purchases.ts       purchaseListing (doğrudan satın alma)
  transactions.ts    mine (işlem defteri)
  messaging.ts       güvenli hazır mesaj konuşmaları
  auctions.ts        zamanlanmış ve canlı açık artırmalar
  gallery*.ts        galeri, anlaşma, kontrol merkezi ve konsinye akışları
  reports.ts         ilan, profil ve galeri moderasyon kuyruğu
  notifications.ts   bildirim listesi ve okundu durumu
  seed.ts            importMarket (admin: statik katalogu sunucuya yükler)
  lib/               leveling, xp, players (auth helper), mappers, trade
```

**Çok oyunculunun özü** `lib/trade.ts › settleSale`: bir satış atomik olarak
alıcının bakiyesinden düşer, satıcının bakiyesine ekler, aracı devreder, ilanı
kapatır, işlem defterine yazar, iki tarafa da XP verir ve satıcıya bildirim
oluşturur. Alıcı ve satıcı gerçek oyuncu kayıtlarıdır (satıcı "sistem" ise para
kaynağa gider). Alım-satım kuralları yalnızca sunucu mutation'larında uygulanır.

## İlk Kurulum (tek seferlik)

> Bu adımlar tarayıcıda Convex girişi gerektirir, bu yüzden senin çalıştırman gerekir.

1. **Convex projesini oluştur ve tipleri üret** (bunu ayrı bir terminalde açık bırak):
   ```bash
   npx convex dev
   ```
   Bu komut: Convex hesabına giriş yaptırır, projeyi oluşturur, `convex/_generated`
   tiplerini üretir ve `.env.local` içine `EXPO_PUBLIC_CONVEX_URL` yazar.
   > `_generated` üretilene kadar uygulama derlenmez — bu normaldir.

2. **Auth ortam değişkenlerini yapılandır** (JWT anahtarları + SITE_URL):
   ```bash
   npx @convex-dev/auth
   ```

3. **Uygulamayı başlat** (yeni bir terminalde):
   ```bash
   npm start
   ```

4. **Hesap oluştur**: Uygulamada "Kayıt ol" ile e-posta/şifre gir. Admin yetkisi
   otomatik verilmez; Convex ortamındaki virgülle ayrılmış `ADMIN_EMAILS`
   değerinde bulunan e-posta adresleri yeni profil oluştururken admin olur.

5. **Piyasayı doldur**: Profil → "Piyasa verisi yükle (admin)" → başlangıç
   kataloğu (araçlar + ilanlar) Convex'e yüklenir. İşlem idempotenttir.

## Çok oyunculuyu test etme

İkinci bir hesap aç (başka bir simülatör/cihaz veya web + mobil). Aynı piyasayı
paylaşırlar: A oyuncusu bir araç satın alınca liste B oyuncusunda anında güncellenir;
A bir ilan verince B teklif verebilir; teklif kabul edilince para ve araç el değiştirir.

## Güncel sunucu kapsamı

Kimlik doğrulama, oyuncu profili/bakiyesi, araç sahipliği, ilanlar, teklifler,
doğrudan satın alma, işlem defteri, bildirimler, XP/seviye, ekspertiz, açık
artırma, hazır mesajlaşma, değerlendirme, galeri ve konsinye işlemleri, alım
talepleri, haftalık galeri yarışması, favori/fiyat alarmı, görevler, günlük ödül,
engelleme ve moderasyon Convex üzerinde çalışır. Statik dosyalar yalnızca katalog,
sunum metası ve seed girdisi olarak kullanılır; otoriter kullanıcı verisi değildir.

Hesap silme aktif ilan ve etkileşim kayıtlarını temizler, sahip olunan araçları
sistem pazarına devreder ve ekonomik bütünlük için tutulan geçmiş işlem/açık
artırma sonuçlarındaki görünen kullanıcı adlarını anonimleştirir.
