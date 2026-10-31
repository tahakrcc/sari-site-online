# Vitrin kaydetme ve yeniden deneme

- Fotoğrafı araca bağlama ve vitrine ekleme `setShowcasePhoto` içinde tek işlem oldu. İsteğe bağlı `addToShowcase` alanı eski istemcilerle uyumu korur.
- Aynı araç/fotoğraf tekrar gönderildiğinde işlem başarısız olmaz veya vitrin seçimini tersine çevirmez. Başka araca/hesaba ait kullanılmış fotoğraf kabul edilmez.
- Vitrinden çıkarma açıkça `selected: false` gönderir; kayıp yanıttan sonra tekrar çıkarma aracı geri eklemez. Eski toggle çağrıları desteklenir.
- Vitrin fotoğrafı ilan yükleme hattını kullanır: hazırlama ve doğrulanmış dosya tekrar kullanılır, yarım kalan yükleme sunucudan sorgulanarak sürdürülür.
- Stüdyo kapandığında fotoğraf sayfada tutulur. Hata halinde Tekrar dene/Vazgeç sunulur; bekleyen fotoğraf başka araç seçilerek yanlışlıkla ezilmez. Aynı anda ikinci işlem engellenir.
- Üç araçlık vitrin kapasitesi korundu. Dolu vitrinde başarısız ekleme fotoğrafı tüketmez; yer açıldıktan sonra aynı fotoğrafla devam edilir.

## Testler

- Genel kontrol: 179 dosyada 864 uygulama testi ve 20 Node testi başarılı.
- Son eklenen fotoğraf değiştirme testi dahil odaklı kontrol: 3 dosyada 19/19 başarılı.
- Vitrin testleri: kayıp yanıt tekrarı, dolu kapasitede işlemin geri alınması/yeniden deneme, anonim/başka hesap erişimi, çıkarma tekrarı, kapasite doluyken seçili aracın fotoğrafını değiştirme ve eski dosyanın temizlenmesi.
- Gerçek cihaz/stüdyo görsel testi yapılmadı. Bekleyen fotoğraf yalnızca bu sayfa oturumunda korunur; uygulama kapanınca kalıcı taslak olarak saklanmaz.

Yerel değişikliklerdir; canlıya dağıtılmadı. Sunucu değişiklikleri yeni istemciden önce yayınlanmalıdır.
