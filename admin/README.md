# Sarı Araba yönetim paneli

Yazılım Doğrulama ve Geçerleme projesi, özel araç kampanyalarının taslak, yayın ve kapatma işlemlerini sınar. [Ödev dalındaki değişiklikler ve testler](https://github.com/tahakrcc/sari-site-online/actions?query=branch%3Aodev%2Fyazilim-dogrulama) GitHub Actions üzerinden izlenebilir.

## Yerel kurulum

Node.js 22.13 veya üzeri, JDK 21 ve Maven 3.9 gerekir. Bu bölümdeki komutları depo kökündeki `admin` klasöründe çalıştırın.

```sh
npm ci
npm run build
npm run test:coverage
mvn -B -ntp -f backend/pom.xml clean package
java -Ddb=jdbc:h2:./backend/data/campaigns -jar backend/target/panel.jar
```

[Paneli açın](http://127.0.0.1:8097/). Kullanıcı adı ve parola `demo`. Bu, tarayıcıdaki örnek oturumdur. Gerçek hesaplar kullanılmaz. Sunucu yalnızca 127.0.0.1 üzerinde dinler. Kampanya kayıtları H2 dosyasında saklanır. Diğer ekranlardaki veriler örnektir. Geliştirme sırasında Java çalışırken `npm run dev` ile arayüzü 5199 portunda açabilirsiniz.

## Derste gösterilecek örnek

1. **Simsarlık → Özel araç saatlerini yönet** ekranını açın. Bir ad girin, aynı gün 18.00 ile 17.00 arasında bir kampanya kaydetmeyi deneyin. Bitiş hatası görünür.
2. Bitişi 20.00 olarak düzeltin. Araç kimliğine A yazın ve kaydedin. Kaydedilmemiş değişiklik varken yayın düğmesi devre dışı kalır.
3. Taslağı test ortamında yayımlayın. Sayfayı yenileyin ve kampanyanın hâlâ listede olduğunu gösterin.
4. Aynı araç için 19.00–21.00 aralığında ikinci taslak oluşturun. Çakışma nedeniyle yayımlanamaz. Başlangıç 20.00 yapılırsa aralıklar bitişik olur ve yayın mümkündür.

Boş havuz tüm araçları kapsar. Bir kampanya 0 ile 1000 arasında öncelik ve en fazla 40 farklı araç kimliği alır. Aynı anda iki yayın isteği gelirse sunucu çakışma kontrolünü ve kaydı tek işlem sırası içinde yapar.

## Test sırası

| Aşama | Kontrol | Kanıt |
| --- | --- | --- |
| Derleme | TypeScript, Vite, izolasyon denetimi, Java 21 | Paketlenmiş panel |
| Birim | 13 Vitest ve 14 JUnit testi | V8 ve JaCoCo HTML raporları |
| Entegrasyon | 6 HTTP ve H2 testi, eşzamanlı yayın ve yeniden başlatma dahil | Surefire XML |
| E2E | Chrome ile hatalı giriş ve kampanya yaşam döngüsü | 2 Selenium testi ve ekran görüntüleri |
| AI | Qwen’in ürettiği değerlerle 7 servis senaryosu | agent.json |
| Dağıtım | Ayrı bir GitHub çalıştırıcısında aynı JAR ve boş H2 | deploy-health.json |

GitHub Actions ödev dalında `admin/**` veya ödev iş akışı değiştiğinde başlar. İlk hatada kalan testler ve dağıtım atlanır. Mevcut raporlar hata halinde de saklanır. Testler geçerse `odev-test` ortamında paket çalıştırılır. Sunucuya gömülen commit kimliği, panel başlığı ve boş kampanya listesi doğrulanır. Bu test ortamı iş bitince kapanır. JAR dosyası çalışmanın çıktılarından indirilebilir.

JaCoCo, `Rules` sınıfında en az %85 satır ve %80 dal kapsamı arar. Bu eşikler projede seçilmiştir. Genel Java kapsamı ve Vitest’in ölçtüğü TypeScript kapsamı ayrı raporlanır.

## Ek testleri yerelde çalıştırma

Önce yukarıdaki derlemeyi tamamlayın. Selenium için Chrome ve uyumlu ChromeDriver gerekir. AI testi için Ollama’yı başka bir terminalde `OLLAMA_HOST=127.0.0.1:11571 ollama serve` ile başlatın. Python 3 kullanılır.

```sh
mvn -B -ntp -f backend/pom.xml -Dtest=ApiIT jacoco:prepare-agent surefire:test jacoco:report
ci/run-service.sh selenium
OLLAMA_HOST=127.0.0.1:11571 ollama pull qwen2.5:0.5b
ci/run-service.sh agent
ci/run-service.sh deploy
```

Her aşama ayrı bir geçici H2 veritabanı açar. AI ajanı entegrasyon test adlarını ve kuralları yerel modele verir. Model, izin verilen değerlerden girişleri seçer. Python bağımsız olarak beklenen HTTP kodunu ve çakışma sayısını hesaplar. Modelden gelen kod çalıştırılmaz. Model yanıt vermezse, çıktı geçersizse veya beklenti karşılanmazsa aşama başarısız olur.

Yerelde Java raporu `backend/target/site/jacoco/index.html`, TypeScript raporu `coverage/index.html` ve ajan raporu `backend/target/agent.json` altındadır.
