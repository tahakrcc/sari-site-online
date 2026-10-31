# Simsarlık — Adım 6: Görsel üretim kaydı

## Güncel toplu teslim — altı satıcı ve 37 temel varlık

Emre, Kemal, Selim, Hasan ve Orhan için nötr referans ve dörder yüz ifadesi üretildi. Murat ile toplam 30 aktif karakter ifadesi var. Altı ayrı boş mekân ve bir yedek zemin hazır: sanayi, apartman, çiftlik, oto pazarı, küçük galeri, otopark. Önceden onaylanan 11 birleşik sahne ve eski Murat varyasyonları silinmedi. Emre'nin apartmandaki portresi kimlik referansıdır; ayrı karakteri planlanan otopark sahnesine yerleştirildi. Ana birleşik önizlemedeki apartman alternatifi korunuyor.

Yeni 25 karakter PNG'si 1024×1536; alfa köşe örnekleri 0. Açık/koyu zemin yüklemeleri denendi; beş yeni satıcının 390 px sahne ekranları görsel olarak incelendi. Bu, her pikselde aynı poz veya gerçek cihaz kalite onayı değildir. İfadeler hasar ve dürüstlük sinyali olarak kullanılmaz.

Kontrol sayfası artık altı satıcı arasında geçiş yapar. Önceki satıcının görselleri temizlenir; gecikmiş yükleme yeni satıcıyı ezemez. İfade hatasında aynı kişinin önceki ifadesi korunur; satıcı değişiminde hata olursa yanlış kişi gösterilmez ve yeniden deneme mümkündür. Arka plan hatasında yedek görsel, o da yüklenmezse düz zemin kullanılır.

Doğrulama: 6 satıcı × 5 ifade × 3 zemin × 3 genişlik = 270 tarayıcı kontrolü geçti. Yatay taşma, tek aktif katman, doğru karakter/sürüm/WebP dosyası, azaltılmış hareket, ifade hatası/tekrar deneme ve ifade/satıcı yükleme yarışı doğrulandı. Sayfa JavaScript hatası yok; testin zorladığı ağ hataları beklenir. Gerçek iOS/Android testi yapılmadı.

48 aktif kaynağın toplamı 113.245.077 bayt PNG → 8.371.270 bayt WebP; aktarım boyutu %92,61 azaldı. Çözünürlük ve alfa kanalı korunuyor; PNG'ler yerinde. Bu cihaz belleği veya açılış süresi ölçümü değildir. `image` optimizasyon yönergeleri kaynakları koruyan dönüşümü, UI Styling odak/yükleme davranışını, Playwright otomatik kontrolleri yönlendirdi.

İstemler ve dosya eşleştirmeleri: `simsarlik-preview/character-generation-log.json`, `simsarlik-preview/background-generation-log.json`; önceki Murat istemleri kendi kaydında. Önizleme: `simsarlik-preview/expressions.html`.

Görsel üretim hedefi tamam; üretim diyalog sunumu, gerçek cihaz/bellek ve tam ekran okuyucu kapıları açık. Kullanıcının tüm adımları sırayla ilerletme isteğiyle Adım 7 sunucu motoruna geçildi; bu açık entegrasyon kontrolleri kapsamdan çıkarılmadı. Canlı yayın yapılmadı. Aşağıdaki kayıtlar tarihçedir.

## Güncel revizyon — Murat poz farkları azaltıldı

Memnun ve şüpheli ifadeler nötr referanstan V2 olarak yeniden üretildi; eski dosyalar korundu. Gövde siluet örtüşmesi sırasıyla %94,84→%99,49 ve %93,57→%99,72 oldu. Ölçüm yöntemi ve yerleşik üretim istemleri [Murat kaydında](SIMSARLIK_MURAT_GORSEL_ISTEMLERI.md). imagegen becerisinin kimlik/poz koruma talimatı uygulandı; birebir piksel eşitliği iddia edilmez.

Kontrol ekranı V2 dosyalarına bağlandı. Aktif 17 varlığın kaynak toplamı 39.575.485 bayt, WebP toplamı 2.736.946 bayt. Arşivde tutulan iki eski V1 bu toplama dahil değildir. 45 ifade/zemin/boyut kontrolü yeniden geçti; test doğru V2 WebP dosyasının kullanıldığını da doğruluyor. Hata/yeniden deneme/azaltılmış hareket/gecikmeli yükleme kontrolleri başarılı. İki V2'nin 390 px sanayi görünümleri incelendi.

Bu teslim Murat'ın bilinen büyük poz kaymasını azaltır. Diğer NPC ifade setleri, cihaz ve erişilebilirlik kanıtları, üretim görüşmesine bağlantı hâlâ açık; Adım 6 tamamlanmış değildir. Aşağıdaki kayıtlar önceki teslimleri anlatır.

## Son durum — Murat'ın beş ifade türü mevcut

Kızgın ve anlaşmaya hazır ifadeler nötr karakter referansından üretildi. `assets/images/brokerage/characters/murat/angry-v1.png` ve `deal-ready-v1.png` projeye kaydedildi; `.webp` kopyaları hazır. Yerleşik üretim aracı ve istemler [Murat üretim kaydında](SIMSARLIK_MURAT_GORSEL_ISTEMLERI.md). Görsel üretim becerisi kaynak kimliğini koruma ve ayrı dosya ilkesiyle uygulandı; optimizasyon becerisi kaynak PNG'leri koruyan WebP teslimini yönlendirdi.

Kontrol ekranında artık nötr, memnun, şüpheli, kızgın, anlaşmaya hazır olmak üzere beş seçim bulunuyor. Playwright ile 5 ifade × 3 zemin × 3 genişlik (320/390/1280) = 45 kontrol geçti. Azaltılmış hareket, yükleme hatasında eski yüzü koruma, yeniden deneme ve geciken isteğin son seçimi ezmemesi tekrar doğrulandı. JavaScript sayfa hatası yok. Yeni ifadelerin 390 px ekran görüntüleri görsel olarak incelendi.

Güncel 17 dosyanın PNG toplamı 39.925.120 bayt, WebP toplamı 2.772.260 bayt (%93,06 daha küçük). Bu dosya aktarım boyutudur, cihaz bellek performansı ölçümü değildir.

Murat'ın ifade türleri tamam; ancak beş görselin kusursuz aynı pozda olduğu onaylanmadı. Önceki memnun/şüpheli poz farkları, diğer NPC setleri, gerçek cihaz/erişilebilirlik ve üretim diyalog bağlantısı açık. Adım 6 tamamlanmış sayılmıyor; aşağıdaki notlar önceki teslimlerin tarihçesidir. Canlı yayın yok.

Durum: Sürüyor; tamamlanmadı. Yerel görüşme önizlemesinde 11 farklı satıcı sahnesi seçilebilir. Sanayi, villa, premium galeri, apartman, otopark, çiftlik, oto pazarı ve küçük galeri mevcut. Oyuna/admin depolamasına yüklenmedi; canlı yayın yapılmadı. Aşağıdaki eski teslim kayıtları tarihçe olarak korunmuştur.

## Güncel teslim — Selim / küçük galeri

### Sonraki ilerleme — hafif görseller ve ifade kontrolü

15 kaynak için aynı çözünürlükte WebP kopyaları oluşturuldu: 11 birleşik sahne, 1 boş sanayi ve 3 Murat ifadesi. Kaynak PNG'ler korunuyor. Toplam kaynak 35.909.158 bayt, WebP toplamı 2.532.112 bayt; dosya boyutu azalması %92,95. Bu indirme boyutu tasarrufudur; çözülmüş görüntünün bellek kullanımının veya cihaz açılış süresinin aynı oranda azalacağı iddia edilmez. Dönüşüm: `scripts/optimize-brokerage-images.cjs`, kalite 84, alfa kalitesi 100; mevcut çıktılar üzerine yazılmaz. Görsel optimizasyon becerisinin kaynakları koruma ve yedek format ilkeleri uygulandı.

Görüşme önizlemesi artık önce WebP yükler, hata halinde kaynak PNG'ye döner. İkisi de yüklenmezse nötr zemin üzerinde konuşma devam eder. Kullanılmayan ilk sanayi PNG'sinin CSS üzerinden yüklenmesi kaldırıldı. Kaynak ve çıktı boyutları, çözünürlük ve alfa kanalı varlığı denetlendi.

`simsarlik-preview/expressions.html`: Murat'ın nötr/memnun/şüpheli katmanları için ayrı kontrol ekranı. Sanayi, açık ve koyu zemin; 180 ms geçiş; azaltılmış hareket ayarında animasyonsuz geçiş. Görsel hazır olana kadar eski ifade korunur; hata yeniden denenebilir; gecikmiş yükleme son seçimi ezmez. Onaylı ana görüşme kompozisyonu değiştirilmedi. İfadeler hasar/dürüstlük göstergesi değildir.

Doğrulama:

- `check-scenes.js`: 33 yerleşim kontrolü tekrar geçti, hepsi WebP kullandı; WebP hatasında PNG, iki dosya hatasında konuşmaya devam, teklif kilidi ve geçersiz sahne dönüşü geçti.
- `check-expressions.js`: 3 genişlik (320/390/1280) × 3 ifade × 3 zemin = 27 kontrol geçti. Hata durumunda eski ifade, yeniden deneme, gecikmeli yanıt sırası ve azaltılmış hareket kontrolleri de geçti. JavaScript sayfa hatası yok; zorlanan ağ hataları testin beklenen parçası.
- `expression-scene-390.png`, `expression-light-390.png` ve sıkıştırılmış `selim-390.png` görsel olarak incelendi. Nötr karakter açık zeminde ve sahnede belirgin dikdörtgen arka plan göstermiyor. Üç ifade arasında poz/kadraj farkı hâlâ var; kusursuz animasyon seti veya tüm kenarlar için nihai onay verilmedi.

Kalan: ifadeleri aynı poz/kadrajda tamamlama, diğer NPC ifade setleri, üretim diyalog motoruna bağlantı, gerçek iOS/Android bellek/açılış ve erişilebilirlik testleri. Adım 6 tamamlanmadı, Adım 7 başlamadı; canlı yayın yok. Aşağıdaki Selim teslim notları önceki durum kaydıdır.

Eksik küçük galeri sahnesi yerleşik image_gen ile üretildi; kaynakların üzerine yazılmadı. imagegen becerisi doğrultusunda tam boy doğal fotoğraf, sağda farklı karakter, solda konuşma boşluğu ve logosuz/araçsız mekân korundu.

- Kaynak: `assets/images/brokerage/scenes/small-dealer-v1.png`.
- Önizleme: `simsarlik-preview/?screen=gorusme&scene=kucuk-galeri`.
- Görsel kontrol: `simsarlik-preview/selim-390.png`; yüz ve balon ayrık, küçük bağımsız butonlar korunuyor.
- Playwright: 11 sahne × 320/360/390 px = 33 kontrol geçti; yatay taşma yok, 11 sahne seçeneği ve 3 cevap mevcut, tüm sahneler yüklendi, sayfa JavaScript hatası yok. Kabul edilen teklifin kilitlenmesi, doğru konuşmacı, görsel hatasında cevap verme ve geçersiz sahnede Murat'a dönüş de geçti.
- Sınır: Yerel Chromium önizlemesidir; gerçek cihaz ve canlı oyun testi değildir. Araç/fiyat/diyalog ortak örnektir.
- Sonraki işler: mevcut Murat ifadelerini ayrı katmanlarla hizalama ve geçiş kontrolü; mobil görsel sıkıştırma; kalan ifade setleri ve cihaz/erişilebilirlik doğrulaması. Bu teslimde ifade geçişi veya sıkıştırma yapılmadı.

Üretim istemi (yerleşik araç; CLI kullanılmadı):

```text
Use case: photorealistic-natural. Asset type: full-screen portrait background for a Turkish mobile car-trading game. Create one natural editorial photograph, portrait 4:7. A modest independent used-car dealership office and forecourt, unlike a luxury showroom: pale plaster walls, aluminum framed windows, a simple desk visible inside, practical worn tile floor, soft overcast daylight. One fictional male seller Selim, about 48, short brown hair slightly receding, rectangular spectacles, clean-shaven, charcoal knitted sweater over a pale blue collared shirt, relaxed neutral attentive expression, natural skin texture. He stands on the RIGHT third, head around upper 25 percent, visible to knees; left upper half is unobstructed environmental space reserved for dialogue UI. Lower half quiet for floating controls. Realistic candid proportions, subtle subdued colors, no glamour retouching or cinematic effects. No cars, no other people, no text, signs, logos, watermark or UI. Environment fills entire image.
```

## Farklı insan ve mekân önceliği

Kullanıcı aynı kişinin ifadeleri yerine farklı satıcılar ve pahalı araçlar için farklı ortamlar istedi. Yeni üç tam ekran sahne projeye kaydedildi. Görsel üretiminden sonraki segment eşleştirme kuralları, dosya kontrolleri, istemler ve devam sırası [segment sahneleri raporuna](SIMSARLIK_SEGMENT_SAHNELERI_2026-10-21.md) işlendi. Bu sahneler birleşik kişi+mekân görselleridir; ayrı arka plan/karakter hedeflerinin tamamlandığı iddia edilmez. Bundan sonra önce insan ve mekân çeşitliliği, sonra ifade varyasyonları ele alınacaktır.

## İlk teslim: BG01

## Sahne önizleme entegrasyonu

Güncel ek teslim: Okan/otopark, Hasan/çiftlik ve Orhan/oto pazarı üretildi ve seçime eklendi. Toplam 10 sahne için 30 mobil yerleşim kontrolü başarılı; aşağıdaki yedi sahne/21 kontrol kaydı önceki teslimdir. Kaynaklar, üretim istemleri ve kalan işler: [Ek mekânlar](SIMSARLIK_EK_MEKANLAR_2026-10-21.md).

Yedi sahne mevcut kompakt görüşme önizlemesine bağlandı: Murat, Levent/Bora (villa), Kerem/Cem (premium galeri), Kemal/Emre (apartman). Yeni adlar tasarım örneğidir. Üstteki seçim alanı yalnızca tasarım kontrol aracıdır; oyuncunun gerçek satıcısını değiştirmez. `scene` parametresi bağlantılarda korunur. Konuşma başlığı, balon ve yeni konuşma kayıtları seçilen adı gösterir.

Görsel yüklenirken veya yüklenemediğinde nötr zemin ve durum mesajı gösterilir; cevaplar çalışır. Geçersiz sahne değeri Murat'a döner. Araç/fiyat ve diyalog tüm sahnelerde ortak örnektir; premium sahnede Pejo görülmesi gerçek segment eşleştirmesi değildir. Ödeme/sonuç sayfaları hâlâ eski örnek senaryodur.

Doğrulama: `check-scenes.js` ile 7 sahne × 3 genişlik (320/360/390), 21 durumda yatay taşma yok, yedi seçim ve üç cevap var, görseller yükleniyor, JavaScript sayfa hatası yok. Elle teklif kabulü sonrası giriş kilidi, konuşmacı adı, zorla görsel yükleme hatası ve geçersiz sahne dönüşü denendi. Bunlar Chromium yerel önizleme testleridir; iOS/Android cihaz veya canlı oyun testi değildir. 390 px villa görünümü ayrıca görsel olarak incelendi.

Dosyalar: `docs/simsarlik-preview/scenes.js`, `revision.js`, `refinement.css`, `check-scenes.js`. UI Styling becerisi mevcut panelsiz tasarım ve odak görünürlüğünü korumak, Playwright becerisi yerleşim/hata kontrolleri için kullanıldı. Yeni bağımlılık ve canlı dağıtım yok.

Adım 6 hâlâ açık: kalan mekân/karakterler, ifade setleri, dağıtım optimizasyonu ve tüm sahnelerde büyük yazı/ekran okuyucu/cihaz doğrulaması. Adım 7 üretim diyalog motoru bu teslimde başlamadı.

Son ek: Kullanıcının aynı mekânlarda farklı insanlar isteğiyle villa, premium galeri ve apartman için birer alternatif satıcı üretildi. Bu üç mekânda artık ikişer insan seçeneği vardır (toplam altı birleşik sahne). Önceki dosyalar korundu. Dosyalar ve istemler: [Alternatif satıcılar](SIMSARLIK_ALTERNATIF_SATICILAR_2026-10-21.md). Bunlar yeni karakter kimlikleridir, önceki kişinin mimik varyasyonları değildir.

- Kaynak: `docs/simsarlik-preview/npc-sanayi-v2.png` içindeki onaylı sanayi sahnesi.
- Çıktı: `assets/images/brokerage/backgrounds/bg01-sanayi-v1.png`.
- Yerleşim: dikey tam ekran, karakter ve arayüz içermeyen ayrı mekân katmanı. Kaynak kadrajın oranı korunmuştur; önceki 1536×2048 önerisine zorla kırpılmamıştır.
- Üretim: yerleşik image_gen ile mevcut görsel düzenlendi; CLI/API anahtarı kullanılmadı. imagegen becerisinin mevcut varlığı koruma ilkesiyle yeni dosya oluşturuldu; kaynak dosyanın üzerine yazılmadı.
- Görsel kontrol: insan ve araç yok; görünür logo, plaka, filigran, konuşma balonu ve buton yok. Sanayi mimarisi, doğal gündüz ışığı ve sade renkler korunuyor. Karakterin kapattığı bölge yeniden oluşturulduğu için birebir mekân rekonstrüksiyonu iddiası yoktur.
- Bu dosya kaynak PNG'dir. Mobil sıkıştırma, bellek ölçümü, farklı ekran kırpımları ve cihaz testi henüz yapılmadı.

## Sonraki üretim

N03 Murat'ın nötr, memnun ve şüpheli ifadeleri üretildi. Kimlik, saç ve haki gömlek referansı korundu; küçük poz/kadraj farkları var. BG01 üzerinde hizalama ve ifade geçiş kontrolü henüz yapılmadı. Yüz ifadeleri gizli hasarın işareti olmayacak. Murat için kızgın ve anlaşmaya hazır ifadeleri ile diğer karakter/mekânlar kalan kapsamdır.

Hedef kapsam korunuyor: 6 mekân + 6 karakter × 5 ifade + 1 yedek zemin = 37 varlık. Şimdilik 1 kaynak arka plan ve 3 karakter ifadesi üretildi; tüm set veya Adım 6 tamamlanmış değildir. Güncel logo ve gerçek araç modelleri yeniden çizilmez.

## Murat — ilk üç ifade

- `assets/images/brokerage/characters/murat/neutral-v1.png`: nötr dinleme.
- `assets/images/brokerage/characters/murat/pleased-v1.png`: hafif memnuniyet.
- `assets/images/brokerage/characters/murat/skeptical-v1.png`: şüpheli/değerlendiren ifade.
- Üç dosya da 1024×1536 PNG, alfa kanallı. Dış alan örneklerinde alfa 0, gövde örneğinde 253 ölçüldü. Bu örnekleme tüm kenarların kusursuz olduğunu kanıtlamaz; açık/koyu sahne üstünde saç kenarı ve renk izi kontrolü kalan iştir.
- İlk üretimden sonra mimik/şeffaflık için bir düzeltme turu yapıldı. imagegen becerisine uygun olarak dosyalar ayrı varlıklar halinde saklandı, mevcut sahne üzerine yazılmadı.
- Kullanılan tüm istemler: [Murat üretim istemleri](SIMSARLIK_MURAT_GORSEL_ISTEMLERI.md). Yerleşik üretim aracı kullanıldı; canlı uygulamaya yayın yapılmadı.

## Kullanılan üretim istemi

```text
Use case: precise-object-edit. Asset BG01 for Sarı Araba mobile negotiation game, an empty industrial auto workshop background plate. Input image is the edit target and approved art-direction reference. Remove ONLY the man entirely, reconstruct the obscured workshop doorway, wall and concrete courtyard convincingly. Preserve the existing camera angle, garage architecture, roller shutter, subdued olive/gray earthy palette, natural overcast daytime lighting, concrete textures and quiet everyday Turkish industrial-estate atmosphere. Keep the image vertical, same full-frame portrait composition, no crop. Photorealistic, understated and professional, not glossy cinematic AI art. The reconstructed right-hand area must remain visually quiet enough for a separate waist-up character layer; upper-left supports a future speech bubble and bottom supports floating controls, but DO NOT draw any UI. No people anywhere, no cars or vehicles, no lettering, signage, logos, plates, watermark, speech bubbles, buttons or phone frame. Opaque background, not transparent. Output just one clean background plate.
```
