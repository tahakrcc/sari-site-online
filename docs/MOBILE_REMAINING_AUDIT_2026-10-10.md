# Android ve iPhone kalan ekran taraması — 10 Ekim 2026

Kapsam yalnız mobil kaynak kodu ve otomatik test dosyalarıdır. 73 app TSX dosyası ve 109 bileşen TSX dosyası güvenli alan/klavye/pencere girişleri açısından tarandı. Bu sayılar yönlendirme ve düzen dosyalarını da içerir; 182 ayrı ekran anlamına gelmez. 40 Modal girişinin ortak pencere sağlayıcısı ve geri kapatma işleyicisi otomatik kaynak testiyle kontrol edildi.

## Düzeltilenler

| Sorun | Etkilenen yerler | Çözüm |
|---|---|---|
| iPhone sekme çubuğu alt inset yerine sabit 8 px boşluk kullanıyordu | Ana sekme düzeni | Android ve iOS'ta alt boşluk ve toplam yükseklik gerçek inset ile hesaplanıyor |
| Klavye açıkken liste kullanılabilir ekran yüksekliğine uyum sağlamıyordu | Oyuncular, galeriler, envanter, il seçimi, marka piyasası, profil vitrini, genel arama, ana sayfa araması | Klavye denetleyicisiyle viewport daraltılıyor; listeler başka bir kaydırma listesine sarılmıyor |
| Açık klavyede ilk dokunuş arama/seçim yerine klavyeyi kapatabiliyordu | Ana sayfa ARA, oyuncu/galeri/envanter listeleri, marka piyasası | İlgili listelerde keyboardShouldPersistTaps=handled |
| Panel üst/alt boşlukları arkadaki sekme ekranından ölçülüyordu; filtre paneli eski Android klavye davranışına bağlıydı | Kategori ve filtre çekmeceleri | Pencere altında ölçülen dört kenarlı ModalDrawerFrame; filtre için keyboard-controller ve automaticOffset |
| Alt boşluk arkadaki ekran/provider'dan taşınıyordu | Konum seçici, sohbet hazır mesaj/teklif paneli, takas onayı | Pencereye ait SafeAreaView/KeyboardModalFrame; dış ekran inset parametreleri kaldırıldı |
| Yan güvenli alanlar kapsam dışıydı | İlan oluşturma araç seçicisi, 3D görünüm, fotoğraf stüdyosu | Üst/alt yanında sol/sağ kenarlar da korunuyor |

## Otomatik kanıt

- İlk yeni regresyon çalıştırması: 12 testin 3'ü başarısızdı (iPhone alt sekme boşluğu ve Android/iOS arama ekranı klavye kapsayıcısı). Düzeltmeyle geçti.
- `components/ui/mobile-layout.test.ts`: uygulamanın gerçek bileşen fonksiyonlarını platform bileşenleri taklit edilerek çalıştırır. Güvenli viewport, klavye kapsayıcısı, liste korunması, seçme/arama/kapatma geri çağrıları ve dört kenarlı pencereler kontrol edilir.
- `components/ui/tab-layout.test.ts`: iPhone 0/34 ve Android 0/48 alt inset senaryolarında sekme kontrollerine yeterli yükseklik kalmasını kontrol eder.
- `lib/mobile-window-contract.test.ts`: 40 pencere ve değiştirilen ekran bağlantıları dahil 55 kaynak sözleşmesi testi. TypeScript AST üzerinden pencere geri işleyicileri ve klavye/güvenli alan bileşenlerinin bağlantıları kontrol edilir.
- Bu testler gerçek cihaz piksellerini veya yerel klavye animasyonunu ölçmez. İstenen kapsam gereği elle cihaz testi veya APK derlemesi yapılmadı.
- Üretim, backend, mağaza yayını, commit ve push bu turda yapılmadı.

## Sonuç

- Tam test paketi: 182 dosya / 958 test geçti.
- Tip kontrolü ve `git diff --check`: geçti.
- Test kayıtları: `/tmp/mobile-remaining-red.log`, `/tmp/mobile-remaining-full-tests.log`, `/tmp/mobile-window-contract-final.log`.

## Kaynak taraması envanteri

Aşağıdaki tablo mevcut kaynakta bulunan ana düzen türünü gösterir; her sayfa için ayrı uçtan uca test iddiası değildir.

| Dosya | Kaynaktaki düzen |
|---|---|
| `app/(tabs)/_layout.tsx` | Kök / sekme / web düzeni |
| `app/(tabs)/create.tsx` | Ortak klavye formu |
| `app/(tabs)/index.tsx` | Ekrana özel klavye viewportu |
| `app/(tabs)/listings.tsx` | Sekme düzeni / pencereye özel koruma |
| `app/(tabs)/messages.tsx` | Sekme düzeni / pencereye özel koruma |
| `app/(tabs)/profile.tsx` | Sekme düzeni / pencereye özel koruma |
| `app/+html.tsx` | Kök / sekme / web düzeni |
| `app/+not-found.tsx` | Ortak güvenli alan |
| `app/_layout.tsx` | Kök / sekme / web düzeni |
| `app/activity.tsx` | Ortak güvenli alan |
| `app/admin/access.tsx` | AdminShell güvenli alanı |
| `app/auction/[id].tsx` | Ortak klavye formu |
| `app/auctions.tsx` | Ortak güvenli alan |
| `app/blocked.tsx` | Ortak güvenli alan |
| `app/buy-request/new.tsx` | Ortak klavye formu |
| `app/buy-requests.tsx` | Ortak güvenli alan |
| `app/collections.tsx` | Ortak güvenli alan |
| `app/conversation/[id].tsx` | Ekrana özel klavye viewportu |
| `app/daily-duel.tsx` | Yönlendirme |
| `app/emergency-listings.tsx` | Ortak güvenli alan |
| `app/galleries.tsx` | Güvenli alan ve klavye viewportu |
| `app/gallery/[id].tsx` | Ortak güvenli alan |
| `app/gallery/dashboard.tsx` | Ortak klavye formu |
| `app/gallery/deal/[id].tsx` | Ortak güvenli alan |
| `app/gallery/deals.tsx` | Ortak güvenli alan |
| `app/gallery/district.tsx` | Güvenli alan ve klavye viewportu |
| `app/gallery/manage.tsx` | Ortak klavye formu |
| `app/gallery/sell.tsx` | Ortak klavye formu |
| `app/gallery/upgrades.tsx` | Yönlendirme |
| `app/garage-contest.tsx` | Yönlendirme |
| `app/inspection/[id].tsx` | Ortak güvenli alan |
| `app/inventory.tsx` | Güvenli alan ve klavye viewportu |
| `app/leaderboard.tsx` | Ortak güvenli alan |
| `app/legal.tsx` | Ortak güvenli alan |
| `app/listing/[id].tsx` | Ekrana özel inset hesabı |
| `app/listing/edit/[id].tsx` | Ortak klavye formu |
| `app/listing/edit-request/[id].tsx` | Ortak güvenli alan |
| `app/market/[brand].tsx` | Ekrana özel inset hesabı |
| `app/market/index.tsx` | Güvenli alan ve klavye viewportu |
| `app/market/portfolio.tsx` | Ortak güvenli alan |
| `app/missions.tsx` | Ortak güvenli alan |
| `app/my-listings.tsx` | Ortak güvenli alan |
| `app/my-reports.tsx` | Ortak güvenli alan |
| `app/notifications.tsx` | Ortak güvenli alan |
| `app/offer/[id].tsx` | Ortak klavye formu |
| `app/player/[id].tsx` | Yönlendirme |
| `app/player-connections/[id].tsx` | Ortak güvenli alan |
| `app/players.tsx` | Güvenli alan ve klavye viewportu |
| `app/price-alert/[id].tsx` | Ortak klavye formu |
| `app/profile/appearance.tsx` | Ortak güvenli alan |
| `app/profile/edit.tsx` | Ortak klavye formu |
| `app/profile/events.tsx` | Yönlendirme |
| `app/profile/level.tsx` | Ortak güvenli alan |
| `app/profile/showcase.tsx` | Güvenli alan ve klavye viewportu |
| `app/promote-listing.tsx` | Ortak güvenli alan |
| `app/purchase/[id].tsx` | Ortak güvenli alan |
| `app/review/[id].tsx` | Ortak güvenli alan |
| `app/reviews.tsx` | Ortak güvenli alan |
| `app/rewards.tsx` | Ortak güvenli alan |
| `app/search.tsx` | Ekrana özel klavye viewportu |
| `app/settings.tsx` | Ortak güvenli alan |
| `app/store.tsx` | Ortak güvenli alan |
| `app/support/[id].tsx` | Ekrana özel klavye viewportu |
| `app/support/index.tsx` | Ortak güvenli alan |
| `app/trade/[id].tsx` | Ortak klavye formu |
| `app/transaction-history.tsx` | Ortak güvenli alan |
| `app/vehicle/[id].tsx` | Ortak güvenli alan |
| `app/vehicle/repair/[id].tsx` | Ekrana özel inset hesabı |
| `app/vehicle/scrap/[id].tsx` | Ekrana özel inset hesabı |
| `app/vehicle/search.tsx` | Ortak güvenli alan |
| `app/wanted/new.tsx` | Ortak klavye formu |
| `app/wanted.tsx` | Ortak klavye formu |
| `app/watchlist.tsx` | Ortak güvenli alan |
