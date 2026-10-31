# Ek mekânlar — otopark, çiftlik ve oto pazarı

Yerleşik image_gen ile üç ayrı insan/mekân sahnesi üretildi. imagegen becerisiyle kaynaklar ayrı kaydedildi; mevcut görseller korunmuştur.

## Okan · Otopark

Dosya: `assets/images/brokerage/scenes/parking-owner-v1.png`

```text
Use case: photorealistic-natural. One fictional male NPC seller in a realistic Turkish setting for a mobile car negotiation game. Vertical portrait 1024x1792. Natural understated documentary photography, realistic skin/fabric, soft daylight, no cinematic glow or beauty retouching. Single man at right side, head near upper third, face fully visible, relaxed standing head to knees, looking at viewer. Leave quiet upper-left space for future speech bubble and lower area for controls. No actual UI, no text, readable signs, logos, watermark, cars, motorcycles, tractors, license plates or other people. Full opaque environment. Setting: simple open-air urban parking lot, empty marked spaces, low concrete wall, trees and modest office building in distance, overcast daylight. Man: 31, lean build, very short buzz-cut dark hair, clean shaven, angular face, beige lightweight bomber jacket over muted dark teal t-shirt and charcoal jeans. Attentive slightly hurried but neutral, hands relaxed in pockets. Distinct face, not a celebrity.
```

## Hasan · Köy / çiftlik

Dosya: `assets/images/brokerage/scenes/farm-owner-v1.png`

```text
Use case: photorealistic-natural. One fictional male NPC seller in a realistic Turkish setting for a mobile car negotiation game. Vertical portrait 1024x1792. Natural understated documentary photography, realistic skin/fabric, soft daylight, no cinematic glow or beauty retouching. Single man at right side, head near upper third, face fully visible, relaxed standing head to knees, looking at viewer. Leave quiet upper-left space for future speech bubble and lower area for controls. No actual UI, no text, readable signs, logos, watermark, cars, motorcycles, tractors, license plates or other people. Full opaque environment. Setting: tidy rural Turkish farm courtyard, low warm stone wall, old modest tile-roof building, wooden gate, olive trees, dry light gravel ground, no animals or machinery. Man: 62, weathered narrow face, short silver hair, full neatly kept white beard, dark brown sleeveless work vest over blue small-check cotton shirt, dark trousers. Calm welcoming face without caricature, dignified rural private seller. Hands resting naturally at sides.
```

## Orhan · Oto pazarı

Dosya: `assets/images/brokerage/scenes/market-owner-v1.png`

```text
Use case: photorealistic-natural. One fictional male NPC seller in a realistic Turkish setting for a mobile car negotiation game. Vertical portrait 1024x1792. Natural understated documentary photography, realistic skin/fabric, soft daylight, no cinematic glow or beauty retouching. Single man at right side, head near upper third, face fully visible, relaxed standing head to knees, looking at viewer. Leave quiet upper-left space for future speech bubble and lower area for controls. No actual UI, no text, readable signs, logos, watermark, cars, motorcycles, tractors, license plates or other people. Full opaque environment. Setting: quiet edge of an outdoor used-car market before opening, empty paved display bays with faded white lines, plain corrugated-metal shade canopy and low utilitarian booths without signs, distant trees. No vehicles anywhere. Man: 44, broad build, shaved bald head, dark short mustache and no beard, thick eyebrows, long rectangular face, unbranded dark burgundy zip jacket over black polo and dark gray trousers. Reserved firm neutral expression, not sinister. Arms naturally relaxed, no crossed arms.
```

## Kontrol

Üçü de önizlemedeki seçim listesine eklendi. Toplam 10 sahne × 320/360/390 genişlikte 30 yerleşim kontrolü geçti: yatay taşma yok, görseller yükleniyor, üç cevap ve on seçim mevcut. JavaScript sayfa hatası yok. Teklif sonrası kilit, Orhan konuşmacı adı, görsel hatasında devam ve geçersiz sahnede Murat'a dönüş yeniden geçti. Bunlar Playwright ile Chromium önizleme testleri; gerçek cihaz veya canlı backend kanıtı değildir.

İfade setleri, küçük galeri, dosya optimizasyonu ve cihaz/erişilebilirlik doğrulaması hâlâ tamamlanmadı. Adım 6 kapanmadı; Adım 7 motoru bu çalışmada değiştirilmedi.

