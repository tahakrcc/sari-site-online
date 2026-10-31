import type { ImageSourcePropType } from 'react-native';

export type BadgeRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'special';

export const BADGE_RARITIES: Record<BadgeRarity, { label: string; color: string; background: string }> = {
  common: { label: 'Yaygın', color: '#865524', background: '#FFF1DB' },
  uncommon: { label: 'Sıra dışı', color: '#566E87', background: '#ECF3FA' },
  rare: { label: 'Nadir', color: '#1C5A9A', background: '#EAF3FF' },
  epic: { label: 'Destansı', color: '#7540A8', background: '#F5ECFF' },
  legendary: { label: 'Efsanevi', color: '#A36A00', background: '#FFF2CA' },
  special: { label: 'Özel', color: '#A92B33', background: '#FFF0F1' },
};

export const BADGE_ART: Record<string, { image: ImageSourcePropType; rarity: BadgeRarity }> = {
  'bp-season-one': { image: require('../assets/images/badges-v1/bp-season-one.png'), rarity: 'epic' },
  'first-sale': { image: require('../assets/images/badges-v1/first-sale.png'), rarity: 'common' },
  'ten-sales': { image: require('../assets/images/badges-v1/ten-sales.png'), rarity: 'common' },
  'gallery-founder': { image: require('../assets/images/badges-v1/gallery-founder.png'), rarity: 'common' },
  'trusted-seller': { image: require('../assets/images/badges-v1/trusted-seller.png'), rarity: 'common' },
  'well-known': { image: require('../assets/images/badges-v1/well-known.png'), rarity: 'uncommon' },
  'weekly-leader-bronze': { image: require('../assets/images/badges-v1/weekly-leader-bronze.png'), rarity: 'uncommon' },
  'level-25': { image: require('../assets/images/badges-v1/level-25.png'), rarity: 'uncommon' },
  'market-veteran': { image: require('../assets/images/badges-v1/market-veteran.png'), rarity: 'rare' },
  'profit-master': { image: require('../assets/images/badges-v1/profit-master.png'), rarity: 'rare' },
  'weekly-leader-silver': { image: require('../assets/images/badges-v1/weekly-leader-silver.png'), rarity: 'rare' },
  'high-roller': { image: require('../assets/images/badges-v1/high-roller.png'), rarity: 'rare' },
  'weekly-leader-gold': { image: require('../assets/images/badges-v1/weekly-leader-gold.png'), rarity: 'epic' },
  'weekly-champion': { image: require('../assets/images/badges-v1/weekly-champion.png'), rarity: 'epic' },
  'level-50': { image: require('../assets/images/badges-v1/level-50.png'), rarity: 'epic' },
  'album-road-v1-25': { image: require('../assets/images/badges-v1/album-road-v1-25.png'), rarity: 'uncommon' },
  'album-road-v1-50': { image: require('../assets/images/badges-v1/album-road-v1-50.png'), rarity: 'rare' },
  'album-road-v1-75': { image: require('../assets/images/badges-v1/album-road-v1-75.png'), rarity: 'epic' },
  'album-road-v1': { image: require('../assets/images/badges-v1/album-road-v1.png'), rarity: 'epic' },
  'album-road-v2-25': { image: require('../assets/images/badges-v1/album-road-v2-25.png'), rarity: 'uncommon' },
  'album-road-v2-50': { image: require('../assets/images/badges-v1/album-road-v2-50.png'), rarity: 'rare' },
  'album-road-v2-75': { image: require('../assets/images/badges-v1/album-road-v2-75.png'), rarity: 'epic' },
  'album-road-v2': { image: require('../assets/images/badges-v1/album-road-v2.png'), rarity: 'epic' },
  'album-road-v3-25': { image: require('../assets/images/badges-v1/album-road-v3-25.png'), rarity: 'uncommon' },
  'album-road-v3-50': { image: require('../assets/images/badges-v1/album-road-v3-50.png'), rarity: 'rare' },
  'album-road-v3-75': { image: require('../assets/images/badges-v1/album-road-v3-75.png'), rarity: 'epic' },
  'album-road-v3': { image: require('../assets/images/badges-v1/album-road-v3.png'), rarity: 'legendary' },
  'level-100': { image: require('../assets/images/badges-v1/level-100.png'), rarity: 'legendary' },
  'system-admin': { image: require('../assets/images/badges-v1/system-admin.png'), rarity: 'special' },
};

export const LEAGUE_ART: Record<'bronze' | 'silver' | 'gold' | 'platinum' | 'legend', ImageSourcePropType> = {
  bronze: require('../assets/images/badges-v1/league-bronze.png'),
  silver: require('../assets/images/badges-v1/league-silver.png'),
  gold: require('../assets/images/badges-v1/league-gold.png'),
  platinum: require('../assets/images/badges-v1/league-platinum.png'),
  legend: require('../assets/images/badges-v1/league-legend.png'),
};
