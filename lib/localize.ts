type AppLocale = 'tr' | 'en';

type Pair = readonly [turkish: string, english: string];

const phrases: Pair[] = [
  ['Ana Sayfa', 'Home'], ['İlanlar', 'Listings'], ['İlan Ver', 'Sell'], ['Mesajlar', 'Messages'], ['Profil', 'Profile'],
  ['Ara', 'Search'], ['Tümünü Gör', 'View All'], ['Tüm İlanlar', 'All Listings'], ['Tümü', 'All'], ['Geri', 'Back'], ['İleri', 'Next'],
  ['Kapat', 'Close'], ['İptal', 'Cancel'], ['Vazgeç', 'Cancel'], ['Kaydet', 'Save'], ['Değişiklikleri Kaydet', 'Save Changes'],
  ['Gönder', 'Send'], ['Onayla', 'Confirm'], ['Kabul Et', 'Accept'], ['Reddet', 'Decline'], ['Sil', 'Delete'], ['Kaldır', 'Remove'],
  ['Düzenle', 'Edit'], ['Ayarlar', 'Settings'], ['Paylaş', 'Share'], ['Devam Et', 'Continue'], ['Tekrar Dene', 'Try Again'],
  ['Yükleniyor...', 'Loading...'], ['Aranıyor...', 'Searching...'], ['Henüz veri yok', 'No data yet'], ['Aktif', 'Active'], ['Bekliyor', 'Pending'],
  ['Tamamlandı', 'Completed'], ['Sonuçlandı', 'Finalized'], ['Satıldı', 'Sold'], ['Kiralık', 'For Rent'], ['Satılık', 'For Sale'],
  ['Araç', 'Vehicle'], ['Araçlar', 'Vehicles'], ['İlan', 'Listing'], ['Satış', 'Sale'], ['Satın Al', 'Buy'], ['Kirala', 'Rent'],
  ['Kiraya Ver', 'Rent Out'], ['Teklif', 'Offer'], ['Teklifler', 'Offers'], ['Karşı Teklif', 'Counteroffer'], ['Fiyat', 'Price'],
  ['Bakiye', 'Balance'], ['Envanter', 'Inventory'], ['Vitrin', 'Showcase'], ['Galeri', 'Gallery'], ['Galeriler', 'Galleries'],
  ['Koleksiyon', 'Collection'], ['Ekspertiz', 'Inspection'], ['Rapor', 'Report'], ['Açık Artırma', 'Auction'], ['Açık Artırmalar', 'Auctions'],
  ['Favoriler', 'Favorites'], ['Bildirimler', 'Notifications'], ['Aktiviteler', 'Activity'], ['Takip Et', 'Follow'], ['Takibi Bırak', 'Unfollow'],
  ['Şehir', 'City'], ['Konum', 'Location'], ['Marka', 'Brand'], ['Model', 'Model'], ['Yıl', 'Year'], ['Yakıt', 'Fuel'],
  ['Vites', 'Transmission'], ['Kilometre', 'Mileage'], ['Renk', 'Color'], ['Kasa Tipi', 'Body Type'], ['Açıklama', 'Description'],
  ['Başlık', 'Title'], ['Kategori', 'Category'], ['Durum', 'Status'], ['Sahibi', 'Owner'], ['Alıcı', 'Buyer'], ['Satıcı', 'Seller'],
  ['Mesaj', 'Message'], ['Yorum', 'Review'], ['Yorumlar', 'Reviews'], ['Puan', 'Score'], ['Seviye', 'Level'], ['Ödül', 'Reward'],
  ['Oyuncu', 'Player'], ['Oyuncular', 'Players'], ['Takipçi', 'Follower'], ['Takip', 'Following'], ['Görüntülenme', 'Views'],
  ['İlan Detayı', 'Listing Details'], ['Araç Profili', 'Vehicle Profile'], ['Araç Detayı', 'Vehicle Details'],
  ['Araç artık senin', 'The vehicle is now yours'], ['Satın Alma Onayı', 'Purchase Confirmation'], ['Satın Alma Tamamlandı', 'Purchase Complete'],
  ['Satın alma başarısız', 'Purchase failed'], ['Yetersiz bakiye', 'Insufficient balance'], ['Bu işlem geri alınamaz.', 'This action cannot be undone.'],
  ['Galeri Kontrol Merkezi', 'Gallery Control Center'], ['Haftanın Galerisi', 'Gallery of the Week'],
  ['Haftalık Galeri Oylaması', 'Weekly Gallery Vote'], ['Canlı Sıralama', 'Live Standings'], ['Haftalık Ödüller', 'Weekly Rewards'],
  ['Geçen Haftanın Birincisi', "Last Week's Winner"], ['Henüz sonuçlanan hafta yok', 'No completed week yet'],
  ['İlk oylama tamamlandığında otomatik yayınlanacak.', 'It will be published automatically when the first vote ends.'],
  ['Galerin bu haftaki oylamaya katılıyor.', 'Your gallery is taking part in this week’s vote.'],
  ['Oyuncular oy verir; hafta sonunda ilk 3 galeri ödül kazanır.', 'Players vote; the top 3 galleries win rewards at the end of the week.'],
  ['Kalan Süre', 'Time Remaining'], ['Bitiş Zamanı', 'End Time'], ['Katıl', 'Join'], ['Oy Ver', 'Vote'], ['Oy Verildi', 'Voted'],
  ['Nadir Araçlar', 'Rare Vehicles'], ['Koleksiyon Pazarı', 'Collection Market'], ['Özel Seri', 'Special Edition'], ['Nadir', 'Rare'], ['Özel', 'Special'],
  ['Sistem Pazarı', 'System Market'], ['Aktif İlan', 'Active Listing'], ['Satışta Değil', 'Not for Sale'], ['Galeriyi Gör', 'View Gallery'],
  ['Profili Gör', 'View Profile'], ['İlana Git', 'View Listing'], ['Sahibine Git', 'View Owner'],
  ['Mesajlaşma kullanılamıyor', 'Messaging is unavailable'], ['Mesaj gönderilemedi', 'Message could not be sent'],
  ['Mesaj silinemedi', 'Message could not be deleted'], ['Mesajı Sil', 'Delete Message'], ['Konuşmayı Sil', 'Delete Conversation'],
  ['Bu konuşmayı silmek istediğine emin misin?', 'Are you sure you want to delete this conversation?'],
  ['Yeni Mesaj', 'New Message'], ['Mesaj Yaz', 'Write a Message'], ['Henüz mesaj yok', 'No messages yet'],
  ['İlanlarım', 'My Listings'], ['Yeni İlan', 'New Listing'], ['İlanı Düzenle', 'Edit Listing'], ['İlanı Sil', 'Delete Listing'],
  ['İlanı Yayınla', 'Publish Listing'], ['İlan oluşturulamadı', 'Listing could not be created'], ['İlan silinemedi', 'Listing could not be deleted'],
  ['İlan bulunamadı', 'Listing not found'], ['Bu ilan artık aktif değil.', 'This listing is no longer active.'],
  ['Fotoğraf Ekle', 'Add Photo'], ['Fotoğraf Çek', 'Take Photo'], ['Fotoğraflar', 'Photos'], ['Kapak Fotoğrafı', 'Cover Photo'],
  ['Fotoğraf Stüdyosu', 'Photo Studio'], ['Açı Seç', 'Choose Angle'], ['Fotoğrafı Kullan', 'Use Photo'], ['Yeniden Çek', 'Retake'],
  ['Araç seçildiğinde önceki fotoğraflar temizlenir.', 'Previous photos are cleared when another vehicle is selected.'],
  ['İlan Fotoğrafları', 'Listing Photos'], ['Fotoğraf yok', 'No photos'], ['Fotoğraf', 'Photo'],
  ['Arama', 'Search'], ['Filtreler', 'Filters'], ['Filtrele', 'Filter'], ['Sıralama', 'Sort'], ['Sonuç bulunamadı', 'No results found'],
  ['Arama sonucu bulunamadı.', 'No search results found.'], ['Arama geçmişi', 'Search History'], ['Son Aramalar', 'Recent Searches'],
  ['Fiyat Alarmı', 'Price Alert'], ['Fiyat Alarmları', 'Price Alerts'], ['Alarmı Kaydet', 'Save Alert'], ['Alarmı Sil', 'Delete Alert'],
  ['Minimum Fiyat', 'Minimum Price'], ['Maksimum Fiyat', 'Maximum Price'], ['En Düşük Fiyat', 'Lowest Price'], ['En Yüksek Fiyat', 'Highest Price'],
  ['Artan Fiyat', 'Price: Low to High'], ['Azalan Fiyat', 'Price: High to Low'], ['En Yeni', 'Newest'], ['En Eski', 'Oldest'],
  ['Teklif Ver', 'Make an Offer'], ['Teklifi Kabul Et', 'Accept Offer'], ['Teklifi Reddet', 'Decline Offer'],
  ['Teklif Gönder', 'Send Offer'], ['Teklifi Gönder', 'Send Offer'],
  ['Teklif gönderilemedi', 'Offer could not be sent'], ['Teklif bulunamadı', 'Offer not found'], ['Teklif Tutarı', 'Offer Amount'],
  ['Alım Talepleri', 'Buy Requests'], ['Alım Talebi', 'Buy Request'], ['Yeni Alım Talebi', 'New Buy Request'],
  ['Talep Oluştur', 'Create Request'], ['Talep bulunamadı', 'Request not found'], ['Rezervasyonlar', 'Bookings'], ['Rezervasyon', 'Booking'],
  ['Rezervasyonu İptal Et', 'Cancel Booking'], ['Rezervasyon iptal edilemedi', 'Booking could not be canceled'],
  ['Ekspertiz Raporu', 'Inspection Report'], ['Ekspertiz bulunamadı', 'Inspection not found'], ['Hasarsız', 'No Damage'],
  ['Boyalı', 'Painted'], ['Değişen', 'Replaced'], ['Hasarlı', 'Damaged'], ['İncelenmedi', 'Not Inspected'],
  ['Açık artırma bulunamadı', 'Auction not found'], ['Teklif Verme', 'Place Bid'], ['Güncel Teklif', 'Current Bid'],
  ['Başlangıç Fiyatı', 'Starting Price'], ['Son Teklif', 'Latest Bid'], ['Kazanan', 'Winner'], ['Teklif Geçmişi', 'Bid History'],
  ['Yorum Yaz', 'Write a Review'], ['Yorum Gönder', 'Submit Review'], ['Yorum gönderilemedi', 'Review could not be submitted'],
  ['Henüz yorum yok', 'No reviews yet'], ['Değerlendirme', 'Rating'], ['İşlem bulunamadı', 'Transaction not found'],
  ['Profil Düzenle', 'Edit Profile'], ['Profil Seviyesi', 'Profile Level'], ['Vitrini Düzenle', 'Edit Showcase'],
  ['Görünen Ad', 'Display Name'], ['Kullanıcı Adı', 'Username'], ['Hakkında', 'About'], ['Dil', 'Language'],
  ['Hesap Seviyesi', 'Account Level'], ['Sonraki Seviye', 'Next Level'], ['Deneyim Puanı', 'Experience Points'],
  ['Çıkış Yap', 'Sign Out'], ['Hesaptan Çık', 'Sign Out'], ['Galerim', 'My Gallery'], ['Galeriyi Yönet', 'Manage Gallery'],
  ['Galeri Aç', 'Open Gallery'], ['Galeri Oluştur', 'Create Gallery'], ['Galeri Adı', 'Gallery Name'], ['Galeri Açıklaması', 'Gallery Description'],
  ['Galeri Ayarları', 'Gallery Settings'], ['Galeri Satışları', 'Gallery Sales'], ['Galeri Vitrini', 'Gallery Showcase'],
  ['Performans', 'Performance'], ['Kapasite ve avantajlar', 'Capacity and Benefits'], ['Toplam Görüntülenme', 'Total Views'],
  ['Toplam Favori', 'Total Favorites'], ['Ortalama Yanıt', 'Average Response'], ['Teklif Dönüşümü', 'Offer Conversion'],
  ['Doğrulanmış Galeri', 'Verified Gallery'], ['Galeri bulunamadı', 'Gallery not found'], ['Galerilerde Ara', 'Search Galleries'],
  ['Araç Sat', 'Sell Vehicle'], ['Satışa Çıkar', 'List for Sale'], ['Satıştan Kaldır', 'Remove from Sale'],
  ['Kiralık Araçlar', 'Rental Vehicles'], ['Günlük Fiyat', 'Daily Price'], ['Kiralama Süresi', 'Rental Period'],
  ['Başlangıç Tarihi', 'Start Date'], ['Bitiş Tarihi', 'End Date'], ['Toplam Tutar', 'Total Amount'],
  ['Paylaşım Stüdyosu', 'Share Studio'], ['Önizleme', 'Preview'], ['Bağlantıyı Kopyala', 'Copy Link'], ['Kopyalandı', 'Copied'],
  ['Rapor Et', 'Report'], ['Rapor Nedeni', 'Report Reason'], ['Rapor gönderildi', 'Report submitted'],
  ['Uygunsuz içerik', 'Inappropriate content'], ['Dolandırıcılık şüphesi', 'Suspected fraud'], ['Yanlış bilgi', 'Incorrect information'],
  ['Diğer', 'Other'], ['Doğrulanmış İlan', 'Verified Listing'], ['Öne Çıkan', 'Featured'], ['İlanı Öne Çıkar', 'Promote Listing'],
  ['Paket Seç', 'Choose Package'], ['Bildirim bulunamadı', 'Notification not found'], ['Tümünü Okundu İşaretle', 'Mark All as Read'],
  ['Henüz bildirim yok', 'No notifications yet'], ['Giriş yapmalısın.', 'You need to sign in.'], ['Bir hata oluştu.', 'Something went wrong.'],
  ['İşlem başarısız', 'Action failed'], ['Başarılı', 'Success'], ['Uyarı', 'Warning'], ['Hata', 'Error'],
  ['E-posta', 'Email'], ['Şifre', 'Password'], ['Şifre Tekrarı', 'Confirm Password'], ['Kayıt Ol', 'Create Account'], ['Giriş Yap', 'Sign In'],
  ['Kullanıcı Sözleşmesi', 'User Agreement'], ['KVKK Aydınlatma Metni', 'Privacy Notice'],
  ['Rehber', 'Guide'], ['Bu Adımı Geç', 'Skip This Step'], ['Rehberi Tamamla', 'Finish Guide'],
  ['Bugün', 'Today'], ['Dün', 'Yesterday'], ['Şimdi', 'Now'], ['dakika', 'minute'], ['saat', 'hour'], ['gün', 'day'], ['hafta', 'week'],
  ['Ana sayfaya dön', 'Return to Home'], ['Detaylı Arama', 'Advanced Search'], ['Filtreleri Değiştir', 'Change Filters'],
  ['Arama kelimesini veya kategori seçimini değiştirin.', 'Change the search term or category selection.'],
  ['Filtreleri değiştirerek yeniden arayın.', 'Change the filters and search again.'],
  ['Bu ölçütlerde ilan bulunamadı.', 'No listings match these criteria.'], ['Favori ilan yok', 'No favorite listings'],
  ['İlan detayındaki Favori düğmesiyle araçları burada takip edebilirsin.', 'Use the Favorite button on a listing to track vehicles here.'],
  ['Fiyat alarmları, takip edilen satıcılar ve favori ilan hareketleri burada görünür.', 'Price alerts, followed sellers and favorite listing updates appear here.'],
  ['Aktif ilanın yok', 'You have no active listings'], ['Aktif ilanınız bulunmuyor', 'You have no active listings'],
  ['Garajındaki araçların tamamı şu anda ilanda.', 'All vehicles in your garage are currently listed.'],
  ['İlan Ver sekmesinden aracını satışa çıkarabilir veya kiraya verebilirsin.', 'Use the Sell tab to list or rent out your vehicle.'],
  ['Satılık veya kiralık araç ilanları oluştur.', 'Create vehicle listings for sale or rent.'],
  ['Vasıta ilanı oluştur', 'Create Vehicle Listing'], ['Vasıta ilanlarını filtrele', 'Filter Vehicle Listings'],
  ['İlanı Önizle ve Yayınla', 'Preview and Publish Listing'], ['İlan Bilgileri', 'Listing Information'],
  ['İlan Önizleme', 'Listing Preview'], ['İlan Açıklaması', 'Listing Description'], ['Satış Fiyatı', 'Sale Price'],
  ['Kategori ve teknik bilgiler sahiplik kaydından otomatik gelir. Beyan alanlarını eksiksiz doldurun.', 'Category and technical details come from the ownership record. Complete every declaration field.'],
  ['Bu harita satıcının beyanı olarak yayınlanır. Her parçaya dokunarak durumunu seç.', 'This map is published as the seller declaration. Tap each part to choose its condition.'],
  ['Durumunu değiştirmek için parçaya dokun.', 'Tap a part to change its condition.'],
  ['Beyan Edilen Hasar / Kaza Kaydı', 'Declared Damage / Accident Record'],
  ['Boyalı veya değişen parçalar', 'Painted or replaced parts'], ['Genel Kondisyon', 'Overall Condition'],
  ['En fazla 4 fotoğraf', 'Up to 4 photos'], ['Şu an', 'Currently'], ['Kapak fotoğrafı ekle', 'Add Cover Photo'],
  ['Aracı parmağınızla döndürüp istediğiniz açıyı ayarlayın, ardından çekim tuşuna basın.', 'Rotate the vehicle with your finger, set the angle, then press the capture button.'],
  ['3D stüdyoda aracı döndürerek uygun açıyı bul.', 'Rotate the vehicle in the 3D studio to find the right angle.'],
  ['Araç rengi ve tipi gerçeğe uygundur.', 'The vehicle color and type match the actual vehicle.'],
  ['Kapak fotoğrafı, ilan listesinde ilk görünecek olandır.', 'The cover photo appears first in listing results.'],
  ['Henüz fotoğraf çekilmedi', 'No photos taken yet'], ['Çekildi', 'Captured'], ['Araç Seç', 'Choose Vehicle'],
  ['İlana uygun araç bulunamadı', 'No eligible vehicle found'], ['Araç kaydı bulunamadı.', 'Vehicle record not found.'],
  ['İlan veya araç kaydı bulunamadı.', 'Listing or vehicle record not found.'],
  ['Bu ilan artık burada değil.', 'This listing is no longer available.'], ['Bu ilan satıldı · İşlem tamamlandı', 'This listing is sold · Transaction complete'],
  ['İlan artık aktif değil.', 'The listing is no longer active.'], ['İlan artık satın alınabilir değil.', 'The listing can no longer be purchased.'],
  ['İlan kapatıldı, ödeme satıcı hesabına aktarıldı ve sahiplik geçmişine yeni işlem eklendi.', 'The listing was closed, payment was transferred to the seller and the ownership history was updated.'],
  ['Onay sonrasında ücret bakiyenden düşer, araç garajına aktarılır ve ilan geri alınamaz biçimde kapanır.', 'After confirmation, the price is deducted, the vehicle moves to your garage and the listing closes permanently.'],
  ['Onayladığında ücret bakiyenden düşer ve 25 XP kazanırsın.', 'When you confirm, the fee is deducted and you earn 25 XP.'],
  ['Başarılı satın alma: +100 XP', 'Successful purchase: +100 XP'],
  ['Araç garajına aktarıldı ve +300 açık artırma XP’si işlendi.', 'The vehicle was moved to your garage and +300 auction XP was awarded.'],
  ['güvenli şekilde garajına aktarıldı.', 'was transferred safely to your garage.'],
  ['Açık artırmayı kazandın', 'You won the auction'], ['Canlı ihaleler', 'Live Auctions'],
  ['Canlı Koleksiyon İhaleleri', 'Live Collection Auctions'], ['Henüz teklif verilmedi.', 'No bids yet.'],
  ['Teklif ekranı başlangıç zamanı geldiğinde otomatik açılır.', 'Bidding opens automatically at the scheduled start time.'],
  ['Admin tarafından açık artırmaya çıkarılan özel araçlar burada görünür.', 'Special vehicles placed in auction by the system appear here.'],
  ['Admin tarafından oluşturulan nadir ve tekil araçlar burada görünür.', 'Rare and unique system vehicles appear here.'],
  ['Nadir araçların sahibi, satış ve galeri durumu canlı olarak gösterilir.', 'Owner, sale and gallery status of rare vehicles is shown live.'],
  ['Bu koleksiyonda aktif ilan bulunmuyor.', 'There are no active listings in this collection.'],
  ['Koleksiyon aracı bulunmuyor', 'No collection vehicles found'],
  ['Aracı ve Geçmişi Gör', 'View Vehicle and History'], ['Tam sahiplik ve devir kayıtlarını aç', 'Open Full Ownership and Transfer Records'],
  ['Sahiplik geçmişi', 'Ownership History'], ['Devir işlemleri', 'Transfers'], ['Tamamlanan İşlemler', 'Completed Transactions'],
  ['Araç henüz ilk sahibinden başka bir oyuncuya devredilmedi.', 'This vehicle has not been transferred from its first owner yet.'],
  ['Sahiplik ve devir kayıtları değiştirilemeyen vasıta kimliğiyle birlikte tutulur.', 'Ownership and transfer records are stored with an immutable vehicle identity.'],
  ['Doğrulanmış Sahiplik Devri', 'Verified Ownership Transfer'],
  ['Bu bilgiler satıcının beyanıdır. Gerçek vasıta durumu bağımsız durum raporu sonrasında görünür.', 'This information is declared by the seller. The actual vehicle condition is revealed by an independent report.'],
  ['Satıcının beyanı ile aracın gerçek kondisyonu ayrı tutulur. Gerçek durum yalnızca ekspertizle görünür.', 'The seller declaration and actual condition are kept separate. Actual condition is visible only after inspection.'],
  ['Motor, şanzıman, boya, değişen, hasar kaydı ve airbag durumu yalnızca ekspertiz sonrasında gösterilir.', 'Engine, transmission, paint, replaced parts, damage history and airbag status are shown only after inspection.'],
  ['Bu aracı ekspertiz ücreti ödemeden görüntülüyorsunuz.', 'You are viewing this vehicle without paying an inspection fee.'],
  ['Gerçek kondisyon bilgisi gizli', 'Actual Condition Hidden'], ['Gerçek vasıta durumunu öğren', 'Reveal Actual Vehicle Condition'],
  ['Satıcının ilan beyanından bağımsız sistem kaydı incelenir. Rapor yalnızca senin hesabında açılır.', 'The system record is checked independently of the seller declaration. The report is unlocked only for your account.'],
  ['Bu rapor sistemdeki gerçek kondisyon kaydından oluşturuldu. Satıcının beyanından bağımsızdır.', 'This report is generated from the actual system condition record and is independent of the seller declaration.'],
  ['Galeri ekspertiz raporunu henüz paylaşmadı. Dilerseniz kendi durum raporunuzu alabilirsiniz.', 'The gallery has not shared an inspection report yet. You can purchase your own condition report.'],
  ['Galeri ekspertiz raporunu paylaştı', 'Gallery shared the inspection report'],
  ['Ödeme veya kapora göndermeden önce ilanı ve ilan sahibini doğrulayın.', 'Verify the listing and seller before sending payment or a deposit.'],
  ['Vasıtayı görmeden ödeme yapmayın. Kimlik, ruhsat ve sahiplik kaydını doğrulayın.', 'Do not pay before seeing the vehicle. Verify identity, registration and ownership records.'],
  ['Pazarlık yalnızca ilan sahibiyle yapılır. Kapora veya devir işlemlerinde uygulama dışına çıkmayın.', 'Negotiate only with the listing owner. Stay in the app for deposits and transfers.'],
  ['Güvenli işlem önerileri', 'Safe Transaction Tips'], ['Kimliği doğrulanmış satıcı', 'Verified seller'],
  ['Teklif gönderilince satıcı kabul edebilir, reddedebilir veya farklı bir karşı teklif sunabilir.', 'After an offer is sent, the seller can accept, decline or make a counteroffer.'],
  ['Teklifi kabul ettiğinde araç alıcıya geçer, ilan kapanır ve ödeme hesabına aktarılır.', 'When you accept, the vehicle transfers to the buyer, the listing closes and payment reaches your account.'],
  ['Karşı teklif gönderildi · satıcı yanıtı bekleniyor', 'Counteroffer sent · waiting for seller'],
  ['Satıcının karşı teklifi', "Seller's Counteroffer"], ['Yeni Teklifin', 'Your New Offer'], ['Teklifin', 'Your Offer'],
  ['Teklif veya ilan kaydı bulunamadı.', 'Offer or listing record not found.'], ['Teklif süreci', 'Offer Process'],
  ['Aşağıdaki hazır cümlelerden birini seçerek konuşmayı başlat.', 'Start the conversation by choosing one of the approved messages below.'],
  ['Serbest mesaj kapalıdır. Yalnızca aşağıdaki onaylı hazır cümleler gönderilebilir.', 'Free-form messaging is disabled. Only the approved messages below can be sent.'],
  ['Konuşma hazırlanıyor…', 'Preparing conversation…'], ['Gönderdiğim Teklifler', 'Sent Offers'], ['Gelen Teklif', 'Received Offer'],
  ['Alım Taleplerim', 'My Buy Requests'], ['Şu anda aktif alım talebi yok.', 'There are no active buy requests right now.'],
  ['Aramak istediğin aracı seç. Talebini yayınlayınca uygun araç sahibi oyuncular sana teklif verebilir.', 'Choose the vehicle you want. Eligible owners can send offers after you publish the request.'],
  ['Talebi Yayınla', 'Publish Request'], ['Talebi İptal Et', 'Cancel Request'], ['Bütçe', 'Budget'], ['Kriterler', 'Criteria'],
  ['Galeriler belirli araçları almak istiyor. Uygun aracın varsa teklif verip galeriye satabilirsin.', 'Galleries are looking for specific vehicles. If you own an eligible vehicle, you can make an offer and sell it to a gallery.'],
  ['Bu galeriye araç sat / konsinye ver', 'Sell or Consign a Vehicle to This Gallery'],
  ['Galeri satın alır, para hemen sana', 'Gallery buys it and pays you immediately'],
  ['Galeri senin adına satar, komisyon alır', 'Gallery sells it for you and takes a commission'],
  ['Satılabilecek aracınız yok.', 'You have no eligible vehicles to sell.'], ['Galeri seçilmedi.', 'No gallery selected.'],
  ['Önce galeri kurmalısınız', 'You need to open a gallery first'], ['Galeri Seviye 8’de açılır', 'Gallery unlocks at Level 8'],
  ['Oyun içi işlemlerle XP kazanarak galeri kurma hakkını açabilirsin.', 'Earn XP through game transactions to unlock your gallery.'],
  ['Seviye 8 oyuncular galeri kurduğunda burada listelenir.', 'Players who open a gallery at Level 8 are listed here.'],
  ['Galeri profili, vitrin ve aktif ilanlar', 'Gallery profile, showcase and active listings'],
  ['Kontrol merkezini aç · analiz ve toplu yönetim', 'Open control center · analytics and bulk management'],
  ['Kontrol Merkezi · analiz, ilan ve fırsatlar', 'Control Center · analytics, listings and opportunities'],
  ['Analiz · toplu ilan · fırsat ve duyurular', 'Analytics · bulk listings · opportunities and announcements'],
  ['Galeri avantajları kapasite, güven, analiz ve yönetim kolaylığı sağlar; doğrudan para veya sıralama satın almaz.', 'Gallery benefits provide capacity, trust, analytics and easier management; they do not buy money or ranking.'],
  ['Lig ve günlük pasif gelir yoktur. Ödüller yalnızca haftalık oylama sonunda verilir.', 'There are no leagues or daily passive income. Rewards are granted only after the weekly vote.'],
  ['İlk 3 galeriye toplam 450.000 ₺ ödül', 'A total of ₺450,000 is awarded to the top 3 galleries'],
  ['Birinciye Haftanın Galerisi rozeti ve ana sayfa görünürlüğü', 'The winner receives a Gallery of the Week badge and home-page visibility'],
  ['Vitrininle katıl · Haftada bir oy kullan', 'Enter with your showcase · vote once per week'],
  ['Oy kullanmak için Seviye 5 gerekli', 'Level 5 is required to vote'], ['Galerini oylamaya çıkar', 'Enter Your Gallery in the Vote'],
  ['Haftanın En Güzel Garajı', 'Best Garage of the Week'], ['Senin Galerin', 'Your Gallery'],
  ['Vitrin araçları yalnızca prestij ve profil görünümü içindir. Araç sahipliğini veya satış durumunu değiştirmez.', 'Showcase vehicles are for prestige and profile display only. They do not change ownership or sale status.'],
  ['Profilinde sergilenecek araçları seç', 'Choose vehicles to display on your profile'],
  ['Vitrin araçlarını yönet', 'Manage Showcase Vehicles'], ['Vitrinde araç bulunmuyor.', 'No vehicles in the showcase.'],
  ['Araç vitrinim', 'My Vehicle Showcase'], ['Galeri Binası Gelişimi', 'Gallery Building Progression'],
  ['Oyuncu seviyen arttıkça, fotoğraf stüdyosunda araçlarının arkasında beliren 3D galeri binan da büyür.', 'As your player level increases, the 3D gallery building behind your vehicles in the photo studio grows too.'],
  ['XP geçmişi ve çerçeveler', 'XP History and Frames'], ['Yeni bir oyun içi işlem yaptığında XP hareketleri burada görünecek.', 'Your XP activity will appear here after you complete game transactions.'],
  ['Yalnızca gerçek oyun işlemleri', 'Only Real Game Transactions'], ['Hesap Seviyesi', 'Account Level'], ['Mevcut Seviye', 'Current Level'],
  ['Başarımlar', 'Achievements'], ['Doğrulanmış pazar profili', 'Verified Market Profile'],
  ['Değerlendirme · Seviye puanından bağımsız itibar', 'Rating · reputation independent of level points'],
  ['Her oyuncu bu işlem için yalnızca bir kez puan verebilir. Seviye ve itibar birbirinden ayrı hesaplanır.', 'Each player can rate this transaction once. Level and reputation are calculated separately.'],
  ['Yıldız puanı oyuncunun itibarını belirler.', 'The star rating determines player reputation.'],
  ['İşlem deneyimin nasıldı?', 'How was your transaction experience?'], ['Değerlendirilebilir işlem bulunamadı.', 'No transaction is available to review.'],
  ['Değerlendirilecek işlem yok', 'No transaction to review'], ['Değerlendirmen kaydedildi', 'Your review was saved'],
  ['Satıcıyı Değerlendir', 'Rate Seller'], ['Değerlendirilen Oyuncu', 'Player Being Rated'], ['İşlem etiketleri', 'Transaction Tags'],
  ['Değerlendirmelerime Dön', 'Return to My Reviews'], ['Yıldız · Değerlendirmeyi Gönder', 'Stars · Submit Review'],
  ['Bir oyuncuyla alım veya satış tamamlandığında işlem burada görünür.', 'Completed purchases and sales with other players appear here.'],
  ['Bir araç satın alındığında veya uygulama içinden yeni ilan yayınlandığında canlı akış burada başlayacak.', 'Live activity begins here when a vehicle is purchased or a new listing is published.'],
  ['Henüz piyasa hareketi yok', 'No market activity yet'], ['Canlı Akış', 'Live Activity'],
  ['Günlük ücretsiz hak', 'Daily Free Promotion'], ['Günde en fazla 1 kez · Satın alma ve reklam gerekmez', 'Once per day · no purchase or ads required'],
  ['Satın alma veya reklam izleme gerekmez. Her gün bir aktif ilanınızı 6 saat boyunca öne çıkarabilirsiniz.', 'No purchase or ads are required. You can feature one active listing for 6 hours each day.'],
  ['Garajınızdaki bir aracı ilana koyduğunuzda ücretsiz hakkınızı burada kullanabilirsiniz.', 'You can use your free promotion here after listing a vehicle from your garage.'],
  ['Seçtiğiniz ilan 6 saat boyunca ilan listesinin üst bölümünde görünür.', 'The selected listing appears at the top of results for 6 hours.'],
  ['Şu anda öne çıkıyor', 'Featured Now'], ['Öne Çıkan · 6 Saat', 'Featured · 6 Hours'],
  ['Bu araçla paylaşım görseli oluştur', 'Create a Share Image with This Vehicle'],
  ['Aracınla 1080 × 1350 paylaşım görseli oluştur', 'Create a 1080 × 1350 Share Image with Your Vehicle'],
  ['Hazır sahne, poz ve özel plaka seç', 'Choose a Scene, Pose and Custom Plate'],
  ['Görsel uygulamadaki hazır araç ve sahne katmanlarından 1080 × 1350 PNG olarak oluşturulur.', 'The image is generated as a 1080 × 1350 PNG from the vehicle and scene layers in the app.'],
  ['Paylaşım için sahip olduğunuz araç bulunmuyor.', 'You do not own a vehicle available for sharing.'],
  ['PNG Oluştur ve Paylaş', 'Create and Share PNG'], ['Plaka Yazısı (Opsiyonel)', 'Plate Text (Optional)'],
  ['Neden seç, istersen açıklama ekle. İnceleme ekibine iletilir.', 'Choose a reason and optionally add details. It will be sent to the review team.'],
  ['Metni aç / Open document', 'Open Document'], ['Oyun ve rehber Türkçe', 'Game and guide in Turkish'],
  ['Profil fotoğrafı yükleme, dosya depolama bağlantısı kurulduğunda eklenecek.', 'Profile photo upload will be added when file storage is connected.'],
  ['Son güncelleme: şimdi', 'Last updated: now'], ['Üyelik: 2024', 'Member since: 2024'],
  ['Güvenli', 'Safe'], ['Fiyat Teklifi', 'Price Offer'], ['Aracımla Teklif Ver', 'Offer My Vehicle'],
  ['Satıcı profili bulunamadı.', 'Seller profile not found.'], ['yıldız', 'stars'], ['oyuncu değerlendirmesi', 'player reviews'],
  ['Gönderildi', 'Sent'], ['Vasıta', 'Vehicle'], ['Haritada Gör', 'View on Map'], ['İkinci El', 'Used'],
  ['Vasıta Geçmişi', 'Vehicle History'], ['İlan sahibinden önemli not', 'Important Note from the Seller'],
  ['Süre', 'Duration'], ['Filtre', 'Filter'], ['İl', 'Province'], ['İlçe', 'District'], ['İlanı Göster', 'View Listing'],
  ['İlanı Şikâyet Et', 'Report Listing'], ['Tüm', 'All'], ['İşlem makbuzu', 'Transaction Receipt'],
  ['Stüdyoda Fotoğrafını Çek', 'Take a Photo in the Studio'], ['Profilime Dön', 'Return to My Profile'],
  ['Garaj Sahibi', 'Garage Owner'], ['Doğrulanmış Araç', 'Verified Vehicle'],
  ['Etiketler araca göre açılır: açık artırma zaferi, vitrin, koleksiyon, garaj ödülü ve satış kilometre taşları.', 'Tags unlock based on the vehicle: auction win, showcase, collection, garage award and sales milestones.'],
  ['için verdiğin puan yalnızca itibar ortalamasını etkiler; seviyeyi etkilemez.', 'Your rating affects only the reputation average; it does not affect level.'],
  ['isteğe bağlı', 'optional'], ['Aktif İlanlarım', 'My Active Listings'], ['Oyun Dili / Game Language', 'Game Language'],
  ['Oyuncu Seviyesi', 'Player Level'], ['itibarıyla açılır', 'unlocks at'], ['Model için önce marka seçin.', 'Choose a brand before choosing a model.'],
  ['Önizleme Rengi', 'Preview Color'], ['Marka seç, önizleme burada', 'Choose a brand; the preview appears here'],
  ['Yeni bildirim yok', 'No new notifications'], ['Güven', 'Trust'], ['Anlaşma', 'Deal'],
  ['Aktif Filtreler', 'Active Filters'], ['Fiyat / Tarih', 'Price / Date'], ['Varlıklarım', 'My Assets'],
  ['Envanteri aç', 'Open Inventory'],
  ['Galeri ara, oyuncuları takip et', 'Search galleries and follow players'], ['İşlem değerlendirmeleri', 'Transaction Reviews'],
  ['Galerilere araç sat · aracını değerlendir', 'Sell to galleries · get your vehicle valued'], ['açık', 'unlocked'], ['Kilitli', 'Locked'],
  ['Bir aracı canlı açık artırmaya çıkar', 'Put a vehicle in a live auction'],
  ['için kategoriye özel teknik bilgiler ilan detayında otomatik gösterilecektir.', 'Category-specific technical details will be shown automatically in the listing.'],
  ['Kategoriler', 'Categories'], ['Keşfet & takip', 'Discover & Follow'], ['Tüm Kategoriler', 'All Categories'],
  ['İlan pazarında bölüm seçin', 'Choose a section in the marketplace'], ['Ekspertiz Ücreti', 'Inspection Fee'],
  ['İşlem sonrası', 'After the Transaction'], ['Gönderdiğim', 'Sent by Me'], ['Boyandı/onarıldı — artık boyalı araç.', 'Painted/repaired — the vehicle is now marked as painted.'],
  ['Başlat', 'Start'], ['Mevcut Fiyat', 'Current Price'], ['İlanı Kaldır', 'Remove Listing'],
  ['Minimum artış', 'Minimum increment'], ['Teklif sayısı', 'Bid count'], ['Kullanılabilir', 'Available'],
  ['Toplam Portföy Değeri', 'Total Portfolio Value'], ['varlık', 'assets'], ['Kirada', 'Rented'], ['İlanda', 'Listed'],
  ['Kiralık ·', 'For Rent ·'], ['Kirada ·', 'Rented ·'],
  ['Vitrin Araçları', 'Showcase Vehicles'], ['Galeri Koleksiyonları', 'Gallery Collections'],
  ['Karşı teklifin', 'Your Counteroffer'], ['Karşı Teklifi Kabul Et', 'Accept Counteroffer'],
  ['Anlaşma Türü', 'Deal Type'], ['Doğrudan Sat', 'Sell Directly'], ['Komisyon (%) · en fazla %', 'Commission (%) · up to %'],
  ['Kısa Açıklama', 'Short Description'], ['Galeri Teması', 'Gallery Theme'], ['Galeri Kurulum Ücreti', 'Gallery Setup Fee'],
  ['Galeri verileri hazırlanıyor…', 'Preparing gallery data…'], ['Doğrulanmış', 'Verified'], ['Galeri güven puanı', 'Gallery trust score'],
  ['Takipçilere Duyur', 'Announce to Followers'], ['eşleşme', 'matches'], ['görüntüleme', 'views'], ['Raporu Aç', 'Open Report'],
  ['Karşı', 'Counter'], ['Temizle', 'Clear'], ['İlanlara geri dön', 'Return to Listings'], ['Doğrulanmış hesap', 'Verified account'],
  ['aktif ilanın', 'your active listing'], ['Fiyatı Yönet', 'Manage Price'],
  ['Araç kimliği geçersiz veya kayıt artık erişilebilir değil.', 'The vehicle ID is invalid or the record is no longer accessible.'],
  ['kayıt', 'records'], ['tarihinde devraldı', 'acquired on'],
];

const exact = new Map(phrases.map(([tr, en]) => [tr.toLocaleLowerCase('tr-TR'), en]));

const monthPairs: Pair[] = [
  ['Ocak', 'January'], ['Şubat', 'February'], ['Mart', 'March'], ['Nisan', 'April'], ['Mayıs', 'May'], ['Haziran', 'June'],
  ['Temmuz', 'July'], ['Ağustos', 'August'], ['Eylül', 'September'], ['Ekim', 'October'], ['Kasım', 'November'], ['Aralık', 'December'],
  ['Pazartesi', 'Monday'], ['Salı', 'Tuesday'], ['Çarşamba', 'Wednesday'], ['Perşembe', 'Thursday'], ['Cuma', 'Friday'],
  ['Cumartesi', 'Saturday'], ['Pazar', 'Sunday'],
];

const replacements: Pair[] = [
  ...phrases.sort((a, b) => b[0].length - a[0].length),
  ...monthPairs,
  ['fotoğraf', 'photo'], ['ilan', 'listing'], ['araç', 'vehicle'], ['galeri', 'gallery'], ['teklif', 'offer'], ['mesaj', 'message'],
  ['oy', 'vote'], ['puan', 'points'], ['seviye', 'level'], ['satış', 'sale'], ['takipçi', 'followers'], ['görüntülenme', 'views'],
  ['kalan', 'remaining'], ['kaldı', 'remaining'], ['başlıyor', 'starts'], ['bitiyor', 'ends'], ['önce', 'before'], ['sonra', 'later'], ['başarısız', 'failed'],
  ['veya', 'or'], ['ve', 'and'], ['ile', 'with'], ['için', 'for'], ['bu', 'this'], ['bir', 'a'], ['yalnızca', 'only'], ['artık', 'now'],
  ['henüz', 'yet'], ['daha', 'more'], ['olarak', 'as'], ['göre', 'based on'], ['altında', 'below'], ['üstünde', 'above'],
  ['başka', 'another'], ['aynı', 'same'], ['tüm', 'all'], ['tam', 'full'], ['yeni', 'new'], ['son', 'last'], ['ilk', 'first'],
  ['gerçek', 'actual'], ['özel', 'special'], ['tekil', 'unique'], ['nadir', 'rare'], ['günlük', 'daily'], ['haftalık', 'weekly'], ['aylık', 'monthly'],
  ['ücretsiz', 'free'], ['güvenli', 'safe'], ['bağımsız', 'independent'], ['uygun', 'eligible'], ['geçerli', 'valid'], ['geçersiz', 'invalid'],
  ['hazır', 'approved'], ['aktif', 'active'], ['kapalı', 'closed'], ['açık', 'open'], ['seçili', 'selected'], ['gizli', 'hidden'],
  ['başarılı', 'successful'], ['doğrulanmış', 'verified'], ['doğrulanamadı', 'not verified'], ['doğrulandı', 'verified'],
  ['bulunamadı', 'not found'], ['bulunmuyor', 'not found'], ['yok', 'none'], ['var', 'available'], ['gerekli', 'required'],
  ['oluştur', 'create'], ['oluşturuldu', 'created'], ['oluşturulamadı', 'could not be created'], ['hazırlanıyor', 'preparing'],
  ['göster', 'show'], ['gösterilir', 'is shown'], ['görünür', 'appears'], ['gör', 'view'], ['aç', 'open'], ['kapat', 'close'],
  ['seç', 'choose'], ['seçin', 'choose'], ['seçildi', 'selected'], ['ekle', 'add'], ['eklendi', 'added'], ['kaldır', 'remove'],
  ['gönder', 'send'], ['gönderildi', 'sent'], ['gönderilemedi', 'could not be sent'], ['yayınla', 'publish'], ['yayınlandı', 'published'],
  ['yayınlanamadı', 'could not be published'], ['güncelle', 'update'], ['güncellendi', 'updated'], ['kaydet', 'save'], ['kaydedildi', 'saved'],
  ['tamamla', 'complete'], ['tamamlandı', 'completed'], ['tamamlanamadı', 'could not be completed'], ['başlat', 'start'], ['başlatılamadı', 'could not be started'],
  ['katıl', 'join'], ['katılım', 'entry'], ['kullan', 'use'], ['kullanılamadı', 'could not be used'], ['bekliyor', 'pending'],
  ['al', 'get'], ['aldı', 'received'], ['sat', 'sell'], ['satın', 'purchase'], ['kirala', 'rent'], ['incele', 'inspect'], ['değerlendir', 'rate'],
  ['değiştir', 'change'], ['temizle', 'clear'], ['dön', 'return'], ['ara', 'search'], ['takip', 'follow'], ['çık', 'leave'],
  ['aracı', 'vehicle'], ['aracın', 'vehicle'], ['aracını', 'your vehicle'], ['araçların', 'vehicles'], ['araçlar', 'vehicles'],
  ['ilanı', 'listing'], ['ilanın', 'listing'], ['ilanlar', 'listings'], ['ilanlarda', 'in listings'], ['ilanlara', 'to listings'], ['ilandan', 'from listing'],
  ['galeriyi', 'gallery'], ['galerinin', 'gallery'], ['galerin', 'your gallery'], ['galeriler', 'galleries'], ['galerilere', 'to galleries'],
  ['teklifi', 'offer'], ['teklifin', 'your offer'], ['teklifler', 'offers'], ['mesajı', 'message'], ['mesajlar', 'messages'],
  ['satıcıya', 'to seller'], ['satıcının', "seller's"], ['satıcı', 'seller'], ['alıcıya', 'to buyer'], ['alıcı', 'buyer'],
  ['oyuncular', 'players'], ['oyuncunun', "player's"], ['oyuncuları', 'players'], ['oyuncu', 'player'],
  ['işlemi', 'transaction'], ['işlemler', 'transactions'], ['işlem', 'transaction'], ['kaydı', 'record'], ['kayıtları', 'records'],
  ['fiyatı', 'price'], ['fiyatın', 'price'], ['bütçe', 'budget'], ['ücret', 'fee'], ['bakiye', 'balance'], ['ödeme', 'payment'],
  ['sahibi', 'owner'], ['sahibin', "owner's"], ['sahiplik', 'ownership'], ['geçmişi', 'history'], ['durumu', 'condition'], ['durum', 'condition'],
  ['kondisyon', 'condition'], ['hasar', 'damage'], ['boyalı', 'painted'], ['değişen', 'replaced'], ['parça', 'part'], ['şanzıman', 'transmission'],
  ['motor', 'engine'], ['gücü', 'power'], ['çekiş', 'drivetrain'], ['kullanım', 'usage'], ['teknik', 'technical'], ['özellikler', 'specifications'],
  ['konum', 'location'], ['kategori', 'category'], ['marka', 'brand'], ['yılı', 'year'], ['tarih', 'date'], ['süre', 'duration'],
  ['profilini', 'profile'], ['profili', 'profile'], ['profil', 'profile'], ['envanter', 'inventory'], ['vitrin', 'showcase'], ['koleksiyon', 'collection'],
  ['ekspertiz', 'inspection'], ['raporu', 'report'], ['rapor', 'report'], ['değerlendirme', 'review'], ['değerlendirmeler', 'reviews'],
  ['güven', 'trust'], ['itibar', 'reputation'], ['ödül', 'reward'], ['kapasite', 'capacity'], ['komisyon', 'commission'],
  ['bilgi', 'information'], ['bilgileri', 'details'], ['açıklama', 'description'], ['neden', 'reason'], ['seçenek', 'option'],
  ['yönet', 'manage'], ['yönetimi', 'management'], ['kontrol', 'control'], ['merkezi', 'center'], ['piyasa', 'market'], ['garaj', 'garage'],
  ['fotoğrafı', 'photo'], ['fotoğraflar', 'photos'], ['görsel', 'image'], ['paylaşım', 'sharing'], ['bildirim', 'notification'], ['bildirimleri', 'notifications'],
  ['önizleme', 'preview'], ['doğrudan', 'directly'], ['karşı', 'counter'], ['yanıt', 'response'], ['eşleşme', 'match'], ['gelir', 'income'],
  ['düşük', 'lowest'], ['yüksek', 'highest'], ['fazla', 'maximum'], ['az', 'minimum'], ['toplam', 'total'], ['ortalama', 'average'],
  ['kendi', 'your own'], ['senin', 'your'], ['sana', 'to you'], ['senden', 'from you'], ['burada', 'here'], ['buradan', 'from here'],
  ['şimdi', 'now'], ['hemen', 'immediately'], ['otomatik', 'automatically'], ['yeniden', 'again'], ['birlikte', 'together'],
  ['ön', 'front'], ['arka', 'rear'], ['sol', 'left'], ['sağ', 'right'], ['kapı', 'door'], ['çamurluk', 'fender'], ['tampon', 'bumper'],
  ['kırmızı', 'red'], ['yeşil', 'green'], ['füme', 'smoke gray'], ['hayır', 'no'], ['evet', 'yes'], ['orijinal', 'original'],
];

function preserveCase(source: string, translation: string) {
  if (source.length > 1 && source === source.toLocaleUpperCase('tr-TR')) return translation.toUpperCase();
  if (source[0] === source[0]?.toLocaleUpperCase('tr-TR')) return translation[0]?.toUpperCase() + translation.slice(1);
  return translation.toLocaleLowerCase('en-US');
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Kelime kalıpları modül yüklenirken BİR KEZ derlenir. Eskiden her string için her
// render'da yeniden RegExp derleniyordu (yüzlerce Text × onlarca kelime = ağır CPU).
// `g` bayraklı regex'i String.replace ile tekrar kullanmak güvenlidir (lastIndex sıfırlanır).
const compiledReplacements: { pattern: RegExp; english: string }[] = replacements.map(
  ([turkish, english]) => ({
    pattern: new RegExp(`(^|[^\\p{L}])(${escapeRegExp(turkish)})(?=$|[^\\p{L}])`, 'giu'),
    english,
  }),
);

// Çevrilen (EN) sonuçları önbelleğe al: aynı UI metni tekrar tekrar çevrilmesin.
// Arayüz metinleri sonlu olduğundan pratikte sabit boyuta oturur; yine de üst sınır koyuyoruz.
const EN_CACHE_LIMIT = 4000;
const enCache = new Map<string, string>();

export function translateRuntimeText(value: string, locale: AppLocale): string {
  if (locale === 'tr' || !value.trim()) return value;
  const cached = enCache.get(value);
  if (cached !== undefined) return cached;

  const leading = value.match(/^\s*/)?.[0] ?? '';
  const trailing = value.match(/\s*$/)?.[0] ?? '';
  const core = value.slice(leading.length, value.length - trailing.length || undefined);
  const direct = exact.get(core.toLocaleLowerCase('tr-TR'));
  if (direct) {
    const result = `${leading}${preserveCase(core, direct)}${trailing}`;
    rememberTranslation(value, result);
    return result;
  }

  let translated = core;
  for (const { pattern, english } of compiledReplacements) {
    translated = translated.replace(pattern, (_whole, prefix: string, match: string) => `${prefix}${preserveCase(match, english)}`);
  }
  translated = translated.replace(/\b(\d+)\s+(day|hour|minute|week|photo|listing|vehicle|offer|message|vote|score|point|follower|view)\b/gi, (_whole, amount: string, unit: string) => {
    const normalized = unit.toLocaleLowerCase('en-US') === 'score' ? 'point' : unit.toLocaleLowerCase('en-US');
    return `${amount} ${Number(amount) === 1 ? normalized : `${normalized}s`}`;
  });
  translated = translated.replace(/\b(\d+\s+(?:seconds?|minutes?|hours?|days?|weeks?))\s+before\b/gi, '$1 ago');
  const result = `${leading}${translated}${trailing}`;
  rememberTranslation(value, result);
  return result;
}

// Önbelleğe yaz; üst sınırı aşınca en eski girişleri temizleyip yeniden doldur.
function rememberTranslation(source: string, result: string) {
  if (enCache.size >= EN_CACHE_LIMIT) enCache.clear();
  enCache.set(source, result);
}

export function localeTag(locale: AppLocale) {
  return locale === 'en' ? 'en-US' : 'tr-TR';
}
