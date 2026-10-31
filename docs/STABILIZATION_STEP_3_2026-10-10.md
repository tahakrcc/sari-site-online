# Stabilizasyon — Adım 3

Tarih: 10 Ekim 2026. Durum: yerel uygulama ve doğrulama tamamlandı; canlıya yayımlanmadı.

## Davranış

- Düello eşleştirmesinde iki tarafın da mevcut hesap durumu kontrol edilir.
- Silinmiş, silinmesi bekleyen, silme talebi bulunan, kalıcı veya süresi dolmamış geçici yasaklı hesaplar sonuç/katılım ödülü, XP, eşleşememe önceliği ve sonuç bildirimi almaz.
- Sonuç anında kapalı olan hesabın ödülü biriktirilmez; sonradan açıldığında geriye dönük verilmez. Süresi dolmuş yasak aktif hesap gibi değerlendirilir.
- Aktif rakibin ödülü bağımsız hesaplanır; diğer hesabın kapalı veya eksik olması bu ödülü engellemez. Oy sonucu değişmez.
- Sonuçlandırma tekrarı ikinci ödül oluşturmaz.
- Silme işi kişisel düello profilini, katılım kayıtlarını, verilen oy kayıtlarını ve oy ilerleme sayaçlarını 50 kayıtlık gruplarla temizler.
- Ortak maç geçmişi ve toplam oy sonucu korunur; oyuncu kimliği mevcut anonimleştirilmiş oyuncu kaydına bağlı kalır. Maç snapshot'ında oyuncu adı bulunmaz. Diğer oyuncunun geçmişi ve sonuçlandırma hakkı silinmez.
- Açık artırmada teklifi geçilen kalıcı silinmiş hesaba eski bloke geri yazılmaz. Silinmesi bekleyen veya askıdaki hesapların mevcut paraları iade edilir; bunlar ödül değildir. Bu hesaplara sonuçlandırmada araç teslim edilmez.

## Test kanıtı

Yeni yaşam döngüsü testlerinin ilk sürümünde 11 test düzeltme öncesi başarısızdı; düzeltme sonrası geçti.

Son hedefli çalıştırma: 26/26 test geçti (12 düello yaşam döngüsü, 14 açık artırma).
- Beş kapalı hesap durumu için sonuç ödülü, XP, bildirim ve tekrar sonuçlandırma.
- Beş kapalı hesap durumu için eşleşememe ödülü ve öncelik.
- Süresi dolmuş geçici yasağın ardından yalnız bir kez katılım ödülü.
- 55 kayıtla sayfalı kişisel veri temizliği; ortak maç korunması; aktif rakibin ödülü; silme işinin finale kadar tamamlanması ve sonradan bakiyenin yeniden açılmaması.
- Teklifi geçilen silinmiş/silinmesi bekleyen/yasaklı hesaplarda iade.
- Silinmesi bekleyen/yasaklı kazananın parasının yalnız bir kez iadesi ve aracın sistemde kalması.

Son tam Vitest: 818 geçti, 2 başarısız, toplam 820 test / 170 dosya.
Başarısız kalanlar yalnız adım 4 (31. adayın gözden kaçması) ve adım 5 (21. eşleşmenin gösterilmemesi). Adım 3'ün silinmiş hesaba 40.000 ödül regresyonu artık geçiyor.

TypeScript geçti. Ortak kalite çalıştırmasında 16 Node testi, Expo paket uyumluluğu, Expo Doctor 21/21, admin derlemesi, ölçek kontrolü ve yedekleme korumaları geçti. Genel kalite sonucu iki açık düello hatası nedeniyle başarısızdır.

## Yayın gereksinimi

`dailyDuelVoteProgress.by_player_day` indeksi eklendi. Backend yayımlanırken indeksin kurulması gerekir. Mevcut üretim verisine migration, temizleme veya deploy uygulanmadı. Önceden tamamlanmış silme işleri kendiliğinden yeniden çalışmaz; eski kişisel düello kayıtlarının temizliği yayın öncesinde ayrı bir backfill olarak değerlendirilmelidir.

## Dosyalar

- convex/dailyDuels.ts
- convex/players.ts
- convex/schema.ts
- convex/auctions.ts
- convex/auctions.test.ts
- convex/dailyDuelLifecycle.test.ts
- convex/dailyDuels.regression.test.ts (durum açıklaması)

Sonraki adım: aday havuzunun erken tükenmiş sayılmasını önleyen sayfalı düello eşleştirmesi.
