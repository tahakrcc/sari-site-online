# Release, rollback ve secret runbook

1. Deployment guard ile tam Convex hedefini sınıflandır; önce staging/dev. Yeni indeksler için [30 Eylül indeks geçişindeki](INDEX_ROLLOUT_2026-09-30.md) iki aşamayı ve migration/backfill durumunu kontrol et; bounded backfill tamamlanmadan istemciyi açma.
2. Test/typecheck/scale, admin build ve release readiness sonrası App Store/Play sandbox purchase-refund-finalization, AdMob SSV ve Expo push ticket/receipt testi yap.
3. İlk owner immutable kimlikle provision edilir; owner hemen TOTP + recovery kodlarını doğrular. Admin web yalnız local veya erişim kontrollü bilinmeyen domain üzerinde tutulur; public admin deployment yayınlanmaz.
4. Staging soak sonrası Convex production deploy; ardından mağaza binary rollout’unu küçük yüzdeyle başlat. Convex Logs, operational health, IAP finalization ve push failures izlenir.
5. Mobil binary geri alma anlık değildir. Convex schema geri dönüşü veri kaybedebilir; eski kod yeni dokümanları okuyabiliyor olmadan rollback yapma. Snapshot restore yalnız veri bozulmasında backup runbook çift onayıyla yapılır.

Secret rotasyonu: Apple IAP, Google service account, AdMob/SSV, Expo, MFA encryption ve deploy key değerleri belge/loglara yazılmaz. Yeni key ekle → doğrula → servisi geçir → eskiyi iptal et → sandbox smoke test yap. MFA encryption key rotasyonu kontrollü yeniden şifreleme gerektirir.

Yayın kapıları: mağaza ürünleri oluşturulmuş/test edilmiş; Apple notifications; Google refund reconciliation; AdMob SSV URL; push receipt cleanup; monitoring sorumlusu; günlük backup; disposable restore drill; owner MFA; hukuk metinleri. Sev-1 ödeme/auth/veri kaybında rollout durur ve owner çağrılır.
