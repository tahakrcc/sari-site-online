import { PublicPlayerProfile } from '@/types/player';

export const publicPlayers: PublicPlayerProfile[] = [
  { id: 'player-keskin-011', displayName: 'Keskin Garage', username: 'keskingarage', avatarInitials: 'KG', city: 'İstanbul', level: 21, levelTitle: 'Galerici', rating: 4.9, reviewCount: 86, saleCount: 74, successfulSaleCount: 72, followerCount: 1_284, profileFrame: 'gold', showcaseVehicleIds: ['SSO-A82F-7821'] },
  { id: 'player-mert-004', displayName: 'MertOto', username: 'mertoto', avatarInitials: 'MO', city: 'Ankara', level: 14, levelTitle: 'Galerici', rating: 4.7, reviewCount: 42, saleCount: 39, successfulSaleCount: 36, followerCount: 648, profileFrame: 'silver', showcaseVehicleIds: ['SSO-C19K-4410'] },
  { id: 'player-sari-016', displayName: 'Sarı Garaj', username: 'sarigaraj', avatarInitials: 'SG', city: 'Bursa', level: 11, levelTitle: 'Galerici', rating: 4.6, reviewCount: 31, saleCount: 28, successfulSaleCount: 25, followerCount: 412, profileFrame: 'standard', showcaseVehicleIds: ['SSO-P04V-9632'] },
];

export const knownFollowerIdsByPlayerId: Record<string, string[]> = {
  'player-keskin-011': ['player-tk-001'],
  'player-mert-004': ['player-tk-001'],
  'player-sari-016': [],
  'player-tk-001': ['player-mert-004', 'player-keskin-011'],
};

export function getPublicPlayer(playerId: string) {
  return publicPlayers.find((player) => player.id === playerId);
}
