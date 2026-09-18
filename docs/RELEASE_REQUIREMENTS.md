# Production yayın girdileri

Kod tarafındaki mağaza ve reklam akışları hazırdır. Aşağıdaki değerler gerçek hizmet hesaplarından alınmadan production derlemesi bilinçli olarak engellenir.

## Convex production ortamı

- `ADMIN_ACCESS_CODE_SECRET` (en az 32 karakterlik rastgele secret; tek kullanımlık yönetici kodlarını özetler)
- `ADMIN_LOGIN_CONTEXT_SECRET` (en az 32 karakterlik rastgele secret; Convex ve Vercel'de aynı değer olmalı, sunucudan alınan IP/konum kaydını imzalar)
- `APPLE_IAP_ISSUER_ID`, `APPLE_IAP_KEY_ID`, `APPLE_IAP_PRIVATE_KEY`
- `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`

İlk owner, kullanıcı adı allowlist'iyle değil mevcut oyuncunun immutable `playerId`
değeri kullanılarak `internal.adminAccess.provisionFirstOwner` ile bir kez provision
edilir. Web panelindeki owner/admin işlemleri, mobil uygulamanın ürettiği tek kullanımlık kod doğrulanmadan çalışmaz.

Apple ve Google mağazalarında `shared/storeProducts.ts` içindeki şu dört tüketilebilir ürün kimliği oluşturulup sandbox/license tester ile doğrulanmalıdır:

- `com.sariaraba.app.coins75k`
- `com.sariaraba.app.coins160k`
- `com.sariaraba.app.coins425k`
- `com.sariaraba.app.coins900k`

## EAS production ortamı

- `EXPO_PUBLIC_ADMOB_APP_ID_ANDROID`
- `EXPO_PUBLIC_ADMOB_APP_ID_IOS`
- `EXPO_PUBLIC_ADMOB_REWARDED_ANDROID`
- `EXPO_PUBLIC_ADMOB_REWARDED_IOS`
- `RELEASE_BACKEND_VERIFIED=1` (yalnızca aşağıdaki kontroller gerçekten yapıldıktan sonra)

`app.json` içindeki Google örnek AdMob uygulama kimlikleri production Android/iOS uygulama kimlikleriyle değiştirilmelidir. AdMob ödüllü reklam biriminde Server-Side Verification callback adresi `https://<production-convex-site>/admob/reward` olmalıdır. Test uygulama kimlikleri yalnızca geliştirme derlemelerinde kullanılır.

## Manuel yayın kapıları

- `app.json` içindeki EAS `extra.eas.projectId` değerinin production projesiyle eşleştiği doğrulanmalı.
- `EAS_IOS_SUBMIT_CREDENTIALS_VERIFIED=1` yalnız gerçek `ascAppId` ve App Store Connect submit yetkisi doğrulandıktan sonra verilmelidir.
- `EAS_ANDROID_SUBMIT_CREDENTIALS_VERIFIED=1` yalnız Play service account submit yetkisi doğrulandıktan sonra verilmelidir. Kimlik dosyası repoya eklenmemelidir.
- [OBSERVABILITY.md](./OBSERVABILITY.md) içindeki uygulama içi redaksiyonlu olay ekranı ve Convex Logs alarm sahipliği doğrulanmalı. Sentinel paketi mevcut olmadığı için bu coverage gap kabul edilmeden yayın yapılmamalı.
- [lib/legal.ts](../lib/legal.ts) içindeki ayrıntılı metinler hazırdır; yalnızca `[YAYIN ÖNCESİ: ...]` alanlarına veri sorumlusunun gerçek unvanı, tebligat adresi, destek adresi ve KVKK başvuru e-posta/KEP adresi girilmeli.
- Convex, Expo, Apple, Google ve AdMob için KVKK m.9 kapsamındaki yurt dışı aktarım mekanizması hukukçuyla belirlenmeli; gerekiyorsa standart sözleşme imzalanıp süresinde Kuruma bildirilmeli.
- VERBİS kayıt yükümlülüğü/istisnası gerçek veri sorumlusunun faaliyet ve ölçeğine göre kontrol edilmeli.
- Apple sandbox ve Google license tester hesaplarında satın alma, tekrar callback, iade ve tüketim senaryoları test edilmeli.
- AdMob test cihazında izin formu, tamamlanmayan reklam, SSV gecikmesi, aynı transaction tekrarı ve günlük üçüncü reklam reddi test edilmeli.
- Bu kontrollerden sonra `npm run check`, `npm run check:scale` ve `npm run check:release` çalıştırılmalıdır.
- Gerçek iOS ve Android geliştirme derlemelerinde `npm run e2e:mobile:smoke` ve test hesabıyla `npm run e2e:mobile` geçmelidir.
- [OBSERVABILITY.md](./OBSERVABILITY.md) içindeki çökme, hata oranı ve gecikme alarmları production projesinde etkinleştirilmelidir.
- [BACKUP_AND_RESTORE.md](./BACKUP_AND_RESTORE.md) uyarınca günlük backup işi ve disposable hedefte gerçek restore/count/sample drill’i tamamlanmalıdır.

## Ölçek düzeltmeleri sonrası çalıştırılacak tek seferlik iş

Galeri bilgisi (ad, plaka, tier) ilan belgesine denormalize edildi. Bu alanlar
eklenmeden önce oluşmuş ilanlar galeri markası olmadan görünür. Deploy sonrası
bir kez çalıştırın (idempotenttir, tekrar çalıştırılabilir):

```
npx convex run migrations/backfillListingGalleryFields:run '{}'
```

## Hesap kurtarma (e-postasız)

Uygulama e-posta sağlayıcısı kullanmaz. Şifresini unutan oyuncunun tek dönüş yolu,
kayıt sonrası bir kez gösterilen tek kullanımlık kurtarma kodudur:

- Kod 20 karakter Crockford Base32'dir (100 bit entropi) ve yalnızca Scrypt özeti
  saklanır. Kod hiçbir yerde açık tutulmaz, ikinci kez gösterilmez.
- Kodu olmayan oyuncuya (yeni kayıt veya eski hesap) uygulama açılışında
  kapatılamayan bir ekranda kod üretilir ve onaylatılır.
- Kod kaybedilirse Profil > Kurtarma Kodu bölümünden, mevcut şifre doğrulanarak
  yenilenir; eski kod anında geçersiz olur.
- Kurtarma başarılı olduğunda şifre değişir, TÜM oturumlar kapatılır ve yeni kod verilir.

Destek ekibi kodu göremez ve sıfırlayamaz. Kodunu ve şifresini birlikte kaybeden
oyuncunun hesabı kurtarılamaz — destek metinleri bunu açıkça söylemelidir.

## Kaba kuvvet koruması

Giriş, kayıt, kullanıcı adı sorgulama ve hesap kurtarma yüzeyleri kullanıcı adı
bazlı hız sınırına tabidir (`convex/authGuard.ts`). Politika kilitleme değil üstel
gecikmedir: hesap hiçbir zaman kilitlenmez, böylece bir saldırgan bilinen kullanıcı
adlarına kasten yanlış şifre girerek gerçek oyuncuları oyun dışında bırakamaz.
Sayaç tabloları günde iki kez cron ile temizlenir.

Kurtarma kodu tahminine karşı ek olarak katmanlı tavan uygulanır — dakikada 5,
saatte 20, günde 50 deneme — ve gecikme tavanı girişten uzundur (5 dk). Beşinci
başarısız denemede hesap sahibine uygulama içi uyarı bildirimi yazılır; başarılı
kurtarmada da "şifren kurtarma koduyla değiştirildi" bildirimi gönderilir.
