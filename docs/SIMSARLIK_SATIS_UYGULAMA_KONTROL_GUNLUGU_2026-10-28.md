# Simsarlık araç satışı — uygulama kontrol günlüğü

Bu günlük, [aşamalı rapordaki](SIMSARLIK_NPCYE_ARAC_SATISI_ASAMALI_RAPOR_2026-10-28.md) geçiş kapılarını kaydeder. Yerel kaynak ve test sonuçları canlı uygulama kanıtı değildir.

## Adım 0 — Başlangıç ölçümü

**Durum: Geçti (kaynak ve yerel test kapısı).** Başlangıç ölçümü Expo 57 / uygulama 1.0.12 kaynaklarıyla yapıldı; devam aşamalarında çalışma ağacının uygulama sürümü 1.0.13 oldu. Canlı sunucuda veri mutasyonu yapılmadı. Test hesabı kullanılmadı; cihaz karşılaştırması Adım 2 ve uçtan uca kapıda ayrıca yapılacak.

- Alım: `convex/brokerage.ts`, `convex/brokeragePurchases.ts`, `brokerageSessions` ve `brokeragePlayers` tek aktif alım oturumu ile atomik satın alma akışını yürütüyor. Günlük tamamlanan alım limiti henüz yok.
- Hızlı Sat: `convex/quickSell.ts` aktif ilan, galeri, takas ve açık artırmayı engelliyor; ağır/onarılmamış hasarı da reddediyor. Fiyat piyasanın %45'i; son edinme bedeli varsa onun %95'ini de aşmıyor. 1.000.000 ₺ değerli aracın hızlı teklifi en çok 450.000 ₺, 400.000 ₺ edinme bedeli varsa en çok 380.000 ₺. NPC satışı ayrı hasar ve fiyat kuralı kullanacak.
- Kaynak gerçekliği: araç sahibi ve el değiştirme `vehicles`, gerçek hasar ve mekanik durum `vehicleConditions`, işlem geçmişi `transactions` içinde. Oyuncu beyanı kondisyonu değiştirmeyecek.
- Çakışma yüzeyi: `assertVehicleAvailable` ilan/galeri/takas için ortak; Hızlı Sat ve diğer devirler bunu çağırıyor. Açık artırma ve onarımın ayrıca satış kilidini kontrol etmesi gerekir. Mevcut `availability` özetinde Simsarlık kilidi bulunmuyor.
- Yönetim: ayarlar sürümlü taslak/yayın akışında; eski ayar sürümleri yeni alanlara uyumlu kalmalı. Başlangıç önerisi ayrı ayrı günde 3 tamamlanan alım ve 3 tamamlanan satım; başarısız görüşme sıfır hak harcar, Europe/Istanbul gün sınırı kullanılır. Nihai ekonomi sınırları panelden yönetilecek.
- Platform: Adım 0 kaynak kontrolüdür; iPhone ve Android ekran davranışı henüz görülmedi.

**Kontroller:** `npm run test:once -- convex/brokerage.test.ts convex/brokeragePurchases.test.ts convex/lib/businessRules.test.ts` → 3 dosya, 76 test geçti. `npm run typecheck` → geçti. Koddan önce Expo v57 referansı ve `convex/_generated/ai/guidelines.md` okundu.

## Adım 1 — Satış oturumu ve araç kilidi

**Durum: Devam ediyor.** Geçiş kapısı, oturum, ortak kilit, günlük hak ve panel kontrolleri birlikte geçince kapatılacak.

- Ayrı satış oturumu, araç kilidi ve Türkiye takvim gününe göre iki ayrı tamamlanan işlem sayacı eklendi. Eski alım oturumunun veri şekli korunuyor. Yeni satış varsayılan olarak kapalı; yönetim panelinde aç/kapat ve ayrı alım/satım limitleri var.
- Satış başlatma sahipliği ve ilan/galeri/takas/ihale çakışmasını kontrol ediyor, gerçek hasarı anlık görüntüye alıyor, yolculuk zamanını sunucuda tutuyor. Aynı istek aynı oturumu döndürüyor; iptal ve süre sonunda kilit kalkıyor. Başlatma ve iptal bakiye veya günlük hak değiştirmiyor.
- Ortak uygunluk, Hızlı Sat, tamir, hurda ve genel oyuncuya devir yolu kilidi tanıyor. Alım tarafında hak başarılı satın alma ile aynı işlemde bir kez artıyor; sınır dolunca alım ön izlemesi ve satın alma işlemi reddediyor. Eski ayar sürümlerinde 3+3 varsayılanı kullanılıyor.
- Testler: 28 Ekim yerel son çalıştırmada `npm run typecheck` geçti; `convex/lib/businessRules.test.ts`, `convex/brokerageSearch.test.ts`, `convex/brokeragePurchases.test.ts`, `convex/brokerageSales.test.ts` toplam 79 test geçti. Panel derlemesi daha önce geçti. Bu testler gerçek cihaz veya servis yayını kanıtı değildir.
- **Açık kapı maddeleri:** Satış görüşmesi ve tamamlanması henüz yok. Bu nedenle günlük satış sayacının gerçek satışla atomik artışı, panel ayarlarının çalışan sunucuda görülmesi, iPhone/Android ve eski istemci kontrolü yapılmadı. Adım 2'ye geçiş henüz onaylanmış sayılmaz.

### 28 Ekim devam kontrolü

- Anlaşılmış satışın tamamlanması için sunucu işlemi eklendi. Araç devri, piyasa komisyonu ve net ödeme, işlem kaydı, stok kaydı, bildirim, kilidin kalkması ve günlük satım hakkının artması aynı atomik işlemde gerçekleşiyor. Aynı istek tekrarlandığında önceki makbuz dönüyor; araç veya hasar durumu değişmişse satış reddediliyor.
- Ağır hasarlı ya da onarım isteyen araç sistem stokunda `blocked` kalıyor. Normal stok için 6–24 saatlik uygunluk zamanı kaydediliyor; bu aşamada otomatik ilan yayınlama henüz yok.
- Son yerel kontrol: `npm run typecheck` ve değişikliklerin biçim kontrolü geçti; `convex/brokerageSales.test.ts`, `convex/brokeragePurchases.test.ts`, `convex/lib/businessRules.test.ts` toplam 60 test geçti. Ek Türkiye gece yarısı testi ayrıca geçti (toplam 61). Başarılı satışın tek işlem olarak kaydedilmesi, araç değişiminde ödeme yapılmaması, süresi dolan anlaşma ve farklı fiyatla tekrar deneme test edildi.
- **Geçiş kapısı hâlâ açık:** Sunucu görüşmesi henüz `agreed` durumuna getirmiyor; test bunu hazırlık verisiyle kuruyor. Çalışan geliştirme sunucusu, iki platformlu cihaz akışı ve eski istemci uyumu doğrulanmadı.

## Adım 2 — Araç seçimi ve yolculuk

**Durum: Uygulama sürüyor; geçiş kapısı açık.** Satış yönü merkeze ayrı sekme olarak eklendi. Garaj araçları sayfalı gösteriliyor; hasarlı araç seçilebiliyor, başka işlemdeki araç pasif görünüyor. Fiyat alanı klavye açıkken kaydırılabilen içerikte. Sunucu günlük alım ve satım haklarını ayrı gösteriyor; yolculukta hak düşmüyor. Başarılı başlatmada sunucu saatiyle rota başlıyor, aynı oturum kimliği aynı rotayı koruyor; arka plandan dönünce sunucu durumu yeniden alınıyor. Aktif alım görüşmesi varken yeni satım başlatma düğmesi pasif.

**Yerel kontrol:** `npm run typecheck` geçti. `convex/brokerageSales.test.ts`, `convex/brokeragePurchases.test.ts`, `lib/brokerage-route.test.ts` birlikte 37 test geçti. Yeni günlük hak sorgusu ve hak harcamadan yolculuk başlatma testi geçti.

**Açık maddeler:** Alıcıya varınca görüşmeye geçiş henüz yok; sonraki diyalog adımına bağlanacak. Gerçek cihaz/simülatör görünümü ve çalışan geliştirme sunucusu kontrolü yapılmadı. Kirli çalışma ağacında çok sayıda ilgisiz değişiklik bulunduğundan yalnız bu parçayı güvenle sunucuya yansıtmadan cihaz kanıtı alınamaz; bu, yayın kanıtı değildir.

## Adım 3 — Beyan kartı

**Durum: Yerel uygulama ve sunucu testleri geçti; cihaz geçiş kapısı açık.** Alıcıya varınca gerçek araç kaydı ve düzenlenebilir beyan kartı gösteriliyor. Kilometre, hasar sınıfı, boyalı/değişen/hasarlı parçalar, şasi, airbag, motor ve şanzıman ayrı bildiriliyor. Bilinmeyen alanlar boş bir hasarsızlık beyanı gibi sunulmuyor. Satıcının beyanı ayrı geçmişe ekleniyor; gerçek araç ve kondisyon kaydına yazılmıyor. Ekrandan çıkıp dönünce son kayıt yeniden yükleniyor. Görüşme bu aşamada iptal edilebiliyor.

**Kontrol:** `convex/lib/brokerageSaleClaims.test.ts` ve `convex/brokerageSales.test.ts` birlikte 14 test geçti. Doğru, eksik ve yanlış beyan; bilinmeyen kondisyon; aynı istek kimliğiyle tekrar, farklı içerikle tekrar, iptal sonrası ve süre dolduktan sonra gönderim sınırları test edildi. `npm run typecheck` ve değişiklik biçim kontrolü geçti.

**Açık maddeler:** Formun küçük ekran, açık klavye, ekran okuyucu, iPhone ve Android cihaz davranışı henüz gözlenmedi. Kaydedilen beyanın görüşmede söylenmesi Adım 4'ün ilk diliminde bağlandı; kanıtla çelişki tepkisi ve alıcı kararı hâlâ açık. Bu nedenle Adım 3'ün tam geçiş koşulu ve Adım 2'nin cihaz kapısı henüz kapanmadı. Çalışma ağacındaki ilgisiz değişiklikler ayrılmadan geliştirme sunucusuna veya canlıya bu paket yayınlanmadı.

## Adım 4 — NPC alıcı görüşmesi

**Durum: İlk yerel dilim tamamlandı; geçiş kapısı açık.** Altı karaktere ayrı satış açılışı ve tekrarlanan sözlere göre tepki/sabır modeli eklendi. Konu soruları oturum kimliğine göre kararlı çeşitleniyor; söz ve yanıtlar ayrı tur geçmişinde saklanıyor. Oyuncunun kaydettiği beyan konuşmada kullanılıyor. Alıcı, gizli gerçek kaydı veya yanlış beyanı bir kanıt görmeden bilmiş gibi konuşmuyor. Arka arkaya aynı yanıt sabrı bitirirse alıcı ayrılıyor; araç, bakiye ve günlük hak değişmiyor. Son görüşme kaydı tekrar görülebiliyor. Altı yüz ifadesi var olan görsel anahtarlarıyla bağlandı; yanıt yazısı kademeli gösteriliyor.

**Yerel kontrol:** Beyan, diyalog ve satış oturumu testleri birlikte 26 test geçti. Altı karakterin açılışı/tekrara tepkisi, kısa geçilen yanıtların ayrılığı, aynı isteğin tekrarının tek tur sayılması, farklı içerikli tekrarın reddi, gizli kusurun erken ifşa edilmemesi, alıcının ayrılması ve kilidin kalkması kapsandı. Tip kontrolü ve biçim kontrolü ayrıca geçti.

**Açık maddeler:** Satış görüşmesinin konu dalları, gerçek kanıtla çelişki tepkisi, ekspertiz ve fiyat pazarlığı henüz bağlanmadı. "Kayıt göster" seçeneği gerçek kanıt sistemi kurulana kadar sunucuda kapalı. Konuşma sonunda anlaşma üretimi ve oyuncu onayı henüz yok; satışın tamamlanması şu anda kullanıcı arayüzünden erişilebilir değil. Admin panelindeki diyalog metni ve davranış ayarları ile iPhone/Android görsel kontrolü tamamlanmadı. Bu nedenle Adım 4 tam geçmedi ve canlıya alınmadı.

## Adım 5 — Kontrol ve ekspertiz dalları

**Durum: Yalnızca görünürlük modeli ve yerel testler eklendi; sunucu/arayüz geçiş kapısı açık.** Görsel kontrol yalnız boyalı ve görünür hasarlı parçaları; kayıt kontrolü kilometre ve kayıtlı hasar sınıfını; kapsamlı kontrol tanımlı mekanik ve yapısal alanları görebiliyor. Gerçek kondisyon kaydı yoksa kontrol temiz sonuç uydurmuyor. Alıcının varsayılan yöntem seçimi karaktere, fiyatın piyasa üstündeki durumuna ve güvene göre belirleniyor.

**Yerel kontrol:** Beyan, diyalog, kontrol görünürlüğü ve satış oturumu testleri birlikte 30 test geçti; `npm run typecheck` geçti.

**Açık maddeler:** Bu model henüz NPC'nin gerçek kontrol isteğine, oyuncu kabul/ret/ikna seçeneklerine veya rapor masrafı akışına bağlı değil. Dolayısıyla kontrol sonucu oyunda görünmüyor ve Adım 5 tamamlandı sayılmıyor. Gizli gerçeğin görüşmeye ancak uygun kontrol tamamlanınca taşınması ayrıca sunucu testleriyle doğrulanacak.

### 28 Ekim ekspertiz bağlantısı

**Durum: Yerel kontrol geçti; Adım 5 geçiş kapısı açık.** İki farklı konu konuşulunca alıcı kişiliği, fiyat ve güven düzeyine göre görsel, kayıt veya kapsamlı kontrol istiyor. Görüşme bu talep yanıtlanana kadar duruyor. Oyuncu kabul, ret veya bir kez ikna denemesi yapabiliyor. Başarısız ikna sonrasında kabul/ret kararı açık kalıyor. Ret alıcının ayrılmasına ve araç kilidinin kalkmasına neden oluyor. Kabul edilen kontrolde yalnız kapsamındaki alanlar inceleniyor; sonucundaki çelişkiler kaydediliyor ve sonraki konuşmada alıcı yalnız gördüğü bulgulara dayanarak tepki veriyor. Alıcının istediği kontrolün oyuncu ücreti sıfır; bakiye ve günlük hak değişmiyor.

**Kontrol:** Beyan, konuşma, ekspertiz ve satış oturumu için 4 dosyada 34 yerel test geçti; `npm run typecheck` ve `git diff --check` geçti. Farklı konuda iki turdan önce gizli hasarın ifşa edilmemesi, talebin görüşmeyi durdurması, kabulün çelişki açması, ret ve başarısız iknanın sonucu, karaktere göre değişen ikna eşiği, idempotent karar ve sıfır ücret sınandı.

**Açık maddeler:** Oyuncunun kendi isteğiyle ücretli ekspertiz raporu alma akışı, rapor ödemesinde tek seferlik onay/iade, altı alıcı için canlı cihazda görünüm ve ikna dengesi hâlâ yapılacak. Fiyat pazarlığı ve sunucuda gerçek `agreed` kararı yok; satış tamamlanma yolu kullanıcıya henüz açılmadı. Bu parça canlıya gönderilmedi.

### 28 Ekim oyuncu raporu devamı

**Durum: Yerel ödeme kapısı geçti; cihaz kapısı açık.** Oyuncunun kendi isteğiyle kapsamlı rapor hazırlatma seçeneği ayrı bir ücret özeti ve açık onayla sunuluyor. Ücret kamuya açık istenen fiyatın mevcut Simsarlık ücret bandından hesaplanıyor. Rapor ve ücret tek sunucu işleminde kaydediliyor; tekrar istek mevcut raporu döndürüyor ve ikinci ücret alınmıyor. Bakiye yetmezse veya kondisyon kaydı yoksa işlem gerçekleşmiyor ve ücret alınmıyor. Rapor, görüşmeye tekrar dönülünce görülebiliyor. NPC rapordaki çelişkiyi ancak oyuncu kaydı konuşmada paylaştıktan sonra biliyor; alıcının kendi kontrolü için ücret hâlâ sıfır.

**Kontrol:** Beyan, diyalog, kontrol, satış ve rapor onayı için 5 dosyada 40 yerel test geçti; `npm run typecheck` ve `git diff --check` geçti. Rapor öncesi bakiye, tek ücret, aynı istek tekrarı, ikinci rapor engeli, eksik kondisyon kaydında ücret alınmaması, görüşmeye dönüş ve paylaşılmamış raporun alıcıya sızmaması sınandı. Ekran testinde ücretli işlem ayrı onaydan önce başlamadı, bağlantı kopunca bekleyen onay işlemi başlatmadı ve hazır rapor ikinci satın alma düğmesini gizledi. Teknik başarısızlıkta ücret alınmaması tek atomik işlemle korunuyor; gerçek cihazda onay penceresi henüz görülmedi.

**Açık maddeler:** iPhone/Android ekran ve erişilebilirlik kontrolü, altı alıcı için ekspertiz kararı dengesi ve canlı geliştirme sunucusu doğrulaması yapılmadı. Adım 6 fiyat pazarlığı henüz başlamadı. Bu aşama canlıya gönderilmedi.

## Adım 6 — Fiyat pazarlığı (28 Ekim devamı)

**Durum: Yerel sunucu mantığı ve arayüz bağlantısı tamamlandı; cihaz ve ekonomi kabul kapısı açık.** Alıcı bütçesi, görülen kondisyon, güven ve pazarlık yeteneğine göre oturumda sabit bir ilk teklif oluşuyor. Gizli kusur yalnız gözle/kayıtla/ekspertizle görüldüğü ölçüde fiyatı etkiliyor; oyuncunun aracı kaça aldığı NPC fiyatına dahil edilmiyor. Karşı teklif, alıcının tavizi ve sabrı, aşırı istekte görüşmeden ayrılma ile kabul yolu ayrı kaydediliyor. Gizli tavan istemciye dönmüyor. Teklif başladıktan sonra beyan ve isteğe bağlı rapor değiştirilip fiyatın geçmişi bozulamıyor.

**Kontrol:** Beyan, diyalog, ekspertiz, fiyat ve satış için 5 dosyada 43 yerel test geçti; `npm run typecheck` geçti. Erken fiyat isteme, bekleyen ekspertiz, tekrar istek, makul karşı teklif, aşırı fiyat, hatalı sayı, gizli hasarın erken bilinmemesi ve edinme bedelinin fiyata sızmaması sınandı. Hızlı Sat ile sayısal ekonomi matrisi ve iki platformlu oynama henüz tamamlanmadı.

## Adım 7 — Son onay ve Sistem Pazarı dönüşü (28 Ekim devamı)

**Durum: Yerel sunucu akışı tamamlandı; cihaz ve canlı servis kapısı açık.** Anlaşılan fiyat için ayrı son onay eklendi. Onay öncesinde araç ve bakiye değişmiyor; onay işleminde net satış geliri, araç devri, işlem makbuzu, günlük satım hakkı ve sistem stoku aynı işlemde kaydediliyor. Anlaşmadan vazgeçme araç ve hakkı bırakıyor. Onarılmamış ağır hasar normal pazara çıkmıyor. Uygun stok aracı bekleme zamanı dolunca dönemsel iş tarafından bir kez gerçek kondisyon beyanıyla Sistem Pazarı'na konuyor; tekrar çalışma ikinci ilan oluşturmuyor.

**Kontrol:** Beyan, diyalog, ekspertiz, fiyat ve satış için 5 dosyada 43 yerel test geçti; `npm run typecheck` ve `git diff --check` geçti. Başarılı onayın oyuncu araç sahipliği, net gelir, satış sayacı ve stok kaydı; hasarlı aracın bloklanması, erken ilan açılmaması ve bekleme sonrasında tek ilan açılması sınandı. İlk satışta seviye/başarı ödülleri bakiyeyi ayrıca artırabildiği için makbuzdaki net satış geliri ayrı denetlendi. iPhone/Android etkileşimi, arka plan/ağ tekrarı ve gerçek servis henüz doğrulanmadı. Panelden stok kuralı düzenleme Adım 8 kapsamındadır; canlıya dağıtım yapılmadı.

## Adım 8 — Yönetim paneli (28 Ekim devamı)

**Durum: Yerel uygulama sürüyor; geçiş kapısı açık.** Var olan sürümlü ayarlara satış yolculuğunun alt/üst süresi, altı NPC'nin fiyat bütçesi ve seçilme ağırlığı, Sistem Pazarı dönüşünün alt/üst saati, otomatik dönüş anahtarı ve günlük ilan üst sınırı eklendi. Önceki yayınlanmış ayarlar kendi sürelerini, mevcut NPC bütçelerini ve 6–24 saatlik dönüş aralığını kullanır. Oturum başladıktan sonra dönüş gecikmesi ve ilk teklif fiyatı oturumun ayar sürümünden hesaplanır; ilk tekliften sonra tavan kayıtlı kalır. Etkin ayarda otomatik dönüş kapalıysa stok bekler; 0 günlük sınır da ilan açmaz. Yönetici panelinde bekleyen, engelli ve ilan olmuş stok görünür; tek araç için yayına alma, 24 saat erteleme, engelleme ve yeniden sıraya alma işlemleri yetkili oturum ve denetim kaydıyla sınırlıdır. Manuel yayına alma da kondisyon ve günlük sınır denetiminden geçer.

**Yerel kontrol:** Yeni satış yolculuğu süresi, fiyat bütçesi, sıfır seçilme ağırlığı, stok dönüş anahtarı, 0/1 günlük sınır ve yetkisiz stok okuması test edildi. Yetkili yönetici için ertele, engelle, yeniden sıraya alma ve hedef aracı yayına alma yolu da sınandı. Simsarlık yönetim, fiyat ve satış testleri 54/54 geçti; kök tip kontrolü, yönetim paneli derlemesi ve değişiklik biçim kontrolü geçti. Ayar taslağını yayınlamak tek başına etkinleştirmez; etkin havuzun ayar sürümüne seçilmesi gerekir. Bu sonuçlar panelin gerçek oturumla ve iPhone/Android istemcileriyle uçtan uca sınandığı anlamına gelmez.

### 28 Ekim devam — alıcı ekspertizi ve açılış metni

Altı NPC'nin başlangıç cümlesi, tercih ettiği kontrol yöntemi ve ekspertizden vazgeçmeye ikna eşiği; yüksek fiyat ve düşük güven durumunda kapsamlı kontrole geçiş sınırları sürümlü ayarlara eklendi. Eski yayınlar önceki davranışı kullanır. Yeni satış oturumu başladığı ayar sürümünü konuşma ve kontrol boyunca kullanır; etkin havuzun sonraki sürüme geçirilmesi açık oturumu değiştirmez. Geçersiz eşik veya kısa açılış metni taslağı yayınlanamaz. Emre'nin hızlı görsel kontrol istisnası korunur.

**Yerel kontrol:** Eski davranış, düzenlenen alıcı tercihleri, açılış metni, ekspertiz iknası ve etkin ayar sürümü sonradan değiştiğinde oturumun ilk sürüme bağlı kalması sınandı. İlgili dört dosyada 69 test geçti; kök tip kontrolü, yönetim paneli derlemesi ve değişiklik biçim kontrolü geçti.

**Açık maddeler:** Satış konuşmasının diğer yanıtları için içerik editörü, fiyat bandı ve Sistem Pazarı kondisyon/fiyat kuralları, deneme/tamamlanma istatistikleri ve panelin gerçek oturumla görünümü hâlâ Adım 8 kapsamında. iPhone/Android uçtan uca kabul Adım 9'da açık.

**Açık maddeler:** Ekspertiz davranışı ve satışa özel konuşma metinleri henüz panelden yönetilmiyor. Fiyat için karakter bütçesi ayarlanabilir, fakat daha ayrıntılı fiyat bantları sabit. Stok için kondisyon kuralları ve alım/satım deneme istatistikleri de panelde yok. Cihaz, gerçek geliştirme sunucusu ve canlı ortam doğrulanmadı; Adım 9'a geçiş kapısı açık.

### 28 Ekim devam — Sistem Pazarı kuralları, özetler ve alıcı tepkileri

Sistem Pazarı'na alınabilecek azami hasar sınıfı (`hasarsız`, `hafif`, `orta`) ve ilan fiyatının piyasa değerine oranı (%80–150) sürümlü panel ayarlarına eklendi. Yayına alma anında aracın gerçek güncel kondisyonu tekrar denetleniyor. Onarım gerektiren, hurda, ağır/pert hasarlı veya onarılmamış hasarlı parçası olan araçlar normal pazarda ilan olamıyor; panelden de bu güvenlik sınırı aşılamıyor. Eski ayar sürümleri orta hasara kadar izin veren önceki uygunluğu ve %102 fiyatı kullanıyor. Panel son 100 alım ve son 100 satım görüşmesini ayrı örneklem olarak gösteriyor; tamamlanan, etkin ve alım/satım olmadan biten kayıtlar sayılıyor.

İlanın yapılandırılan fiyatı NPC'nin oyuncuya ödediği brüt tutarın en az %110'u değilse stok engelli kalıyor. Yönetici fiyat ayarını düzelttikten sonra aracı yeniden sıraya alabiliyor. Eksik hasarlı parça kaydı da artık güvenli varsayılmıyor. Böylece düşük fiyat ayarı veya sonradan düşen piyasa değeri otomatik geri alım kâr döngüsü üretmiyor.

Altı alıcının tekrar edilen söze, öfkeye, açık beyana, muğlak beyana ve doğrulanamayan bilgiye yanıtları panelde ayrı metin alanlarına bağlandı. Altı konuşma konusu için ikişer soru ve görüşmeden ayrılma, kanıtla çelişki, yeni kayıt görme cümleleri de panelden düzenleniyor. Önceden başlatılmış satış oturumu kendi ayar sürümünün yanıt ve sorularını kullanıyor. Yeni sürümle değişen metin açık görüşmeye sızmıyor. Çok kısa yanıt, eksik soru çifti veya sınır dışı stok fiyatı yayın doğrulamasından geçmiyor.

**Yerel kontrol:** Satış, panel, stok kuralı ve diyalog için 4 dosyada 71 test geçti. Kökte tip kontrolü, panel üretim derlemesi ve değişiklik biçim kontrolü geçti. Bu kontroller gerçek cihaz, canlı Convex dağıtımı veya mağaza sürümünü doğrulamaz.

**Bu noktada açık olanlar:** Paneldeki son 100 kayıt örneklemi gerçek toplam işlem analitiği değil. Ekonomi matrisi aşağıdaki devam kaydında tamamlandı. Panelin çalışan sunucuda görünümü ve Adım 9 iki platformlu uçtan uca kabul açık.

### 28 Ekim devam — ekonomi matrisi ve sistem beyanı

Altı NPC, beş hasar sınıfı, doğru/eksik/yanlış beyan, onarılmış/onarılmamış durum, bütçe sınırları ve Sistem Pazarı fiyat sınırlarıyla **720 kombinasyon** çalıştırıldı. Teklif pozitif ve istenen tutarın altında kaldı. Otomatik sistem ilanı oluşabildiği kombinasyonlarda fiyat, NPC'nin ödediği bedelin en az %110'u oldu; daha düşük fiyat oluşturacak ayar stokta engelli durumuna geçti. Hızlı Sat tutarı ilan alış fiyatının altında kaldı. Bu matris oyun ekonomisinin bütün olası oyuncu stratejilerini kapsamaz; fiyat kararlarının sınırlarını denetler.

Sistem Pazarı ilanı artık araç kaydındaki serbest oyuncu açıklamasını kopyalamıyor; sabit kaynak açıklaması ve gerçek kondisyon beyanı kullanıyor. Böylece önceki oyuncunun doğrulanmamış “kazası yok” gibi sözü sistem satıcısına taşınmıyor. Entegrasyon testi yanlış açıklama içeren araçla satıştan ilan yayınına kadar bu davranışı kontrol etti.

**Yerel kontrol:** Fiyat matrisi ve satış entegrasyonu testleri geçti; kök tip kontrolü yeniden geçti. Panelin cihaz üstündeki görünümü ve canlı servis sınaması hâlâ açık.

### 28 Ekim devam — satış ekranı kaynak kontrolü

Yolculuk bitince büyük rota kartı artık görüşmenin üstünde kalmıyor; alıcıya varışta beyan ve sohbet alanı öne geliyor. Aktif görüşme ile son onay için açıklama metni kendi aşamasını söylüyor. Günlük satım hakkının Türkiye saatiyle 00.00'da yenilendiği ekranda belirtiliyor. Fiyat ve beyan alanları klavye farkındalıklı kaydırma içinde kalıyor.

**Yerel kontrol:** Satış ve fiyat/stok kuralları için 3 dosyada 33 test geçti; kök tip kontrolü ve biçim kontrolü geçti. Bu, gerçek cihazda klavye, güvenli alan ve yolculuk görünümünün test edildiği anlamına gelmiyor. Çalışan, izole geliştirme sunucusuna bu kirli çalışma ağacını yansıtmadan iPhone ve Android uçtan uca Adım 9 kapısı kapatılamaz.

**Cihaz kapısı kontrolü:** iPhone 17 Pro simülatörü açık ve uygulama kurulu. Mevcut yerel veritabanına yeni kaynaklar eşitlenmedi. Kaynakların küçük bir kopyasında ayrı, boş yerel Convex QA hedefi oluşturuldu; fonksiyonlar ve indeksler başarıyla hazırlandı, herkese açık özellik sorgusu yanıt verdi. QA sunucusu kontrol sonunda durduruldu. Bu boş hedefte hesap, araç ve yayınlanmış Simsarlık havuzu yok; Expo istemcisi bağlanıp satış oynanmadı. Android cihaz/emülatör kontrolü de açık. Bu nedenle gerçek cihaz akışı geçmiş sayılmıyor.

### 28 Ekim devam — iPhone oturum kurtarma

Ayrı yerel QA sunucusu ve Expo istemcisiyle iPhone 17 Pro'da açılış denendi. Bu simülatör 8 saniye sonra “Sunucuya bağlanılamıyor” ekranında kaldı; yalnız “Tekrar dene” döngüyü tekrarladı. Temiz iPhone 17e simülatöründe aynı uygulama giriş ekranını açtı. Eski simülatördeki yerel oturum takılınca çıkış yolu bulunmadığından, bağlantı ekranına isteğe bağlı “Oturumu sıfırla ve giriş yap” eklendi. Bu işlem yalnız o anki Convex hedefinin cihazda saklanan oturum anahtarlarını siler ve kimlik sağlayıcısını yeniden başlatır; diğer hedeflerin oturumlarına dokunmaz.

**Cihaz doğrulaması:** Değişiklik ayrı QA istemcisine alındı. iPhone 17 Pro'da kurtarma düğmesi görünür oldu; dokunulduğunda bağlantı ekranı kapanıp giriş ekranı açıldı. Temiz iPhone 17e giriş ekranını ayrıca gösterdi. Kök tip kontrolü ve oturum anahtarı/kapı politikası için 11 test geçti. Bu kontrol Simsarlık satış görüşmesini veya Android'i doğrulamaz; Adım 9 açık. Kod canlıya gönderilmedi.
