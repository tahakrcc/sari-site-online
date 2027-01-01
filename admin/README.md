# Sarı Araba yönetim paneli

Bu klasör Yazılım Doğrulama ve Geçerleme dersi için ayrılmıştır. Değişiklikler burada yapılır. Oyunun kaynak klasörü, canlı veri tabanı ve gerçek kullanıcı hesapları bu çalışma için gerekli değildir.

## İlk adım · Yerel kopya

Bu çalışma [odev/yazilim-dogrulama](https://github.com/tahakrcc/sari-site-online/tree/odev/yazilim-dogrulama) dalındadır. Node.js 22.13 veya üzeri gerekir. Depo kökünden `cd admin` ile panel klasörüne geçin.

- İlk kurulumda `npm ci` bağımlılıkları kurar.
- `npm run dev` geliştirme sunucusunu [5199 numaralı yerel portta](http://127.0.0.1:5199/) açar.
- `npm test` panelin Vitest testlerini çalıştırır.
- `npm run build` TypeScript denetimi, derleme, canlı bağlantı işaretleri ve paket boyutu kontrollerini yapar.
- `npm run preview` son derlemeyi [4199 numaralı yerel portta](http://127.0.0.1:4199/) sunar.

Deneme hesabının kullanıcı adı ve şifresi `demo`. Giriş tarayıcı içinde taklit edilir. Gerçek yönetici bilgilerini kullanmayın. Örnek oturum 30 dakika sürer. Kampanya kayıtları bellekte tutulur ve sayfa yenilendiğinde sıfırlanır.

## Kontrol senaryosu

1. Giriş yapıp kontrol merkezinde iki örnek oyuncu olduğunu doğrula.
2. Simsarlık ekranında **Özel araç saatlerini yönet** seçeneğini aç.
3. Bir ad gir. Aynı gün için başlangıcı 18.00, bitişi 17.00 seç. Kaydettiğinde hata mesajı görünmeli.
4. Bitişi 20.00 yap ve tekrar kaydet. Taslak listede görünmeli.
5. Çıkış yap. Deneme hesabının giriş ekranı açılmalı.

Bu akış yerel önizlemede elle doğrulandı. Mevcut dört dosyadaki 13 Vitest testi geçti. Bu kontroller Java, Selenium ve yapay zekâ aşamalarından ayrı tutulur.

## Sınırlar ve sonraki adım

Panelin sayfa kaynakları kopyalandı. Kontrol merkezi, oyuncu araması ve kampanya ekranı örnek veri kullanır. Bazı listeler boştur. Yerel veri desteği eklenmeyen ekranlarda açıklama gösterilir. Sunucuya bağlı işlemler kapalıdır. API tipleri yerel bir kopyadır. Vite, veri çağrılarını `tests/brokerage.mock.ts` dosyasına yönlendirir.

Sırada bağımsız Java kampanya servisi, JUnit ve JaCoCo var. Ardından veritabanı entegrasyonu, Selenium, AI ajanı ve test ortamına koşullu dağıtım gelecek.
