# Sarı Araba · Yazılım Doğrulama ve Geçerleme

Yönetim panelinde hatalı kampanyaları, yetkisiz işlemleri ve tutarsız satışları sınayan bir CI/CD projesi. Uygulama React ve TypeScript arayüzünü Java 21 sunucusunda sunar. H2 yalnızca ödev verilerini tutar.

[GitHub Actions çalışmaları](https://github.com/tahakrcc/sari-site-online/actions?query=branch%3Aodev%2Ffinal-jenkins) · [Jenkinsfile](Jenkinsfile) · [Veri modeli](VERITABANI.md) · [Sunum akışı](SUNUM.md)

## Yerel çalıştırma

Hazır paketi açtıktan sonra panel.jar bulunan dizinde JDK 21 ile aşağıdaki komutu çalıştırın.

```sh
java -Dport=8098 -Ddb=jdbc:h2:mem:final -jar panel.jar
```

[Paneli açın](http://127.0.0.1:8098/). Sayfa yenilendiğinde kayıtlar korunur. Ctrl+C ile sunucu kapanınca bellekteki örnekler sıfırlanır. Kalıcı kayıt için `-Ddb=jdbc:h2:./data/final-panel` kullanın. Önceki kampanya veritabanına yönlendirmeyin.

| Yerel kullanıcı | Parola | Yetki |
|---|---|---|
| demo | demo | Süper Admin. Pazar, kampanya, hesaplar, destek, günlük ve rol atama |
| mod | mod | Moderatör. Oyuncuyu görüntüleme, seviye ve askı durumunu değiştirme, moderasyon ve destek |
| destek | destek | Destek Personeli. Oyuncuyu görüntüleme ve talep yönetimi |

Sunucu her istekte izinleri H2 üzerinden denetler. Yetkisiz istekler 403, geçerli oturumu olmayan istekler 401 döner. Süper Admin denetim günlüğünde diğer iki hesabın rolünü değiştirebilir. Rolü değişen hesabın tekrar giriş yapması gerekir. Bu hesaplar yalnızca yerel ders demosu içindir. Docker test ortamında kısıtlı örnek hesaplar kapalıdır ve yöneticiye ayrı parola atanır.

## Kaynaktan derleme

Node.js 22.13+, Maven 3.9+, JDK 21 ve Python 3.10+ gerekir. Komutlar admin dizininde çalışır.

```sh
npm ci
npm run build
mvn -B -ntp -f backend/pom.xml clean package
java -Dport=8098 -Ddb=jdbc:h2:mem:final -jar backend/target/panel.jar
```

## Otomasyon

[İş akışı](../.github/workflows/odev.yml) yalnızca `odev/final-jenkins` dalında admin dizini veya iş akışı değiştiğinde tetiklenir. GitHub Actions ve geçici Jenkins birbirlerinden ayrı çalıştırıcılarda aynı sürümü sınar. Jenkins her işte iki ardışık çalışma yapar. İki doğrulama da geçerse uygulama paketi ayrı bir makinede başlatılır ve Docker ile sınanır. Sürüm, panel başlığı, oturumsuz istek ve yönetici oturumu doğrulanır. İş sonunda test ortamı kapanır. Herhangi bir hata kalan aşamaları ve son dağıtımı durdurur. Tanılama ve mevcut raporları toplama adımları hata halinde de çalışır.

1. Derleme, dosya izolasyonu ve başlangıç paketinin boyut kontrolü.
2. Vitest ile arayüz, JUnit ile Java testleri. V8 eşikleri satır, dal, ifade ve fonksiyon için ayrı ayrı %81. V8, Vitest'in yüklediği dosyaları ölçer. Kaynak ağaçta sınıf ekranlarına ek olarak özgün panelden izole bileşen testleri bulunur.
3. HTTP ve H2 entegrasyonu. JaCoCo tüm Java kodunda en az %85 satır ve %75 dal kapsamı arar. Rules sınıfı için birim testlerinde %85 ve %80 aranır.
4. Chrome ve Selenium. Giriş, 25 rota ve yetki sınırları. Her senaryo sonunda ekran görüntüsü alınır.
5. Qwen 2.5 0.5B destekli kampanya, oyuncu, destek ve pazar kontrolleri. Beklentileri Python ajanı API cevabı ve kayıtları yeniden okuyarak sınar.
6. JaCoCo açıklarına göre yeni test üretimi, doğrulama ve tekrar çalıştırma.
7. Test raporu, JAR dağıtımı, Docker kontrolü ve sürüm doğrulaması.

### Kalıcı AI testleri

[coverage_gaps.py](ci/coverage_gaps.py) JaCoCo XML içindeki eksik dalları ve çalışmayan satırları Java kaynaklarıyla eşleştirir. [generate.py](ci/generate.py) oturum, teklif ve destek için desteklenen beş hata örüntüsünü inceler. Model, eşleşen örüntü için test girdisi veya çağrı sırası seçer. Ajan doğrulanmış değerlerle sınırlı şablonlardan JUnit metotları oluşturur. Modelin serbest metin olarak sunduğu bir komut çalıştırılmaz. Her açık otomatik çözülemez.

Yeni metotlar Maven ile derlenip geçerse `ci/regressions.json` ve `AiGeneratedTest.java` üretilir. Sonraki derlemede yeniden oluşturma işlemi **birim aşamasından önce** başlar. Mevcut metotlar tekrarlanmaz. Yeni kurallar için JSON planı ve Java dosyası birlikte sürüm kontrolüne alınabilir. GitHub önbelleği geçicidir. Doğrulanmış metotların kaynak dosyasını koruyun. Jenkins iki çalışma arasında ayrı bir ajan belleği kullanır. [replay.py](ci/replay.py) ikinci çalışmanın Surefire sonuçlarında ilk çalışmanın metotlarını arar.

### Jenkins'i yerelde çalıştırma

Git deposunun admin dizininden, temiz bir commit üzerinde çalıştırın. Tarayıcı testleri için Chrome ile uyumlu ChromeDriver PATH içinde olmalıdır. Yerel Ollama ve Jenkins gereklidir. Yardımcı komut Jenkins 2.580.3 ve eklentilerini doğrulayıp geçici bir denetleyici başlatır. Var olan Jenkins kurulumunu değiştirmez. İlk indirme internet gerektirir.

```sh
# Birinci Terminal
OLLAMA_NO_CLOUD=1 OLLAMA_HOST=127.0.0.1:11571 ollama serve
```

```sh
# İkinci Terminal
export OLLAMA_HOST=127.0.0.1:11571
ollama pull qwen2.5:0.5b
PANEL_RUNS=2 ci/jenkins/run.sh
python3 -B ci/replay.py "backend/target/jenkins-$(git rev-parse HEAD)"
```

Denetleyici Git'in son commit'inden yalnızca admin klasörünü dışa aktarır. Değişiklikler çalışma kopyasındaysa önce yerel commit oluşturun. Başlatıcı yalnızca bu projede güvenilen bir commit için kullanılmalıdır. Jenkins'in kendi deneme dağıtımı 18099 numaralı yerel portta gerçekleşir. 18097 ve 18098 Selenium ile AI ajanına ayrılmıştır.

### Kanıtlar

GitHub Actions içindeki `test-raporlari` Java ve web kapsamını, XML sonuçlarını, Selenium görüntülerini ve AI raporlarını içerir. `jenkins-kanitlari` içindeki 1 ve 2 dizinlerini ve `replay.json` dosyasını karşılaştırın. `dagitim-kaniti/report.html` dağıtımı da içeren toplu rapordur.

Pazar, oyuncu, kampanya, rol, oturum, destek ve denetim günlüğü H2 kullanır. Kontrol merkezindeki göstergeler örnektir. Mağaza, geri bildirim ve moderasyon filtreleri yerel örnek veri kullanır. Sandık, koleksiyon, sezon, sürüm, ilan planları, açık artırma, duyuru ve bildirim ekranları plan hesaplar veya önizler ve denetim kaydı oluşturur. Dışarıya yayın ya da bildirim gönderilmez.
