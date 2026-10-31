# Simsarlık — farklı satıcılar ve araç segmentleri

Kullanıcının onayıyla aynı kişinin ifade varyasyonlarından önce farklı insanlar/farklı mekânlar üretildi. Yerleşik image_gen kullanıldı. Bunlar kişi ve mekânın birlikte olduğu tam ekran kaynak sahnelerdir; şeffaf karakter veya insansız arka plan dosyası olarak sayılmazlar.

| Sahne | Görsel karakter | Kullanım yönü | Dosya |
|---|---|---|---|
| Villa | Gözlüklü, açık mavi gömlekli orta yaşlı özel satıcı | Üst segment özel satış | `assets/images/brokerage/scenes/villa-owner-v1.png` |
| Premium galeri | Koyu ceketli, genç, kısa sakallı satıcı | Üst segment galeri satışı | `assets/images/brokerage/scenes/premium-dealer-v1.png` |
| Apartman | Gri hırkalı, bıyıklı, ileri yaşta özel satıcı | Ekonomik/orta segment özel satış | `assets/images/brokerage/scenes/apartment-owner-v1.png` |

## Kontrol ve uygulama kuralları

- Üç dosya da açılabilir PNG, 948×1659 piksel. Kaynak boyutları sırasıyla 2.338.667, 2.128.812 ve 2.447.771 bayt; mobil dağıtım için henüz optimize edilmedi.
- Görsel kontrolde farklı yüz/kıyafet/mekânlar, tek kişi, araçsız ortam ve arayüzsüz kaynak doğrulandı. Yüzler sağda; sol üst konuşma alanı için açık bırakıldı. Gerçek ekran kırpımı ve yazı örtüşmesi ayrıca test edilecek.
- Kesin fiyat sınırları bu aşamada icat edilmez. Mevcut katalogdaki araç adaylarına yönetici uygun sahne/segment atar; üst segmentte villa/premium galeri ağırlığı artabilir. Aynı mekân tek bir model veya kesin fiyatı açığa çıkarmaz.
- Sahne, yaş, meslek, kıyafet veya gelir görünümü dürüstlük, taban fiyat veya gizli hasarı belirlemez. Pahalı araç ve lüks mekânda pert riski korunur. Kişilik altı mevcut aileden bağımsız atanabilir.
- Seçilen sahne görüşme boyunca sabit olmalı; uygulama yeniden açılınca başka insan/mekân seçilmemeli. Bu eşleşmenin backend/admin uygulaması bu teslimde yapılmadı.
- Villa ve premium galeri önceki altı mekân ailesine ek çeşitliliktir; sanayi, köy, otopark ve oto pazarı kapsamdan çıkarılmadı. Önceki 37 parçalık ayrıştırılmış hedefe bu birleşik sahneler tamamlanmış parçalar gibi eklenmez.

## Plana devam sırası

1. Bu üç sahneyi mevcut kompakt görüşme düzeninde küçük/büyük telefon kırpımıyla doğrulamak; yüz, balon ve cevaplar çakışmamalı.
2. Kalan farklı mekân/insanları tamamlamak; aynı adamın çok sayıda ifadesini üretmekten önce çeşitlilik sağlamak.
3. Onaylı karakterlerin ifade setleri, kaynak/dağıtım dosyaları ve görsel yüklenemediğinde yedek sahne.
4. Adım 6 görsel seti ve sahne kontrolleri kapanınca Adım 7 kişilikli diyalog/pazarlık uygulaması. Bu üç görsel Adım 6'nın tamamlandığı anlamına gelmez.

## Üretim istemleri

### villa

```text
Use case: photorealistic-natural. Create a full-screen portrait background scene for the Turkish mobile car-negotiation game Sarı Araba, vertical 1024x1792. One fictional male seller in his environment, candid professional natural photography, believable skin pores, fabric texture and everyday imperfections, restrained color grading, no glossy AI look. Eye-level camera. Seller stands on right half, head around upper third, framed from head to mid thigh, face fully visible, looking toward player with relaxed neutral expression. Leave quiet negative space in upper left for a future dialogue bubble and bottom quarter for floating game controls. Do NOT draw any UI, text, logos, signage, license plates, watermark or phone frame. No cars or vehicles anywhere: the game adds a separate actual 3D vehicle. No other people. No likeness to a celebrity. Natural plausible anatomy. Scene: upscale but believable modern Turkish villa driveway, cream travertine walls, dark timber garage door, restrained landscaped garden and warm gray stone paving, softly overcast afternoon. Seller: distinct 48-year-old man, receding dark hair neatly combed, clean shaven, long oval face, thin dark eyeglasses, light blue fine linen shirt with sleeves casually rolled, dark navy tailored trousers, understated wristwatch. Quiet confidence, private owner of an expensive vehicle, not a fashion advertisement. No olive overshirt or gray stubble. Architecture visible but not extravagant palace.
```

### premium-galeri

```text
Use case: photorealistic-natural. Create a full-screen portrait background scene for the Turkish mobile car-negotiation game Sarı Araba, vertical 1024x1792. One fictional male seller in his environment, candid professional natural photography, believable skin pores, fabric texture and everyday imperfections, restrained color grading, no glossy AI look. Eye-level camera. Seller stands on right half, head around upper third, framed from head to mid thigh, face fully visible, looking toward player with relaxed neutral expression. Leave quiet negative space in upper left for a future dialogue bubble and bottom quarter for floating game controls. Do NOT draw any UI, text, logos, signage, license plates, watermark or phone frame. No cars or vehicles anywhere: the game adds a separate actual 3D vehicle. No other people. No likeness to a celebrity. Natural plausible anatomy. Scene: premium boutique auto showroom interior, empty vehicle display space, large glazed windows, pale stone floor, slim dark ceiling beams, subtle warm recessed lighting, a simple walnut consultation desk in distant left background without clutter. Daylight dominates, realistic reflections. Seller: distinct 33-year-old man, short straight black hair with tidy side part, neatly trimmed short dark beard, broad angular face, navy blazer over cream crew-neck knit shirt, charcoal trousers. Professional approachable premium dealer, no tie, no glasses, not a stock-photo handshake pose. No vehicles even in reflections.
```

### apartman

```text
Use case: photorealistic-natural. Create a full-screen portrait background scene for the Turkish mobile car-negotiation game Sarı Araba, vertical 1024x1792. One fictional male seller in his environment, candid professional natural photography, believable skin pores, fabric texture and everyday imperfections, restrained color grading, no glossy AI look. Eye-level camera. Seller stands on right half, head around upper third, framed from head to mid thigh, face fully visible, looking toward player with relaxed neutral expression. Leave quiet negative space in upper left for a future dialogue bubble and bottom quarter for floating game controls. Do NOT draw any UI, text, logos, signage, license plates, watermark or phone frame. No cars or vehicles anywhere: the game adds a separate actual 3D vehicle. No other people. No likeness to a celebrity. Natural plausible anatomy. Scene: ordinary well-maintained Turkish neighborhood apartment entrance and small paved courtyard, modest beige stucco building, balcony railings, simple entrance door, a few potted plants and low boundary wall, soft daytime light. Seller: distinct 59-year-old man, mostly bald with short gray hair at sides, gray mustache but no beard, round face, medium build, light gray zip cardigan open over muted burgundy polo shirt, dark casual trousers. Friendly reserved everyday private owner of an affordable car. Dignified normal setting, not poverty caricature, not luxury. No glasses, no olive shirt.
```

