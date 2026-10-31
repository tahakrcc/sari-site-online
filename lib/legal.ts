// Sürümlü yasal metinler. Bu dosya istemci ve Convex tarafından ortak kullanılır.
// Metnin esas hükümleri ürünün güncel veri akışına göre yazılmıştır. Veri sorumlusunun
// kimliği ve resmî başvuru kanalları kullanıcı tarafından sağlanmadan production build
// scripts/check-release-readiness.mjs tarafından engellenir.

export const LEGAL_DOCUMENT_VERSION = '2026-10-29-v4';

const OPERATOR_NAME = 'Taha Karaca';
const OPERATOR_LOCATION = 'Adana, Türkiye';
const SUPPORT_EMAIL = 'sariarabaapp@gmail.com';
const PRIVACY_EMAIL = 'sariarabaapp@gmail.com';

export type LegalDocumentType = 'terms' | 'privacy_notice';
export type LegalContentType = LegalDocumentType | 'support_policy';
type LegalLocale = 'tr' | 'en';
type LocalizedDocument = { title: string; body: string };

export const legalRouteToType: Record<string, LegalContentType> = {
  terms: 'terms',
  privacy: 'privacy_notice',
  support: 'support_policy',
};

export const legalDocuments: Record<LegalContentType, Record<LegalLocale, LocalizedDocument>> = {
  terms: {
    tr: {
      title: 'Kullanım Koşulları',
      body: [
        'Son güncelleme: 29 Ekim 2026',
        '',
        `Hizmet sağlayıcı / geliştirici: ${OPERATOR_NAME}`,
        `Yerleşim yeri: ${OPERATOR_LOCATION}`,
        `Destek: ${SUPPORT_EMAIL}`,
        '',
        '1. Koşulların Kabulü',
        'Sarı Araba uygulamasında hesap oluşturarak bu Kullanım Koşullarını kabul edersiniz. Gizlilik / KVKK Aydınlatma Metni, kişisel verilerin işlenmesi hakkında ayrıca bilgi verir. Koşulları kabul etmiyorsanız hesap oluşturmamalı veya hizmeti kullanmamalısınız.',
        '',
        '2. Oyunun Niteliği',
        'Sarı Araba kurgusal bir araç alım-satım ve galeri yönetimi simülasyonudur. Uygulamadaki araçlar, ilanlar, galeriler, teklifler ve oyun parası gerçek dünyadaki bir malı, para birimini, yatırımı veya mülkiyet hakkını temsil etmez. Bazı oyun içi ödüller şansa bağlı olabilir; sonuçlar gerçek dünyada nakde çevrilemez. Uygulama gerçek araç satışına, kumara, bahse veya finansal yatırıma aracılık etmez.',
        '',
        '3. Hesap ve Güvenlik',
        'Doğru ve güncel hesap bilgileri vermeli; şifrenizi, doğrulama kodunuzu ve cihaz erişiminizi korumalısınız. Kullanıcı adınız ve görünen adınız diğer oyunculara gösterilebilir. Hesabınızla yapılan işlemlerden, yetkisiz erişimi makul sürede destek kanalına bildirmediğiniz ölçüde siz sorumlu olabilirsiniz. Hesap satışı, kiralama, paylaşma, otomasyon/bot kullanımı ve teknik sınırlamaları aşma girişimi yasaktır.',
        '',
        '4. Yaş ve Veli Gözetimi',
        'Uygulamayı, bulunduğunuz ülkede dijital hizmet sözleşmesi kurmak ve uygulama içi satın alma yapmak için gereken yaş ve ehliyet şartlarına uygun olarak kullanmalısınız. Bu şartları tek başına karşılamayan kullanıcılar yalnızca veli veya yasal temsilci gözetimi ve izniyle kullanabilir. Satın alma öncesinde cihazın ebeveyn denetimleri kullanılmalıdır.',
        '',
        '5. Oyun Parası ve Uygulama İçi Satın Almalar',
        'Oyun parası yalnızca oyun içi işlemlerde kullanılan, gerçek para değeri ve nakde çevrilme hakkı bulunmayan dijital bir oyun unsurudur. Başka hesaba gerçek para karşılığında satılamaz, uygulama dışına çıkarılamaz ve geliştiriciden geri satın alınması istenemez. Paketler Apple App Store veya Google Play üzerinden tüketilebilir ürün olarak satılır. Ödeme yöntemini ve kart bilgilerini geliştirici değil ilgili mağaza işler. Teslimat, mağaza işlemi sunucuda doğrulandıktan sonra yapılır. İade, ters ibraz ve iptal talepleri ilgili mağazanın kurallarına ve emredici tüketici mevzuatına tabidir. İade edilen ürüne karşılık verilen ancak harcanmış oyun parası nedeniyle oyun bakiyesi eksiye düşebilir.',
        '',
        '6. İlanlar, Satışlar ve Öne Çıkarma',
        'Araç satışları yalnızca oyun içi para ve kurgusal araçlarla gerçekleşir. Araç takası özelliği yoktur. Oyuncular ilan fiyatını serbestçe belirleyebilir. İlan öne çıkarma oyun parasıyla satın alınamaz; doğrulanmış ödüllü reklam veya uygun paketten gelen hak kullanıldığında seçilen aktif ilan üç saat öne çıkar. Ödüllü reklam hakkı günlük sınır, reklam bulunabilirliği ve başarılı sunucu doğrulamasına bağlıdır.',
        'Piyasada oyuncu ilanlarının yanında sistem tarafından oluşturulan ilanlar da bulunabilir. Ekspertiz ve teklif gibi işlemlerin ücretleri, koşulları ve izin gereksinimleri ilgili işlem ekranında gösterilir.',
        'Simsarlıkta karakterlerle yapılan görüşmeler, arama hakları, süreler ve alım-satım sonuçları oyun kurallarına bağlıdır. Günlük etkinlikler, Battle Pass, TK Jetonu ve sandıklar dönem, seviye ve günlük hak sınırlarına tabi olabilir. Sandık ödülleri olasılığa bağlıdır; mevcut ödül havuzu ve koşullar sandık ekranında gösterilir. Ödüllü reklamla verilen haklar reklamın bulunmasına ve sunucuda doğrulanmasına bağlıdır.',
        '',
        '7. Kullanıcı İçeriği ve Davranış Kuralları',
        'Profil, galeri, ilan fotoğrafı, açıklama, destek mesajı ve diğer yüklediğiniz içeriklerden siz sorumlusunuz. Hukuka aykırı, yanıltıcı, tehditkâr, taciz edici, ayrımcı, müstehcen, kişisel veri ifşa eden, fikrî hak ihlali oluşturan veya zararlı yazılım içeren içerik gönderemezsiniz. Başkasına ait fotoğrafı ya da markayı kullanmak için gerekli hakka sahip olmalısınız. Destek alanına şifre, tek kullanımlık kod, kart numarası veya gereksiz özel nitelikli kişisel veri yazmamalısınız.',
        '',
        '8. Moderasyon ve Yaptırımlar',
        'Güvenlik, adil oyun veya mevzuata uyum amacıyla içerik kaldırılabilir; özellik erişimi sınırlandırılabilir; işlem geri alınabilir; hesap geçici olarak askıya alınabilir veya ciddi/tekrarlanan ihlalde kapatılabilir. Mümkün olduğu ölçüde gerekçe bildirilir ve uygulama içi destekten itiraz imkânı sağlanır. Bu yetki keyfî ekonomik avantaj oluşturmak için kullanılamaz.',
        '',
        '9. Hizmetin Kullanılabilirliği ve Değişiklikler',
        'Bakım, güvenlik olayı, mağaza veya altyapı kesintisi gibi nedenlerle hizmet geçici olarak durabilir. Belirli bir kesintisiz çalışma oranı garanti edilmez. Oyun dengesi, görevler, gelir/giderler ve özellikler adil oyun veya teknik gereklilik nedeniyle değiştirilebilir. Satın alınmış ve teslim edilmiş tüketilebilir ürünlere ilişkin kazanılmış tüketici hakları saklıdır.',
        '',
        '10. Fikrî Mülkiyet',
        'Uygulamanın yazılımı, tasarımı, özgün metinleri, görselleri ve markaları üzerindeki haklar geliştiriciye veya lisans verenlerine aittir. Size yalnızca kişisel, devredilemez, münhasır olmayan ve geri alınabilir kullanım hakkı verilir. Tersine mühendislik, kaynak kod çıkarma, kopyalama veya ticari yeniden kullanım, emredici hukukun izin verdiği hâller dışında yasaktır.',
        '',
        '11. Hesap Silme',
        'Profil ekranındaki “Hesabımı Sil” seçeneği silme talebini başlatır. Aktif ilanlar hemen kapanır ve hesap oyuna kapatılır. Hesap 30 gün içinde yeniden giriş yapılarak geri alınabilir; süre sonunda kalıcı silme işlemi yürütülür. Tamamlanmış oyun ekonomisi ve satın alma doğrulama kayıtları, uyuşmazlık ve sahteciliğin önlenmesi için gerekli olduğu ölçüde kimlikten ayrıştırılmış veya anonimleştirilmiş biçimde tutulabilir. Hesap silme oyun parası veya tüketilmiş ürün için kendiliğinden para iadesi oluşturmaz.',
        '',
        '12. Sorumluluğun Sınırı',
        'Emredici hukuk ve tüketici hakları saklı kalmak üzere geliştirici; kullanıcının koşullara aykırı davranışı, cihaz/mağaza/iletişim altyapısı, mücbir sebep veya makul kontrolü dışındaki üçüncü taraf hizmetlerinden kaynaklanan dolaylı kayıplardan sorumlu değildir. Bu hüküm kasıt, ağır kusur, kişisel veri güvenliği yükümlülüğü veya kanunen sınırlandırılamayan sorumlulukları ortadan kaldırmaz.',
        '',
        '13. Değişiklik, Uygulanacak Hukuk ve İletişim',
        'Esaslı değişikliklerde uygulama içinde bildirim yapılır ve gerektiğinde yeniden kabul istenir. Bir hükmün geçersiz olması diğer hükümleri etkilemez. Uygulanacak hukuk ve yetkili merciler, veri sorumlusunun yerleşimi ile kullanıcının vazgeçilemez tüketici hakları dikkate alınarak belirlenir. Destek süreci için uygulama içi Destek bölümünü veya yukarıdaki iletişim kanalını kullanabilirsiniz.',
      ].join('\n'),
    },
    en: {
      title: 'Terms of Use',
      body: [
        'Last updated: 29 October 2026', '',
        `Service provider / developer: ${OPERATOR_NAME}`, `Location: ${OPERATOR_LOCATION}`, `Support: ${SUPPORT_EMAIL}`, '',
        '1. Acceptance', 'By creating an account, you accept these Terms. The Privacy Notice separately explains personal-data processing. Do not create or use an account if you do not agree.', '',
        '2. Nature of the Game', 'Sarı Araba is a fictional vehicle trading and gallery-management simulation. Vehicles, listings, galleries and game money do not represent real property, currency, investments or ownership rights. Some in-game rewards may be chance-based and cannot be cashed out. The app does not broker real vehicle sales, gambling or investments.', '',
        '3. Account Security', 'Keep your information current and protect your password, verification codes and device. Account sale, rental, sharing, bots, automation and attempts to bypass technical limits are prohibited.', '',
        '4. Age', 'You must meet the age and legal-capacity rules applicable to digital services and in-app purchases where you live. Otherwise, use requires a parent or legal guardian’s supervision and permission.', '',
        '5. Game Money and Purchases', 'Game money has no cash value, cannot be cashed out or transferred outside the app, and is not bought back by the developer. Consumable packages are sold through Apple App Store or Google Play. The store—not the developer—processes payment credentials. Delivery follows server verification. Refunds and chargebacks follow store rules and mandatory consumer law; a refund may create a negative game balance where the credited currency was already spent.', '',
        '6. Listings and Promotion', 'All sales concern fictional vehicles and game money. Listings may come from players or the game system. Vehicle swaps are not supported. Promotion cannot be bought with game money. A verified rewarded ad or eligible package right features one active listing for three hours, subject to daily limits and server verification. Inspection, offer and other transaction conditions appear in the relevant screens. Brokerage conversations, daily activities, Battle Pass, TK Tokens and chests can be subject to level, period and daily limits. Chest rewards are chance-based; the available reward pool and conditions appear in the chest screen.', '',
        '7. Content and Conduct', 'You are responsible for uploaded profile, gallery, listing and support content. Illegal, deceptive, abusive, discriminatory, privacy-infringing, rights-infringing or malicious content is prohibited. Never send passwords, one-time codes or card data through support.', '',
        '8. Enforcement', 'Content may be removed and accounts restricted, suspended or closed to protect security, fair play and legal compliance. Where practicable, reasons and an in-app appeal route are provided.', '',
        '9. Availability', 'Maintenance, incidents and third-party outages may interrupt the service. Game balance and features may change for fair-play or technical reasons, without limiting mandatory rights concerning delivered purchases.', '',
        '10. Intellectual Property', 'The software, original design, text, images and marks belong to the developer or licensors. You receive a personal, non-transferable, non-exclusive, revocable licence. Reverse engineering and commercial reuse are prohibited except where mandatory law permits them.', '',
        '11. Account Deletion', 'The Delete Account control in Profile starts a deletion request. Active listings close immediately and the account is disabled for play. The account can be restored by signing in within 30 days; permanent deletion follows after that period. Completed economy and purchase-verification records may be retained only in separated or anonymised form where needed for disputes and fraud prevention. Deletion does not automatically refund consumed products.', '',
        '12. Liability and Changes', 'Mandatory law and consumer rights remain unaffected. Liability is not excluded where exclusion is prohibited, including intentional misconduct, gross negligence and legally mandatory data-security duties. Material changes are notified in the app and renewed acceptance is requested where required.',
      ].join('\n'),
    },
  },
  privacy_notice: {
    tr: {
      title: 'Gizlilik ve KVKK Aydınlatma Metni',
      body: [
        'Son güncelleme: 29 Ekim 2026', '',
        `Veri sorumlusu: ${OPERATOR_NAME}`, `Yerleşim yeri: ${OPERATOR_LOCATION}`, `KVKK başvuru kanalı: ${PRIVACY_EMAIL}`, '',
        'Bu metin 6698 sayılı Kişisel Verilerin Korunması Kanununun (“KVKK”) 10. maddesi kapsamında; hangi kişisel verileri, hangi amaç ve hukuki sebeple işlediğimizi, kimlere aktarabileceğimizi, toplama yöntemimizi ve haklarınızı açıklar.', '',
        '1. İşlenen Kişisel Veri Kategorileri',
        'Hesap: benzersiz kullanıcı adı, parola hash’i, kullanıcı kimliği, oturum ve hesap durumu. Kayıtta e-posta adresi istenmez.',
        'Profil: görünen ad, kullanıcı adı, şehir, dil, avatar ve isteğe bağlı galeri/profil bilgileri.',
        'Oyun ve işlem: bakiye, araçlar, ilanlar, teklifler, satış geçmişi, görevler, ödüller, seviye, itibar, favoriler ve oyun içi etkileşimler.',
        'Etkinlik ve Simsarlık: günlük etkinliklere katılım, oy ve cevaplar, görev ve Battle Pass ilerlemesi, sandık ve jeton işlemleri; Simsarlık arama hakkı, görüşme seçimleri, teklif, ekspertiz ve işlem geçmişi. Bu kayıtlar oyun ilerlemesini, hakları ve ödülleri hesaplamak için kullanılır.',
        'Bildirim tercihleri: uygulama içi ve telefon bildirimi türleri için seçtiğiniz ayarlar ile bildirim gönderim durumu.',
        'Kullanıcı içeriği: ilan fotoğrafları ve açıklamaları, raporlar, destek mesajları ve seçtiğiniz diğer içerikler.',
        'Cihaz ve güvenlik: oturum/yenileme belirteçleri, push bildirim belirteci, istek zamanı, hız sınırı kayıtları, kayıt sırasında Cloudflare Turnstile doğrulama sonucu ve hizmet sağlayıcıların güvenlik günlüklerinde bulunabilecek IP adresi, cihaz/uygulama sürümü ile hata bilgileri.',
        'Satın alma: ürün kimliği, mağaza platformu, işlem veya satın alma belirteci özeti, doğrulama ortamı, teslim edilen oyun parası, bonus hakkı, iade durumu ve işlem zamanı. Kart numarası veya banka hesabı geliştirici tarafından alınmaz.',
        'Reklam: rastgele hesap kimliği, reklam ödül isteği, AdMob işlem kimliği, doğrulama zamanı, günlük hak kullanımı ve seçilen ilan veya sandık ödülü. Google Mobile Ads SDK; cihaz tanımlayıcıları, yaklaşık konum/IP ve reklam etkileşimlerini kendi bildirimleri ve izin tercihleri kapsamında işleyebilir.', '',
        '2. İşleme Amaçları',
        'Hesap oluşturmak, oturum açtırmak ve kimliği doğrulamak; oyun durumunu cihazlar arasında saklamak; ilan, mesaj, destek, teklif ve satış işlevlerini yürütmek; satın almayı doğrulayıp dijital ürünü teslim etmek; ödüllü reklamı doğrulamak; bildirim göndermek; dolandırıcılık, kötüye kullanım ve yetkisiz erişimi önlemek; hata gidermek, kapasite ve güvenliği sağlamak; kullanıcı taleplerini, iadeleri ve uyuşmazlıkları sonuçlandırmak; hukuki yükümlülükleri yerine getirmek.', '',
        '3. Hukuki Sebepler',
        'KVKK m.5/2(c): Kullanım Koşullarının kurulması veya ifası için zorunlu olan hesap, profil, oyun ilerlemesi, ilan, destek ve teslimat işlemleri.',
        'KVKK m.5/2(ç): Vergi, tüketici, elektronik ticaret, yetkili makam talepleri ve diğer kanuni yükümlülüklerin yerine getirilmesi.',
        'KVKK m.5/2(e): Bir hakkın tesisi, kullanılması veya korunması için gerekli işlem, itiraz, iade ve uyuşmazlık kayıtları.',
        'KVKK m.5/2(f): Temel haklarınıza zarar vermemek kaydıyla hizmet güvenliği, hata giderme, kötüye kullanımın önlenmesi ve oyun ekonomisinin bütünlüğüne ilişkin meşru menfaatler.',
        'Açık rıza yalnızca mevzuatın açık rıza gerektirdiği ayrı ve isteğe bağlı işlemlerde alınır; aydınlatma metnini okumanız tek başına açık rıza sayılmaz. Reklam kişiselleştirme ve cihaz izinleri ilgili izin/tercih ekranlarından yönetilir.', '',
        '4. Toplama Yöntemi',
        'Veriler; kayıt ve profil formlarına yazdıklarınız, kayıt sırasında Cloudflare Turnstile doğrulaması, oyun içindeki işlemleriniz, yüklediğiniz dosyalar, destek mesajları, cihaz uygulama arayüzleri, Apple/Google satın alma doğrulama yanıtları, Google AdMob sunucu doğrulama callback’i ve altyapı güvenlik günlükleri üzerinden tamamen veya kısmen otomatik yollarla elde edilir.', '',
        '5. Aktarım ve Hizmet Sağlayıcılar',
        'Veriler amaçla sınırlı olarak şu alıcı gruplarına aktarılabilir: bulut veritabanı/depolama ve kimlik doğrulama sağlayıcısı Convex; web sitesi ve kayıt doğrulama arayüzünün barındırılması için Vercel; web yazı tiplerinin sunulması için Google Fonts; bot ve kötüye kullanım önleme için Cloudflare Turnstile; uygulama dağıtımı, push ve cihaz hizmetleri için Expo/Apple/Google; uygulama içi satın alma için Apple ve Google; ödüllü reklam için Google AdMob; hukuken geçerli talep hâlinde yetkili kamu kurumları, mahkemeler ve danışmanlar. Her hizmete yalnızca işlev için gereken veri gönderilir. Bu sağlayıcıların rolü, bazı işlemlerde veri işleyen, bazı bağımsız işlemlerde ayrı veri sorumlusu olabilir.', '',
        '6. Yurt Dışına Aktarım',
        'Yukarıdaki küresel altyapı, mağaza, web barındırma ve reklam sağlayıcıları nedeniyle veriler Türkiye dışında işlenebilir. Yurt dışına aktarımın hukuki dayanağı, ilgili sağlayıcı ve veri kategorisine göre KVKK m.9 kapsamında değerlendirilir. Uygulanan aktarım mekanizması ve ilgili alıcı hakkında bilgi almak için veri sorumlusuna başvurabilirsiniz.', '',
        '7. Saklama ve Silme',
        'Hesap ve oyun verileri hesap açık olduğu sürece tutulur. Silme talebinde aktif ilanlar kapanır ve hesap oyuna kapatılır. Hesap 30 gün boyunca geri alınabilir durumda bekler; bu süre içinde yeniden giriş yaparak hesabı kurtarabilirsiniz. Süre sonunda kalıcı silme işlemi yürütülür: profil, oturumlar, mesajlar, teklifler, sosyal kayıtlar, destek içerikleri ve kullanıcıya bağlı medya silinir veya erişilemez hâle getirilir. Tamamlanmış oyun ekonomisi kayıtlarında görünen ad “Silinmiş Oyuncu” olarak anonimleştirilebilir. Satın alma doğrulama, iade, güvenlik ve uyuşmazlık kayıtları yalnızca ilgili zorunlu saklama veya zamanaşımı süresi boyunca, erişimi sınırlandırılmış ve hesaptan ayrıştırılmış biçimde tutulur; amaç sona erince silinir veya anonimleştirilir. Kısa ömürlü yükleme niyetleri süreleri dolduğunda geçersizleşir. Yedeklerde kalan veriler olağan yedek döngüsünde üzerine yazılır.', '',
        '8. Hesap Silme ve İzinleri Geri Alma',
        'Profil > Hesabımı Sil yolu uygulama içinden silme talebi başlatır; 30 günlük geri alma süresi vardır. Bildirim türleri uygulama ayarlarından, telefon bildirim izni cihaz ayarlarından yönetilebilir. Reklam gizlilik tercihleri, sunuluyorsa uygulamadaki gizlilik seçenekleri veya cihaz ayarlarından değiştirilebilir. Hesap silme, mağazanın kendi ödeme/işlem kayıtlarını otomatik olarak silmez; bu kayıtlar için Apple veya Google hesabınızdaki gizlilik araçlarını kullanmalısınız.', '',
        '9. KVKK m.11 Kapsamındaki Haklarınız',
        'Verinizin işlenip işlenmediğini öğrenme; işlenmişse bilgi isteme; işleme amacını ve amaca uygun kullanılıp kullanılmadığını öğrenme; yurt içinde veya dışında aktarıldığı üçüncü kişileri bilme; eksik veya yanlış işlenmişse düzeltilmesini ve düzeltmenin aktarılan üçüncü kişilere bildirilmesini isteme; şartları oluştuğunda silme/yok etme ve bunun üçüncü kişilere bildirilmesini isteme; yalnızca otomatik sistemlerle analiz sonucu aleyhinize bir sonuca itiraz etme; kanuna aykırı işleme nedeniyle zararın giderilmesini isteme haklarına sahipsiniz.', '',
        '10. Başvuru Usulü',
        'Talebinizi uygulama içi Destek bölümünden kimliğiniz doğrulanmış oturumla veya yukarıdaki resmî başvuru kanalından iletebilirsiniz. Başvuruda ad-soyadı, başvuru yönteminize göre gerekli kimlik/iletişim bilgileri, talebin konusu ve açıklaması bulunmalıdır. Güvenlik için ek kimlik doğrulaması istenebilir; gereksiz kimlik belgesi veya hassas veri göndermeyin. Başvurular niteliğine göre en kısa sürede ve en geç 30 gün içinde ücretsiz sonuçlandırılır; ayrıca maliyet doğarsa yalnızca Kurul tarifesindeki ücret talep edilebilir. Cevabı yetersiz bulmanız veya süresinde cevap alamamanız hâlinde kanuni sürelerde Kişisel Verileri Koruma Kuruluna şikâyet hakkınız vardır.', '',
        '11. Güvenlik ve Güncellemeler',
        'Yetkilendirme kontrolleri, işlem doğrulama, sınırlı süreli yükleme bağlantıları, dosya türü/boyutu kontrolü, hız sınırlama ve erişim kayıtları gibi tedbirler uygulanır. Hiçbir sistem mutlak güvenlik garanti edemez. Hak ve özgürlüklerinizi etkileyen bir ihlalde mevzuatın gerektirdiği bildirimler yapılır. Veri işleme faaliyeti esaslı değişirse bu metin güncellenir ve uygulama içinde duyurulur.',
      ].join('\n'),
    },
    en: {
      title: 'Privacy Notice',
      body: [
        'Last updated: 29 October 2026', '', `Data controller: ${OPERATOR_NAME}`, `Location: ${OPERATOR_LOCATION}`, `Privacy request channel: ${PRIVACY_EMAIL}`, '',
        'This notice explains the data collected, purposes, legal bases, recipients, collection methods, retention and your rights under applicable data-protection law, including Turkish Law No. 6698.', '',
        '1. Data Categories', 'Account and profile data, including a unique username, password hash and authentication status (registration does not request an email address); game progress, economy, listings, offers and sales history; activity participation, votes and answers, missions, Battle Pass progress and claims, chests and tokens, Brokerage searches, dialogue choices, offers and inspections; notification preferences and delivery status; uploaded listing media and support content; session, push token, Cloudflare Turnstile verification result, security and technical log data; store product, transaction verification and refund data (not card details); and rewarded-ad request, random account identifier, provider transaction and verification data.', '',
        '2. Purposes and Legal Bases', 'Data is used to perform the Terms, operate and secure the game, verify purchases and ad rewards, deliver notifications, respond to support, prevent abuse, resolve disputes and meet legal obligations. The bases are contract performance, legal obligation, establishment or protection of rights and legitimate interests that do not override your fundamental rights. Consent is requested separately only where legally required; acknowledging this notice is not consent.', '',
        '3. Collection', 'Data is collected through forms, Cloudflare Turnstile during registration, in-game actions, uploads, support messages, device APIs, Apple/Google purchase responses, Google AdMob server callbacks and infrastructure security logs by automated or partly automated means.', '',
        '4. Recipients and International Transfers', 'Necessary data may be shared with Convex, Vercel for website and registration-verification hosting, Google Fonts for website fonts, Cloudflare Turnstile, Expo, Apple, Google/Google AdMob, professional advisers and competent authorities. Global services may process data outside Türkiye. The legal basis for each international transfer is assessed under Article 9 of Law No. 6698 according to the provider and data category. You can request information about the applicable transfer mechanism from the data controller.', '',
        '5. Retention and Deletion', 'Account data is kept while the account remains open. A deletion request immediately closes active listings and disables play. The account can be restored within 30 days by signing in; permanent deletion follows after that period and removes or makes inaccessible profile, sessions, messages, offers, support content and linked media. Completed economy records may be anonymised. Purchase-verification, refund, security and dispute records are separated and kept only for mandatory retention or limitation periods, then deleted or anonymised. Provider backups expire through normal backup rotation.', '',
        '6. Rights and Requests', 'You may ask whether data is processed, request access and information, correction, recipient details, deletion where conditions apply, notification to recipients, object to solely automated adverse outcomes and seek compensation for unlawful processing. Submit a verified in-app support request or use the official privacy channel above. Requests are handled as soon as possible and no later than 30 days where Turkish law applies.', '',
        '7. Controls and Security', 'Delete the account under Profile, disable push through device settings and manage available advertising privacy choices through the consent/privacy controls. Authorisation, server verification, expiring upload links, media validation and rate limits are used to protect data. Material changes to this notice are announced in the app.',
      ].join('\n'),
    },
  },
  support_policy: {
    tr: {
      title: 'Destek ve Şikâyet Politikası',
      body: [
        'Son güncelleme: 12 Eylül 2026', '', `Destek e-postası: ${SUPPORT_EMAIL}`, `KVKK başvuru kanalı: ${PRIVACY_EMAIL}`, '',
        '1. Destek Kanalları', 'Giriş yaptıysanız Mesajlar > Destek bölümünden güvenli bir destek talebi açabilirsiniz. Hesaba erişemiyorsanız yukarıdaki destek e-postasını kullanabilirsiniz. Kişisel veri talepleri için KVKK başvuru kanalını veya kimliği doğrulanmış uygulama içi desteği kullanın.', '',
        '2. Yardım Edebileceğimiz Konular', 'Hesaba erişim ve doğrulama; oyun içi işlem hatası; kayıp veya yanlış teslim edilen oyun parası; Apple/Google satın alma doğrulaması; reklam ödülünün gelmemesi; ilan veya teklif sorunu; uygunsuz içerik veya oyuncu şikâyeti; hesap silme ve gizlilik talepleri.', '',
        '3. Talepte Bulunması Gerekenler', 'Kullanıcı adınızı, sorunun tarih/saatini, ilgili ilan/araç/işlem kimliğini, kullandığınız platformu ve sorunu tekrar etme adımlarını yazın. Satın alma için mağazanın işlem kimliğini ekleyebilirsiniz. Şifrenizi, tek kullanımlık doğrulama kodunu, tam kart numarasını, CVV’yi, banka şifresini veya gereksiz kimlik belgesini kesinlikle göndermeyin. Ekran görüntüsünde bu bilgileri kapatın.', '',
        '4. Yanıt Süreci', 'Normal destek talepleri sıraya alınır ve hedef olarak üç iş günü içinde ilk yanıt verilir; karmaşık, mağaza veya altyapı sağlayıcısına bağlı incelemeler daha uzun sürebilir. Bu süre hizmet seviyesi garantisi değildir. KVKK kapsamındaki başvurular en kısa sürede ve en geç 30 gün içinde sonuçlandırılır. Talebin durumu uygulama içindeki destek konuşmasından izlenebilir.', '',
        '5. Satın Alma ve İade', 'Ödeme Apple veya Google tarafından işlendiği için mağaza faturalandırması ve para iadesi çoğu durumda ilgili mağazadan talep edilir. Destek ekibi sunucu teslimat kaydını, ürün kimliğini ve doğrulama sonucunu inceleyebilir; kart veya banka hesabına doğrudan erişemez. Aynı mağaza işlemi için birden fazla oyun parası teslim edilmez.', '',
        '6. Reklam Ödülü', 'Öne çıkarma yalnızca reklam tamamlandıktan ve Google’ın imzalı sunucu bildirimi doğrulandıktan sonra verilir. Reklam kapanırsa, bağlantı kesilirse veya doğrulama ulaşmazsa hak kullanılmaz. İnceleme için yaklaşık saat, platform ve seçilen ilan kimliğini paylaşın; reklam kimliği veya cihaz ayarlarını değiştirmeye yönelik hile araçları kullanmayın.', '',
        '7. Güvenlik ve Kötüye Kullanım Bildirimi', 'Yetkisiz hesap erişimi, güvenlik açığı veya kişisel veri ihlali şüphesini gecikmeden destek kanalına bildirin. Açığı doğrulamak için başka kullanıcıların verisine erişmeyin, hizmeti bozmayın ve veriyi yayımlamayın. Taciz, tehdit veya yasa dışı içerik acil fiziksel tehlike oluşturuyorsa uygulama desteği acil yardım hattı değildir; bulunduğunuz yerdeki yetkili acil hizmetlere başvurun.', '',
        '8. Moderasyon İtirazı', 'İçerik kaldırma, hesap kısıtlama veya işlem kararı için olay kimliği ve gerekçenizle itiraz edebilirsiniz. İtiraz, ilk kararı vermeyen bir görevli tarafından imkânlar ölçüsünde yeniden incelenir. Tekrarlanan, tehdit içeren, spam veya açıkça kötüye kullanılan talepler sınırlandırılabilir; yasal başvuru hakları bundan etkilenmez.', '',
        '9. Destek Verilerinin Gizliliği', 'Destek mesajları yalnızca talebi çözmek, güvenliği sağlamak ve hukuki yükümlülükleri yerine getirmek amacıyla yetkili görevlilerce görüntülenir. Hesap silindiğinde destek içerikleri silinir; hukuki uyuşmazlık için zorunlu bir kayıt varsa erişimi sınırlandırılarak gerekli süre boyunca tutulur. Ayrıntılar Gizlilik ve KVKK Aydınlatma Metnindedir.',
      ].join('\n'),
    },
    en: {
      title: 'Support and Complaints Policy',
      body: [
        'Last updated: 12 September 2026', '', `Support email: ${SUPPORT_EMAIL}`, `Privacy request channel: ${PRIVACY_EMAIL}`, '',
        'Use Messages > Support while signed in, or email support if you cannot access the account. Support covers access, game transactions, purchase delivery, rewarded ads, listings, offers, reports, deletion and privacy requests.', '',
        'Include your username, date/time, relevant listing or transaction identifier, platform and reproduction steps. Never send passwords, one-time codes, full card numbers, CVV, banking passwords or unnecessary identity documents.', '',
        'The target for an initial normal-support response is three business days, but complex provider investigations may take longer. Data-protection requests are handled as soon as possible and within 30 days where Turkish law applies.', '',
        'Apple or Google processes billing and most monetary refunds. Support can inspect product delivery and verification records but cannot access card or bank details. Ad promotion is granted only after Google’s signed server callback is verified.', '',
        'Report suspected unauthorised access, vulnerabilities or data incidents promptly. Do not access other users’ data, disrupt the service or publish private data while investigating. Support is not an emergency service.', '',
        'You may appeal moderation with the event identifier and reasons. Support content is restricted to authorised staff and deleted with the account unless limited retention is legally necessary.',
      ].join('\n'),
    },
  },
};

export function getLegalDocument(type: LegalContentType, locale: LegalLocale): LocalizedDocument {
  return legalDocuments[type][locale];
}
