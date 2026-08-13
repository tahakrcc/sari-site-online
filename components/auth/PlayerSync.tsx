import { useEffect } from 'react';

import { useMe, useSyncAchievementsMutation } from '@/hooks/api';
import { useMyVehicles } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';
import { Player, ProfileFrame } from '@/types/player';

// Convex'teki otoriter oyuncu profilini yerel zustand store'a yansıtır. Böylece
// state.player okuyan tüm mevcut ekranlar hiç değişmeden canlı/çok oyunculu veriye geçer.
// Yazma işlemleri Convex mutation'ları üzerinden yapılır (store action'ları değil).
export function PlayerSync() {
  const me = useMe();
  const mine = useMyVehicles();
  const syncAchievements = useSyncAchievementsMutation();

  useEffect(() => {
    if (me) syncAchievements({}).catch(() => undefined);
  }, [me?.id, syncAchievements]);

  useEffect(() => {
    if (!me) return;
    const player: Player = {
      id: me.id,
      role: me.role as Player['role'],
      displayName: me.displayName,
      username: me.username,
      avatarInitials: me.avatarInitials,
      city: me.city,
      balance: me.balance,
      level: me.level,
      xp: me.xp,
      nextLevelXp: me.nextLevelXp,
      levelTitle: me.levelTitle,
      reputation: me.reputation,
      stats: me.stats,
      followerCount: me.followerCount,
      followingPlayerIds: me.followingPlayerIds as unknown as string[],
      achievements: me.achievements,
      profileFrame: me.profileFrame as ProfileFrame,
      unlockedProfileFrames: me.unlockedProfileFrames as ProfileFrame[],
      xpEvents: (me.xpEvents ?? []) as Player['xpEvents'],
      gallery: me.gallery as Player['gallery'],
      garageContestAwards: (me.garageContestAwards ?? []) as Player['garageContestAwards'],
      ownedVehicleIds: (mine ?? []).map((vehicle) => vehicle.id),
      showcaseVehicleIds: me.showcaseVehicleIds,
    };
    usePlayerStore.setState({ player });
  }, [me, mine]);

  return null;
}
