# Simsarlık — Adım 2: Ekran ve içerik matrisi

Onay kaydı: Kullanıcının “tamamdır devam edelim” mesajı, V3 panelsiz/kompakt görüşme önizlemesinin görünüm onayı olarak kaydedildi. Adım 3 yerel altyapı çalışmasına geçildi. Aşağıdaki “onay bekliyor” ifadeleri önceki tasarım iterasyonlarının tarihçesidir. Bu onay gerçek cihaz testinin yapıldığı anlamına gelmez.

Güncel görünüm revizyonu (V3): Kullanıcı isteğiyle görüşmedeki alt kapsayıcı koyu panel kaldırıldı. Araç özeti doğrudan sahne üzerinde; inceleme, bulgular ve geçmiş aynı kompakt sırada. Üç cevap ayrı arka planlı düğmeler. Teklif alanı sadece pazarlık açıldığında görünür. Geri dönüş üst başlıkta korunur; alttaki tekrar bağlantısı kaldırıldı. Konuşma balonu küçültüldü; tam ekran AI sahnesi değişmedi. Önceki panel ölçüleri bu revizyonla geçersizdir. Gerçek oyuna uygulanmadı.

Tarih: 21 Ekim 2026. Durum: Tasarım tarifi ve içerik matrisi incelemeye hazır; görsel yerleşim onayı bekliyor. Uygulama kodu, canlı ayarlar ve veri değiştirilmedi.

Adım 1 başlangıç kararları kullanıcının “devam” mesajıyla başlangıç profili olarak kabul edildi. Ekonomi kalibrasyonu ve canlı katalog uygunluğu hâlâ sonraki doğrulama kapılarıdır. Bu belge ekran görüntüsü veya cihaz testi değildir.

## 1. Doğru logo ve görsel dil

Kullanıcının düzeltmesi: Eski altın renkli S/araba silueti kullanılmayacak. Dosya adında “yeni” geçmesi güncellik kanıtı değildir.

- Başlık logosu: `assets/images/brand-header.png` — beyaz araba, mavi/sarı dairesel amblem, fiyat etiketi ve SARI ARABA yazısı. Görsel bu adımda açılıp kontrol edildi; `components/ui/BrandMark.tsx` içindeki `BrandHeaderLogo` bunu kullanıyor.
- Küçük amblem: aynı bileşenin kullandığı `assets/images/brand-symbol.png`.
- Kullanılmayacak eski dosya: `assets/images/logo-sari-araba-yeni.png`.
- Yeni bir logo üretilmeyecek; mevcut marka görseli AI ile yeniden çizilmeyecek.
- Görüşme başlığında büyük logo yerine geri düğmesi ve “Simsarlık” kullanılacak. Logo yalnızca ihtiyaç olan tanıtım/merkez alanında, oranı korunarak yer alacak.
- Arka plan sade, doğal ışıklı, az eşyalı olacak. Neon, yoğun parıltı, aşırı alan bulanıklığı ve yapay plastik yüzlerden kaçınılacak. Karakterler özgün kurgu yetişkinler olacak.
- AI yalnızca karakter ve mekân görsellerini üretecek. Metin, fiyat, balon, düğme ve araç verileri uygulama tarafından çizilecek.

## 2. Yerleşim ve tasarım değerleri

Mevcut `constants/theme.ts` referans alınacak; ayrı bir görsel kimlik kurulmayacak.

| Kullanım | Mevcut değer / tasarım kuralı |
|---|---|
| Ana işlem | `colors.primary` #FFD21C üzerinde `colors.ink` #1D1D1D |
| Zemin / kart | `colors.background` #F5F5F5 / `colors.surface` #FFFFFF |
| İkincil işlem | `colors.brandBlue` #23688F |
| Ana metin / yardımcı metin | `colors.ink` / `colors.muted` #6B6B6B |
| Ayırıcı | `colors.border` #DCDCDC |
| Sayfa kenarı | `spacing.lg` 16; kart arası `spacing.md` 12 |
| İç aralık | `spacing.sm` 8; bölüm arası `spacing.xxl` 24 |
| Köşe | Kart ve cevaplarda `radius.lg` 8; mevcut menünün kendi biçimi korunur |
| Yazı | Başlık `typography.title` 20; konuşma/cevap `typography.section` 16; açıklama `typography.body` 14 |
| Dokunma | En az `controlSize.touch` 44; cevaplar en az 56 yüksekliğinde, metin uzarsa büyür |

Ölçüler mobil mantıksal birimdir. Önerilen kontrol boyutları ve metin düzeni cihazda doğrulanmadan kesin görünüm onayı sayılmaz. Durumlar yalnızca renkle anlatılmaz; metin ve simge eşlik eder. Uyarı metni koyu ana renkte, kırmızı vurgu simge/çizgide kullanılabilir; son kontrastlar ayrıca ölçülür.

### Görüşme ekranı taslağı

```text
┌─────────────────────────────────┐
│ ← Simsarlık       Bakiye / Süre │
├─────────────────────────────────┤
│        Sade mekân               │
│  “Satıcının sözü...”            │
│        ↘      NPC karakter      │
│               ön planda        │
├─────────────────────────────────┤
│ Araç · yıl · beyan kilometresi  │
│ İstenen fiyat · Bilinen bulgular│
│ [Aracı incele] [Konuşma geçmişi]│
├─────────────────────────────────┤
│ [ Birinci konuşma seçeneği    ] │
│ [ İkinci konuşma seçeneği     ] │
│ [ Üçüncü konuşma seçeneği     ] │
│ Görüşmeyi bırak                 │
└─────────────────────────────────┘
```

- 390×844 ve 360×800 tasarım hedeflerinde sahne yaklaşık 240–280 yükseklik; kafa ve balon çakışmaz. Araç özeti ve üç cevap altta tek sütundur.
- 320×568, yatay ekran veya büyük yazıda dekoratif sahne 160'a kadar küçülür; balon sahnenin altındaki normal akışa geçebilir. İçerik dikey kayar, hiçbir cevap kesilmez. Üç cevap erişilebilir olmalı; hepsini aynı anda sığdırmak için yazı küçültülmez.
- Üstte çentik, altta sistem gezinme/ana ekran alanı korunur. İç içe kaydırma yerine tek ana kaydırma alanı tercih edilir.
- 600 üzeri genişlikte içerik 560 genişliğe kadar ortalanır. Bu adım yeni bir masaüstü oyun arayüzü kapsamı açmaz.
- Metin balonun içine görsel olarak gömülmez. Balon 180 karakter hedefi, 240 karakter yayın üst sınırı; cevap 80 karakter hedefi, 120 karakter üst sınırı. Değişkenler yerleştirildikten sonra sınır kontrol edilir. Fiyat ve risk metni üç noktayla kesilmez.

## 3. Ekran ve durum matrisi

| Kimlik / ekran | İçerik ve ana işlem | Boş, bekleyen veya hata durumu |
|---|---|---|
| E01 Sağ menü | Dördüncü düğme Simsarlık; fırsat varsa “Fırsat hazır” rozeti | Kapalı menüde gizli düğmeye dokunulamaz; ödül diye duyurulmaz |
| E02 Merkez | Bakiye, Araba Ara, Yetenekler, Geçmiş, varsa özel saat kartı | İlk girişte kısa açıklama; aktif aramada “Aramaya dön”, aktif görüşmede “Devam et” |
| E03 Aranıyor | Kalan süre ve “Araç aranıyor. Oyuna devam edebilirsin.” | Yenileme yeni arama oluşturmaz; bağlantı yoksa son durum gösterilir, yeniden bağlanınca eşitlenir |
| E04 Fırsat bulundu | NPC adı, mekân, araç özeti, ziyaret süresi, “Görüşmeye git” | Görüşmeyi açmak 10 dakikalık saati başlatır; süresi dolmuşsa giriş yerine sonuç |
| E05 Görüşme | Sahne, balon, fiyat, bilinenler, tam üç cevap | Yanıt gönderilirken hepsi geçici kilitli; tekrar isteği yeni tur yaratmaz |
| E06 İnceleme seçimi | Ücretsiz görsel, kayıt sorgusu, tam ekspertiz; kapsam/ücret/süre | Yetersiz para, satıcı reddi, kalan sürenin yetersizliği açık yazılır; ücret kesilmez |
| E07 İnceleme sürüyor | Sunucu bitiş zamanı ve “Kontrol tamamlanıyor” | Geri dönmek işi iptal etmez. Aynı kapsama ikinci istek yok. Süre dolarsa sonuç/ücret durumu sunucudan okunur |
| E08 Bulgular | Beyan / doğrulanan / bilinmeyen ayrımı; rapor türü ve zamanı | “Kayıt bulunamadı” temiz garantisi değildir; bilinmeyen alan “İncelenmedi” |
| E09 Anlaşma ve ödeme | Son fiyat, önceden ödenen inceleme, şimdi kesilecek bedel, kalan bakiye, kapasite ve risk | “Satın al · X ₺” açık onay; yetersiz para veya dolu garajda ödeme engelli, kalan süre içinde geri dönüş mümkün |
| E10 Sonuç | Alındıysa araç ve gerçek masraf özeti; Garaja git | Vazgeçildi, satıcı ayrıldı, süre doldu ve teknik hata ayrı sonuçlar; yeniden arama beklemesi görünür |
| E11 Yetenekler | Altı beceri, seviye, mevcut/sonraki etki, maliyet | Tavan seviyede yükseltme yok; yetersiz bakiye açıklaması; aktif görüşmenin değişmeyeceği uyarısı |
| E12 Eğitim onayı | Mevcut→yeni seviye, fiyat ve kalan bakiye | İşlenirken tekrar basılamaz; hata sonrası sunucu seviyesi okunmadan tekrar ücret denenmez |
| E13 Geçmiş | Tarih, araç, sonuç, ödenen tutarlar, detay | İlk durumda “Henüz görüşmen yok”; sayfalı liste; sonradan öğrenilen bilgi eski beyan diye gösterilmez |
| E14 Bakım / erişim / bağlantı | Soruna özgü açıklama, güvenli geri dönüş veya tekrar dene | Başka oyuncunun görüşmesi hakkında bilgi gösterilmez; teknik hata satıcı reddi gibi anlatılmaz |

Geri davranışı: ekranı kapatmak görüşmeden vazgeçmek değildir; süre işlemeye devam eder. “Görüşmeyi bırak” onay ister ve fırsatı kapatır. Arama iptali de açık onayla kapanır ve 60 saniye bekleme başlatır. Ödeme sürerken ayrılma girişimi işlemi ikinci kez başlatmaz; geri dönüldüğünde kesin sonuç sorgulanır.

## 4. Diyalog omurgası

Oyun sırasında serbest metin yazma veya canlı AI yanıtı zorunlu değildir. Yayınlanmış, doğrulanmış diyalog düğümleri kullanılır. NPC ifadeleri, güven ve sabır değişimleri bu düğümlere bağlıdır; görünür yüz ifadesi gizli hasarın işareti değildir.

| Düğüm | Üç seçeneğin rolü | Sonuç |
|---|---|---|
| D01 Tanışma | Satıcıyı dinle / aracı sor / doğrudan fiyat konuş | Kişilik tepkisi, D02 veya D04 |
| D02 Bilgi | Geçmiş sor / teknik soru / teklif aşamasına geç | Beyan eklenir, doğrulanmış bulgu oluşturulmaz; D03 veya D04 |
| D03 Çelişki/inceleme izni | Bulguyu sor / kontrol izni iste / belirsizlikle ilerle | İzin, ret veya açıklama; E06 ya da D04 |
| D04 İlk teklif | Makul teklif / gerekçeli daha düşük teklif / satıcının fiyatına anlaş | İlk iki seçenek kabul/karşı teklif/ret; üçüncü E09, otomatik ödeme değil |
| D05 Karşı teklif | Karşı teklife anlaş / yeni gerekçe / son teklif | E09, D06 veya satıcı ayrılması |
| D06 Son karar | Son fiyata anlaş / tek son itiraz / görüşmeyi bitir | E09, bir son karşı teklif veya E10 |

En fazla 8 oyuncu konuşma seçimi; aynı düğüme sınırsız dönülmez. Sekizinci tur seçenekleri yalnızca anlaşmaya veya kapanışa gider. Süre dolması her düğümden E10'a götürür. İnceleme ayrı işlem olduğundan tur tüketmez; rapor aynı konuşma düğümüne döner, yeni bilgiyle seçenekler yeniden oluşturulur.

Kilitli seçenek üç yerden birinde gösterilebilir; yanında neden yazılır. Her düğümde en az bir ücretsiz, seviyesiz ilerleme ve her zaman ayrılma yolu bulunur. Üç düğmenin hepsi kilitli olamaz. Seçenek sırası görüşme/tur başına sabitlenebilir; geri açmada yer değiştirmez.

## 5. Altı NPC ve mekân ailesi

Adlar ve metinler tasarım önerisidir. Dürüstlük her kişilikten bağımsızdır; meslek, yaş, görünüş veya mekân “dolandırıcı” etiketi üretmez.

| Kimlik / kişi | Kişilik / birincil mekân | Açılış | Olumlu yaklaşım / ters tepki |
|---|---|---|---|
| N01 Emre | Aceleci / otopark | “Birazdan çıkmam gerekiyor. Araca bakıp net konuşalım.” | Kısa ve gerekçeli teklif / aynı soruyu uzatmak |
| N02 Kemal | Aracına bağlı / apartman önü | “Uzun zamandır bende. Bakımlarını da dosyaladım.” | Geçmişi dinlemek / aracı küçümsemek |
| N03 Murat | Tecrübeli esnaf / sanayi | “Neyi kontrol edeceksen bakalım, sonra fiyatı konuşuruz.” | Belgeli masraf ve piyasa gerekçesi / dayanaksız büyük indirim |
| N04 Selim | Şüpheci / küçük galeri | “Nasıl ilerleyeceğimizi baştan netleştirelim.” | Açık işlem sırası / çelişkili söz ve baskı |
| N05 Hasan | Konuşkan / köy-çiftlik | “Bununla epey yol yaptık. Nereden başlayayım?” | Dinleyip odaklı soru / kaba biçimde söz kesmek |
| N06 Orhan | İnatçı / oto pazarı | “Fiyatı araştırdım. Çok aşağısını düşünmüyorum.” | Somut bulgu ve küçük adımlar / aynı düşük teklifi tekrarlamak |

### Açılışta gösterilecek üç cevap

| NPC | Cevap A | Cevap B | Cevap C |
|---|---|---|---|
| N01 | “Önce kısa bir kontrol yapalım.” | “Fiyat üzerinden başlayalım.” | “Satış sebebinizi öğrenebilir miyim?” |
| N02 | “Bakım dosyasına bakabilir miyim?” | “Aracı en çok nerede kullandınız?” | “Uygunsa fiyatı konuşalım.” |
| N03 | “Mekanik duruma birlikte bakalım.” | “Masrafları netleştirip teklif vereyim.” | “Düşündüğünüz son fiyat nedir?” |
| N04 | “Önce kontrol, sonra teklif yapalım.” | “Aklınızdaki soru nedir?” | “Araç uygunsa bugün alabilirim.” |
| N05 | “En son hangi bakım yapıldı?” | “Uzun yolda sizi yordu mu?” | “Anladım, aracı da inceleyelim.” |
| N06 | “Fiyatı hangi araçlarla kıyasladınız?” | “Kontrolden sonra teklif vereyim.” | “İstediğiniz bedeli konuşalım.” |

Bu cevaplarda tek evrensel doğru yoktur. Aşağıdaki kişiliğe özel devamlar D02–D06 omurgasına bağlanır:

| NPC | Bilgi/itiraz cümlesi | Karşı teklif cümlesi | Ayrılma cümlesi |
|---|---|---|---|
| N01 | “Kontrol tamam mı, karar verebildiniz mi?” | “Bugün bitireceksek {fiyat} diyebilirim.” | “Şimdi çıkmam gerekiyor, anlaşamadık.” |
| N02 | “Yaptırdıklarımı anlatayım, sonra değerlendirin.” | “Bakımlarını düşünerek {fiyat} istiyorum.” | “Bu şartlarda satmayacağım.” |
| N03 | “O masrafın raporunu görelim.” | “Bu bulguyla {fiyat} olur.” | “Teklifiniz benim için uygun değil.” |
| N04 | “Söylediklerimiz net olsun, kontrolü yapalım.” | “Konuştuğumuz şartlarla {fiyat} kabul ederim.” | “Bu şekilde devam etmek istemiyorum.” |
| N05 | “Onu da anlatayım; raporda ne yazıyor?” | “Bu kadar konuştuk, {fiyat} diyelim.” | “Bugün ortak noktayı bulamadık.” |
| N06 | “Yeni bir gerekçe varsa dinlerim.” | “Gelebileceğim fiyat {fiyat}.” | “Daha aşağı inmeyeceğim.” |

### Beceriye açılan içerik

- İnsan Okuma 3: tutum ipucu; 6: önceki sözüyle çelişkiye dikkat; 9: uygun konuşma yaklaşımı önerisi. “Kesin yalan” veya pert teşhisi yok.
- Araç Bilgisi 3: boya/değişen hakkında teknik soru; 6: mekanik belirtiler hakkında soru; 9: yapısal kontrolü isteme gerekçesi. Yanıt satıcı beyanıdır; yalnızca inceleme sonucu doğrulanmış bulgudur.
- İkna: inceleme reddine bir kez yeniden izin isteme; başarı garantisi yok, kesin ret dalı korunur.
- Pazarlık: elde edilmiş bulguya bağlı fiyat seçeneği; bulunmamış kusur seçenek metninde söylenmez.
- Piyasa Bilgisi: kişiye gösterilen belirsiz değer aralığı ve karşılaştırma cümlesi; taban fiyat gösterilmez.

Tam metin varyasyonlarının, etki sayılarının ve geçişlerin yayınlanabilir içerik kaydına dönüştürülmesi Adım 4/7 kapsamıdır. Bu tablo bütün üretim diyaloglarının test edilmiş olduğu iddiası değildir.

## 6. Araç ve kusur senaryoları

| Senaryo | Satıcı beyanı | Gerçeklik / öğrenme | Alım ekranı davranışı |
|---|---|---|---|
| H01 Temiz | Kusur yok diyor | Tam ekspertiz gerçekten temiz doğrular | Yalnızca doğrulanan kapsam temiz gösterilir |
| H02 Açık hafif hasar | Kapı boyalı diyor | Görsel ve rapor tutarlı | Bilinen boya ve maliyet gösterilir |
| H03 Gizli ağır hasar | “Ufak işlem” diyor | Tam kontrol yapısal hasarı bulur | Ağır hasar uyarısı, mevcut onarım ihtiyacı |
| H04 Gizli pert geçmişi | Temiz olduğunu söylüyor | Kayıtta varsa sorgu; tam ekspertiz kesin geçmişi bulur | Kalıcı pert geçmişi ve onarım garantisizliği |
| H05 Eski pert, onarılmış | Bakımlı olduğunu söylüyor | Mevcut kondisyon iyi, geçmiş pert | “Şu an hasarsız” geçmişi temizlemez |
| H06 Kilometre uyuşmazlığı | Düşük kilometre söylüyor | Tam kontrol gerçek değeri ortaya çıkarır | Beyan ve doğrulanan kilometre ayrı |
| H07 Kontrol reddi | İncelemeye izin vermiyor | Tek başına kusur kanıtı değil | “İncelenmedi”; vazgeçme veya riskle alım |
| H08 Özel ama riskli | Nadir/fırsat araç | Ağır/pert olasılığı devam eder | Özel etiketi temizliğe çevrilmez |

H04 ile H05 ayrılmalı: geçmiş pert ve güncel hasar iki farklı eksendir. Özel havuzda da aynı ayrım geçerlidir. Fiyat bir ipucu olabilir; aralıklar kesin teşhis verecek şekilde ayrı ve örtüşmesiz kurgulanmamalıdır. İstemciye gerçek hasar veya gizli değer taşınmaz.

### Katalog uygunluk ön kontrolü

Yerel `data/catalog.ts` içinde normal fiyat bandına giren örnekler: Pejo 206 (400.000), Fiot Pando (700.000), Pejo 301 (800.000), Sitron C3 (950.000), Forde Fiesto (1.050.000), Renoo Klio (1.150.000), Dacyo Dustor (1.350.000), BMV 116i (1.500.000). Özel bant örnekleri: BMV 3.20i (3.050.000), Volvi XC60 (3.600.000), Aurin Q5 (4.100.000), Jipp Wranglor (4.500.000), Tesva Modul S (5.000.000).

Bunlar baz katalog değerleridir, satıcının nihai fiyatı değildir. Yerel kaynakta yeterli aday çeşitliliği var; canlı `vehicleCatalog` kaydı, model dosyası, lisans/uygunluk ve görsel erişimi doğrulanmadı. Planlanan katalog listesi tek başına yayın kanıtı sayılmayacak. Yayın kontrolü model kimliğiyle yapılacak; mükerrer marka grupları isimden yanlış eşleştirilmeyecek. Bu içerikte otomobil/SUV/elektrikli otomobil adayları seçilir; tekne ve motosikletler otomatik olarak araba senaryosuna girmez.

## 7. Görsel üretim listesi

| Varlık kimliği | Adet | Üretim tarifi |
|---|---|---|
| BG01–BG06 | 6 | Sanayi, apartman önü, köy/çiftlik, oto pazarı, küçük galeri, otopark; insansız ve satılık araçsız sade mekân |
| N01–N06 × ifade | 30 | Her karakter için nötr, memnun, şüpheli, kızgın, anlaşmaya hazır; aynı yüz/kıyafet/kadraj |
| FALLBACK01 | 1 | Nötr sade zemin; yüklenemeyen sahnede metin ve cevaplar çalışmaya devam eder |
| Araç görselleri | Katalogdan | Mevcut modele ait görsel; sahne AI'sı yanlış marka/model veya gerçek olmayan hasar çizmez |
| Logo ve simgeler | Mevcut varlıklar | Güncel marka bileşeni ve uygulama simgeleri; yeniden üretilmez |

Hedef: 37 yeni raster varlık; logo/araç dahil değil. Karakter ana kaynakları şeffaf arka planlı 1024×1536, mekânlar 1536×2048 dikey planlanır. Mobil türev boyutu ve sıkıştırma gerçek dosyalarda kalite/bellek kontrolüyle belirlenir. Bütün 30 ifadeyi aynı anda belleğe alma zorunluluğu yoktur.

Kompozisyon: göz hizası, bel üstü karakter, baş çevresinde konuşma balonuna boşluk, sade gündüz ışığı. Mekânlara görünür yazı, logo, filigran, plaka veya tesadüfi insan eklenmez. Hasar görseli incelenmemiş gizli bilgiye göre otomatik değişmez.

Üretim sırası: önce BG01 ve N03 nötr örneğiyle tek sahne taslağı; kullanıcı görsel onayı; ardından tutarlı diğer varlıklar. Gerçek üretim Adım 6'da yapılacak. Bu adımda AI görsel üretilmedi.

## 8. Etkileşim, erişilebilirlik ve hata dili

- Yeni NPC sözü ekran okuyucuya bir kez duyurulur; her saniye sayaç okunmaz. Okuma sırası: başlık, süre, konuşmacı/söz, araç, bulgular, inceleme, üç cevap, ayrılma.
- Cevapların düğme rolü, kilit nedeni ve işlem durumu bildirilir. Fiziksel klavye odağı aynı sırayı izler. Mobilde hover bağımlı bilgi yoktur.
- Metin büyütme desteklenir; taşan cevap kesilmez. Dekoratif karakter ayrı erişilebilir kontrol olmaz; önemli tutum ipucu metinle verilir.
- Sahne geçişi 180 ms, cevap basma geri bildirimi 100 ms önerisi; azaltılmış harekette geçişsiz veya kısa solma. Yazının harf harf akmasını bekleme zorunluluğu yok.
- Animasyon, ses veya görsel yüklenmesi konuşmayı engellemez. Ses bu kapsam için gerekli değildir. Görsel hatasında nötr zemin ve NPC adıyla görüşme sürer.
- “Arama sürüyor”; “Satıcı kontrolü kabul etmedi”; “Bu alan incelenmedi”; “Görüşmenin süresi doldu”; “Bağlantı kurulamadı. Son durum kontrol edilecek.” birbirinden ayrı mesajlardır.
- Bildirime basıldığında aktif görüşme açılır; kapanmışsa sonuç gösterilir. Başkasının veya silinmiş kaydın özel bilgisi gösterilmez.

## 9. Kontrol ve onay kaydı

Bu adımda yapılanlar: önceki kararların okunması; mevcut tema, logo kullanımı ve yerel katalog adaylarının kontrolü; 14 ekran, altı kişilik, sekiz kusur senaryosu, üç cevap omurgası ve 37 varlık hedefinin belgelenmesi.

Yapılmayanlar: uygulama implementasyonu, ekran renderı, simülatör/fiziksel cihaz testi, canlı katalog doğrulaması, diyalog motoru testi ve görsel üretimi. Önceki adımın 35 testi bu adımda yeniden çalıştırılmış gibi sunulmayacak.

Adım 2 kapanmadan küçük iPhone/Android yerleşim önizlemesi ve kullanıcının tasarım onayı gerekir. Bu belge tasarım tarifidir; o görsel onayın yerine geçmez. Kontrol listesi: 320×568, 360×800, 390×844, büyük yazı, uzun Türkçe fiyat/metin, üç cevaba erişim, çentik/alt alan, çevrimdışı dönüş, süresi dolan rapor, bozuk görsel, tam/eksik bilgi ayrımı.

## 10. Mobil önizleme teslimi

Güncelleme: Kullanıcının yeni logoyla önizleme isteği üzerine `docs/simsarlik-preview/index.html` hazırlandı. Yukarıdaki render yapılmadığına ilişkin kayıt ilk belge aşamasını anlatır; aşağıdaki kontroller daha sonra yapılmıştır.

- 11 ekran: merkez, arama, fırsat bulundu, NPC görüşmesi, inceleme seçimi, ekspertiz raporu, ödeme özeti, altı yetenek, alım sonucu, sağ menü ve geçmiş.
- Altı ana ekranın toplu görseli: `simsarlik-preview/ekranlar-genel.png`.
- Her ekran için 390 genişlikte PNG; görüşme için ayrıca 320 genişlik ve büyük metin örneği.
- Güncel `brand-header.png` kullanıldı. Karakter, mekân ve araç vektör çizimleri açıkça yer tutucu olarak işaretlendi; nihai karakter/görsel üretimi yapılmadı.
- Tasarım teslimi yaklaşımıyla ekran durumları ve erişilebilirlik; tarayıcı otomasyonuyla önizleme navigasyonu ve taşma kontrolü ele alındı.

Kontrol: Chromium tarayıcıda 11 ekran × 3 boyut (390×844, 360×800, 320×568), toplam 33 yerleşimde sayfa/içerik yatay taşması ve kırık görsel görülmedi. JavaScript sayfa hatası yok. Görüşmeden incelemeye bağlantı çalıştı. 320 genişlikte 24 piksele büyütülmüş konuşma/cevap metinleriyle yeniden kontrol edildi; balon kesilmedi ve üçüncü cevap kaydırmayla erişilebilir bulundu. İlk görsel kontrolde görülen büyük yazı kesilmesi ve beceri kartları arasındaki fazladan virgüller düzeltildi, görseller yeniden alındı.

Sınırlar: Bunlar statik, örnek verili HTML önizlemeleridir. Gerçek para, NPC diyalog motoru, arama sayacı ve veri kaydı çalışmaz. Ekspertiz bağlantıları tek tam-ekspertiz örneğini gösterir; kapsam farkı ekran metninde belirtilmiştir. 14 ekran matrisindeki inceleme sürüyor, ayrı eğitim onayı ve bakım/erişim hata ekranlarının görsel varyantları henüz çizilmedi; bunlar uygulama kapsamından çıkarılmadı. iOS/Android yerel uygulama, ekran okuyucu ve gerçek cihaz kontrolü yapılmadı.

Son kontrol güncellemesi: İnceleme sürüyor, eğitim onayı ve bağlantı durumu ekranları da çizildi. Böylece galeride **14 ekran** var. Kontrol yeniden çalıştırıldı: **14 × 3 = 42** yerleşimde yatay taşma/kırık görsel yok; sayfa hatası yok, örnek navigasyon ve büyük metin kontrolü başarılı. Bakım/erişim/süre sonu metinleri bağlantı ekranında açıklama olarak gösterilir; tüm hata varyantları ayrı görseller olarak üretilmedi. Önceki 11 ekran/33 kontrol kaydı ara teslimi anlatır.

Adım 2 görünüm onayı bekliyor. Adım 3 veri modeli/yetki çalışması henüz başlamadı.

## Kullanıcı onaylı revizyon — altıncı yetenek ve görüşme tasarımı

- Altıncı yetenek **Çevre ve Bağlantılar**: 1–10 seviye; her ek seviye normal arama süresini %3 kısaltır, toplam üst sınır %27. Formül: temel süre × (1 − 0,03 × (seviye − 1)); sunucuda milisaniye hesabı yapılır. 60 saniye, seviye 10'da 43,8 saniyedir. 30–90 saniyelik temel aralık üst seviyede 21,9–65,7 saniye olur.
- Arama başlangıcındaki seviye sabitlenir; devam eden arama değişmez. Ücretsiz arama, tek aktif kayıt, 60 saniyelik yeniden arama beklemesi korunur. Özel saatleri/özel hakları veya aracın hasar, dürüstlük ve nadirlik dağılımını değiştirmez. Özel havuz aramasını hızlandırmaz. Etkinlik havuzu önce belirlenir, süre bonusu yalnızca normal havuza uygulanır.
- Diğer becerilerle aynı maliyetler: bir beceri 920.000; altı beceri toplam 5.520.000 oyun parası. Eğitim, arama ve satın almanın eşzamanlılığı test edilir. Hızlanan aramanın araç arzına etkisi Adım 13'te ölçülür.
- Yetenekler iki sütun × üç satır: Pazarlık/İkna, İnsan Okuma/Araç Bilgisi, Piyasa Bilgisi/Çevre ve Bağlantılar. Küçük ekranda kartlar dikey uzayabilir; başlık ve ücret kesilmez.
- Fırsat bulundu ekranında temsili düz çizim yerine katalogla eşleşen, sürüklenerek döndürülebilen gerçek 3D araç kullanılır. Model yükleme/hata durumu bulunur. Önizleme yerel Pejo 301 aday GLB dosyasını kullanır; canlı katalog eşleşmesi ayrıca doğrulanacaktır.
- Görüşmede AI mekân/satıcı görseli tüm telefon yüzeyinin arka planıdır. Başlık, NPC balonu, araç bilgisi ve alttaki cevap/teklif paneli bunun üzerinde yer alır. Küçük ekran ve klavye açılmasında içerik kayar; kontroller görsel uğruna kesilmez. Önceki sınırlı üst sahne tasarımı bu kararla değişmiştir.
- Çok turlu konuşma ve geçmiş korunur. Üç konuşma seçeneğine ek olarak pazarlık açıldıktan sonra oyuncu pozitif tam sayı tutar yazar. Geçersiz tutar, bakiye üstü teklif, süresi geçmiş veya eski tur isteği reddedilir. Doğrulama üretimde sunucuda yapılır; istemcinin gizli taban fiyatı bilmesi gerekmez.
- Yazılı teklifler de sekiz turluk sınıra dahildir. Aynı isteği tekrarlamak yeni teklif/ödeme yaratmaz. Kabul, karşı teklif ve ret kişilik, yetenek, bulgu ve sabit görüşme durumuna bağlıdır. Kabul otomatik ödeme değildir; ayrı satın alma onayı gerekir.
- V2 önizlemenin konuşmaları ve fiyat eşikleri yalnızca tarayıcıda çalışan örneklerdir; gerçek gizli durum/ekonomi motoru değildir. AI görseli bir örnek sahnedir, tüm karakter setinin üretimi tamamlanmış sayılmaz. Yeni logo korunur.
