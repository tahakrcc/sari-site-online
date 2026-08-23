import { ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useQuery } from 'convex/react';

import { useMe, useSyncAchievementsMutation } from '@/hooks/api';
import { usePlayerStore } from '@/store/player';
import { Player, ProfileFrame } from '@/types/player';
import { useLocale } from '@/providers/LocaleProvider';
import { api } from '@/convex/_generated/api';
import { colors } from '@/constants/theme';
import { logBackgroundError } from '@/lib/errors';

// Convex'teki otoriter oyuncu profilini yerel zustand store'a yansıtır. Böylece
// state.player okuyan tüm mevcut ekranlar hiç değişmeden canlı/çok oyunculu veriye geçer.
// Yazma işlemleri Convex mutation'ları üzerinden yapılır (store action'ları değil).
export function PlayerSync({ children }: { children: ReactNode }) {
  const me = useMe();
  const ownedVehicleIds = useQuery(api.vehicles.myVehicleIds);
  const syncAchievements = useSyncAchievementsMutation();
  const { syncAccountLocale } = useLocale();
  const [syncedPlayerId, setSyncedPlayerId] = useState<string | null>(null);

  useEffect(() => {
    if (me?.locale) syncAccountLocale(me.locale);
  }, [me?.locale, syncAccountLocale]);

  useEffect(() => {
    if (me) syncAchievements({}).catch((error) => logBackgroundError('achievement-sync', error));
  }, [me?.id, syncAchievements]);

  useEffect(() => {
    if (!me || ownedVehicleIds === undefined) return;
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
      ownedVehicleIds,
      showcaseVehicleIds: me.showcaseVehicleIds,
      locale: me.locale,
      tutorialVersion: me.tutorialVersion,
      tutorialCompletedSteps: me.tutorialCompletedSteps,
    };
    usePlayerStore.setState({ player });
    setSyncedPlayerId(me.id);
  }, [me, ownedVehicleIds]);

  if (!me || ownedVehicleIds === undefined || syncedPlayerId !== me.id) {
    return <View style={styles.loading}><ActivityIndicator color={colors.brandBlue} /></View>;
  }
  return <>{children}</>;
}

const styles = StyleSheet.create({ loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background } });
