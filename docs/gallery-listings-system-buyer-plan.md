# Galeri dünyası, ilan akışı ve sistem alıcısı uygulama planı

Durum: 13 Ekim 2026. Bu belge mevcut yerel kod ile önceki canlı doğrulama sonuçlarını ayırır. Bir testin geçmesi, değişikliğin mağazadaki uygulamaya veya canlı Convex sunucusuna çıktığı anlamına gelmez.

## 1. Galeri dünyası: tek galeri, okla animasyonlu geçiş

**Başlangıç durumu:** `app/gallery/district.tsx` şehir galerilerini 30'luk sayfalarda ister, görünür 3D sahneye altı galerilik blok verirdi. `galleryDistrictScene.ts` bu bloktaki altı binayı sırayla yüklerdi.

**Yerel ilerleme:** Sahne yalnız seçili binayı ve onun araçlarını yüklüyor. Galeriler arası çizim perdesi kaldırıldı; kamera yeni model yüklenirken mevcut binadan uzaklaşmaya başlıyor, model hazır olduğunda aynı 3D sahnede diğer binaya yaklaşıyor. Hareket bitince eski bina serbest bırakılıyor. İlgili 15 sahne testi ve tür kontrolü geçti. Yerel Convex verisine ikinci bir Adana test galerisi eklendi; iPhone 17 Pro simülatöründe ileri/geri kamera geçişi, değişen 3D tabela ve doğru galeri kartı gözlendi. Test verisi yalnız yerelde kaldı, geçici tohumlama işlevi kaldırıldı. Gerçek cihazda açılış/geçiş süresi ve bellek ölçümü ile mağaza sürümü henüz yapılmadı; bu madde tamamlandı sayılmıyor.

1. Şehir listesinde galeri kimliği, ad, güven puanı ve vitrin sayısı gibi hafif veriyi sayfala. 3D model ve vitrin araçlarını yalnız seçili galeri için çöz. Komşu galeri için en fazla hafif veriyi ve gerekirse tek bir model paketini önceden hazırla; şehirdeki bütün araç modellerini sorgulama.
2. 3D sahneyi tek bina ve ona ait araçlar üzerinden kur. Seçim değişince eski bina, araç geometrileri, materyaller, dokular ve WebView kaynakları bırakılmalı. Modüler galeri paketinin ortak dosyaları önbellekten yeniden kullanılmalı; aynı URL her ok basışında ağdan çekilmemeli.
3. Ok basılınca kamerayı mevcut 3D binadan uzaklaştırırken yeni galeriyi aynı sahneye yükle. Hazır olduğunda kamerayı yeni binaya yaklaştır; geçiş bitince eski modeli serbest bırak. Geçiş sırasında çift işlemi engelle ve galeri kartını varışta değiştir.
4. İlk/son galeride ok durumunu doğru göster. Bir sayfanın sonundayken sonraki galeri için yeni sayfayı yükle. Boş şehir, çevrimdışı kalma, model hatası ve engellenmiş galeri durumlarında tekrar deneme ve galerinin metin kartından açılmasını koru.
5. Geçişin azaltılmış hareket ayarına saygı göstermesini ve ekran okuyucuda “önceki/sonraki galeri” duyurularını doğrula. Karttaki ad, sayacın konumu ve 3D tabela hep aynı seçili galeriye ait olmalı.

**Bitiş kontrolü:** 1, 6, 7 ve 30'dan fazla galeri bulunan şehirlerde ileri/geri, hızlı çoklu dokunma, ağ kesintisi ve dönüş testi. iPhone ile Android'de ilk açılış, ok geçişi, indirilen veri ve bellek kullanımı mevcut ekranla karşılaştırılır. Altılı blok yerine yalnız seçili binanın sahnede bulunduğu doğrulanır. Bu istemci değişikliği mağaza sürümü gerektirir; tek başına sunucu yüklemesi yeterli değildir.

## 2. İlan sayısı, gerçek kullanıcı önceliği ve tarih

**Bugünkü durum:** Yerel kodda toplam sayaç, oyuncu/sistem ayrımlı sorgu ve karıştırma var; testler geçti. Önceki canlı işlev karşılaştırmasında `listActivePaged` sorgusu `sellerType` argümanını kabul etmiyordu. Ayrı sürüm adayında ilan dışı yüzlerce dosya bulunduğu için bu aday canlıya gönderilmedi.

**13 Ekim yerel kontrolü:** Üretimdeki `activeCount` iki okumada 407 döndü. Üretim `listActivePaged` sorgusunun 100'lük 19 sayfasında 1.846 benzersiz aktif ilan (134 oyuncu, 1.712 sistem) ve tamamında yayın zamanı görüldü; tarama anlık bir veritabanı görüntüsü olmadığı için yayımlama öncesi yeniden doğrulanmalı. Kategori sayaçları toplamı 406, marka/model özetleri toplamı 1.845; aktif kayıtlarda boş marka/model bulunmadı. Üretim işlev tanımında `sellerType` hâlâ yok. Yerelde tek işlem içinde aktif kayıtlarla genel, sistem, kategori ve marka/model sayaçlarını uzlaştıran, önce kuru çalıştırılabilen ve tekrar çalıştırıldığında fark üretmeyen bakım işlevi eklendi. Önerilen akışa kategorilerden küçük örneklem ve sistem modellerini dağıtma eklendi. İlgili testler, tür kontrolü ve ölçek koruması geçti. Bu kontrol **canlı onarım veya mobil sürüm değildir**. Sayaç sapmasının tarihsel kök nedeni ayrıca doğrulanmalı; tüm yerel çalışma ağacı yayımlanmadan ilanlara özel kaynak adayı çıkarılmalı.

1. Son yayımlanan uygulama ve Convex kaynak sürümünü belirle. Yalnız ilan değişikliklerini bu tabana taşı; otomatik alıcı botu, yeni zamanlayıcılar ve ilgisiz özellikler bu sürüme girmesin. Kaynak tabanı bulunmadan geniş yerel çalışma ağacını yayımlama.
2. Canlı aktif ilan toplamını gerçek aktif kayıtlarla ve mevcut sayaç/özetlerle karşılaştır. Sapma varsa önce geçişlerin sayaç güncellemelerini ve geçmiş veriyi uzlaştır; ekranda `5000+` gibi tahminle doğruluk sorununu gizleme. Filtrelenmiş toplam kesin hesaplanamıyorsa bunu kesin sayı olarak gösterme.
3. Önerilen sıralamada ilk görünür ilanları gerçek kullanıcıdan seç, sonra oyuncu/sistem ilanlarını kontrollü karıştır. Sistem tarafından topluca eklenen tek modelin sayfayı doldurmasını önle. Öne çıkarılan ilanların kurallarını ayrıca belirle; oyuncu önceliği ve ücretli öne çıkarma çelişmemeli. Diğer sıralamalar ve arama sonuçları seçilen ölçüte sadık kalmalı.
4. Yenileme ve sayfalama sonrasında ilanın yayın zamanını değişmeden taşı. “Şimdi” yazısı yalnız gerçekten yeni yayına alınan ilana çıkmalı. Listeye sonradan eklenen veya yenilenen eski ilanların tarihi tekrar başlatılmamalı.
5. Sayfa sınırları, aynı ilanın iki kez görünmesi, satış sonrası anında kaldırma, çok sayıda sistem ilanı, filtreler ve bağlantı kopması senaryolarını test et. Admin paneli ve mobil ekranda toplamı aynı veri tanımıyla karşılaştır.

**Bitiş kontrolü:** Dar kaynak farkı, tür kontrolü ve ilgili testler; üretim benzeri veride sayım/karışım kontrolü; ardından iOS ve Android cihazda ilk sayfa, aşağı kaydırma, yenileme ve ilan tarihi testi. Sunucu ile istemci uyumlu sırayla yayımlanmalı. İlan ekranının sıralama ve tarih değişikliği mobil sürüm gerektirir.

## 3. Sistem alıcısı: gecikmeli ve kontrollü alım

**Bugünkü durum:** Yerel `convex/systemBuyer.ts` ve admin ekranı var; özellik varsayılan olarak kapalı. Mevcut kod tek bekleme süresi ve ilan başına tek seferlik sabit olasılık kullanıyor. Olasılık tutmazsa “pas geçildi” kararı kaydedildiği için aynı ilanın yaşı ilerlediğinde şansı artmıyor. Bu, istenen davranış değil. Yerel kod ayrıca teklif ve yeniden listeleme içeriyor; canlı sistemde bulunduğu doğrulanmadı.

1. Önce yalnız gerçek kullanıcıların aktif, satılmamış ilanlarını değerlendir. `admin_tk`, diğer yönetici hesapları, sistem satıcıları, emanet/özel ilanlar ve hasarlı/uygunsuz araçlar hariç kalmalı. Gerçek oyuncu teklifi veya bekleyen takas varsa bot geri çekilmeli. Satışla yarışan işlemler tek atomik karar vermeli.
2. Uygun fiyat aralığını aracın piyasa değeri, durumu ve alış geçmişinden belirle. Aralık dışındaki ilanları **satın alma**; admin panelde ilan SKU'su, fiyat, piyasa değeri ve sapma yüzdesiyle “manuel teklif bekliyor” listesine koy. Yönetici oyundaki kendi hesabıyla teklif verebilir; bot bu teklifin yerine geçmez.
3. Bekleme ve şans basamaklarını ayarlanabilir yap. Başlangıç önerisi: ilk 30 dakika bot yok; 30–45 dakikada düşük şans; 45–90 dakikada orta; 90–180 dakikada daha yüksek; 180–300 dakikada en yüksek. Beşinci saat sonunda yalnız hâlâ uygun, sahipsiz, gerçek oyuncudan gelen ve günlük limit/bütçeye sığan ilana kesin alım uygulanır. Günlük limit veya bütçe doluysa “kesin” vaadi gösterilmez; neden kaydedilir. Olasılık kontrolü her basamakta bir kez yapılır; aynı basamak içinde her 15 dakikada yeniden zar atılmaz.
4. Admin panelde ana aç/kapa, fiyat sınırı, basamaklar, günlük adet ve bütçe, deneme modu, son kararlar ve SKU listesi olsun. İlk çalıştırmada sadece karar üretip alım yapmayan deneme modu kullan. Aç/kapa değişikliği, limit aşımı ve geriye dönük eski ilanların bir anda satın alınması için koruma koy.
5. Doğrudan alım, araç sahipliği, bakiye, işlem kaydı, bildirim ve ilanın kapanmasını tek işlemde doğrula. Aynı ilan tekrar satın alınmamalı. Yeniden piyasa ilanına çıkarma ayrı, açık ayarlı aşama olmalı; piyasa fiyatı ve bekleme süresi kontrol edilmeli. Teklif gönderme özelliği de ayrı aşama: mobilde kabul/red ekranı gerekiyorsa ona uygun iOS/Android sürümüyle birlikte çıkar.
6. İki oyuncunun aynı anda satın alma girişimi, bot zamanlayıcısının tekrar çalışması, bütçe sınırı, yasaklı kullanıcı, yönetici aracı, aralık dışı ilan ve 30 dakika/5 saat sınırları için gerçek işlem mantığını test et.

**Bitiş kontrolü:** Deneme modunda admin kararları ve SKU'lar doğru; sahte/izole veride satın alma ve tekrar çalışma testleri yeşil; canlıda önce kapalı dağıtım, sonra küçük günlük limitli kontrollü açılış ve işlem kayıtlarının kontrolü. Sunucu tarafındaki alım mevcut istemcinin anlayacağı bildirim/işlem biçimini kullanıyorsa ayrı mağaza sürümü gerekmeyebilir; teklif kabul/red gibi yeni ekranlar gerekiyorsa gerekecek.

## Çıkış sırası

1. Galeri dünyası değişikliği ayrı mobil adayda tamamlanıp cihazlarda ölçülür.
2. İlan düzeltmesi son yayımlanan kaynak tabanından dar aday olarak çıkarılır; sunucu ve mobil uyumu test edilip yayımlanır.
3. Bot, ilan sayımı ve sıralaması doğrulandıktan sonra bağımsız sunucu/admin sürümünde **kapalı** dağıtılır; deneme modu sonuçlarından sonra kontrollü açılır. Teklif özelliği doğrudan alımdan ayrı kabul edilir.

Her aşamanın sonunda değişen dosyalar, geçen testler, gerçek cihaz sonucu ve canlıya çıkış durumu ayrı raporlanır. Bir aşamanın yerel olarak tamamlanması sonraki aşamanın veya mağaza yayınının tamamlandığı anlamına gelmez.
