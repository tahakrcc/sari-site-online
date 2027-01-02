# Sarı Araba · 6 dakikalık sunum

Sunumdan önce [yerel paneli başlat](README.md#yerel-çalıştırma). Yeni bir bellek veritabanıyla başla. Paneli, [veri modelini](VERITABANI.md), son başarılı çalışmanın HTML raporunu ve [Jenkinsfile](Jenkinsfile) dosyasını ayrı sekmelerde aç.

## 1 · Projenin amacı ve yetkiler — 45 saniye

“Yönetim panelinde hatalı bir işlem oyuncunun parasını veya aracını etkileyebilir. Bu yüzden her kod değişikliğinde tarayıcıdan veritabanına kadar kontrolleri otomatik çalıştırıyorum.”

Önce destek / destek ile giriş yap. Oyuncu listesinin salt okunur olduğunu ve destek talebine yanıt verilebildiğini göster. mod / mod ile oyuncu seviyesi düzenlenebilir. demo / demo ile satış ve rol yönetimi açılır. Denetim Günlüğü ekranında bir hesabın rolü değiştiğinde eski oturumları silinir. Entegrasyon testleri sunucunun yetkisiz çağrılara 403 döndüğünü de kontrol eder.

## 2 · Veri ilişkileri ve satış — 60 saniye

20 tabloyu tek tek okumak yerine oyuncu → araç → ilan → teklif → satış ilişkisini izle. Satış Onayı sayfasında Ege'nin A aracı için verdiği 140.000 ₺ tutarındaki teklifi kabul et. Araç İşlemleri sayfasında kaydı göster. Deniz'in 740.000 ₺, Ege'nin 160.000 ₺ bakiyesi olmalı. Araç Ege'ye geçer. [ApiIT](backend/src/test/java/tr/sari/ApiIT.java) içinden ikinci satışın reddi ve yetersiz bakiye örneklerini aç.

## 3 · Tarayıcı testi — 45 saniye

Simsarlık sayfasında “Özel araç saatlerini yönet” düğmesini aç. Bir ad gir. 12 Ocak 2030 tarihinde 18.00 başlangıç ve 17.00 bitiş seç. Kaydetmenin engellendiğini göster. Bitişi 20.00 yap, kaydet ve sayfayı yenile. [Selenium](backend/src/test/java/tr/sari/PanelE2E.java) benzer kontrolleri gerçek Chrome'da yapıyor. Raporda giriş ve 25 panel rotasının senaryolarını göster. Planlama ekranlarında kayıt yerel önizlemeyle sınırlıdır.

## 4 · Jenkins ve hata davranışı — 60 saniye

“Ödev dalına push yapınca GitHub Actions geçici Jenkins'i başlatıyor. Derleme, birim, entegrasyon, Selenium, JaCoCo, AI, kalıcı testler ve rapor sırayla çalışıyor. Hata olursa kalan aşamalar çalışmıyor. Hatanın kaydını yine saklıyorum.”

[Başarısız çalışmada](https://github.com/tahakrcc/sari-site-online/actions/runs/53291108911) Selenium zaman aşımını ve atlanan dağıtımı göster. Ardından [başarılı çalışmayı](https://github.com/tahakrcc/sari-site-online/actions/runs/53291672058) aç. Jenkins kayıtları jenkins-kanitlari arşivindeki 1 ve 2 klasörlerinde.

## 5 · Ajanın eklediği testler — 90 saniye

1. [İlk çalışmada](evidence/57e30a9/1/generation.json) JaCoCo 39 kaynak konumunda çalışmamış satır veya dal buldu. Bir konum birden çok dal içerebilir. Ajan bunların beşini desteklenen örüntülerle eşleştirdi.
2. Qwen girdileri ve çağrı sırasını seçti. Python ajanı doğruladığı değerleri JUnit metotlarına dönüştürdü. [Üretilen kodda](backend/src/test/java/tr/sari/AiGeneratedTest.java) twoReplies örneğini aç. İki yanıt eklendiğinde talep sayısı değişmemeli ve yanıtlar sırayla gelmeli.
3. Metotlar çalıştıktan sonra eksik konum sayısı 34'e düştü. [İkinci çalışmada](evidence/57e30a9/2/generation.json) aynı beş metot birim testlerinde geçti. [Karşılaştırma](evidence/57e30a9/replay.json) ve [kalıcı plan](ci/regressions.json) bunu gösterir. Daha sonraki sürümde bu metotlar kaynak koda alınmış durumda. Yeni eşleşme yoksa added boş gelir.
4. Ayrı olarak ajan her çalışmada kampanya, oyuncu, destek ve pazar için 62 API senaryosu yürütür. Testin başarılı olup olmadığını kod, beklenen durum ve geri okunan verilerle denetler.

## 6 · Rapor ve dağıtım — 60 saniye

Son sürümün raporunda 163 Vitest, 59 JUnit, 32 entegrasyon, 36 Selenium ve 62 AI senaryosunu göster. Toplam 352. Ajanın ürettiği beş metot 59 JUnit testinin içinde. Jenkins tekrarlarını toplama ekleme. Web için V8, Java için JaCoCo satır ve dal oranlarını ayrı ayrı oku.

“Jenkins kendi yerel deneme dağıtımını yapıyor. GitHub'da iki doğrulama işi de geçince aynı JAR ayrıca Docker'da başlatılıyor. Sürüm kimliği ve yönetici girişi doğrulanınca test ortamı kapatılıyor. Bu işlemlerde yalnızca ödev verisi kullanılıyor.”
