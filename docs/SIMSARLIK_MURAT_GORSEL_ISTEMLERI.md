# Murat — görsel üretim istemleri

## Poz düzeltmesi — memnun ve şüpheli V2

Yerleşik image_gen ile nötr V1 üzerinden iki ayrı düzenleme yapıldı; gerçek alfa istendi. Kaynak V1 dosyaları korunmuştur. Seçilen dosyalar: `assets/images/brokerage/characters/murat/pleased-v2.png` ve `skeptical-v2.png`; aynı adlarla WebP kopyaları mevcut. Önizleme artık bu iki V2 dosyasını kullanır.

Gövde silueti karşılaştırması: 1024×1536 kaynakta y=500..1535 bölgesi, alfa >127 maskeleri için nötrle kesişim/birleşim (IoU). Memnun V1 0,948405 → V2 0,994924; şüpheli V1 0,935746 → V2 0,997206. Bu yalnızca siluet örtüşmesi ölçümüdür; kıyafet piksel eşitliği, yüz kalitesi veya kusursuz animasyon garantisi değildir.

Memnun V2 istemi:

```text
Use case: identity-preserve. Input is the edit target, neutral Murat character cutout. Produce a minimally edited version of this exact image: change ONLY pixels within the facial expression region (eyebrows, eyes, cheeks, mouth). Keep the entire body, hands, clothing folds, hair silhouette, head angle, head placement, neck, framing, scale, lighting and outline exactly as input. Same 1024x1536 canvas. Actual transparent alpha outside character, not a visible dark matte. Photorealistic, restrained, natural. Do not move or resize any part of the man, do not add scene, text, logos or props. A subtle pleased expression with softened eyes and a small closed-mouth smile, less emphatic than a completed deal.
```

Şüpheli V2 istemi:

```text
Use case: identity-preserve. Input is the edit target, neutral Murat character cutout. Produce a minimally edited version of this exact image: change ONLY pixels within the facial expression region (eyebrows, eyes, cheeks, mouth). Keep the entire body, hands, clothing folds, hair silhouette, head angle, head placement, neck, framing, scale, lighting and outline exactly as input. Same 1024x1536 canvas. Actual transparent alpha outside character, not a visible dark matte. Photorealistic, restrained, natural. Do not move or resize any part of the man, do not add scene, text, logos or props. A skeptical evaluating expression with slightly tightened brow and lips, without rotating or tilting the head, no anger.
```

## Ek teslim — kızgın ve anlaşmaya hazır

Yerleşik image_gen, iki ayrı düzenleme çağrısı, `transparent_background: true`. Referans/düzenleme hedefi: `assets/images/brokerage/characters/murat/neutral-v1.png`. Önceki dosyalar korundu. Yeni kaynaklar `angry-v1.png`, `deal-ready-v1.png`; aynı klasörde hafif `.webp` kopyaları var.

Kızgın istemi:

```text
Use case: identity-preserve. Input image is the edit target: Murat neutral transparent character sprite for Turkish car trading game. Change ONLY facial expression, preserving exact character identity, hair silhouette, head position and angle, neck, body silhouette, every clothing fold, hand positions, pose, size and framing. Output same 1024x1536 portrait transparent PNG with actual alpha background. Do not reproduce dark RGB matte as visible background. No scene, text, graphics, new objects, gestures or camera changes. Natural photographic understated expression. Expression: restrained displeasure during negotiation, brows lowered and drawn together, lips pressed closed, firm gaze. No shouting, no caricature; body remains perfectly unchanged.
```

Anlaşmaya hazır istemi:

```text
Use case: identity-preserve. Input image is the edit target: Murat neutral transparent character sprite for Turkish car trading game. Change ONLY facial expression, preserving exact character identity, hair silhouette, head position and angle, neck, body silhouette, every clothing fold, hand positions, pose, size and framing. Output same 1024x1536 portrait transparent PNG with actual alpha background. Do not reproduce dark RGB matte as visible background. No scene, text, graphics, new objects, gestures or camera changes. Natural photographic understated expression. Expression: ready to agree, relaxed eyebrows, warm direct gaze and a restrained confident closed-mouth smile. No handshake, no nod or head movement; body remains perfectly unchanged.
```

Her iki çıktı 1024×1536, alfa kanallı. Köşe alfa 0, gövde örneği 253. Kaynaklar sırasıyla 2.004.545 ve 2.011.417 bayt; WebP kopyaları 118.726 ve 121.422 bayt. Açık zemin ve sanayi üzerinde 390 px görünümleri incelendi. Yüz, kıyafet ve genel duruş tutarlı görünüyor; piksel düzeyinde aynı poz iddiası yoktur. Önceki memnun/şüpheli varyantlarda bilinen küçük kadraj farkları sürüyor.

Yerleşik image_gen kullanıldı. Her ifade ayrı çağrıyla üretildi, ardından ifade/şeffaflık düzeltmesi yapıldı. Kaynak kimlik: `docs/simsarlik-preview/npc-sanayi-v2.png`. Sonuçlar `assets/images/brokerage/characters/murat/` klasöründe; ilk denemeler üretim varlığı olarak seçilmedi.

### neutral

İlk üretim:

```text
Use case: identity-preserve. Input image: identity and wardrobe reference for Murat, the fictional man in the supplied approved game scene. Produce ONE photorealistic isolated mobile-game NPC sprite, genuine transparent alpha background. Preserve this exact man's identity, salt-and-pepper short hair, stubble, age, skin texture, olive overshirt with rolled sleeves and charcoal t-shirt, dark trousers. Natural soft overcast light matching reference, no glossy beauty retouching. Vertical 1024x1536 composition, centered head-to-upper-thigh portrait, entire head, both shoulders and elbows fully within canvas with 8 percent transparent side margin. Standing relaxed at slight three-quarter angle facing viewer, hands resting inside trouser pockets, shoulders level. No workshop, floor, objects, text, UI, logos, watermark, fake checkerboard, background shadows. Keep subtle everyday Turkish auto-trader character, natural believable anatomy. Expression: neutral attentive listening, relaxed eyebrows, closed relaxed mouth, no smile.
```

Düzeltme:

```text
Edit target: the supplied character portrait. Make a production-ready transparent cutout, NOT a studio portrait. Delete ALL dark/brown background and ALL soft halos outside the exact silhouette; every outside pixel should be fully transparent. Keep the person solid opaque with crisp natural hair edges. Preserve exact face identity, hairstyle, clothing, pose, body position and 1024x1536 canvas. Change only the facial expression as follows: Neutral listening: mouth relaxed and straight, not smiling, brows relaxed. No props, no text, no shadows outside silhouette, no colored background. Genuine alpha transparency.
```

### pleased

İlk üretim:

```text
Use case: identity-preserve. Input image: identity and wardrobe reference for Murat, the fictional man in the supplied approved game scene. Produce ONE photorealistic isolated mobile-game NPC sprite, genuine transparent alpha background. Preserve this exact man's identity, salt-and-pepper short hair, stubble, age, skin texture, olive overshirt with rolled sleeves and charcoal t-shirt, dark trousers. Natural soft overcast light matching reference, no glossy beauty retouching. Vertical 1024x1536 composition, centered head-to-upper-thigh portrait, entire head, both shoulders and elbows fully within canvas with 8 percent transparent side margin. Standing relaxed at slight three-quarter angle facing viewer, hands resting inside trouser pockets, shoulders level. No workshop, floor, objects, text, UI, logos, watermark, fake checkerboard, background shadows. Keep subtle everyday Turkish auto-trader character, natural believable anatomy. Expression: quietly pleased, slight friendly closed-mouth smile, gently softened eyes; no broad grin or visible teeth.
```

Düzeltme:

```text
Edit target: the supplied character portrait. Make a production-ready transparent cutout, NOT a studio portrait. Delete ALL dark/brown background and ALL soft halos outside the exact silhouette; every outside pixel should be fully transparent. Keep the person solid opaque with crisp natural hair edges. Preserve exact face identity, hairstyle, clothing, pose, body position and 1024x1536 canvas. Change only the facial expression as follows: Visibly pleased with an offer: distinct warm closed-mouth smile lifting BOTH mouth corners and cheeks, eyes gently smiling. Still restrained and realistic. No props, no text, no shadows outside silhouette, no colored background. Genuine alpha transparency.
```

### skeptical

İlk üretim:

```text
Use case: identity-preserve. Input image: identity and wardrobe reference for Murat, the fictional man in the supplied approved game scene. Produce ONE photorealistic isolated mobile-game NPC sprite, genuine transparent alpha background. Preserve this exact man's identity, salt-and-pepper short hair, stubble, age, skin texture, olive overshirt with rolled sleeves and charcoal t-shirt, dark trousers. Natural soft overcast light matching reference, no glossy beauty retouching. Vertical 1024x1536 composition, centered head-to-upper-thigh portrait, entire head, both shoulders and elbows fully within canvas with 8 percent transparent side margin. Standing relaxed at slight three-quarter angle facing viewer, hands resting inside trouser pockets, shoulders level. No workshop, floor, objects, text, UI, logos, watermark, fake checkerboard, background shadows. Keep subtle everyday Turkish auto-trader character, natural believable anatomy. Expression: mildly skeptical considering an offer, brows drawn together slightly, closed lips, thoughtful gaze; not angry, sinister or exaggerated.
```

Düzeltme:

```text
Edit target: the supplied character portrait. Make a production-ready transparent cutout, NOT a studio portrait. Delete ALL dark/brown background and ALL soft halos outside the exact silhouette; every outside pixel should be fully transparent. Keep the person solid opaque with crisp natural hair edges. Preserve exact face identity, hairstyle, clothing, pose, body position and 1024x1536 canvas. Change only the facial expression as follows: Clearly skeptical about an offer: absolutely no smile, lips pressed together, slight asymmetric raised eyebrow and gently furrowed brow, evaluating gaze. Not angry. No props, no text, no shadows outside silhouette, no colored background. Genuine alpha transparency.
```
