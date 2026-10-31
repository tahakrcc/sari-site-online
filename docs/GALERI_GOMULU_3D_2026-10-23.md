# Galeri binasının uygulama içine alınması

- Galerinin mevcut V2 zemin/üst kat/çatı modelleri, 3 geometri dosyası ve 10 dokusu `assets/gallery-building/` içine alındı. Toplam 16.386.755 bayt (yaklaşık 16,4 MB, sıkıştırma öncesi).
- Metro statik `require` kayıtları bu 16 dosyayı iOS ve Android paketine dahil eder. `.bin` asset uzantısı tanımlandı. Ham araç modelleri ve EAS dışlama kuralları değiştirilmedi.
- Galeri kaynak okuyucusu SHA-256 kimliğine göre önce paketlenmiş dosyayı kullanır; uzak CDN indirmesi bu sürümdeki bina için gerekmez. Bilinmeyen gelecek kaynaklar eski doğrulamalı önbellek yolunu kullanır.
- Yerel dosyanın boyutu ve SHA-256 doğrulanır. Bozuk paket dosyası sessizce ağdan değiştirilmez; hata yolu korunur. Bina parçalarının ve dokuların içeriği değiştirilmedi.
- 26 hedefli test geçti: paket bütünlüğü, tüm glTF bağımlılıkları, ağ indirmesi kapalıyken yerel kaynak kullanımı, bozuk dosya reddi, önbellek ve WebView entegrasyon regresyonları. TypeScript kontrolü geçti.
- iOS ve Android üretim JS/asset export'u başarılı: her iki çıktı için 16 galeri dosyası export varlık listesinde mevcut. Bu işlem mağaza build'i veya yayın değildir.
- Bu değişiklik bina indirme beklemesini kaldırır; WebView kurulumu, sahne ayrıştırma, GPU/doku hazırlığı ve galerideki oyuncu araçlarının yüklenmesi ayrı maliyetlerdir. Yeni paketle cihazda ilk açılış süresi henüz ölçülmedi. Uygulamanın tümü için çevrimdışı çalışma iddiası yoktur.
- Galeri açılış koşulunu 100 tamamlanan satış yapma kararı bu değişiklikte uygulanmadı; yalnız 3D paketleme ele alındı. Canlı dağıtım yapılmadı.
