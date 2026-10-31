# 3D model depolama kararı — 10 Ekim 2026

## Karar

Şimdi toplu R2 geçişi yapma. Önce hazırlanmış mobil önbelleği ve iki küçültülmüş
modeli güvenli yayın kapsamına al; yayın sonrası ölçümle karar ver. R2, büyük oyuncu
artışında dosya dağıtımı için güçlü adaydır; mevcut veritabanı yükünün çözümü değildir.

Bu çalışma salt okunur üretim incelemesi ve yerel hesaplamadır. Dosya yükleme/silme,
DNS, ücretli kaynak, plan değişikliği veya uygulama dağıtımı yapılmadı.

## Canlı kanıt

Hedef: `shocking-rabbit-956` (üretim). CLI ile `deployment usage`, `data vehicleModels`,
`data _storage`, `insights` okundu. Resmî MCP oturumda yoktu; aynı sağlayıcının CLI'ı
kullanıldı. Yerel `.env.local` hedefi kullanılmadı.

Özet ve hesap girdileri: [JSON kanıtı](3D_STORAGE_COST_SNAPSHOT_2026-10-10.json).
Boyutlar ondalık MB/GB; cihaz önbelleği hedefi ikili 512 MiB'dir.

| Ölçüm | Değer |
| --- | ---: |
| Model sayısı | 82 |
| Mevcut modeller | 339.308.260 bayt / 339,31 MB |
| Tüm depolama | 1.887 dosya / 461,52 MB |
| Eksik model dosyası | 0 |
| Ay başından beri toplam dış veri çıkışı | 4,036 GB |
| Ay başından beri veritabanı I/O | 51,191 GB |
| Ay başından beri fonksiyon çağrısı | 379.885 |
| İki aday yayımlanırsa aktif model kataloğu | 306,49 MB |

Son satır mevcut durum değil, hesaplanan senaryodur. %75,6 küçülme yalnızca iki
büyük model içindir; tüm katalogdaki azalma **%9,67** olur. Eski dosyalar geri dönüş
için tutulursa fiziksel depolama ilk aşamada azalmaz; iki yeni dosya kadar artar.

Toplam egress model dosyalarına özel değildir. Bu veriden model indirme sayısı,
model bazında popülerlik, önbellek isabet oranı veya faturadaki 3D payı çıkarılamaz.
Önbellek/ölçüm değişiklikleri yayımlanmadığı için yayın sonrası tasarruf ölçülmüş değil.

72 saatlik insights, `cleanupExpiredBadges` için 36, `syncBrands` için 32 yeniden
denenmiş çakışma bildiriyor; diğer iki fonksiyonda ikişer olay var. Bu özet byte/call
ve toplam çağrı hacmi vermiyor. Bunları en pahalı fonksiyon sıralaması veya güncel
51,19 GB'nin kaynağı olarak sunmak doğru olmaz. Ayrı veritabanı incelemesinde
fonksiyon başına okunan bayt × çağrı sayısı ölçülmeli; R2 bu sorguları düzeltmez.

## Fiyat ve büyüme senaryosu

10 Ekim'de resmî sayfalardan kontrol edildi. Convex US East Professional örneği:
50 GB aylık egress dahil, aşım $0,12/GB; dosya depolama 100 GB dahil, aşım
$0,03/GB. Güncel hesap planı/bölgesi ve takımın diğer kullanımı doğrulanmadı;
bu rakamlar fatura tahmini değil. [Convex fiyatları](https://www.convex.dev/pricing)

R2 Standard: 10 GB-ay, 1 milyon A ve 10 milyon B işlemi ücretsiz kota;
sonrasında depolama $0,015/GB-ay, A $4,50/milyon, B $0,36/milyon. Egress ücretsiz;
işlem ve depolama bedelleri ayrı, ücretli birimler yukarı yuvarlanıyor.
[R2 fiyatları](https://developers.cloudflare.com/r2/pricing/)

Varsayım: her yeni cihaz ayda 20 farklı, önbellekte olmayan model indiriyor.
İki aday yayımlanmış; katalogda eşit popülerlik varsayımıyla ortalama 3,738 MB/model.
Gerçek kullanıcı davranışı ölçülmedi. Aynı modelin önbellekten tekrar açılması bu
20 indirmeye eklenmez; tekrar indirme/başarısız deneme/HTTP ek yükü dahil değildir.

| Yeni cihaz/ay | Model indirmesi | Model verisi | Convex egress ilave tutarı* | R2 ilave tutarı** |
| ---: | ---: | ---: | ---: | ---: |
| 1.000 | 20.000 | 74,75 GB | $2,97–8,97 | $0 |
| 10.000 | 200.000 | 747,54 GB | $83,70–89,70 | $0 |
| 100.000 | 2.000.000 | 7.475,36 GB | $891,04–897,04 | $0 |

\* Alt uç tüm 50 GB kotanın bu iş için boş olduğunu, üst uç kotanın başka kullanımla
tükendiğini varsayar. Abonelik, veritabanı, vergi ve başka hizmet maliyetleri dahil değil.
\** R2'nin ücretsiz kotaları başka işlerce tüketilmemiş ve yüklemeler A kotası altında
varsayılmıştır. Model deposu 1 GB'den küçük ve GET sayısı 10 milyonun altında.
HEAD/range/yeniden denemeler ek işlem olabilir. Alan adı, Workers ve başka ücretli
ürünler dahil değil. Genel bir “R2 her koşulda ücretsiz” iddiası değildir.

Dosya maliyeti oyuncu sayısından çok **yeni indirme sayısı × indirilen ortalama bayt**
ile büyür. Cihaz önbelleği tekrarları, model küçültme ilk indirmeyi azaltır. R2/CDN
ilk indirmeyi de telefonda yok etmez, WebView/3D çizim süresini doğrudan düzeltmez.

## Hız ve uygulama koşulları

R2 pilotu/karşılaştırmalı ağ testi yapılmadı; daha hızlı olduğuna ilişkin sayısal
sonuç yok. CDN önbelleği için kendi alan adı gerekir; `r2.dev` üretim için uygun
değildir ve hız sınırı vardır. GLB için önbellek kuralı ayrıca doğrulanmalıdır.
[R2 public bucket/CDN koşulları](https://developers.cloudflare.com/r2/buckets/public-buckets/)

Geçiş gerekirse:

1. İlk pilot yalnızca iki kamuya açık katalog modeli; oyuncu fotoğrafı/özel dosya yok.
   Sürüm veya SHA-256 içeren değişmez dosya yolları kullan; aynı URL'nin içeriğini değiştirme.
   İstemci önbelleği URL hash'ine bağlı, sürekli değişen imzalı URL tekrar indirmeye yol açabilir.
2. Önce kopyala, boyut/hash/GLB bütünlüğü ve GET/HEAD/range/CORS/cache başlıklarını
   doğrula. CORS için Android/iOS HTML WebView ve web kaynağı ayrı denenmeli.
3. Sunucudaki model kaydına eski Convex kaynağını koruyan alternatif CDN kaynağı ve
   geri dönüş seçeneği ekle. Mevcut kod yalnızca storageId→getUrl kullanıyor;
   R2 adresi tanımlamak tek başına uygulanmış geçiş değildir.
4. `vehicleModels.register` ve `commitProcessed` güncellemede eski dosyayı siliyor.
   **Küçültülmüş model yayını/pilot öncesi** bu yaşam döngüsünü eski quiz referansları
   ve geri dönüş için düzelt. Eski model URL'lerini kullanan oturumları bozma.
5. Pilot cihazlarda ilk/ikinci açılış, önbellek temizleme, çevrimdışı tekrar açma,
   yarım indirme, CDN kesintisi ve eski oturum uyumluluğunu test et; sonra genişlet.

## Karar için eksik ölçüm ve sıradaki iş

Önce güvenli yayın hazırlığı: eski modeli hemen silmeyen sürüm saklama davranışı,
regresyon testleri ve ayrılmış yayın kapsamı. Üretim hedefi yayın anında yeniden
doğrulanır; bu rapor dağıtım talimatı değildir.

Yayın sonrasında en az 7 temsili gün: yeni/tekrar model indirmeleri, indirme baytı,
başarı/hata, ilk açılış ve önbellekten açılış sürelerini Android/iPhone için ayrı topla.
Mevcut ölçüm yalnızca cihaz oturumundadır; sunucuya gitmez ve app yeniden açılınca
sıfırlanır. Toplam oyuncu trafiği gibi yorumlama. P95 için de mevcut ortalama/maksimum
sayaçlar yeterli değildir; gerekiyorsa sınırlı histogram tasarlanmalıdır.

Model trafiği aylık yüzlerce GB'a ulaşırsa veya temsili ilk açılışlar kabul edilemeyecek
kadar yavaşsa iki modelle CDN pilotunu karşılaştır. Hız iddiası ancak eş cihaz/ağ ve
aynı dosyalarla soğuk/sıcak açılış sonuçları sonrası yapılmalı. Bugün geçişi zorunlu
kılan ölçüm yok; büyüme senaryosu R2 hazırlığını ileride anlamlı kılıyor.
