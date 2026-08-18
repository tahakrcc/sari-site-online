// Yasal belge sürümü + uygulama içi görüntülenen metinler.
//
// ⚠️  BU METİNLER PLACEHOLDER'DIR. Yayından önce gerçek işletme/şirket bilgileri
//     ve HUKUKİ İNCELEME ile değiştirilmelidir. Aşağıdaki örnek işaretçiler
//     (ÖRNEK OYUN TEKNOLOJİLERİ, support@example.com, sample-... sürümü) bilerek
//     bırakılmıştır: scripts/check-release-readiness.mjs bunları görünce production
//     build'i durdurur — böylece eksik/örnek yasal metinle mağazaya çıkılamaz.
//     Gerçek metinleri yazıp bu işaretçileri kaldırdığında ve sürümü güncellediğinde
//     kontrol otomatik geçer.
//
// Bu dosya hem istemci (app/legal.tsx) hem sunucu (convex/players.ts legalAcceptances)
// tarafından kullanılır; saf veridir, React Native bağımlılığı içermez.

export const LEGAL_DOCUMENT_VERSION = 'sample-2026-08-v1';

export type LegalDocumentType = 'terms' | 'privacy_notice';
type LegalLocale = 'tr' | 'en';
type LocalizedDocument = { title: string; body: string };

// Uygulamadaki kısa yol anahtarı (app/legal?type=...) → belge tipi eşlemesi.
export const legalRouteToType: Record<string, LegalDocumentType> = {
  terms: 'terms',
  privacy: 'privacy_notice',
};

export const legalDocuments: Record<LegalDocumentType, Record<LegalLocale, LocalizedDocument>> = {
  terms: {
    tr: {
      title: 'Kullanım Koşulları',
      body: [
        '[PLACEHOLDER — GERÇEK METİNLE DEĞİŞTİRİN]',
        '',
        'İşletme / Geliştirici: ÖRNEK OYUN TEKNOLOJİLERİ',
        'İletişim: support@example.com',
        '',
        '1. Hizmetin Kapsamı',
        'Sarı Site Online, tamamen kurgusal bir araç al-sat simülasyon oyunudur. Oyun içindeki',
        'para, araçlar, ilanlar ve galeriler gerçek değildir; gerçek bir alım-satım, ödeme veya',
        'yatırım aracı teşkil etmez.',
        '',
        '2. Hesap ve Sorumluluklar',
        'Bu bölümü işletme bilgileriniz ve hukuki inceleme ile doldurun.',
        '',
        '3. İçerik ve Davranış Kuralları',
        'Bu bölümü doldurun.',
        '',
        '4. Sorumluluğun Sınırlandırılması',
        'Bu bölümü doldurun.',
        '',
        '5. Değişiklikler',
        'Bu koşullar güncellenebilir; güncel sürüm uygulama içinde yayımlanır.',
      ].join('\n'),
    },
    en: {
      title: 'Terms of Use',
      body: [
        '[PLACEHOLDER — REPLACE WITH REAL TEXT]',
        '',
        'Operator / Developer: ÖRNEK OYUN TEKNOLOJİLERİ',
        'Contact: support@example.com',
        '',
        '1. Scope of Service',
        'Sarı Site Online is a purely fictional vehicle trading simulation game. In-game money,',
        'vehicles, listings and galleries are not real and do not constitute any actual purchase,',
        'payment or investment instrument.',
        '',
        '2. Accounts and Responsibilities',
        'Fill this section in with your operator details and legal review.',
        '',
        '3. Content and Conduct',
        'Fill this section in.',
        '',
        '4. Limitation of Liability',
        'Fill this section in.',
        '',
        '5. Changes',
        'These terms may be updated; the current version is published within the app.',
      ].join('\n'),
    },
  },
  privacy_notice: {
    tr: {
      title: 'Gizlilik / KVKK Aydınlatma Metni',
      body: [
        '[PLACEHOLDER — GERÇEK METİNLE DEĞİŞTİRİN]',
        '',
        'Veri Sorumlusu: ÖRNEK OYUN TEKNOLOJİLERİ',
        'İletişim / KVKK Başvuru: kvkk@example.com',
        'Gizlilik İletişimi: privacy@example.com',
        '',
        '1. İşlenen Veriler',
        'Hesap oluştururken e-posta adresi ve seçtiğiniz profil bilgileri (görünen ad, kullanıcı',
        'adı, şehir) işlenir. Oyun ilerlemeniz (bakiye, araçlar, işlemler) sunucuda saklanır.',
        '',
        '2. İşleme Amaçları ve Hukuki Sebep',
        'Bu bölümü işletme bilgileriniz ve hukuki inceleme ile doldurun.',
        '',
        '3. Verilerin Aktarımı',
        'Kimlik doğrulama ve veri barındırma için kullanılan hizmet sağlayıcıları burada belirtin.',
        '',
        '4. Saklama Süresi ve Hesap Silme',
        'Hesabınızı sildiğinizde aktif ilan ve etkileşim kayıtları temizlenir; ekonomik bütünlük',
        'için tutulan geçmiş kayıtlardaki kullanıcı adları anonimleştirilir.',
        '',
        '5. Haklarınız (KVKK m.11)',
        'Bu bölümü doldurun.',
      ].join('\n'),
    },
    en: {
      title: 'Privacy Notice',
      body: [
        '[PLACEHOLDER — REPLACE WITH REAL TEXT]',
        '',
        'Data Controller: ÖRNEK OYUN TEKNOLOJİLERİ',
        'Contact / Requests: kvkk@example.com',
        'Privacy Contact: privacy@example.com',
        '',
        '1. Data We Process',
        'When you create an account we process your email address and the profile details you choose',
        '(display name, username, city). Your game progress (balance, vehicles, transactions) is stored',
        'on the server.',
        '',
        '2. Purposes and Legal Basis',
        'Fill this section in with your operator details and legal review.',
        '',
        '3. Data Transfers',
        'List the service providers used for authentication and hosting here.',
        '',
        '4. Retention and Account Deletion',
        'When you delete your account, active listings and interaction records are cleared; usernames',
        'in historical records kept for economic integrity are anonymized.',
        '',
        '5. Your Rights',
        'Fill this section in.',
      ].join('\n'),
    },
  },
};

export function getLegalDocument(type: LegalDocumentType, locale: LegalLocale): LocalizedDocument {
  return legalDocuments[type][locale];
}
