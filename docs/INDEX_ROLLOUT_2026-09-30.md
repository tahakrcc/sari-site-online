# 30 Eylül 2026 indeks geçişi

Bu plan, mevcut denetim düzeltmelerindeki yeni indeksleri production verisi üzerinde kurmak içindir. Bu belgenin yazılması bir deploy veya production backfill işlemi değildir. Kaynak ağaçta başka değişiklikler bulunduğu için her aşama, içeriği gözden geçirilmiş ayrı bir commit üzerinden yürütülmelidir. Hedef production URL'si `https://shocking-rabbit-956.convex.cloud` olmalıdır.

## İndeks envanteri

| Tablo | Yeni indeks | İlk kullanan kod |
| --- | --- | --- |
| `players` | `search_directory` | `convex/players.ts` |
| `vehicleOwnershipEvents` | `by_vehicleGameId_and_ownerId_and_acquiredAt` | `convex/vehicleOwnership.ts` |
| `listings` | `by_status_sellerType_category_price` | `convex/tutorial.ts` |
| `promotionEntitlements` | `by_listingGameId_and_expiresAt` | `convex/store.ts` |
| `offers` | `by_buyer_status_updatedAt`, `by_seller_status_updatedAt` | `convex/offers.ts`, `convex/lib/playerModerationJobs.ts` |
| `tradeOffers` | `by_listing_proposer_status_expiresAt`, `by_proposer_status`, `by_recipient_status` | `convex/tradeOffers.ts`, `convex/lib/playerModerationJobs.ts` |

Bu dokuz indeks mevcut ve dolu olabilecek tablolara ekleniyor. İlk deploy'da normal indeks olarak tanımlanırlarsa Convex indeks doldurma tamamlanana kadar deploy'u bekletir. Yeni `listingUploadUsage`, `adminUploadUsage`, `uploadCleanupQueue`, `playerActivityMarkers` ve `playerActivityCounts` tablolarının indeksleri ise ilk kurulumda boş tablolara ait olduğu için bu geçişin kapsamı dışındadır. Production satır sayıları bu çalışmada ölçülmedi; aşama öncesinde Dashboard'dan her tablo için kaydedilmelidir.

## Aşama 1 — indeksleri hazırla

1. Hâlen production'da çalışan backend commit'ini, deployment adını, URL'yi ve yukarıdaki tabloların satır sayılarını kaydet. Temiz bir release dalını bu commit'ten oluştur. Birleşmemiş çalışma ağacını doğrudan deploy etme.
2. Bu dalda yalnız `convex/schema.ts` değişsin. Yukarıdaki sekiz veritabanı indeksi `{ fields: [...], staged: true }` biçiminde, `players.search_directory` ise `{ searchField: 'directorySearchText', staged: true }` biçiminde eklensin. `players.directorySearchText` alanı yoksa `v.optional(v.string())` olarak eklensin. Örneğin takas indeksi `.index('by_listing_proposer_status_expiresAt', { fields: ['listingGameId', 'proposerId', 'status', 'expiresAt'], staged: true })` olmalıdır. Bu nesne sözdizimi projede kurulu Convex 1.46.0'ın `TableDefinition.index` ve `searchIndex` tipleriyle doğrulandı. İndeks adları ve alan sırası envanterdeki mevcut aday şemayla aynı kalsın.
3. Bu aşamada `convex/store.ts`, `convex/offers.ts`, `convex/lib/playerModerationJobs.ts`, `convex/players.ts`, `convex/tutorial.ts` veya `convex/vehicleOwnership.ts` içindeki yeni indeks kullanan kodu deploy etme. Convex staged indeksler tamamlanıp etkinleştirilmeden sorgulanamaz.
4. Aynı şema geçişini önce staging/dev deployment'da prova et. Doğru production hedefi ve yalnızca amaçlanan şema farkı doğrulandıktan sonra `npx convex deploy --dry-run` çıktısını incele; yetkili release adımında `npx convex deploy --message "stage audit indexes"` komutunu çalıştır. `--skip-large-indexes-check` kullanma.
5. Production Dashboard → Data → Indexes bölümünde dokuz indeksin **backfill complete** durumunu tek tek doğrula. Bu durum sağlanmadan Aşama 2'ye geçme. İşlem sürerken mevcut backend fonksiyonları çalışmaya devam etmeli; hata ve kaynak kullanımını Convex Logs'tan izle.

## Aşama 2 — indeksleri etkinleştir ve aday kodu yayımla

1. Aşama 1'in tamamlandığı production deployment'ı doğrula. Temiz aday commit'inde dokuz indeksin `staged: true` işaretini kaldır; alan sırasını değiştirme. İlgili yeni sorgular ve diğer denetim düzeltmeleri bu commit'te yer alsın.
2. `npm run typecheck`, `npm run check:scale`, `npm run test:once` ve `npm run test:release-gate` kontrollerini çalıştır. Son şema farkını ve `npx convex deploy --dry-run` çıktısını incele. Production hedefi doğrulandıktan sonra backend'i deploy et.
3. Backend yayımlandıktan sonra `npm run backfill:release -- --prod` çalıştır. Betik, ilk mutation'dan önce durum yanıtındaki deployment URL'sini sabit production URL'siyle eşleştirir. Ardından `npm run backfill:release -- --prod --verify-only` ile beş işin tamamlandığını doğrula. Eski hazır işaretleri yeni veri sürümü için geçerli değilse `--rerun` seçeneğiyle kontrollü tekrar çalıştır.
4. Dashboard'da indekslerin etkin olduğunu, ilan/araç/oyuncu arama örneklerinin beklenen kayıtları bulduğunu ve iade mutasyonunun hata üretmediğini denetle. Backfill hazır işaretleri, arama indeksinin örnek sonuçlarını tek başına kanıtlamaz. `scripts/check-release-readiness.mjs` production build sırasında sabit production URL'sindeki beş işaretçiyi ayrıca sorgular.
5. Bu kontroller tamamlanmadan yeni mobil istemciyi mağaza kanalına açma.

## Sorun halinde geri dönüş

- Aşama 1'de indeks doldurma takılırsa mevcut backend kodunu koru ve istemci yayını durdur. Başarısız indeksi düzeltip yeniden stage et; kullanılmayan staged indeksi kaldırmak için ayrıca gözden geçirilmiş bir şema deploy'u yap. Production verisini geri yükleme.
- Aşama 2'de kod hatası görülürse yeni indeksleri ve eklenen opsiyonel şema alanlarını koruyan bir backend düzeltmesi veya eski fonksiyonlara dönüş deploy et. Yeni sorgular kalırken indeksleri silme; eski şemaya kör dönüş yeni belgeleri reddedebilir.
- Backfill hata verirse mobil yayını durdur, job ve Convex loglarını incele, idempotent işi düzeltip devam ettir veya `--rerun` ile başlat. İade uzlaştırmasının yaptığı veri değişikliklerini snapshot restore ile otomatik geri alma; önce etkilenen satın alma ve hakları karşılaştır.

Kaynak: [Convex staged indexes](https://docs.convex.dev/database/reading-data/indexes/), [Convex deploy komutu](https://docs.convex.dev/cli/reference/deploy).
