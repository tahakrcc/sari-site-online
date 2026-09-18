# Gözlemlenebilirlik ve olay müdahalesi

`@convex-dev/sentinel` npm paketinde ve resmi bileşen kataloğunda bulunamadığı için kurulmamıştır. Bu bir coverage gap’tir: uygulama içi fallback yalnız istemci tarafından gönderilen render/global JS/rejection olaylarını görür; Convex fonksiyon exception’larının tamamını yakaladığını iddia etmez.

Fallback olayları aynı Convex deployment’ındaki `operationalEvents` tablosuna yazılır. Public reporter aktif oyuncu oturumu ister, beş dakikada oyuncu başına 10 kayıtla sınırlıdır, aynı fingerprint’i 10 dakika içinde birleştirir ve 30 gün sonra bounded cron ile siler. Anahtar/değerler yazılmadan önce token, auth, secret, e-posta, private key, push token ve URL query parçalarına karşı redakte edilir. Ham payload saklanmaz. Beklenen `ConvexError` ve doğrulama hataları istemciden raporlanmaz.

Admin web panelindeki “Operasyon Sağlığı” sayfası yönetici koduyla doğrulanmış owner/admin ister. Açık olaylar sayfalıdır; IAP finalization, push, hesap silme, upload cleanup ve sistem pazarı ikmal göstergeleri indeksli ve en çok 101 kayıtlık örneklerle hesaplanır. `100+` kesin toplam değil, eşik göstergesidir.

Sunucu tarafı gerçek hata kaynağı Convex Dashboard → Logs ekranıdır. Yayında exception oranı, failed function çağrıları, execution time/read/write limitleri ve cron hataları burada izlenmeli; log streaming veya Convex’in desteklediği exception reporting entegrasyonu kurulduğunda alarm kanalı ayrıca bağlanmalıdır. Ham log veya secret destek talebine kopyalanmamalıdır.

Önerilen eşikler: crash-free session <%99,5; aynı fingerprint 5 dakikada 20; Convex hata oranı >%1/5 dakika; p95 query >1 sn veya mutation >1,5 sn. Sev-1: satın alma/para kaybı, auth bypass, veri kaybı; release durdur, yazmaları sınırla, owner çağır. Sev-2: ana akış bozuk; 30 dakika içinde triage. Sev-3: sınırlı istemci hatası; çalışma saatlerinde incele. Her olayda zaman, sürüm, etkilenen akış, fingerprint, son deploy ve rollback kararı kaydedilir.
