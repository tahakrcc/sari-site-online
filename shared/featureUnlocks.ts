import { DAILY_DUEL_MIN_LEVEL } from './dailyDuels';

export const BRAND_MARKET_MIN_LEVEL = 3;
export const GARAGE_CONTEST_VOTE_MIN_LEVEL = 20;
export const GARAGE_CONTEST_JOIN_MIN_LEVEL = 25;
export const GALLERY_CREATION_MIN_LEVEL = 30;
export const GALLERY_CREATION_MIN_SALES = 50;
export { DAILY_DUEL_MIN_LEVEL } from './dailyDuels';

export const FEATURE_UNLOCK_IDS = ['brand-market', 'daily-duel', 'garage-contest-vote', 'gallery'] as const;
export type FeatureUnlockId = (typeof FEATURE_UNLOCK_IDS)[number];

export type FeatureUnlock = {
  id: FeatureUnlockId;
  level: number;
  title: string;
  description: string;
  icon: 'chartUp' | 'duel' | 'building' | 'trophy';
  destination: 'floating-market' | 'floating-duel' | 'garage-contest' | 'profile-gallery';
};

export const FEATURE_UNLOCKS: readonly FeatureUnlock[] = [
  {
    id: 'daily-duel',
    level: DAILY_DUEL_MIN_LEVEL,
    title: 'GÜNLÜK DÜELLO AÇILDI',
    description: 'Aracın otomatik eşleşsin; ilk 5 oyun ödül kazandırsın. Sağ alttaki Keşfet bölümünden aç.',
    icon: 'duel',
    destination: 'floating-duel',
  },
  {
    id: 'brand-market',
    level: BRAND_MARKET_MIN_LEVEL,
    title: 'BORSA AÇILDI',
    description: 'Artık marka piyasasında işlem yapabilirsin. Sağ alttaki Keşfet bölümünden aç.',
    icon: 'chartUp',
    destination: 'floating-market',
  },
  {
    id: 'garage-contest-vote',
    level: GARAGE_CONTEST_VOTE_MIN_LEVEL,
    title: 'GARAJ YARIŞMASINDA OY VERME AÇILDI',
    description: 'Artık haftada bir galeriye oy verebilirsin. Kendi galerinle yarışmaya katılmak için Seviye 25 gerekir.',
    icon: 'trophy',
    destination: 'garage-contest',
  },
  {
    id: 'gallery',
    level: GALLERY_CREATION_MIN_LEVEL,
    title: 'GALERİ SEVİYE ŞARTI TAMAM',
    description: '50 tamamlanmış satış ve 5.000.000 ₺ ile kendi galerini kurabilirsin.',
    icon: 'building',
    destination: 'profile-gallery',
  },
] as const;

export function eligibleFeatureUnlocks(level: number) {
  return FEATURE_UNLOCKS.filter((unlock) => level >= unlock.level);
}

export function isFeatureUnlockId(value: string): value is FeatureUnlockId {
  return FEATURE_UNLOCK_IDS.includes(value as FeatureUnlockId);
}
