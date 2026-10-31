> Güncel durum — 11 Ekim 2026: `models.sariaraba.com.tr` R2 bağlantısı aktif. Küçültülmüş 82 modelin HTTPS indirmesi, boyutu ve SHA-256 değeri doğrulandı. İkinci istekte Cloudflare cache HIT ve byte-range isteğinde HTTP 206 doğrulandı. Yerel `eas.json` üretim profiline 82 model eşlemesi eklendi; mobil build/OTA/mağaza yayını yapılmadı, kurulu sürümler kendiliğinden R2’ye geçmez. 5 test dosyasında 67 test geçti. Kanıt: `artifacts/r2-live-2026-10-11/STATUS.md`. Aşağıdaki ilk hazırlık/pilot notları tarihseldir; bekleyen DNS ifadeleri artık geçerli değildir.

# Android / iPhone R2 model pilotu

Durum (11 Ekim 2026): Kullanıcı onayıyla R2 aboneliği etkinleştirildi ve
`sariaraba-models` Standard bucket'ı Western Europe konumunda oluşturuldu.
`models/` klasöründeki büyük kopyalar kullanıcı isteğiyle silindi. Yerlerine
`bmv-320i-1024.glb` (4,72 MB) ve `chevrol-corvet-c7-1024.glb` (5,88 MB)
yüklendi; tekrar indirilerek dosya bütünlükleri doğrulandı. Bunlar hazırlık
kopyalarıdır. Convex depolamasına da yeni kimliklerle yüklenip doğrulandılar; aktif model bağlantıları henüz değiştirilmedi. Yeni sürüm ve gerçek indirme UUID eşlemesi `artifacts/convex-model-versions-2026-10-11/staged-manifest.json` içinde hazır. DNS Turkticaret'te; bu hesapta
bağlı zone yok. Özel domain/DNS hazırlığı bekliyor. Public access açılmadı,
erişim anahtarı oluşturulmadı, native R2 yönlendirmesi etkinleştirilmedi.
Ayrıntı: `artifacts/r2-pilot-2026-10-11/STATUS.md`.


## Kaynakların korunması

Aşağıdaki saklama davranışı yerel kodda mevcuttur. Bu hazırlık adımında üretime kod yayını yapılmadı; aktif model geçişinden önce üretim saklama davranışı doğrulanmalıdır.

`vehicleModels.register` ve `commitProcessed` değişen modelin eski storageId'sini
`vehicleModelVersions` tablosuna kaydeder; dosyayı silmez. Tablo slug/storageId ve
storageId indekslerini kullanır. Aynı sürüm tekrar arşivlenmez. Eski quiz oturumları
kendi storageId'lerini kullanmaya devam eder. `discardUpload` ve ham dosya temizliği
aktif/arşivlenmiş model dosyalarını silmez; kullanılmayan geçici yüklemeler temizlenir.
Katalog silme de kullanılmayan 3D bağlantısını kaldırırken dosyayı arşivler;
eski quiz oturumlarının kaynağı korunur.

Arşiv için otomatik süreli silme yok. İleride referansları inceleyen ayrı temizlik
politikası gerekir. Daha önce silinmiş dosyalar bu değişiklikle geri gelmez.
Geri dönüş: doğrulanmış eski storageId'yi `register` ile yeniden etkinleştir;
bu da mevcut sürümü korur. Üretimde ayrıca kapsam/hedef doğrulaması yapılır.

## Mobil dağıtım

Backend ve eski uygulamalar hâlâ Convex URL'si alır. Native önbellek, yalnızca
açık eşlemedeki Convex indirme UUID değeri için önce CDN kopyasını dener. İndirme UUID değeri `_storage` belge kimliği değildir. HTTP/indirme
hatası veya geçersiz GLB başlığında kısmi dosyayı siler, aynı Convex URL'sine döner.
İki kaynak da başarısızsa hata döner; sonraki açılış tekrar deneyebilir. Takılmış
ağ bağlantısının süre sınırı hâlâ native indirme altyapısına bağlıdır; yeni bir
zorunlu zaman aşımı/cancel mekanizması eklenmedi.

Önbellek kimliği kaynak Convex URL'si/sürümü üzerinden korunur. CDN açma/kapama
geçerli yerel dosyayı yeniden indirtmez; yeni model farklı storageId alır. İndirme
paylaşımı ve aktif dosya koruması iki kaynak denemesi boyunca sürer. Native'de
merkezi `ensureLocalModel` kullanan görüntüleyiciler ve quiz ön yükleme kapsanır.
Web dağıtımı bu pilotta Convex'te kalır.

Yapılandırma (yalnız doğrulanmış pilot kopyalar hazırken):

```dotenv
EXPO_PUBLIC_R2_MODELS_ENABLED=true
EXPO_PUBLIC_R2_MODEL_BASE_URL=https://<size-ait-cdn-alan-adi>
EXPO_PUBLIC_R2_MODEL_OBJECT_MAP={"<indirme-uuid>":"models/<degismez-dosya-adi>.glb"}
```

Mevcut `EXPO_PUBLIC_CONVEX_URL` kaynak origin'i sınırlar. Geçersiz ayar, boş izin
listesi veya listede olmayan model Convex'te kalır. HTTPS zorunludur; URL'ye parola,
query token veya fragment konulamaz; `r2.dev` üretim pilotu için reddedilir.
Bunlar açık dağıtım ayarlarıdır; R2 yazma anahtarları uygulamaya asla eklenmez.
Expo public değişkenleri istemci paketine gömülür; değiştirmek istemci güncellemesi
gerektirir. Sunucu tarafından anlık kapatma anahtarı değildir. CDN isteği hata verirse
istemci otomatik Convex'e döner; acil geri dönüşte CDN nesnesinin servisten kaldırılması
bu yolu tetikleyebilir. Geçerli ama yanlış GLB otomatik ayırt edilmez: yayın hash kontrolü şarttır.

## Pilot dosya listesi ve bütünlük

Üretimden salt okunur `vehicleModels` ve `_storage` JSON envanteri alındıktan sonra:

```sh
node scripts/prepare-r2-models.mjs models.json storage.json chevrol-corvet-c7,bmv-320i pilot.json
```

Araç yalnız yerel manifest üretir; hiçbir dosyayı yüklemez veya ayarı açmaz.
En fazla 10 seçilmiş slug; eksik dosya, eksik hash veya belirsiz kayıt reddedilir.
Her kayıtta `models/<storageId>.glb`, SHA-256, boyut, MIME ve cache başlıkları vardır.
10 Ekim hazırlığı: `artifacts/model-optimization-2026-10-10/r2-originals-manifest.json`.
Bu manifest mevcut **orijinallere** aittir; yerel orijinaller hash/boyutla doğrulandı.

**Küçültülmüş dosyayı eski storageId anahtarına yükleme.** Önce küçültülmüş dosya
Convex'e yeni storageId ile güvenli kaydedilir; sonra güncel envanterden yeni manifest
üretilir. CDN ve Convex kopyaları byte-byte aynı olmalıdır. Model kopyası kamuya açık
katalog verisidir; özel kullanıcı dosyalarını bu bucket'a taşıma.

Gerçek geçiş sırası:

1. Saklama şeması/kodu ayrılmış kapsamla sunucuya yayımlanır; eski istemci uyumludur.
2. Seçilen iki küçültülmüş model yeni storageId ile kaydedilir. Eski referanslar kalır.
3. Onaylanan R2 hesabında Standard bucket, özel domain, GLB cache kuralı ve gerekli
   GET/HEAD/range/CORS koşulları hazırlanır. Ücretli kaynaklar ayrıca değerlendirilir.
4. Manifestteki dosyalar tam anahtarlara kopyalanır; CDN GET gövdesinin SHA-256/boyutu
   manifestle karşılaştırılır. MIME, cache başlıkları ve HTTPS doğrulanır.
5. Yalnız iki yeni storageId native izin listesine alınır; istemci pilotu dağıtılır.
6. Android/iPhone'da ilk/ikinci açılış, temizleme, çevrimdışı önbellek, CDN hatası,
   sürüm yenileme ve eski quiz oturumları ölçülür. Sonuçlar uygun olursa kapsam genişler.

Yerel otomatik testler ağ/disk davranışını taklit eder; gerçek R2 erişimi, gerçek
Android/iPhone WebView veya ağ gecikmesi kanıtı değildir. Hesap/domain/dosya kopyaları
olmadan canlı pilot yapılmış sayılmaz.
