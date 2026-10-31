import { ReactNode, useEffect } from 'react';
import { useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { StartupScreen } from '@/components/ui/AuthPresentation';

import { useMe, useSyncAchievementsMutation } from '@/hooks/api';
import { syncPlayerStore, usePlayerStore } from '@/store/player';
import { Player, ProfileFrame } from '@/types/player';
import { logBackgroundError } from '@/lib/errors';

type LoadedPlayer = NonNullable<ReturnType<typeof useMe>>;

// Convex'teki otoriter oyuncu profilini yerel zustand store'a yansıtır. Böylece
// state.player okuyan tüm mevcut ekranlar hiç değişmeden canlı/çok oyunculu veriye geçer.
// Yazma işlemleri Convex mutation'ları üzerinden yapılır (store action'ları değil).
export function PlayerSync({
  children,
  me,
}: {
  children: ReactNode;
  me: LoadedPlayer;
}) {
  const syncAchievements = useSyncAchievementsMutation();
  const recordOpen = useMutation(api.playerJourney.recordOpen);
  const cachedPlayerId = usePlayerStore((state) => state.player.id);

  useEffect(() => {
    void recordOpen({}).catch((error) => logBackgroundError('journey-open', error));
  }, [me.id, recordOpen]);

  useEffect(() => {
    const timer = setTimeout(() => {
      syncAchievements({}).catch((error) => logBackgroundError('achievement-sync', error));
    }, 1_000);
    return () => clearTimeout(timer);
  }, [me?.id, syncAchievements]);

  useEffect(() => {
    const player: Player = {
      id: me.id,
      role: me.role as Player['role'],
      displayName: me.displayName,
      username: me.username,
      avatarInitials: me.avatarInitials,
      avatarStyle: me.avatarStyle as Player['avatarStyle'],
      unlockedAvatarStyles: (me.unlockedAvatarStyles ?? ['driver']) as Player['unlockedAvatarStyles'],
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
      equippedBadgeId: me.equippedBadgeId,
      temporaryBadgeId: me.temporaryBadgeId,
      temporaryBadgeExpiresAt: me.temporaryBadgeExpiresAt,
      xpEvents: (me.xpEvents ?? []) as Player['xpEvents'],
      gallery: me.gallery as Player['gallery'],
      garageContestAwards: (me.garageContestAwards ?? []) as Player['garageContestAwards'],
      ownedVehicleCount: me.ownedVehicleCount,
      showcaseVehicleIds: me.showcaseVehicleIds,
      locale: me.locale,
      tutorialVersion: me.tutorialVersion,
      tutorialCompletedSteps: me.tutorialCompletedSteps,
    };
    syncPlayerStore(player);
  }, [me]);

  // Profil store'a ilk kez yazılırken yalnızca tek render bekle.
  if (cachedPlayerId !== me.id) {
    return <StartupScreen label="Garajın hazırlanıyor…" />;
  }
  return <>{children}</>;
}
