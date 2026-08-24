# Convex backup ve restore runbook

Hedef günlük portable snapshot ve dosya storage’dır; 30 günlük + 12 aylık kopya önerilir. Oyun ekonomisi için varsayılan RPO 24 saat, restore doğrulaması ve mağaza mutabakatıyla varsayılan RTO 4 saattir.

Snapshot örneği: `node scripts/convex-backup.mjs --deployment=<exact-name> --confirm-production-source=<exact-name>`. Zip ve SHA-256 manifest birlikte şifreli, kullanıcı kontrollü object storage’a taşınmalı; local kopya güvenle silinmelidir. Secret, deploy key ve snapshot git’e eklenmez.

Restore drill yalnız disposable preview/dev hedefinde yapılır:

1. Snapshot checksum’unu manifest ile doğrula.
2. Güncel koddan disposable preview/dev deployment oluştur.
3. `node scripts/convex-restore.mjs --deployment=<throwaway> --target-class=non-production --confirm-non-production=<throwaway> --archive=<zip> --manifest=<manifest>` çalıştır.
4. Kaynak/hedef için players, vehicles, listings, transactions, storePurchases ve accountDeletionTombstones satır sayılarını karşılaştır; PII loglamadan ID/status örneği ve üç storage nesnesi doğrula.
5. IAP ledger toplamları ve market aggregation invariant’larını kontrol et; hedefi sil.

Production replace varsayılan reddedilir. Tam deployment CLI onayı ve `PRODUCTION_RESTORE_ACK=REPLACE:<exact-name>` ikinci onayı birlikte olmadan script çalışmaz; `--prod` daima yasaktır. Production restore son snapshot’tan sonraki tüm yazıları kaybeder; bakım penceresi, webhook/finalization durdurma, owner onayı ve post-restore ödeme uzlaştırması zorunludur.

Bu çalışmada disposable preview/dev hedef ve Preview Deploy Key sağlanmadığı için restore drill **BLOCKED/SKIPPED** durumundadır; başarılı sayılmamıştır.
