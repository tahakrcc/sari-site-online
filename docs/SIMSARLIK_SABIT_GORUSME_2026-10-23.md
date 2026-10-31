# Sabit görüşme tasarımı

Görüşme ekranı yeniden kuruldu: üstte kısa başlık/süre, ortada karakter ve konuşma balonu, altta sabit karar alanı. Teklif yazma ayrı modda; klavye için keyboard-controller kullanılıyor. Küçük ekran/büyük yazıda seçenekler Önceki/Sonraki ile gösteriliyor. Uzun satıcı metni sayfalara ayrılıyor.

Oyuncunun konuşma isteğinde en az bir saniye Düşünüyor durumu var. Sunucuya istek hemen gider; bekleme yalnız sunum katmanındadır. Başarılı ve yeni yanıt sonrası mevcut ses efekti kullanılır; ses ayarı kapalıyken veya ekran aktif değilken çalmaz. Sunucunun kabul/ret veya süre kuralları değiştirilmedi.

Kontrol: TypeScript ve 60 konuşma/ses testleri geçti. iPhone 17 Pro'da ana karar alanının kaydırmadan görünmesi, teklif alanına giriş ve vazgeçme kontrol edildi. Fiziksel ses duyumu ve yazılım klavyesi bu tur doğrulanmadı. Android ve büyük sistem yazısı cihaz testi yapılmadı. Uzun ekspertiz/satın alma ayrıntıları ve geçmiş ayrı sayfada hâlâ kaydırılabilir; tüm uygulama için sıfır kaydırma iddiası yok. Canlıya yayın yok.
