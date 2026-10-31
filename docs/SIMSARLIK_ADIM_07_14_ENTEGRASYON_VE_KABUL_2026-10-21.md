# Simsarlık · Adım 7–14 entegrasyon ve kabul kaydı

Tarih: 21 Ekim 2026. Bu belge yerel kaynak/test durumunu anlatır; mağaza veya canlı oyun yayını değildir.

## Onaylanan kararlar

- Tüm yerel adımlar sırayla ilerler. Canlı dağıtım ve mağaza açılışı ayrı onay gerektirir.
- Ekspertiz, gizli referans değerden değil fırsat başındaki herkese açık istenen fiyat bandından hesaplanır. Pazarlık ücreti değiştirmez.
- Doğru kontrol ve iyi pazarlık çoğunlukla küçük kâr; kontrolsüz/acele alım belirgin zarar riski taşır. Her işlemde kâr garantisi yoktur.
- Mevcut geliştirme ortamı canlı değilse test kurulumu yapılabilir. Gerçek oyuncuların bakiyeleri veya canlı kayıtlar test için değiştirilemez.

## Adım 7 · Diyalog ve pazarlık

Altı kişilik şablonu, her tur üç cevap, özellik koşulları, elle rakamsal teklif, güven/sabır/tur sınırı ve sabit karşı teklif uygulanır. Sunucu fiyat tabanını ve oyuncu sahipliğini denetler; gizli taban, dürüstlük, gerçek referans veya hasar bilgisi açık yanıta eklenmez. İstemci bekleyen isteği aynı kimlikle tekrarlar; farklı işlem aynı anda gönderilmez. Görüşme geçmişi oturum sahibine özeldir. Anlaşma ödeme değildir.

## Adım 8 · Ekspertiz

| Başlangıç fiyatı | Kayıt sorgusu | Kapsamlı ekspertiz |
|---|---:|---:|
| ≤500.000 | 1.000 | 5.000 |
| >500.000–1.000.000 | 2.000 | 10.000 |
| >1.000.000–1.500.000 | 3.000 | 15.000 |
| >1.500.000–2.000.000 | 4.000 | 20.000 |
| >2.000.000 | 5.000 | 25.000 |

Gözle kontrol ücretsiz/anlık, kayıt 5 saniye, kapsamlı inceleme 15 saniye. Ücret yalnız rapor tamamlanırken kesilir. Başlatırken ayrı onay gösterilir. Mevcut tamamlanmış rapor yeniden ücretlendirilmez. Yetersiz bakiye/iptal/süre dolması tamamlamayı engelliyorsa ücret kesilmez. Tamamlanan rapordan sonra araçtan vazgeçmek ücret iadesi değildir. Kapsam dışı alanlar “Bilinmiyor”dur; ret hasar kanıtı değildir. Yumuşak ret için bir konuşma hakkı harcayan tek ikna başvurusu vardır; kesin ret değişmez.

## Adım 9 · Yetenekler

Pazarlık, İkna, İnsan Okuma, Araç Bilgisi, Piyasa Bilgisi, Çevre ve Bağlantılar; 1–10 seviye. 54 tekil yükseltme yolu ve seviye/bakiye eşzamanlılığı test edildi. Bağlantılar arama başlangıcında, diğer beceriler görüşme başlangıcında sabitlenir. Sonradan yükseltme devam eden kaydı değiştirmez. Mobil görünüm iki sütun/üç satır; ayrı harcama onayı vardır.

## Adım 10 · Alım ve araç ömrü

Alım ayrı onaylı, atomik ve tekrar güvenlidir: tek ödeme, tek araç, kapasite, süre, sahiplik, XP ve muhasebe birlikte denetlenir. Sahte oyuncu satıcı/ilan üretilmez; işlem kaynağı Simsarlık'tır. Kalıcı en ağır hasar/pert geçmişi onarımdan sonra silinmez. Bilinmeyen parasal hasar tutarı uyumluluk alanında 0 olsa da `damageRecordKnown:false` ile ekranda “Bilinmiyor” gösterilir. Alım, ilan ekspertizi ve ekspertiz sonuçlarına kalıcı geçmiş eklendi. Satış tamamlanmadan net kâr 0 kabul edilmez; null olarak bekler. Nakit karşılığı bilinmeyen takasta net kâr bilinmiyor kalır.

Mevcut aday sözleşmesi renk/donanım/nadirlik varyantlarını taşımadığından standart varsayılanlar kullanılır; gelişmiş varyant aktarımı tamamlandı diye sunulmaz.

## Adım 11 · Özel saatler

Admin taslak kaydetme, doğrulama, çakışma önizlemesi, ayrı yayın onayı, kapatma ve sayfalı kayıtlar eklendi. Form UTC+03:00'ı açıkça belirtir ve tarayıcı saat diliminden bağımsız dönüştürür. Boş özel havuz normal havuzu kullanır. En yüksek öncelik kazanır; eşitlikte erken başlangıç ve sabit kimlik kullanılır. Kota “bulundu” geçişinde tüketilir; başarısız/iptal arama hakkı tüketmez. Süre sınırı işleri sorgu bağımlılığını günceller. Kampanya sona ermesi başlamış görüşmenin sabit içeriğini değiştirmez.

## Adım 12 · Mobil ve bildirim bağlantıları

`app/brokerage.tsx` merkez, arama, görüşme, 3D model, üç cevap, elle teklif, geçmiş, ekspertiz, yetenek ve alım ekranlarını bağlar. Sağ açılır menü ve Aktiviteler girişi eklendi. Varsayılan `EXPO_PUBLIC_BROKERAGE_ENABLED` kapalıdır; tek başına backend açılması eski istemciyi bu ekrana sokmaz. Tam ekran AI zemin, ayrı şeffaf karakter ve kompakt düğmeler kullanılır. NPC seçimi satıcı adından değil sabit güvenli `visualKey` alanından gelir; görsel kimliği eksikse başka insan tahmin edilmez.

Bildirim tekilleştirilmiş outbox üzerinden `/brokerage?sessionId=…` adresini taşır. Süresi dolmuş/iptal olmuş/başka aktif oturuma geçmiş veya kapanmış hesaplara gönderilmez. Push hatası bulunan fırsatı geri almaz. Gerçek push teslimi test edilmedi.

## Adım 13 · Yerel kanıt

- Birleşik komut: `npx vitest run convex/brokerage*.test.ts convex/purchases.test.ts convex/inspections.test.ts convex/vehicleOwnershipTransitions.test.ts convex/lib/vehicleDamage.test.ts hooks/api/useBrokerage*.test.ts lib/brokerage*Client.test.ts shared/vehicleHistory.test.ts shared/brokerageCampaignTime.test.ts` → **22 dosya, 296 test başarılı**.
- Kök TypeScript kontrolü başarılı. Admin derlemesi başarılı; başlangıç paketi 345.627 bayt, gzip 107.391 bayt. Önceden var olan büyük model-viewer parça uyarısı devam eder.
- Admin altı kişilik ×390/1280 px: 12 kontrol; kampanya taslak/yayın/kapatma ×390/1280 px: 2 kontrol. İzole örnek veriler; canlı yazma yok. Kampanya testindeki tarayıcı onayı otomatik yanıtlanır, gerçek onay penceresi testi sayılmaz.
- Gerçek mobil kontrol bileşenleri React Native Web adaptörüyle 320/390/1280 px test edildi: iki sütun, altı yetenek, çevrimdışı yükseltme engeli, harcama onayı, rapor bekleme, bilinmeyen alanlar ve alım onayı geçti. Bu **native cihaz veya gerçek backend uçtan uca testi değildir**.
- 37 kanonik görsel ve ek 11 sahne; ifade/zemin/boyut için 270 kontrol önceki görsel raporunda.
- Ekonomi profili yalnız yeni adayda `checked_margin_v1` seçilirse uygulanır. Eski manuel havuz otomatik kalibre edilmiş sayılmaz. 120.000 stres örneği ve varsayımlar ayrı [kalibrasyon raporunda](SIMSARLIK_ADIM_13_KALIBRASYON_2026-10-21.md).

## İzole geliştirme kurulumu

Ana proje `.env.local` ve yerel metadata aynı mevcut yerel hedefi doğruladı: `local-taha7krc-sahibinden_oyun`, 3210/3211. Bu veritabanı mevcut kayıt içerdiği için dokunulmadı.

Yeni, hesap bağlantısı olmayan boş QA hedefi: `anonymous-agent`, yalnız 127.0.0.1:3220/3221. Çalışma kopyası `/tmp/sari-brokerage-qa.OUAoQI`. Ana projenin ortam dosyası değiştirilmedi. Test kimlik anahtarları yalnız bu hedefte; gerçek üretim anahtarı veya oyuncu verisi kopyalanmadı. Scratch `qaBrokerage.ts` uygulama deposuna geri kopyalanmamalı. Kurulumun açılması, test akışının geçmiş olduğu anlamına gelmez; sonuçlar aşağıya eklenir.

### iPhone test bağlantısı

Device Hub iPhone 17 Pro / iOS 26.5 üzerinde mevcut geliştirme istemcisi açıldı. Metro'nun yalnız IPv6 dinlemesi `NODE_OPTIONS=--dns-result-order=ipv4first` ile giderildi. Expo 57 geliştirme sanal ortam modülü `.env.local` değerini kabuk değişkeninin önüne aldığı için yalnız `EXPO_NO_DOTENV=1` yeterli olmadı. Ortam dosyalarına dokunmadan `--no-dev --clear` ile test paketi hazırlandı; üretilen pakette `resolveConvexUrl("http://127.0.0.1:3220")` doğrulandı. QA giriş ekranı cihazda görüntülendi. Bu sonuç henüz cihazda giriş veya arama/alım kabulü değildir. Android için bağlı cihaz ve kurulu emülatör bulunmadı.

### iPhone ilk kabul turu · 21 Ekim 23:23–23:31

Yerel QA hesabıyla cihazdan giriş başarılı. Geliştirme istemcisinde `--no-dev` tek başına yeterli olmadı: sonradan yüklenen günlük çark modülü `global location is not defined` hatası verdi. Yalnız test başlatma komutuna `EXPO_NO_METRO_LAZY=1` eklenerek giderildi; uygulama kaynakları ve ana ortam dosyası değiştirilmedi. Nihai test komutu:

```sh
EXPO_NO_METRO_LAZY=1 EXPO_NO_DOTENV=1 NODE_OPTIONS=--dns-result-order=ipv4first EXPO_PUBLIC_CONVEX_URL=http://127.0.0.1:3220 EXPO_PUBLIC_CONVEX_SITE_URL=http://127.0.0.1:3221 EXPO_PUBLIC_BROKERAGE_ENABLED=true npx expo start --dev-client --localhost --port 8083 --no-dev --clear
```

Device Hub üzerinde gözlenenler:
- Önceki API alımının 621.738 ₺ işlem özeti ve Pejo 301 3D modeli görüntülendi; bu yeni cihaz alımı değildir.
- Sağ açılır menüde Simsarlık girişi çalıştı. Altı yetenek iki sütunda göründü; üçüncü satır aşağı kaydırmayı gerektiriyor.
- Geçmişte alım 621.738 ₺, ekspertiz 10.000 ₺ ve satış öncesi bilinmeyen net sonuç doğru göründü.
- Cihazdan yeni arama başlatıldı (67 saniye). Uygulama ana ekrana alınarak arka plana geçirildi. Geri dönüşte Simsarlık'a tekrar girilince bulunan Murat/Pejo 301 oturumu korundu.
- Görüşme başladı (600 saniye), ilk cevap gönderildi, sayaç 1/8 oldu ve NPC yanıtı değişti.
- **Açık görsel bulgu:** araç bilgi şeridi NPC yüzünü kısmen kapatıyor; konuşmanın alt seçenekleri ve teklif alanı ilk görünümün altında kalıyor. Daha kompakt yerleşim ve yüzü açık bırakacak karakter konumu gerekiyor. Kaydırma/klavye kabulü tamamlanmadı.

Bu tur iPhone tam alım, çevrimdışı işlem tekrarı, iki cihaz eşzamanlılığı veya Android kabulü değildir.

## Adım 14 · Açık kabul ve yayın kapıları

- [x] İzole gerçek sunucuda arama→ekspertiz→pazarlık→alım→geçmiş kanıtı. Gerçek bekleme sonunda fırsat bulundu; kapsamlı ekspertiz tamamlanırken 10.000 ₺ kesildi, 621.738 ₺ anlaşma satın alındı. Aynı isteğin tekrarında tek ödeme/tek araç korundu; geçmiş kaydı ve kimliksiz erişimin engellenmesi doğrulandı. Bu API testi native cihaz testi yerine geçmez.
- [ ] iPhone ve Android'de klavye, geri dönüş, uygulama arka planı/yeniden açılma, çevrimdışı tekrar ve iki cihaz eşzamanlılığı.
- [ ] Native 3D yüklenmeme, AI görsel hata/yedek, büyük yazı, VoiceOver/TalkBack, bellek ve açılış süreleri.
- [ ] Tam admin aday/havuz kurulum arayüzü, kalibre profil seçimi ve kontrollü içerik kabulü. Mevcut sürüm/kampanya ekranı tek başına tüm operasyonu kapsamaz.
- [ ] Gerçek katalog/pazar verisiyle ekonomi kabulü; simülasyon varsayımlarının doğrulanması.
- [ ] Backend, admin ve mobil sürüm uyumluluğu; deploy sonrası negatif yetki testleri; gerçek push teslimi.
- [ ] Ayrı canlı yayın onayı. Önce backend/admin, kapalı istemci anahtarı; test kohortu doğrulanınca kademeli açılış.
- [ ] Geri alma provası: yeni aramaları durdur; mevcut geçerli oturumları kendi sürümünde bitir. Şema/veri silerek geri alma veya kullanıcı bakiyesi sıfırlama yapılmaz.

Şu aşamada tüm sistem “hatasız ve yayına hazır” ilan edilmez. Açık kapılar çözülene kadar canlı özellik kapalı kalır.
