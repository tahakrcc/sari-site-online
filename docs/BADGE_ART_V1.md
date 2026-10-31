# Rozet görselleri v1

Oyundaki **17 takılabilir rozet** ve ayrı sistemdeki **5 haftalık lig amblemi** için 22 ayrı görsel imagegen ile üretildi. Kaynaklar `assets/images/badges-v1/` klasöründe 256 × 256, şeffaf ve paletli PNG olarak tutulur. Toplam dosya boyutu 2.667 KiB'den 726 KiB'ye indirildi (yaklaşık %73). Ham üretimler mobil paket boyutunu artırmamak için projeye eklenmedi.

Ortak üretim yönergesi: *Premium automotive mobile game collectible, centered front-facing metal-and-enamel medal or shield, compact silhouette legible at small size, crisp bevels, studio highlights, transparent background; no lettering, numerals, logo, watermark or scene.* Her görselde buna aşağıdaki konu ve nadirlik paleti eklendi.

| Nadirlik | Adet | Rozetler ve görsel konusu |
| --- | ---: | --- |
| Yaygın · bronz/krem | 4 | İlk Satış: otomobil anahtarı; Piyasa Isındı: alevli teker; Galeri Sahibi: galeri cephesi; Güvenilir Satıcı: doğrulanmış tokalaşma |
| Sıra dışı · gümüş/lacivert | 3 | Tanınan Satıcı: megafon; Haftanın Üçüncüsü: bronz podyum; Uzman Tüccar: sözleşme ve anahtar |
| Nadir · altın/mavi | 4 | Pazar Ustası: teker ve defne; Kâr Ustası: yükselen grafik; Haftanın İkincisi: gümüş kupa; Büyük Oyuncu: elmas ve teker |
| Destansı · altın/mor | 4 | Haftanın Lideri: zafer kupası; Haftanın Galerisi: taçlı galeri; Efsane: taçlı yarış tekeri; Albüm Ustası: araç fotoğraf albümü |
| Efsanevi · platin/mor/altın | 1 | Efsane Galerici: elmaslı galeri arması |
| Özel · siyah/platin/kırmızı | 1 | Sistem Yöneticisi: dişli ve anahtar delikli kalkan; yalnızca yönetici hesabı |

Haftalık lig amblemleri ayrıca Bronz, Gümüş, Altın, Platin ve Efsane olmak üzere **5 kademedir**. Aynı kalkan formunu kullanır; kademe yükseldikçe malzeme ve merkez sembolü değişir.

Takılabilir rozetler `components/ui/BadgeChip.tsx`, haftalık lig amblemleri `components/ui/LeagueEmblem.tsx` üzerinden görüntülenir. Nadirlik ve statik görsel eşleştirmesi `data/badgeVisuals.ts` içindedir. Mevcut rozet kazanma ve takma kuralları değiştirilmedi.
