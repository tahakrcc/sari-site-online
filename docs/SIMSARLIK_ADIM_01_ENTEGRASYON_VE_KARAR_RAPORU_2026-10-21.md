# Simsarlık — Adım 1: Entegrasyon ve karar raporu

Tarih: 21 Ekim 2026

Durum: Kaynak incelemesi ve mevcut akışların hedefli testleri tamamlandı. Kullanıcının 21 Ekim 2026 tarihli “devam” mesajıyla aşağıdaki karar seti başlangıç profili olarak kabul edildi ve Adım 2'ye geçildi. Ekonomi kalibrasyonu ve yayın doğrulaması bu onayla tamamlanmış sayılmaz. Aşağıdaki “öneri/onaya sunulan” ifadeleri ilk sunumun kaydıdır; onay durumu bu satırdan izlenir.

Bu belge, `SIMSARLIK_TAM_KAPSAM_UYGULAMA_RAPORU_2026-10-21.md` belgesinin uygulama öncesi entegrasyon ekidir. Kapsam daraltılmaz. Bu adımda oyun kodu, veritabanı, admin ayarı veya canlı ortam değiştirilmedi. Kaynak incelemesi canlı ortam doğrulaması değildir.

## 1. Sabit ürün kuralları

1. Ana giriş sağdaki açılır/kapanır menüde Simsarlık düğmesidir.
2. Oyuncu Araba Ara ile başlatır. Normal arama günün özel saatlerine bağlı değildir.
3. Arama arka planda devam eder. Aynı oyuncunun aynı anda tek aktif araması/fırsatı olur.
4. NPC, mekân, araç ve aracın gerçek kondisyonu sunucuda sabitlenir. Uygulamayı yeniden açmak sonucu değiştirmez.
5. Görüşme, ön plandaki karakter, arka plan, başının yakınında konuşma balonu ve üç cevap seçeneğiyle ilerler.
6. Kişilik, dürüstlük ve sabır ayrı özelliklerdir. Görsel görünüm tek başına dürüstlük göstergesi değildir.
7. Satıcı beyanı, gerçek durum ve oyuncunun öğrendikleri ayrı kayıtlardır.
8. Alım ve altı yeteneğin geliştirilmesi mevcut oyun parasıyla yapılır.
9. Özel saatler sadece seçilebilecek araç havuzunu etkiler. Özel araç temiz veya kârlı olmak zorunda değildir.
10. Araç satın alındıktan sonra hasarı yeniden çekilmez. Onarım, geçmiş pert kaydını silmez.

## 2. Güncel bağlantı haritası

| Alan | Kaynakta görülen davranış | Simsarlık kararı |
|---|---|---|
| Sağ menü | `components/ui/HomeShortcutRail.tsx`: üç giriş, üç animasyon değeri, sabit yerleşim | Dördüncü giriş; listeye bağlı animasyon/ölçü, küçük ekran ve güvenli alan kontrolü. Fırsat rozeti “alınabilir ödül” diye okunmayacak. |
| Etkinlik hatırlatmaları | `hooks/useActivityReminders.ts` mevcut etkinlik durumlarını topluyor | Simsarlık durumu ayrı hesaplanacak; quiz ödülleriyle karıştırılmayacak. |
| Harcanabilir bakiye | `convex/lib/balance.ts`, `shared/economyPrivileges.ts` | Ortak bakiye yardımcısı korunacak; rezervler ikinci kez düşülmeyecek. Owner ve admin rolündeki `admin_tk` hesabının sınırsız ekonomi ayrıcalığı, normal oyuncu testinin yerine geçmeyecek. |
| Ekonomi ölçeği | `shared/economyConfig.ts`: başlangıç 1.000.000, galeri kuruluşu 500.000, günlük para ödülleri 15.000–100.000 | Eğitim/ekspertiz maliyetleri bu ölçeğe göre önerildi; dengeli olduğu henüz kanıtlanmadı. |
| Kapasite | `convex/lib/trade.ts`, `galleryInventoryCapacity`: galerisi olmayanda 12; galeride mevcut kapasite; aktif ilandaki araçlar doluluğa dahil değil | Aynı yardımcı ödeme anında kullanılacak. Yeni ve farklı bir garaj sayacı oluşturulmayacak. |
| Alım | `convex/purchases.ts`, `convex/lib/trade.ts`: bakiye, kapasite, XP, alım sayısı, haftalık etkinlik, başarımlar, sahiplik ve işlem kaydı | Ortak alım sonuçları korunacak; NPC'ye özel, tek işlemde tamamlanan bir satın alma yolu eklenecek. |
| Doğrudan satış | `settleDirectSale` kaynak türü `direct`; işlem kaydında satıcı türü `player` sabit | NPC için değiştirmeden çağrılmayacak. NPC sistem satıcısı olarak kaydedilecek; sahte oyuncu hesabı veya sahte halka açık ilan üretilmeyecek. |
| Sahiplik/album | `convex/lib/vehicleOwnershipEvents.ts`: albüm hakkı `sale`/`trade` geçişlerinde | Yeni kaynak etiketi albüm hakkını yanlışlıkla kesmeyecek. Ticari edinim semantiği ile NPC köken bilgisi ayrılacak. |
| Türetilmiş kayıtlar | `convex/functions.ts`: araç, işlem ve teklif tetikleyicileri | Mevcut sarmalanmış işlemler ve metrik yardımcıları kullanılacak; galeri yerleşimi, düello garajı ve geçmiş güncel kalacak. |
| Hasar | `convex/schema.ts` içindeki `vehicleConditions`, `convex/lib/vehicleDamage.ts` | Mevcut kondisyon yeniden kullanılacak; kalıcı geçmiş, yapısal durum ve beyan/gerçek kilometre ayrımı eklenecek. |
| Onarım | `convex/vehicles.ts`: başarılı onarım mevcut `damageClass` değerini `none` yapıyor | Mevcut hasar ile geçmişteki en ağır hasar ayrı olacak. Yeni geçmiş alanı onarımla temizlenmeyecek. |
| Ekspertiz | `convex/inspections.ts`, `convex/lib/inspection.ts`: ilana bağlı istek, tamamlanırken ücret ve rapor | Özel fırsata yetkilendirilmiş istek gerekir. Mevcut raporun kapsamı genişletilmeden “pert dahil tam kontrol” denmeyecek. |
| Acil ilan pazarlığı | `convex/emergencyListings.ts`: seçenekler, ayarlar ve zamanlama örneği mevcut | Desenlerden yararlanılacak; herkese açık ilan akışı özel NPC görüşmesi yerine kullanılmayacak. |
| Admin | `convex/lib/admin.ts`: rol yanında geçerli doğrulanmış web oturumu kontrolü | Tüm yönetim yazmaları aynı kontrolü kullanacak; taslak/yayın ve tam değişiklik sürümü ayrıca tutulacak. |
| Bildirim açma | `components/PushRegistrar.tsx`: bildirim URL'si varsa uygulama içi yönlendirme, yoksa bildirimler ekranı | Sahipliği kontrol edilen görüşme yolu; süresi dolmuş içerik için sonuç ekranı. Eski istemci uyumu yayın kapısında doğrulanacak. |
| Araç yaşam döngüsü | `convex/lib/vehicleLifecycle.ts`: oyuncu araçlarında günlük kullanım ve kaza işleme | Arama sonucundaki özel taslak araç oyuncu filosuna erken eklenmeyecek. Alımdan sonra normal yaşam döngüsüne girecek. |

## 3. Uygulamadan önce kapatılması gereken açıklar

### 3.1 Kalıcı pert geçmişi

Mevcut kondisyon alanı güncel hasarı ifade ediyor. Onarım sonrasında geçmiş pert durumunu tek başına bu alandan çıkarmak mümkün değil. Geçmiş olay kayıtları bulunsa da kalıcı ve sorgulanabilir geçmiş özeti ayrıca gerekli.

Öneri: mevcut hasar sınıfına ek olarak geçmiş en ağır hasar, pert geçmişi, yapısal işlem bilgisi ve bu bilginin kaynağı tutulmalı. Eski araçlar için kanıt yoksa “bilinmiyor” kullanılmalı; otomatik olarak temiz sayılmamalı. Eski kayıtların doldurulması ve sonraki satış ekranlarına aktarımı ayrı test edilmeli.

### 3.2 Pert onarımı garanti değil

Mevcut `totalLossRepairChance` hesabında hasarlı parça sayısına göre başarı olasılığı %55, %35 veya %15. Sonuç araç/hasar sürümüne bağlı; yeniden deneyerek farklı sonuç alınmıyor. Başarısız denemede tamir bedelinin %10'u teşhis ücreti oluyor; aynı hasar sürümü için ikinci başarısız deneme yolu engelleniyor. İşleme girebilmek için tam bedel yeterliliği aranıyor.

Bu davranış bu adımda değiştirilmeyecek. Bilgi edinilmişse satın alma özetinde onarımın garantili olmadığı, olası maliyet ve parça/hurda seçeneği gösterilecek. Kusur bilinmiyorsa kesin teşhis sızdırılmadan “incelenmedi” uyarısı verilecek.

### 3.3 Gerçeklik üretimi ve gizlilik

Genel `synthesizeCondition` yeni hasarlı parça ve ağır/pert hasar üretmek için yeterli değil. Simsarlık kendi doğrulanmış gerçeklik kaydını oluşturacak; satın alma bu kaydı aynen aktaracak. Eksik gerçeklik sessizce temiz araç üretmeyecek, işlemi güvenle durduracak.

Özel kayıtlar; oyuncu kimliği, arama kimliği, içerik/ayar sürümü, sabit araç gerçekliği, beyan ve öğrenilen bilgilerle ilişkilendirilecek. Sadece görünür alanlar istemciye dönecek. Gizli kabul fiyatı, dürüstlük ve gerçek hasar yanıt içinde saklanmayacak.

### 3.4 Satın alma ve muhasebe

Ödeme sırasında görüşme sahibi, hesap işlem uygunluğu, süre, kabul edilmiş fiyat, bakiye, kapasite ve satın alınmamış olma tekrar doğrulanacak. Tek işlemde para, araç, kondisyon, sahiplik, istatistikler, işlem geçmişi ve görüşme sonucu kaydedilecek. Tekrar istek önceki sonucu döndürecek.

Mevcut satıcı muhasebesindeki edinme fiyatı bütün ekspertiz ve onarım giderlerini kapsayan bir maliyet defteri değil. Simsarlık giderleri ayrı izlenecek: araç bedeli, tamamlanmış incelemeler, sonraki onarımlar ve satış giderleri. “İndirim” kâr olarak gösterilmeyecek. Mevcut genel kâr istatistikleri sessizce yeniden tanımlanmayacak.

NPC alımı gerçek bir alımdır: alım sayısı, uygun XP/başarımlar, albüm ve haftalık marka görevlerinin beklenen etkisi test edilecek. Marka görevi ekranındaki ödül görünümü tek başına alım entegrasyonunun kanıtı sayılmayacak.

### 3.5 İçerik, bakım ve hesap kapatma

Aktif görüşme başladığı içerik sürümünü kullanacak. Yeni yayın eski fiyat/kişilik/hasarı değiştirmeyecek. Referans verilen görseller aktif kayıt varken silinmeyecek.

Yeni aramaları kapatan bakım anahtarı ile tüm işlemleri güvenlik için durduran acil anahtar ayrı olacak. Normal bakımda mevcut görüşmeler süresine kadar tamamlanabilecek. Acil durdurmada süre ve telafi politikası uygulanmadan görüşmeler sessizce kaybettirilmeyecek.

Yeni tablolar hesap silme/anonimleştirme işine dahil edilecek. Finansal kanıt ile artık gerekmeyen özel diyalog verisinin saklama amaçları ayrılacak; kesin saklama süresi yayın öncesi karara bağlanacak.

## 4. Onaya sunulan başlangıç karar seti

Bu sayılar canlı ayar değildir. Kullanıcı onayı sonrası başlangıç denge profili olacak; Adım 13'te simülasyon ve oyun testleriyle yeniden değerlendirilecek. Ölçülmemiş kâr veya eğlence garantisi verilmez.

| Konu | Önerilen başlangıç kuralı |
|---|---|
| Giriş | Tüm normal oyuncular; ayrıca seviye kilidi yok |
| Normal arama | Ücretsiz; 30–90 saniye; aynı anda tek arama/fırsat |
| Tekrar arama | Fırsatın satın alma, vazgeçme veya süre dolmasıyla kapanmasından sonra 60 saniye; iptal de aynı beklemeyi başlatır |
| Günlük normal hak | Başlangıçta günlük adet sınırı yok; süre, tek aktif kayıt ve sunucu istek sınırı var. Ekonomi testi geçmezse açılıştan önce yeniden karar alınır |
| Fırsata gitme | Sonuç hazır olduktan sonra 60 dakika; ilk görüşme açılışında görüşme saati başlar |
| Görüşme | En çok 10 dakika, en çok 8 oyuncu diyalog seçimi; hedef 2–4 dakika. İnceleme düğmesi diyalog turu tüketmez |
| Son süre | Görüşme sonu, fırsatın son süresini aşamaz; ekran iki ayrı süreyi açıklar |
| İnceleme sırasında süre | Uzatma yok; kontrolün tamamlanmasına yetecek zaman yoksa başlatılmaz. Sunucu tamamladığında fırsat geçersizse ücret alınmaz |
| Beceri seviyesi | Altı beceri, her biri 1–10; başlangıç 1; eğitim beklemesi ve yeni para birimi yok |
| Görüşme becerileri | Görüşme başlangıcındaki seviyeler sabitlenir; yükseltme sonraki görüşmeye uygulanır |
| Özel havuz seçimi | Aramanın başlangıç anında; bitiş anında yeniden seçilmez |
| Kampanya çakışması | En yüksek öncelik; eşitlikte daha erken başlayan, yine eşitse sabit kimlik sırası. Havuzlar birleştirilmez |
| Özel hak | Kampanya başına oyuncuya 1 özel karşılaşma; arama sonucunun sunucuda hazır olmasıyla tüketilir. Teknik sonuç üretim hatasında tüketilmez |
| Etkinlik saatleri | Admin başlangıç/bitişi Türkiye saatiyle girer; günlük otomatik rastgele saat zorunlu değil. Kampanya tanımı yoksa normal arama sürer |

### 4.1 İnceleme paketleri

Güncel kullanıcı kararı: gizli referans değerin yüzdesi yerine **herkese açık başlangıç fiyatına göre sabit ücret dilimleri** kullanılır. Pazarlık teklifi ücreti değiştirmez. Aynı kapsamın mevcut geçerli sonucuna tekrar ücret alınmaz. Eski yüzde formülü gizli değer hakkında çıkarım sağladığı için kaldırıldı.

| Başlangıçtaki herkese açık istenen fiyat | Kayıt sorgusu | Tam ekspertiz |
|---|---:|---:|
| 500.000 ve altı | 1.000 | 5.000 |
| 500.000 üstü–1.000.000 | 2.000 | 10.000 |
| 1.000.000 üstü–1.500.000 | 3.000 | 15.000 |
| 1.500.000 üstü–2.000.000 | 4.000 | 20.000 |
| 2.000.000 üstü | 5.000 | 25.000 |

| İşlem | Süre ve bedel önerisi | Kesin kapsam / kapsam dışı |
|---|---|---|
| Görsel inceleme | Anlık, ücretsiz | Görünür kusurlar ve açık belirtiler; gizli şasi/pert teşhisi yok |
| Kayıt sorgusu | 5 saniye; yukarıdaki sabit dilim | Kayıtta bulunan hasar ve pert geçmişi; kayıt dışı mekanik/yapısal kusurun temiz olduğu anlamına gelmez |
| Tam ekspertiz | 15 saniye; yukarıdaki sabit dilim | Oyunun tanımladığı tüm gerçek kondisyon, yapısal durum, airbag, gerçek kilometre ve kalıcı pert geçmişi; fiyat/satış garantisi vermez |

Tam ekspertiz teknik kapsamı gerçekleşmeden bu adla sunulmayacak. Satıcı reddederse kontrol başlamaz ve ücret alınmaz. Tamamlanan rapor ve ücret aynı işlemde kaydedilir; ücret kesilip rapor oluşmaması kabul edilmez. Oyuncunun sonra vazgeçmesi geçerli tamamlanmış rapor ücretini iade ettirmez.

### 4.2 Eğitim bedelleri ve etkileri

Her beceri için 1→2'den 9→10'a: **10.000, 20.000, 35.000, 55.000, 80.000, 110.000, 150.000, 200.000, 260.000**. Bir beceri toplam 920.000, altısı toplam 5.520.000 oyun parası. Önceki seviyeler atlanamaz; tavan seviyede ücret kesilmez.

Etki önerileri:

- Pazarlık: taban ile başlangıç fiyatı arasındaki pazarlık payına uygulanacak avantaj, ek seviye başına 2 yüzde puan; en fazla 18 puan. Araç fiyatından doğrudan %18 indirim değildir, taban aşılmaz.
- İkna: uygun diyalogların ikna kontrolüne ek seviye başına 2 yüzde puan; toplam başarı olasılığı %10–90 arasında sınırlandırılır. Zorunlu senaryo reddini geçersiz kılmaz.
- İnsan Okuma: 3/6/9. seviyelerde daha ayrıntılı tutum ipuçları; kesin yalan/hasar tespiti veya gizli değerlerin gösterilmesi yok.
- Araç Bilgisi: 3/6/9. seviyelerde teknik sorular ve gerekçeli itirazlar; ekspertizin yerine ücretsiz kesin teşhis yok.
- Piyasa Bilgisi: gösterilen değer tahmininin belirsizlik aralığı 1. seviyede ±%25, seviyelerle doğrusal daralarak 10. seviyede ±%10. Merkez tahmini kesin gerçek değeri ifşa etmeyen, sunucuda sabit tahmin olacaktır; kâr garantisi değildir.

Diyalog koşullarının hangi metinlere açıldığı Adım 2'de matrise işlenecek. Rastlantılı kontroller aynı tur tekrarında tekrar çekilmeyecek.

### 4.3 Araç ve fiyat profili

İlk test profili için katalog referans değeri 250.000–1.500.000 olan normal modeller; özel havuzda 500.000–5.000.000 aralığındaki uygun modeller önerilir. Gerçek katalogda bu aralıklarda yeterli uygun içerik bulunması Adım 2'de doğrulanmadan yayınlanmaz. Bakiye düşürüp ucuz havuz çekme açığı yaratmamak için mevcut bakiye tek başına havuzu belirlemez.

Hasar sınıfı dağılım önerisi: %55 hasarsız, %20 hafif, %10 orta, %10 ağır, %5 pert. Bunlar birbirini dışlayan başlangıç sınıflarıdır; boyalı parça veya eski onarılmış hasar ayrı kayıttır. Özel havuz varsayılan olarak aynı risk profilini kullanır. Her NPC'nin dürüstlüğü ayrı seçilir; dış görünüşten risk oranı türetilmez.

Fiyat önerisi: sabitlenen kondisyon sonrası tahmini değerin %105–125'i başlangıç isteği, %85–100'ü gizli kabul alt sınırı. Kondisyon sonrası değer, mevcut araç değerleme kuralları incelenip kalibre edilerek türetilecek; sırf bu oranları kullanmak ekonomik denge kanıtı değildir. Nadirlik, onarım riski, satış ücretleri ve hurda değeriyle çelişen örnekler doğrulamada reddedilecek. Satıcı hasarı saklayabilir; gösterilen beyan ile fiyatın dayanağı aynı şey değildir.

Bu profil içerik ağırlığıdır; her 20 aramadan tam 1'inin pert olması garantisi değildir. Tüm kombinasyonlar eşit olasılıkla bağımsız çekilmeyecek: tutarlı araç/hasar/senaryo kombinasyonları doğrulanmış havuzdan seçilecek.

## 5. İşlem durumları ve hata kararları

Akış: Hazır → Aranıyor → Fırsat bulundu → Görüşmede → Anlaşıldı → Satın alındı. Alternatif kapanışlar: vazgeçildi, görüşme başarısız, süre doldu. İnceleme görüşme içindeki ayrı alt durumdur; ikinci satın alma oturumu yaratmaz.

- Arama başlatma tekrarı aynı aktif kaydı döndürür.
- Saat hesapları sunucuda yapılır; cihaz saatini değiştirmek süreyi uzatmaz.
- Zamanlayıcı gecikirse durum okuması zamanı kontrol eder; sonuç iki kez üretilmez.
- Uygulama kapanması, ağ kopması ve iki cihaz aynı kayıttan devam eder.
- Geçmiş tur cevabı yeniden gönderilirse tur ve ödeme tekrar işletilmez.
- Anlaşma bakiye rezervasyonu değildir. Ödeme anında bakiye ve kapasite yeniden kontrol edilir; yetersizse araç/para değişmeden görüşme kalan süresinde tutulur.
- Başarılı ödeme yanıtı kaybolursa aynı işlem kimliği önceki satın almayı getirir.
- Teknik hata nedeniyle sonuç hiç oluşmamışsa ücret/hak tüketilmez. Tamamlanmış ücretsiz aramalar için otomatik para ödülü üretilmez.
- Acil bakım nedeniyle ücretli inceleme sonuçsuz kalırsa tekil telafi kaydıyla iade gerekir; aynı olay iki kez iade yaratamaz.

## 6. Doğrulama sonucu ve sınırları

21 Ekim 2026, mevcut çalışma ağacında çalıştırılan hedefli testler:

| Test dosyası | Sonuç |
|---|---|
| `convex/purchases.test.ts` | Geçti |
| `convex/lib/vehicleDamage.test.ts` | Geçti |
| `convex/inspections.test.ts` | Geçti |
| `convex/vehicleOwnershipTransitions.test.ts` | Geçti |

Toplam: **4 dosya, 35 test başarılı**. Bu, mevcut seçilmiş akışların yerel test sonucudur. Simsarlık henüz uygulanmadığından Simsarlığın çalıştığını, tüm uygulamanın hatasız olduğunu veya canlı ortamın doğrulandığını göstermez. Derleme, tüm test paketi, iPhone/Android ve canlı test bu adımda yapılmadı.

İleride zorunlu ek testler: normal oyuncu ve ayrıcalıklı hesap ayrımı; iki cihazda tek alım; eşzamanlı eğitim/alım/ekspertiz; kapasite sınırı; kaynak etiketleriyle albüm ve marka görevi; kalıcı pert bilgisinin onarım ve sonraki satış boyunca korunması; bilgi sızıntısı; süre sınırları; kampanya çakışması; silinen hesap; eski uygulama bildirimi; bozuk görsel; mevcut ilan/onarım davranışlarında gerileme.

## 7. Onay kapısı ve sonraki adım

Kaynak bağlantıları ve mevcut temel test sonucu hazırdır. Bölüm 4'teki bütün sayılar öneridir; onay verilmeden üretim ayarı veya kesin ürün kararı sayılmayacak. Ekonomik kalibrasyon Adım 13'te, somut içerik uygunluğu Adım 2'de doğrulanacak; bu doğrulamalar atlanmayacak.

Kullanıcı başlangıç karar setini onayladıktan sonra Adım 1 kapanır. Adım 2 çıktısı: Simsarlık merkezi, arama/bulundu ekranı, NPC sahnesi, üç cevap, inceleme, alım özeti, beceri ve geçmiş ekranları için bütün durumlar; altı kişilik/mekân içerik matrisi; gerekli görsel listesi. O adımın sonunda tekrar onay alınır.

## Kullanıcı onaylı revizyon — altıncı yetenek ve görüşme tasarımı

- Altıncı yetenek **Çevre ve Bağlantılar**: 1–10 seviye; her ek seviye normal arama süresini %3 kısaltır, toplam üst sınır %27. Formül: temel süre × (1 − 0,03 × (seviye − 1)); sunucuda milisaniye hesabı yapılır. 60 saniye, seviye 10'da 43,8 saniyedir. 30–90 saniyelik temel aralık üst seviyede 21,9–65,7 saniye olur.
- Arama başlangıcındaki seviye sabitlenir; devam eden arama değişmez. Ücretsiz arama, tek aktif kayıt, 60 saniyelik yeniden arama beklemesi korunur. Özel saatleri/özel hakları veya aracın hasar, dürüstlük ve nadirlik dağılımını değiştirmez. Özel havuz aramasını hızlandırmaz. Etkinlik havuzu önce belirlenir, süre bonusu yalnızca normal havuza uygulanır.
- Diğer becerilerle aynı maliyetler: bir beceri 920.000; altı beceri toplam 5.520.000 oyun parası. Eğitim, arama ve satın almanın eşzamanlılığı test edilir. Hızlanan aramanın araç arzına etkisi Adım 13'te ölçülür.
- Yetenekler iki sütun × üç satır: Pazarlık/İkna, İnsan Okuma/Araç Bilgisi, Piyasa Bilgisi/Çevre ve Bağlantılar. Küçük ekranda kartlar dikey uzayabilir; başlık ve ücret kesilmez.
- Fırsat bulundu ekranında temsili düz çizim yerine katalogla eşleşen, sürüklenerek döndürülebilen gerçek 3D araç kullanılır. Model yükleme/hata durumu bulunur. Önizleme yerel Pejo 301 aday GLB dosyasını kullanır; canlı katalog eşleşmesi ayrıca doğrulanacaktır.
- Görüşmede AI mekân/satıcı görseli tüm telefon yüzeyinin arka planıdır. Başlık, NPC balonu, araç bilgisi ve alttaki cevap/teklif paneli bunun üzerinde yer alır. Küçük ekran ve klavye açılmasında içerik kayar; kontroller görsel uğruna kesilmez. Önceki sınırlı üst sahne tasarımı bu kararla değişmiştir.
- Çok turlu konuşma ve geçmiş korunur. Üç konuşma seçeneğine ek olarak pazarlık açıldıktan sonra oyuncu pozitif tam sayı tutar yazar. Geçersiz tutar, bakiye üstü teklif, süresi geçmiş veya eski tur isteği reddedilir. Doğrulama üretimde sunucuda yapılır; istemcinin gizli taban fiyatı bilmesi gerekmez.
- Yazılı teklifler de sekiz turluk sınıra dahildir. Aynı isteği tekrarlamak yeni teklif/ödeme yaratmaz. Kabul, karşı teklif ve ret kişilik, yetenek, bulgu ve sabit görüşme durumuna bağlıdır. Kabul otomatik ödeme değildir; ayrı satın alma onayı gerekir.
- V2 önizlemenin konuşmaları ve fiyat eşikleri yalnızca tarayıcıda çalışan örneklerdir; gerçek gizli durum/ekonomi motoru değildir. AI görseli bir örnek sahnedir, tüm karakter setinin üretimi tamamlanmış sayılmaz. Yeni logo korunur.
