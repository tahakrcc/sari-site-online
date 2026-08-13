// Türkiye il ve ilçe verisi (ilan konumu için). Büyük şehirlerde ilçe listesi
// dolu; diğer illerde ilçe boşsa seçici yalnızca ili kullanır.
export const provinces: string[] = [
  'Adana', 'Adıyaman', 'Afyonkarahisar', 'Ağrı', 'Aksaray', 'Amasya', 'Ankara', 'Antalya', 'Ardahan', 'Artvin',
  'Aydın', 'Balıkesir', 'Bartın', 'Batman', 'Bayburt', 'Bilecik', 'Bingöl', 'Bitlis', 'Bolu', 'Burdur',
  'Bursa', 'Çanakkale', 'Çankırı', 'Çorum', 'Denizli', 'Diyarbakır', 'Düzce', 'Edirne', 'Elazığ', 'Erzincan',
  'Erzurum', 'Eskişehir', 'Gaziantep', 'Giresun', 'Gümüşhane', 'Hakkâri', 'Hatay', 'Iğdır', 'Isparta', 'İstanbul',
  'İzmir', 'Kahramanmaraş', 'Karabük', 'Karaman', 'Kars', 'Kastamonu', 'Kayseri', 'Kırıkkale', 'Kırklareli', 'Kırşehir',
  'Kilis', 'Kocaeli', 'Konya', 'Kütahya', 'Malatya', 'Manisa', 'Mardin', 'Mersin', 'Muğla', 'Muş',
  'Nevşehir', 'Niğde', 'Ordu', 'Osmaniye', 'Rize', 'Sakarya', 'Samsun', 'Siirt', 'Sinop', 'Sivas',
  'Şanlıurfa', 'Şırnak', 'Tekirdağ', 'Tokat', 'Trabzon', 'Tunceli', 'Uşak', 'Van', 'Yalova', 'Yozgat', 'Zonguldak',
];

export const districtsByProvince: Record<string, string[]> = {
  İstanbul: ['Adalar', 'Ataşehir', 'Avcılar', 'Bağcılar', 'Bahçelievler', 'Bakırköy', 'Başakşehir', 'Beşiktaş', 'Beykoz', 'Beyoğlu', 'Beylikdüzü', 'Büyükçekmece', 'Çekmeköy', 'Esenyurt', 'Eyüpsultan', 'Fatih', 'Gaziosmanpaşa', 'Kadıköy', 'Kağıthane', 'Kartal', 'Küçükçekmece', 'Maltepe', 'Pendik', 'Sancaktepe', 'Sarıyer', 'Şişli', 'Tuzla', 'Ümraniye', 'Üsküdar', 'Zeytinburnu'],
  Ankara: ['Altındağ', 'Ayaş', 'Bala', 'Çankaya', 'Çubuk', 'Etimesgut', 'Gölbaşı', 'Keçiören', 'Mamak', 'Polatlı', 'Pursaklar', 'Sincan', 'Yenimahalle'],
  İzmir: ['Balçova', 'Bayraklı', 'Bornova', 'Buca', 'Çeşme', 'Çiğli', 'Gaziemir', 'Karabağlar', 'Karşıyaka', 'Konak', 'Menemen', 'Narlıdere', 'Torbalı', 'Urla'],
  Bursa: ['Gemlik', 'Gürsu', 'İnegöl', 'Karacabey', 'Mudanya', 'Mustafakemalpaşa', 'Nilüfer', 'Orhangazi', 'Osmangazi', 'Yıldırım'],
  Antalya: ['Akseki', 'Alanya', 'Aksu', 'Demre', 'Döşemealtı', 'Kaş', 'Kemer', 'Kepez', 'Konyaaltı', 'Manavgat', 'Muratpaşa', 'Serik'],
  Adana: ['Ceyhan', 'Çukurova', 'Kozan', 'Sarıçam', 'Seyhan', 'Yüreğir'],
  Konya: ['Beyşehir', 'Ereğli', 'Karatay', 'Meram', 'Selçuklu'],
  Muğla: ['Bodrum', 'Dalaman', 'Datça', 'Fethiye', 'Marmaris', 'Menteşe', 'Milas', 'Ortaca'],
  Kocaeli: ['Başiskele', 'Çayırova', 'Darıca', 'Gebze', 'Gölcük', 'İzmit', 'Kartepe', 'Körfez'],
  Gaziantep: ['Nizip', 'Şahinbey', 'Şehitkamil'],
  Mersin: ['Akdeniz', 'Erdemli', 'Mezitli', 'Silifke', 'Tarsus', 'Yenişehir'],
  Kayseri: ['Kocasinan', 'Melikgazi', 'Talas'],
  Eskişehir: ['Odunpazarı', 'Tepebaşı'],
  Samsun: ['Atakum', 'Canik', 'İlkadım', 'Tekkeköy'],
  Denizli: ['Merkezefendi', 'Pamukkale'],
  Sakarya: ['Adapazarı', 'Erenler', 'Serdivan'],
  Balıkesir: ['Altıeylül', 'Ayvalık', 'Bandırma', 'Edremit', 'Karesi'],
  Trabzon: ['Akçaabat', 'Ortahisar', 'Yomra'],
  Bolu: ['Merkez', 'Gerede', 'Mudurnu'],
  Aydın: ['Efeler', 'Kuşadası', 'Nazilli', 'Söke'],
  Tekirdağ: ['Çerkezköy', 'Çorlu', 'Süleymanpaşa'],
};

export function districtsFor(province: string): string[] {
  return districtsByProvince[province] ?? [];
}

export function formatLocation(province: string, district?: string): string {
  return province && district ? `${province}, ${district}` : province;
}
