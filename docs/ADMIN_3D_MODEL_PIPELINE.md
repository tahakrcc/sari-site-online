# Admin 3D model hattı

Yeni araç modelleri web admin panelindeki **Marka / Model & 3D Ekle** ekranından yüklenir.

## Zorunlu işlem sırası

1. İstemci yalnızca `.glb` uzantısını, 80 MB ham dosya sınırını ve GLB 2.0 başlığını kabul eder.
2. Dosya Convex Storage'a geçici ham dosya olarak yüklenir.
3. Convex Node action dosyayı yeniden doğrular ve içinde en az bir mesh bulunduğunu kontrol eder.
4. glTF Transform ile yinelenen/gereksiz veriler temizlenir; dokular `sharp` ile WebP'ye çevrilir ve en fazla 1024×1024 yapılır.
5. Draco uygulanmaz. Böylece eski model setinin mobil uyumluluk profili korunur.
6. Optimize çıktı 12 MB'ı aşarsa kayıt reddedilir. Başarılıysa ham dosya silinir, optimize dosya slug'a bağlanır ve işlem admin denetim günlüğüne yazılır.

Profil adı: `gltf-transform:webp-1024:no-draco`

Model değiştirilirken önceki dosya silinmez; `vehicleModelVersions` kaydıyla
korunur. Eski quiz oturumları ve geri dönüş bu storageId'yi kullanabilir.
Geçici yükleme temizliği de aktif/arşivlenmiş dosyaları atlar. R2 pilot hazırlığı
ve değişmez dosya anahtarı kuralları: [R2_MODEL_PILOT.md](R2_MODEL_PILOT.md).

Eski `models-dist` dosyaları da `scripts/optimize-models.sh` üzerinden WebP 1024 ve Draco kapalı olarak üretilmiştir. Yeni admin hattı aynı doku/sıkıştırma profilini sunucu tarafında zorunlu uygular.

## Katalog davranışı

- Katalog kaydı yalnızca kayıtlı bir optimize 3D slug'ına bağlanabilir.
- Marka + model karşılaştırması büyük/küçük harfe duyarsızdır ve yinelenen kayıt engellenir.
- Düzenleme ekranı kayıtlı optimize dosyayı önizler ve boyut/işlem profilini gösterir.
- Katalog modeli silinince fotoğrafları temizlenir. 3D dosya başka katalog kaydı,
  araç veya ilanda kullanılıyorsa aktif kalır; kullanılmıyorsa bağlantısı kaldırılıp
  dosyası sürüm arşivinde korunur. Eski quiz oturumları için fiziksel dosya silinmez.
- Mobil admin araç üretim ekranı statik kod listesini değil canlı `vehicleCatalog` tablosunu kullanır.
