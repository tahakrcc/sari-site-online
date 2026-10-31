# Adım 2 — kullanıcı değişiklikleri

Çevre ve Bağlantılar altıncı yetenek olarak üç ana Simsarlık raporuna işlendi. Görüşme artık tam ekran AI sahnesi, üç konuşma seçeneği, geçmiş ve pazarlık açıldığında elle tutar girişi içeriyor. Pejo 301 yerel aday GLB dosyası gerçek WebGL görüntüleyicide açılıyor; parmak/fare ile döndürülebiliyor. Canlı katalog modeli olduğu iddia edilmez.

## Kanıt

- 390, 360, 320 genişliklerde üç değişen ekran: dokuz kontrolde yatay taşma yok; altı yetenek ve üç cevap mevcut.
- Model yükleme tamamlandı (`data-loaded=true`); ilgili ekran görüntüsü alındı.
- Konuşma başlamadan teklif alanı kilitli; fiyat konuşmasıyla açılıyor.
- Negatif tutar engellendi; 600.000 reddedildi; 680.000 karşı teklif aldı; 720.000 kabul edildi ve ayrı ödeme özetine 720.000 olarak aktarıldı.
- Kabulden sonra yeniden teklif girişi kapalı; gerçek ödeme/araç yaratımı yapılmadı.
- Tarayıcı sayfa hatası görülmedi. Testler yerel önizlemeye aittir; üretim NPC algoritmasını veya cihaz klavyesini doğrulamaz.
- Yeni anlaşma yolunda ekspertiz yapılmamış kabul edilir ve ödeme ekranı bunu açıklar. Mevcut statik ekspertiz ekranları bağımsız örneklerdir; canlı durum yönetimi değildir.

## AI sahne üretimi

Yerleşik image_gen kullanıldı; CLI/API kullanılmadı. Kaydedilen dosya: `npc-sanayi-v2.png`. Bu bir örnek sahnedir; tüm NPC görsel paketi değildir. Üretim yönergesi:

> Use case: photorealistic-natural. Create a portrait 9:16 mobile game background, no UI no text. A believable Turkish small auto workshop forecourt in soft overcast daylight, muted beige concrete, olive grey roller shutter, modest realistic environment, uncluttered. One fictional male car seller about 45, natural face and skin, short dark greying hair, light stubble, olive work overshirt over charcoal shirt, calm conversational expression. Stand to the RIGHT side, his head around 28 percent from top, upper body visible to 65 percent height. Leave the left upper half quiet empty for speech bubble overlays. Bottom 40 percent is subdued pavement and scene details to place UI over. Whole vertical canvas is continuous environment, no white margin, no panels, no lettering, no brands, no watermark. Professional restrained documentary photography, realistic proportions, not cartoon, no excessive cinematic blur. No cars necessary.

## Teslim

`index.html` güncel önizleme galerisi. `revizyon-v2-genel.png` üç değişen ekranın karşılaştırması. Kullanıcı görünüm onayı bekleniyor; oyun kodu ve canlı sistem değiştirilmedi. Adım 3'e geçilmedi.
