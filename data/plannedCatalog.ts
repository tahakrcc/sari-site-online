// 3D dosyası ve oyun içi baz değeri gelmeden etkin kataloğa alınmayan modeller.
// Marka ve model ayrı tutulur; cilt, yayın anındaki sabit baz değerden belirlenir.
export type PlannedCatalogEntry = {
  brand: string;
  model: string;
  kind: 'Otomobil' | 'Motosiklet' | 'Yelkenli' | 'Katamaran' | 'Golf Arabası' | 'Özel Araç';
  albumEligible: boolean;
};

export const plannedCatalog: readonly PlannedCatalogEntry[] = [
  { brand: 'BMV', model: '116i', kind: 'Otomobil', albumEligible: true },
  { brand: 'BMV', model: 'X5', kind: 'Otomobil', albumEligible: true },
  { brand: 'Jaguor', model: 'F-Type', kind: 'Otomobil', albumEligible: true },
  { brand: 'Jaguor', model: 'X-Type', kind: 'Otomobil', albumEligible: true },
  { brand: 'Pejo', model: 'RCZ', kind: 'Otomobil', albumEligible: true },
  { brand: 'Pejo', model: '408', kind: 'Otomobil', albumEligible: true },
  { brand: 'Cupro', model: 'Formentor', kind: 'Otomobil', albumEligible: true },
  { brand: 'Alfa Romen', model: 'Giulietta', kind: 'Otomobil', albumEligible: true },
  { brand: 'Forde', model: 'Kuga', kind: 'Otomobil', albumEligible: true },
  { brand: 'Lamborni', model: 'Urus', kind: 'Otomobil', albumEligible: true },
  { brand: 'Suzuko', model: 'Vitara', kind: 'Otomobil', albumEligible: true },
  { brand: 'Volvi', model: 'EX30', kind: 'Otomobil', albumEligible: true },
  { brand: 'Volksberg', model: 'Polo', kind: 'Otomobil', albumEligible: true },
  { brand: 'Tesva', model: 'Modul S', kind: 'Otomobil', albumEligible: true },
  { brand: 'Tesva', model: 'Cybertruck', kind: 'Otomobil', albumEligible: true },
  { brand: 'Toyoda', model: 'Supra', kind: 'Otomobil', albumEligible: true },
  { brand: 'Porşe', model: 'Taykan', kind: 'Otomobil', albumEligible: true },
  { brand: 'Porşe', model: '911', kind: 'Otomobil', albumEligible: true },
  { brand: 'Fiot', model: 'Uno', kind: 'Otomobil', albumEligible: true },
  { brand: 'BVD', model: 'ATTO 3', kind: 'Otomobil', albumEligible: true },
  { brand: 'Benley', model: 'Continental GT', kind: 'Otomobil', albumEligible: true },
  { brand: 'Cherio', model: 'Tiggo 7 Pro', kind: 'Otomobil', albumEligible: true },
  { brand: 'Vespo', model: 'Primavera 150', kind: 'Motosiklet', albumEligible: true },
  { brand: 'Honva', model: 'PCX 125', kind: 'Motosiklet', albumEligible: true },
  { brand: 'Yamaho', model: 'R125', kind: 'Motosiklet', albumEligible: true },
  { brand: 'Kawasoo', model: 'Ninjo ZX-10R', kind: 'Motosiklet', albumEligible: true },
  { brand: 'Dukati', model: 'Panigale V4', kind: 'Motosiklet', albumEligible: true },
  { brand: 'Benetto', model: 'Oceanis 46.1', kind: 'Yelkenli', albumEligible: true },
  { brand: 'Lagun', model: '42', kind: 'Katamaran', albumEligible: true },
  { brand: 'Klab Kar', model: 'Onward 4', kind: 'Golf Arabası', albumEligible: true },
  { brand: 'Batman', model: 'Batmobile', kind: 'Özel Araç', albumEligible: false },
  { brand: 'Cars', model: 'Şimşek McQueen', kind: 'Özel Araç', albumEligible: false },
];
