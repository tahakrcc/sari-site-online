# Fotoğraf kontrolleri ve modal güvenli alanı

- İlan oluşturma ve fotoğraf stüdyosunda ortak `PhotoThumbnail` kullanılır. Önceki 20/24 birimlik, üst/sağ kenardan -5 taşan silme düğmeleri kaldırıldı. Silme kontrolü fotoğrafın altında normal akışta ve en az 44 birim yüksekliğinde; fotoğrafın kaçıncı olduğunu belirten erişilebilir etiketi var.
- Stüdyonun fotoğraf şeridi yeni kart yüksekliğine uyarlandı. İlan şeridinin yatay boşlukları kaydırılan içeriğe taşındı; ilk/son kart için içeride yer ayrılır.
- `wanted` ekranındaki “Aracımla Yanıtla” tam ekran modalına üst/alt/yan güvenli alan eklendi.
- Galeri yönetimindeki 3D ürün önizleme modalına üst/alt/yan güvenli alan eklendi.
- Normal ekranlarda üst alanı zaten kök `SystemStatusBar` ayırıyor; ortak başlığa ikinci kez üst boşluk eklenmedi.

## Doğrulama

- Genel kalite kontrolü: 179 dosyada 869 uygulama testi ve 20 Node testi başarılı. TypeScript, Expo 21/21, yönetim paneli derlemesi, ölçek ve diğer kontroller geçti.
- Klavye düzeni/modal ve fotoğraf yükleme odaklı mevcut testler: 4 dosyada 24/24 başarılı. Bunlar cihazdaki piksel yerleşimini doğrulamaz.
- iOS Expo export başarılı; yeni bileşen mobil pakete derleniyor.
- `git diff --check` başarılı.
- Açık simülatör yoktu. Gerçek cihazda çentik, küçük ekran, yatay kaydırma ve silme dokunuşu görsel testi yapılmadı; tüm ekran taşmalarının giderildiği iddia edilmiyor.

Yerel değişikliklerdir; yayınlanmadı.
