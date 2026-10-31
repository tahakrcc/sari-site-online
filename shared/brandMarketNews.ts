export type BrandMarketEvent = {
  direction: 'up' | 'down';
  title: string;
  summary: string;
  impactBps: number;
};

const EVENTS = [
  { direction: 'up' as const, title: 'Yeni modele güçlü ilgi', summary: 'Yeni model duyurusu oyuncu pazarında markaya olan talebi artırdı.', impactBps: 320 },
  { direction: 'up' as const, title: 'Satış kampanyası başladı', summary: 'Markanın yeni satış kampanyası piyasa beklentisini güçlendirdi.', impactBps: 180 },
  { direction: 'up' as const, title: 'Güvenilirlik ödülü', summary: 'Markanın güvenilirlik değerlendirmesinde öne çıkması talep beklentisini yükseltti.', impactBps: 240 },
  { direction: 'down' as const, title: 'Geri çağırma duyurusu', summary: 'Bazı araçlar için açıklanan geri çağırma programı marka endeksini baskıladı.', impactBps: 400 },
  { direction: 'down' as const, title: 'Parça tedarikinde gecikme', summary: 'Yedek parça tedarikindeki gecikme piyasa beklentisini zayıflattı.', impactBps: 260 },
  { direction: 'down' as const, title: 'Servis maliyetleri yükseldi', summary: 'Artan servis maliyetleri markaya yönelik talep beklentisini düşürdü.', impactBps: 200 },
];

function stableHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * İşlem olmayan saatlerde bile oyun piyasasının tamamen donuk görünmesini
 * engelleyen küçük, kararlı piyasa nabzı. Aynı marka ve saat her cihazda aynı
 * sonucu üretir; gerçekleşen araç satışları ile haber etkilerinden daima daha
 * zayıftır.
 */
export function brandMarketPulseForHour(brand: string, hourBucket: number) {
  const marketHash = stableHash(`market:${hourBucket}`);
  const brandHash = stableHash(`${brand}:pulse:${hourBucket}`);
  const marketMood = (marketHash % 2_001) / 1_000 - 1;
  const brandMood = (brandHash % 2_001) / 1_000 - 1;
  return Math.max(-1, Math.min(1, marketMood * 0.25 + brandMood * 0.75));
}

/**
 * Saat ve marka için kararlı bir oyun olayı üretir. Yaklaşık her 125 marka-saatte
 * bir haber çıkar; aynı saat yeniden çalıştırılırsa sonuç değişmez.
 */
export function brandMarketEventForHour(brand: string, hourBucket: number): BrandMarketEvent | null {
  const hash = stableHash(`${brand}:${hourBucket}`);
  if (hash % 1_000 >= 8) return null;
  const event = EVENTS[Math.floor(hash / 1_000) % EVENTS.length];
  return { ...event, summary: `${brand}: ${event.summary}` };
}
