# Simsarlık arayüz düzenlemesi — 22 Ekim 2026

## Güncel cihaz sonucu — 23 Ekim 2026

Önceki bölümlerde açık bırakılan iPhone teklif ve satın alma testi tamamlandı. Aşağıdaki eski kayıtlar tarihsel durumu gösterir.

- Ortam: iPhone 17 Pro / iOS 26.5 simülatörü, yalnız anonim yerel Convex (`127.0.0.1:3220`), ayrı `qa_simsar_device` test hesabı. Canlıya dağıtım yok.
- Kompakt görüşme ekranında NPC yüzü konuşma balonu ve fiyat şeridiyle örtüşmüyor; üç konuşma seçeneği ekrana sığıyor.
- Sayısal ekran klavyesi gerçekten açıldı. Klavye tuşlarına dokunarak `740000` girildi; teklif alanı ve `Teklif ver` düğmesi klavyenin üzerinde görünür kaldı. Boşken düğme pasif, tutar girilince aktifti.
- Teklif gönderildi, satıcı kabul etti, klavye kapandı. `Anlaşmayı incele ve satın al` ardından ortak ikinci onay penceresi açıldı.
- `Vazgeç` denemesinde bakiye 2.000.000 ₺, satın alma ve araç sayısı sıfır kaldı.
- Yeniden onaylanınca 740.000 ₺ bedelle satın alma tamamlandı. Araç profilinde sahip `Cihaz Testi`, alış fiyatı 740.000 ₺; işlem kutlamasında `Ödendi · Garajına eklendi` görüldü.
- Profil → Garajım listesinden `Pejo 301` kartı ve `Garaj: 1/12` cihazda doğrulandı. Sunucuda tek satın alma kaydı, tek araç ve `purchased` oturumu doğrulandı.
- Son bakiye 1.432.000 ₺; satın alma sonrası seviye/başarım ödülleri de işlediğinden yalnız alış bedelinin çıkarıldığı değerle karşılaştırılmamalı.
- Sınır: yerel test verisinde gerçek 3D dosyası/kapak görseli tanımlı değil; garaj kartı varsayılan araç simgesini gösterdi. Bu test 3D varlık yüklemesini doğrulamaz. Android cihaz testi hâlâ açık.

## Uygulananlar
- İki sütunlu yetenek kartları: sarı üst çizgi, belirgin sarı `Yükselt · ücret` düğmesi, kısa açıklamalar.
- Yükseltme ve araç satın alma: uygulamanın ortak LocalizedAlert onay penceresi. İlk dokunuş ödeme yapmaz; ayrı onay gerekir. Tekrar denemelerde aynı istek kimliği korunur.
- Arama: bütçe, araç türü ve durum seçmeden doğrudan tüm havuzda arama; bakiye aramayı sınırlamaz.
- Bulunan araç: fiyatın altında `Pazarlığa başla` ve `Bu aracı geç`. Geçmek satın alma yapmaz; mevcut iptal işlemini kullanır. Bu seçenek bulunan araç aşamasındadır.
- Bekleme: tüm içerik alanını kaplayan koyu arka plan, büyük sarı saniye sayacı, hareketli arama göstergesi ve Simsarlık rozeti.
- Ana marka logosu değiştirilmedi; Simsarlık rozeti arama ekranına ve sağ menüye bağlandı.

## Doğrulama
- TypeScript kontrolü geçti.
- Arama istemcisi ve arama hook testleri: 21/21 geçti.
- iPhone 17 Pro simülatöründe sarı kart düğmeleri ve uygulamanın ortak ikinci onay penceresi görüntülendi. Onayı iptal edince bakiye 540.262 ₺ kaldı.
- Son kompakt kartların altı da iPhone ekranına sığdı. 700.400 ₺ fiyatlı araç, 540.262 ₺ bakiyeli test hesabında onayla geçildi; bakiye değişmedi. Geç düğmesi kaydırmadan görünür.
- Bekleme süresinden sonra hiçbir filtre seçmeden yeni arama başlatıldı. Yeni rozet, tam ekran koyu zemin, hareketli gösterge ve 51 saniyelik sayaç cihazda görüntülendi.
- Yeni satın alma onayının uçtan uca cihaz testi ve Android doğrulaması henüz yapılmadı.
- Canlı dağıtım yapılmadı; yalnız izole yerel test ortamı kullanıldı.

## Görsel üretim kaydı
- Yöntem: yerleşik image generation, şeffaf arka plan.
- Dosya: `assets/images/brokerage/brokerage-emblem-v1.png`

## Cihaz kontrolü devamı
- iPhone 17 Pro / iOS 26.5, izole yerel test ortamı: arama tamamlandı, fırsat açıldı, görüşme başlatıldı.
- Gözle kontrol tek dokunuşla `Rapor hazır` sonucuna ulaştı; önceki genel hata tekrarlanmadı.
- 2.000 oyun parası tutarlı kayıt sorgusu ayrı onay penceresinden başlatıldı; önce bekleme, ardından `Rapor hazır` görüldü.
- NPC yukarı taşındı; fiyat şeridi yüz yerine gövde üzerinde görüntülendi. Daraltılan konuşma balonu yeniden iPhone'da kontrol edildi: uzun cevapta yüzün sol kenarına hâlâ taşıyor. Yerleşim kabulü açık.
- Ücretli kayıt sorgusu sonrası ana sayfada bakiye 538.262 ₺ görüldü (önceki 540.262 ₺; ücret 2.000 ₺).
- Görüşmenin altındaki teklif alanı ilk görünümün dışında kaldı; Device Hub üzerinden kaydırma denemeleri görünümü değiştirmedi. Teklif alanına cihazdan erişim ve ardından satın alma onayı henüz doğrulanmadı.
- İnceleme panelinde üst boşluk ve 3D önizleme kaldırıldı; sonrasında panel üstündeki konuşma balonu da yalnız konuşma sekmesinde gösterilecek şekilde ayrıldı.
- TypeScript kontrolü ve ekspertiz/alıma ilişkin 46 test geçti. Bunlar uçtan uca cihaz satın alma testi yerine geçmez; satın alma cihaz testi hâlâ açık.
- Android: `platform-tools/adb` mevcut, bağlı cihaz yok. Emülatör binary ve AVD dizini yok. Android cihaz doğrulaması yapılamadı; test ortamı kurulmalı veya cihaz bağlanmalı.
- Prompt: Use case: logo-brand. Create a single polished mobile game feature emblem for car brokerage, for Turkish car trading game Sari Araba. Transparent background. Circular dark navy badge with restrained gold rim, central simplified white unbranded sedan and a gold car key, conveys finding cars and negotiating deals. Crisp bold silhouette legible at 48px, premium automotive game UI, navy #09212e, vivid yellow #ffd426, white and subtle metallic gold. No lettering, no words, no brand emblems, no watermark, no scenery, no tiny ornaments. Centered icon occupies 85% of square canvas. This is a new feature icon, not a replacement for the main game logo.
