# Simsarlık — altı satıcının öfkeli tam sahneleri

## Kapsam

Murat'a ek olarak Emre, Kemal, Selim, Hasan ve Orhan için öfkeli tam sahneler üretildi. Mevcut normal sahneler korunmuştur. Bu çalışma yalnız öfke durumunu tamamlar; memnun, şüpheli ve anlaşmaya hazır durumların ayrı tam sahne setleri henüz tamamlanmış değildir.

## Dosyalar

Tüm yollar proje köküne göredir:

| Satıcı | Referans | Öfkeli çıktı |
|---|---|---|
| Murat | assets/images/brokerage/scenes/workshop-owner-v2.webp | assets/images/brokerage/scenes/workshop-owner-angry-v1.webp |
| Emre | assets/images/brokerage/scenes/apartment-owner-b-v1.webp | assets/images/brokerage/scenes/apartment-owner-b-angry-v1.webp |
| Kemal | assets/images/brokerage/scenes/apartment-owner-v1.webp | assets/images/brokerage/scenes/apartment-owner-angry-v1.webp |
| Selim | assets/images/brokerage/scenes/small-dealer-v1.webp | assets/images/brokerage/scenes/small-dealer-angry-v1.webp |
| Hasan | assets/images/brokerage/scenes/farm-owner-v1.webp | assets/images/brokerage/scenes/farm-owner-angry-v1.webp |
| Orhan | assets/images/brokerage/scenes/market-owner-v1.webp | assets/images/brokerage/scenes/market-owner-angry-v1.webp |

## Üretim

Yerleşik imagegen aracıyla her referans ayrı düzenlendi; CLI/API kullanılmadı. PNG sonuçları WebP kalite 88 olarak proje içine kaydedildi. Beş yeni dosya toplam yaklaşık 1,1 MiB. Her sonuç referansıyla görsel olarak karşılaştırıldı; kişi, kıyafet ve mekân tutarlılığı kontrol edildi. Üretken düzenleme piksel düzeyinde aynı arka plan garantisi vermez.

Beş yeni görsel için ortak tam istem:

> Use case: identity-preserve. Image 1 is the edit target, a full portrait photographic mobile game scene. Change ONLY the man's facial expression to visibly irritated, stern anger: eyebrows drawn together, tightened closed lips, serious direct gaze. Natural realistic anger, not shouting or caricature. CRITICAL preserve exactly the same man's identity, age, hair, head location, body pose, hands, clothing, entire background, lighting and camera framing. Keep the original tall aspect ratio and full scene; do not crop, move or resize the person. No writing, UI, watermark, new props or people. Output one edited full scene.

## Bağlantı ve doğrulama

- Altı satıcının her biri zorunlu bir angry varlığı taşıyan manifestte kayıtlı. Görüşme ekranı mevcut conversation.expression üzerinden bunları seçer.
- Bir varyant yüklenmezse aynı satıcının normal sahnesine, o da yüklenmezse genel arka plana döner.
- Gerçek manifestten altı çıktı için dosya çözümleme, WebP açılabilirliği, dikey oran, öfke seçimi, normale dönüş ve başarısız yüklemeden kurtarma test edildi.
- 64 ilgili test ve TypeScript kontrolü geçti.
- Bu turda iPhone/Android üzerinde altı satıcının tamamıyla gerçek konuşma testi yapılmadı. Önceki yerel sunucu güncelleme engeli bu görsel çalışmasında çözülmedi.
- Sunucu dağıtımı, canlı yayın veya mağaza yayını yapılmadı.
