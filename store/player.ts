import { create } from 'zustand';

import { Player } from '@/types/player';
import { useListingSession } from './listings';
import { useInspectionTimers } from './inspection';
import { useTutorialForm } from './tutorial';

const initialPlayer: Player = {
  id: '',
  role: 'player',
  displayName: '',
  username: '',
  avatarInitials: '',
  avatarStyle: 'driver',
  unlockedAvatarStyles: ['driver'],
  city: '',
  balance: 0,
  blockedBalance: 0,
  level: 1,
  xp: 0,
  nextLevelXp: 0,
  levelTitle: '',
  reputation: { rating: 0, reviewCount: 0 },
  stats: {
    purchaseCount: 0,
    saleCount: 0,
    successfulSaleCount: 0,
    totalTradeVolume: 0,
    totalProfit: 0,
  },
  followerCount: 0,
  followingPlayerIds: [],
  achievements: [],
  profileFrame: 'standard',
  equippedBadgeId: undefined,
  temporaryBadgeId: undefined,
  temporaryBadgeExpiresAt: undefined,
  unlockedProfileFrames: ['standard'],
  xpEvents: [],
  garageContestAwards: [],
  ownedVehicleCount: 0,
  showcaseVehicleIds: [],
};

// Convex tek otoritedir. Bu store yalnızca sunucudan gelen profili mevcut ekranlara
// dağıtan geçici bir istemci görünümüdür; oyun verisi cihazda kalıcılaştırılmaz.
export const usePlayerStore = create<{ player: Player }>(() => ({ player: initialPlayer }));

export function resetPlayerStore() {
  resetPlayerSessionCaches();
  usePlayerStore.setState({ player: initialPlayer });
}

export function resetPlayerSessionCaches() {
  useListingSession.setState(useListingSession.getInitialState());
  useInspectionTimers.setState({ active: {} });
  useTutorialForm.setState({ vehicleId: '', photos: 0 });
}

export function syncPlayerStore(player: Player) {
  if (usePlayerStore.getState().player.id !== player.id) resetPlayerSessionCaches();
  usePlayerStore.setState({ player });
}
