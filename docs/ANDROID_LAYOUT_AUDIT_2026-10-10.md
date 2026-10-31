# Android yerleşim çalışması — 10 Ekim 2026

## Durum

Yerel kaynak değişiklikleri uygulandı. Android cihaz üzerinde görsel kabul henüz yapılmadı. ADB cihaz listesi boş; bu makinede Android emulator çalıştırıcısı bulunamadı. Ekranların hiçbiri cihazda geçti olarak işaretlenmedi.

## Yapılanlar

- Android gerçek durum çubuğu açık; özel saat/pil kopyası Android'de kaldırıldı. Üst siyah alan cihaz inset yüksekliğini izliyor.
- Alt güvenli alanı olmayan bağımsız ekranlar ScreenSafeArea kullanıyor. İç görünüm, absolute konumlu düğmelerin de gezinme alanına taşmasını önlüyor. Kendi form/alt bar koruması olan ekranlar ayrıca sarılmadı.
- 40 pencere AppModal kullanıyor: pencereye ait SafeAreaProvider, sistem çubuğu stili ve zorunlu onRequestClose sözleşmesi. İşlem sırasındaki mevcut kapanma engelleri korunuyor.
- Arama alt menüsü güvenli alanı izliyor ve klavye açıkken gizleniyor.
- Araç Arıyorum, yanıt formu, açık artırma teklif girişi ve fiyat alarmında ortak klavye formu kullanılıyor. Marka/model, düello, takas aracı, piyasa işlemi ve geri bildirim pencereleri klavyeye uyumlu çerçeve kullanıyor.
- Uyarı, galeri geliştirme/satın alma, oy kuralları, mesaj silme, ligler, parça durumu ve çark içerikleri düğmeleriyle beraber kaydırılabiliyor.
- Rehber klavye açıkken gizleniyor; açılmış açıklama ve ilk seçim uzun içerikte kaydırılabiliyor.

## Doğrulama

- Tip kontrolü: geçti.
- Tam Vitest: 179 dosya, 869 test geçti.
- Son küçük düzenlemeler sonrası hedefli kontroller: 7 dosya, 32 test geçti.
- Android Expo export: 2586 modül paketlendi, Hermes çıktısı üretildi. Bu APK derlemesi veya cihaz testi değildir.
- Pencere kaynak denetimi: 40/40 ortak pencere ve geri kapatma işleyicisi; eksik: 0.
- Mevcut klavye kaynak testleri bileşen kullanımını denetler; piksel yerleşimini veya Android geri tuşu olay sırasını kanıtlamaz.

## Cihaz kabul matrisi — bekliyor

Android 14/15/16; hareketle gezinme/üç tuş; küçük ve büyük ekran; normal ve büyük yazı; metin ve sayı klavyesi. Her ekran temel turdan, giriş ve pencere içeren ekranlar tüm ilgili kombinasyonlardan geçmeli.

1. Üst saat/pil/bildirim simgeleri okunur; başlık ve kapat düğmesi çentiğe girmiyor.
2. Son satır ve ana işlem düğmesi alt sistem çubuğunun üzerinde, tamamen dokunulabilir.
3. İlk/son alana odaklan; metin ve sayı klavyesiyle giriş yap; uzun hata metnini göster; son düğmeye kaydır.
4. Geri: önce klavye, sonra en üst pencere, sonra sayfa. İç içe pencerelerde alttaki ekran yanlışlıkla kapanmamalı. Hareketle geri ve üç tuş ayrı denenmeli.
5. Klavyeyi birkaç kez aç/kapat; ekran boşluğu ve kaydırma konumu normale dönmeli.
6. Çark oranları, uyarı üstüne uyarı, seçim üstüne onay, rehber ve bağlantı uyarısı birlikte kontrol edilmeli.
7. Tam ekran 3D/fotoğraf penceresinden dönünce durum çubuğu stili geri gelmeli.
8. İşlem oluşturan onaylar yalnız izinli test hesabı/verisiyle çalıştırılmalı.

## Ekran envanteri

Kaynakta görülen koruma aşağıdadır; bütün cihaz sonuçları bekliyor. +html bir Android ekranı değildir; Redirect dosyaları ayrı görünüm çizmez.

| Dosya | Güvenli alan sahibi | Cihaz |
|---|---|---|
| app/(tabs)/create.tsx | Ana sekme güvenli alanı | Bekliyor |
| app/(tabs)/index.tsx | Ana sekme güvenli alanı | Bekliyor |
| app/(tabs)/listings.tsx | Ana sekme güvenli alanı | Bekliyor |
| app/(tabs)/messages.tsx | Ana sekme güvenli alanı | Bekliyor |
| app/(tabs)/profile.tsx | Ana sekme güvenli alanı | Bekliyor |
| app/+html.tsx | Yalnız web belgesi | Bekliyor |
| app/+not-found.tsx | Ekran çerçevesi | Bekliyor |
| app/activity.tsx | Ekran çerçevesi | Bekliyor |
| app/admin/access.tsx | Yönetici ekran çerçevesi | Bekliyor |
| app/auction/[id].tsx | Ekran çerçevesi | Bekliyor |
| app/auctions.tsx | Ekran çerçevesi | Bekliyor |
| app/blocked.tsx | Ekran çerçevesi | Bekliyor |
| app/buy-request/new.tsx | Klavye formu | Bekliyor |
| app/buy-requests.tsx | Ekran çerçevesi | Bekliyor |
| app/collections.tsx | Ekran çerçevesi | Bekliyor |
| app/conversation/[id].tsx | Ekrana özel inset hesabı | Bekliyor |
| app/daily-duel.tsx | Ekran çerçevesi | Bekliyor |
| app/emergency-listings.tsx | Ekran çerçevesi | Bekliyor |
| app/galleries.tsx | Ekran çerçevesi | Bekliyor |
| app/gallery/[id].tsx | Ekran çerçevesi | Bekliyor |
| app/gallery/dashboard.tsx | Klavye formu | Bekliyor |
| app/gallery/deal/[id].tsx | Ekran çerçevesi | Bekliyor |
| app/gallery/deals.tsx | Ekran çerçevesi | Bekliyor |
| app/gallery/district.tsx | Ekran çerçevesi | Bekliyor |
| app/gallery/manage.tsx | Klavye formu | Bekliyor |
| app/gallery/sell.tsx | Klavye formu | Bekliyor |
| app/gallery/upgrades.tsx | Yönlendirme | Bekliyor |
| app/garage-contest.tsx | Ekran çerçevesi | Bekliyor |
| app/inspection/[id].tsx | Ekran çerçevesi | Bekliyor |
| app/inventory.tsx | Ekran çerçevesi | Bekliyor |
| app/leaderboard.tsx | Ekran çerçevesi | Bekliyor |
| app/legal.tsx | Ekran çerçevesi | Bekliyor |
| app/listing/[id].tsx | Ekrana özel inset hesabı | Bekliyor |
| app/listing/edit-request/[id].tsx | Ekran çerçevesi | Bekliyor |
| app/listing/edit/[id].tsx | Klavye formu | Bekliyor |
| app/market/[brand].tsx | Ekrana özel inset hesabı | Bekliyor |
| app/market/index.tsx | Ekran çerçevesi | Bekliyor |
| app/market/portfolio.tsx | Ekran çerçevesi | Bekliyor |
| app/missions.tsx | Ekran çerçevesi | Bekliyor |
| app/my-listings.tsx | Ekran çerçevesi | Bekliyor |
| app/my-reports.tsx | Ekran çerçevesi | Bekliyor |
| app/notifications.tsx | Ekran çerçevesi | Bekliyor |
| app/offer/[id].tsx | Klavye formu | Bekliyor |
| app/player-connections/[id].tsx | Ekran çerçevesi | Bekliyor |
| app/player/[id].tsx | Ekran çerçevesi | Bekliyor |
| app/players.tsx | Ekran çerçevesi | Bekliyor |
| app/price-alert/[id].tsx | Klavye formu | Bekliyor |
| app/profile/appearance.tsx | Ekran çerçevesi | Bekliyor |
| app/profile/edit.tsx | Klavye formu | Bekliyor |
| app/profile/events.tsx | Yönlendirme | Bekliyor |
| app/profile/level.tsx | Ekran çerçevesi | Bekliyor |
| app/profile/showcase.tsx | Ekrana özel inset hesabı | Bekliyor |
| app/promote-listing.tsx | Ekran çerçevesi | Bekliyor |
| app/purchase/[id].tsx | Ekran çerçevesi | Bekliyor |
| app/review/[id].tsx | Ekran çerçevesi | Bekliyor |
| app/reviews.tsx | Ekran çerçevesi | Bekliyor |
| app/rewards.tsx | Ekran çerçevesi | Bekliyor |
| app/search.tsx | Alt menü | Bekliyor |
| app/settings.tsx | Ekran çerçevesi | Bekliyor |
| app/store.tsx | Ekran çerçevesi | Bekliyor |
| app/support/[id].tsx | Ekrana özel inset hesabı | Bekliyor |
| app/support/index.tsx | Ekran çerçevesi | Bekliyor |
| app/trade/[id].tsx | Klavye formu | Bekliyor |
| app/transaction-history.tsx | Ekran çerçevesi | Bekliyor |
| app/vehicle/[id].tsx | Ekran çerçevesi | Bekliyor |
| app/vehicle/repair/[id].tsx | Ekrana özel inset hesabı | Bekliyor |
| app/vehicle/scrap/[id].tsx | Ekrana özel inset hesabı | Bekliyor |
| app/vehicle/search.tsx | Ekran çerçevesi | Bekliyor |
| app/wanted.tsx | Ekran çerçevesi | Bekliyor |
| app/wanted/new.tsx | Klavye formu | Bekliyor |
| app/watchlist.tsx | Ekran çerçevesi | Bekliyor |

## Pencere envanteri

| Dosya:satır | Ortak pencere | Geri işleyicisi | Cihaz |
|---|---|---|---|
| app/(tabs)/create.tsx:779 | Var | Var | Bekliyor |
| app/(tabs)/index.tsx:332 | Var | Var | Bekliyor |
| app/(tabs)/listings.tsx:421 | Var | Var | Bekliyor |
| app/(tabs)/messages.tsx:214 | Var | Var | Bekliyor |
| app/conversation/[id].tsx:244 | Var | Var | Bekliyor |
| app/daily-duel.tsx:217 | Var | Var | Bekliyor |
| app/gallery/[id].tsx:463 | Var | Var | Bekliyor |
| app/gallery/manage.tsx:509 | Var | Var | Bekliyor |
| app/gallery/manage.tsx:527 | Var | Var | Bekliyor |
| app/gallery/manage.tsx:583 | Var | Var | Bekliyor |
| app/garage-contest.tsx:139 | Var | Var | Bekliyor |
| app/garage-contest.tsx:154 | Var | Var | Bekliyor |
| app/leaderboard.tsx:194 | Var | Var | Bekliyor |
| app/market/[brand].tsx:138 | Var | Var | Bekliyor |
| app/purchase/[id].tsx:237 | Var | Var | Bekliyor |
| app/purchase/[id].tsx:433 | Var | Var | Bekliyor |
| app/trade/[id].tsx:220 | Var | Var | Bekliyor |
| app/wanted/new.tsx:67 | Var | Var | Bekliyor |
| app/wanted/new.tsx:68 | Var | Var | Bekliyor |
| app/wanted.tsx:85 | Var | Var | Bekliyor |
| app/wanted.tsx:98 | Var | Var | Bekliyor |
| app/wanted.tsx:99 | Var | Var | Bekliyor |
| app/wanted.tsx:120 | Var | Var | Bekliyor |
| app/wanted.tsx:121 | Var | Var | Bekliyor |
| components/3d/Vehicle3DShell.tsx:34 | Var | Var | Bekliyor |
| components/account/account-deletion-dialog.tsx:50 | Var | Var | Bekliyor |
| components/feedback/AppFeedbackModal.tsx:68 | Var | Var | Bekliyor |
| components/gallery/GalleryUpgradeModal.tsx:35 | Var | Var | Bekliyor |
| components/rewards/DailyPrizeWheel.tsx:177 | Var | Var | Bekliyor |
| components/ui/AmountDialog.tsx:64 | Var | Var | Bekliyor |
| components/ui/AppAlertHost.tsx:47 | Var | Var | Bekliyor |
| components/ui/BrandPriceAlertModal.tsx:56 | Var | Var | Bekliyor |
| components/ui/LocationPicker.tsx:64 | Var | Var | Bekliyor |
| components/ui/ReportDialog.tsx:39 | Var | Var | Bekliyor |
| components/ui/ReportDialog.tsx:83 | Var | Var | Bekliyor |
| components/vehicle/BodyConditionSelector.tsx:335 | Var | Var | Bekliyor |
| components/vehicle/GalleryVehiclePickerModal.tsx:56 | Var | Var | Bekliyor |
| components/vehicle/PhotoStudioModal.tsx:147 | Var | Var | Bekliyor |
| components/vehicle/SaleWatcher.tsx:61 | Var | Var | Bekliyor |
| components/vehicle/TradeConfirmation.tsx:47 | Var | Var | Bekliyor |
