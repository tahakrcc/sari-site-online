# Simsarlık merkezi — 24 Ekim 2026

- Büyük tanıtım kartları kaldırıldı; küçük rozet/bakiye, esnek harita görseli, tek ana işlem ve altta Yetenekler/Geçmiş bağlantıları eklendi.
- Arama, bulunan fırsat ve devam eden görüşme aynı merkezde farklı eylemler sunar. Arama sırasında sayaç ve hareketli yükleme göstergesi vardır; harita çizgileri şimdilik statiktir.
- Sağ menü Simsarlık kartı mevcut arama kancasını kullanır: sunucu zamanı, arka plandan dönüşte eşitleme, bağlantı yokken süre yerine bağlantı mesajı. Kapalı menüde durum noktası vardır.
- Yeni sorgu veya sunucu kodu eklenmedi. Canlıya yayın yapılmadı.

## Doğrulama

- TypeScript kontrolü geçti.
- Süre/durum ve mevcut arama kancası: 12 test geçti.
- Yerel 8083/3220 ortamında iPhone 17 Pro: yeni merkez ekranı kaydırmadan göründü; arama başlatıldı, ana sayfaya dönüldü, sağ menüde “Araç bulundu” durumu görüldü.
- Menü başlığının dikey esnemesi görsel kontrolde saptanıp düzeltildi.
- Android, büyük yazı ve küçük ekran testi yapılmadı. Yeni harita noktalarının hareket animasyonu henüz yok; arama hareketi yükleme göstergesidir.
- Bu turda gerçek bağlantı kesme/arka plana alma testi yapılmadı; mevcut zaman eşitleme mekanizması korundu.
