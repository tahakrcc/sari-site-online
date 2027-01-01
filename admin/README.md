# Sarı Araba yönetim paneli

Yazılım Doğrulama ve Geçerleme projesi, özel araç kampanyalarının taslak, yayın ve kapatma işlemlerini sınar. [Ödev dalındaki değişiklikler ve testler](https://github.com/tahakrcc/sari-site-online/actions?query=branch%3Aodev%2Fyazilim-dogrulama) GitHub Actions üzerinden izlenebilir.

## Yerel kurulum

Node.js 22.13 veya üzeri, JDK 21 ve Maven 3.9 gerekir. Bu bölümdeki komutları depo kökündeki `admin` klasöründe çalıştırın.

```sh
npm ci
npm run build
mvn -B -ntp -f backend/pom.xml clean test-compile
npm run test:coverage
mvn -B -ntp -f backend/pom.xml package
java -Ddb=jdbc:h2:./backend/data/campaigns -jar backend/target/panel.jar
```

[Paneli açın](http://127.0.0.1:8097/). Kullanıcı adı ve parola `demo`. Java sunucusu yerel modda 127.0.0.1 üzerinde çalışır. Oturum 30 dakika geçerlidir ve çıkışta sunucuda iptal edilir. Kampanya, oyuncu ve destek kayıtları H2 dosyasında saklanır. Örnek hesaplar ve talepler ilk açılışta oluşturulur. Diğer ekranlar örnek veriler kullanır. Geliştirme sırasında Java çalışırken `npm run dev` ile arayüzü 5199 portunda açabilirsiniz.

## Derste gösterilecek örnek

1. **Simsarlık → Özel araç saatlerini yönet** ekranını açın. Bir ad girin, aynı gün 18.00 ile 17.00 arasında bir kampanya kaydetmeyi deneyin. Bitiş hatası görünür.
2. Bitişi 20.00 olarak düzeltin. Araç kimliğine A yazın ve kaydedin. Kaydedilmemiş değişiklik varken yayın düğmesi devre dışı kalır.
3. Taslağı test ortamında yayımlayın. Sayfayı yenileyin ve kampanyanın hâlâ listede olduğunu gösterin.
4. Aynı araç için 19.00–21.00 aralığında ikinci taslak oluşturun. Çakışma nedeniyle yayımlanamaz. Başlangıç 20.00 yapılırsa aralıklar bitişik olur ve yayın mümkündür.

Boş havuz tüm araçları kapsar. Bir kampanya 0 ile 1000 arasında öncelik ve en fazla 40 farklı araç kimliği alır. Aynı anda iki yayın isteği gelirse sunucu çakışma kontrolünü ve kaydı tek işlem sırası içinde yapar.

## Test sırası

215 kontrolün 133’ü web, 19’u Java birim testi, 11’i entegrasyon, 7’si Selenium ve 45’i AI destekli API senaryosudur. Her AI senaryosu bir kez sayılır. Doğrulama amaçlı ek okumalar bu sayıya dahil edilmez.

| Aşama | Kontrol | Kanıt |
| --- | --- | --- |
| Derleme | TypeScript, Vite, izolasyon denetimi, Java 21 | Paketlenmiş panel |
| Birim | 133 Vitest ve 19 JUnit testi | V8 ve JaCoCo HTML raporları |
| Entegrasyon | 11 HTTP ve H2 testi, eşzamanlı yayın ve yeniden başlatma dahil | Surefire XML |
| E2E | Chrome ile oturum, oyuncu, destek ve kampanya akışları | 7 Selenium testi ve ekran görüntüleri |
| AI | Qwen ile 17 kampanya, 12 oyuncu ve 16 destek senaryosu | agent.json |
| Dağıtım | Ayrı bir GitHub çalıştırıcısında aynı JAR ve boş H2 | deploy-health.json |

GitHub Actions ödev dalında `admin/**` veya ödev iş akışı değiştiğinde başlar. İlk hatada kalan testler ve dağıtım atlanır. Mevcut raporlar hata halinde de saklanır. Testler geçerse `odev-test` ortamında paket çalıştırılır. Sunucuya gömülen commit kimliği, panel başlığı, oturumsuz isteğin reddi ve boş kampanya listesi doğrulanır. Ardından aynı paket Docker içinde ayrı bir parolayla açılır ve giriş kontrol edilir. Bu test ortamı iş bitince kapanır. JAR dosyası çalışmanın çıktılarından indirilebilir.

JaCoCo, `Rules` sınıfında en az %85 satır ve %80 dal kapsamı arar. Bu eşikler projede seçilmiştir. Entegrasyon sonunda tüm Java kodunda %85 satır ve %75 dal eşiği kontrol edilir. Vitest çalışmasında V8 ile ölçülen dosyalar için satır, dal, fonksiyon ve ifade kapsamının her birinde en az %81 aranır. Bu ölçüm Selenium çalışmasını içermez. Testler veya kapsam eşikleri başarısız olursa dağıtım başlamaz.

Web testleri oturum ve kampanya yönetimi, oyuncu işlemleri, destek, fotoğraf yüklemeleri, koleksiyon, sandık, şikâyet ve mağaza akışlarını sınar. V8 yalnızca Vitest sırasında yüklenen dosyaları ölçer. Arayüz testlerinde servis yanıtları, dosya yüklemeleri, 3D görüntüleyici ve ses oynatıcı yerel örneklerle taklit edilir. `tests/panelHarness.ts` bu amaçla kullanılan test yardımcısıdır ve uygulama kapsamından çıkarılmıştır. Java API ile gerçek tarayıcı akışları ayrıca Selenium ile doğrulanır.

## Ek testleri yerelde çalıştırma

Önce yukarıdaki derlemeyi tamamlayın. Selenium için Chrome ve uyumlu ChromeDriver gerekir. AI testi için Ollama’yı başka bir terminalde `OLLAMA_HOST=127.0.0.1:11571 ollama serve` ile başlatın. Python 3 kullanılır.

```sh
mvn -B -ntp -f backend/pom.xml -Dtest=ApiIT jacoco:prepare-agent surefire:test jacoco:report jacoco:check@overall
ci/run-service.sh selenium
OLLAMA_HOST=127.0.0.1:11571 ollama pull qwen2.5:0.5b
ci/run-service.sh agent
ci/run-service.sh deploy
python3 ci/report.py local
```

Her aşama ayrı bir geçici H2 veritabanı açar. AI ajanı entegrasyon test adlarını, Java kurallarından çıkardığı sınırları ve testlerde bulduğu örnekleri yerel modele verir. Model, izin verilen değerlerden girişleri seçer. Ajan kampanyalarda beklenen HTTP kodunu ve çakışma sayısını modelden bağımsız hesaplar. Oyuncu ve destek için ikinci model çağrısı örnek hesap, seviye, eksik alan, mesaj ve geçersiz işlem gibi girdileri belirler. Ajan her değişiklikten sonra API üzerinden listeyi tekrar okur. Yanıtı ve tüm kayıtları beklenen durumla karşılaştırır. Örneğin eski sürümle gönderilen yanıt 409 dönmeli ve önceki mesajları değiştirmemelidir. Modelden gelen kod çalıştırılmaz. Model yanıt vermezse, çıktı geçersizse veya beklenti karşılanmazsa aşama başarısız olur.

Yerelde Java raporu `backend/target/site/jacoco/index.html`, TypeScript raporu `coverage/index.html` ve ajan raporu `backend/target/agent.json` altındadır.

## Sunum ve kanıtlar

- Oyuncular ekranında Deniz'i seçip seviye ve hesap durumunu değiştirin. Yenilemeyle kaydı kontrol edin.
- Destek taleplerinde bir yanıt kaydedin. Talebi kapatıp yeniden açın. İşlemler yalnızca ödev veritabanını etkiler.
- Actions çalışmasından `dagitim-kaniti` paketini indirip içindeki `report.html` dosyasını açın. Testler başarısızsa `test-raporlari` paketinde aşama raporu bulunur. Yerelde tek rapor `backend/target/report.html` dosyasıdır.
- AI ajanı ad, havuz ve araç kimliği sınırlarını Java kaynaklarından çıkarır. Testlerdeki açık sayı örneklerini yaklaşık olarak saptar. Model ek denemeyi seçer. Hata durumunda `--diagnose` komutu JUnit çıktılarını, istisna türlerini ve başarısız ajan sonuçlarını kurallarla değerlendirir. Bu adım yeni test başlatmaz.

## İsteğe bağlı bağımsız web ortamı

`admin/render.yaml` dosyası ödev dalına bağlı ayrı bir Render Free servisi tanımlar. Render Blueprint kurulumu ve servis bağlantısı gerekir. [CI kontrollerini bekleme](https://render.com/docs/blueprint-spec) seçilidir. İlk kurulumu başarılı bir ödev sürümünden başlatın. Servisin ana dizini `admin` olmalıdır. Docker derlemesi sürüm olarak `RENDER_GIT_COMMIT` kullanır. `/api/health` çıktısındaki sürümü GitHub çalışmasıyla karşılaştırın.

Kullanıcı adı `demo`, parola Render'ın oluşturduğu `PANEL_PASSWORD` değeridir. Parolayı depoya eklemeyin. Bu mod HTTPS ve geçici H2 kullanır. [Ücretsiz servisin uyku ve yeniden başlatma davranışı](https://render.com/docs/free) nedeniyle örnek kayıtlar sıfırlanabilir. Actions raporundaki Docker doğrulaması GitHub çalıştırıcısını kapsar.
