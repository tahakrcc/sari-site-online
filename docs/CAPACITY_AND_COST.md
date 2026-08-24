# Mobil uygulama kapasite ve maliyet planı

Bu belge 21 Ağustos 2026 fiyatlarıyla hazırlanmış bir tahmindir. Gerçek fatura; günlük aktif kullanıcı, ekran başına reaktif sorgu sayısı, fotoğraf görüntüleme miktarı ve seçilen Convex bölgesine göre değişir.

## Uygulanan ölçek önlemleri

- Günlük araç simülasyonu, haftalık galeri gideri, alım talebi kapatma, takipçi duyurusu ve admin yayını 100 kayıtlık devam eden işlere ayrıldı.
- Takipler `playerFollows` ve destek mesajları `supportMessages` tablolarına ayrıldı. Büyük diziler artık ana oyuncu veya thread belgesini sınırsız büyütmüyor.
- Aktif ilan sorguları satıcı+durum indeksini kullanıyor; liste sayfalı, ana akış 100 kayıtla sınırlı ve sayaç 5.000 üzerinde sınırsız belge okumuyor.
- İlan fotoğrafları mobilde 1600 px/%78 JPEG olarak hazırlanıyor; sunucu 5 MB üzerini reddediyor.
- Hesap silme kullanıcı isteğini hızlıca kuyruğa alıyor, hesabı kilitliyor ve medya dahil temizlik işini atomik arka plan işi olarak tamamlıyor.
- `npm run check:scale`, kritik cron ve sayaçlara sınırsız tarama geri gelirse CI'ı durdurur.

## Sunucu seçimi

| Aylık aktif kullanıcı | Öneri | Teknik sınır / not |
|---:|---|---|
| 0–1.000 | Convex Starter veya kontrollü beta için Free | S16: 1.000 eşzamanlı oturum, 16 eşzamanlı query ve 16 mutation. Free limit aşımında HTTP hatası verebildiği için ücret alan production uygulamada Starter daha güvenli. |
| 1.000–10.000 | Convex Professional | S256: 10.000 eşzamanlı oturum, 256 query ve 256 mutation; günlük backup ve exception reporting var. |
| 10.000–50.000 | Professional + kullanım alarmı | Trafik ortalaması S256 içinde kalabilir; kampanya anındaki eşzamanlılık ve medya egress'i yük testiyle ölçülmeli. |
| 50.000+ | Professional ölçümü sonrası Business görüşmesi | 100.000 eşzamanlı oturum veya kampanya kaynaklı yoğun trafik için dedicated sınıf değerlendirilmeli. |

## Aylık örnek maliyet

Hesap varsayımı: MAU'nun %20'si günlük aktif, DAU başına günde 100 Convex fonksiyon çağrısı ve sıkıştırılmış toplam 8 MB fotoğraf indirme. App Store/Google Play komisyonu, reklam geliri, e-posta ve vergi dahil değildir.

| MAU | Çağrı/ay | Medya çıkışı/ay | Yaklaşık Convex | EAS |
|---:|---:|---:|---:|---:|
| 1.000 | 0,6 milyon | 48 GB | Starter kullanımına göre yaklaşık 7–10 USD | Free veya hızlı build kuyruğu için 19 USD Starter |
| 10.000 | 6 milyon | 480 GB | Professional taban + egress ile yaklaşık 75–90 USD | Observe ilk 10.000 MAU ücretsiz; EAS Starter 19 USD veya Production 199 USD |
| 50.000 | 30 milyon | 2,4 TB | Professional kullanımına göre yaklaşık 330–380 USD | Observe için satış ekibi; build/update ihtiyacına göre 199 USD+ |

Fotoğraf tüketimi DAU başına 8 MB yerine 40 MB olursa en büyük kalem yaklaşık beş kat artar. Bu yüzden ilk production ayında `function calls`, `database I/O`, `file storage` ve `data egress` için %50/%80 bütçe alarmları kurulmalıdır.

## Yayın öncesi yük testi eşikleri

- 100, 500 ve 1.000 eşzamanlı oturum senaryosunda ana ilan sayfası p95 sorgu süresi ölçülmeli.
- 100 aynı anda teklif verme senaryosunda yalnızca geçerli en yüksek teklif kazanmalı; bloke bakiyeler toplamı tutarlı kalmalı.
- 10.000 takipçili galeri duyurusu batch zincirinin tamamlanması ve yinelenen bildirim üretmemesi doğrulanmalı.
- 10.000 ilan ve 100.000 teklif verisiyle cronların tek mutation limitini aşmadığı doğrulanmalı.
- Hedefler: crash-free session ≥ %99,5; soğuk açılış TTI p75 < 3 sn; ana liste p95 < 1 sn; hata oranı < %1.

Gerçek EAS proje kimliği eklendikten sonra `expo-observe` kurulup `ObserveRoot`, Expo Router entegrasyonu ve hassas route parametre filtreleri etkinleştirilecektir. Observe üretim performansı içindir; native crash raporlama için ayrıca Sentry/Crashlytics hesabı gerekir.
