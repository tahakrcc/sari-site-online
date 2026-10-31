import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { useIsFocused, usePathname } from 'expo-router';
import { isRouteActive, useSafeRouter } from '@/lib/navigation';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { colors, radius, spacing } from '@/constants/theme';
import { AppIcon, AppIconName } from './AppIcon';
import { BrandHeaderLogo, BrandMark } from './BrandMark';
import { useUnreadNotificationCount } from '@/hooks/api/useNotifications';
import { useDailyReward } from '@/hooks/api/useDailyReward';
import { useWeeklyMissions } from '@/hooks/api/useWeeklyMissions';
import { useDailyWheel } from '@/hooks/api/useDailyWheel';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useMinuteNow } from '@/hooks/useClockRefresh';
import { claimableBattlePassCount, claimableMissionCount } from '@/lib/rewardReadiness';

type Props = {
  title?: string;
  subtitle?: string;
  compact?: boolean;
  brandOnly?: boolean;
  onBack?: () => void;
  profilePlayerId?: string;
  profileLabel?: string;
  hideActions?: boolean;
  rightAction?: ReactNode;
};

export function MarketHeader({ title = 'Sarı Araba', subtitle = "Türkiye'nin genel ilan ve ticaret pazarı", compact, brandOnly, onBack, profilePlayerId, profileLabel, hideActions = false, rightAction }: Props) {
  const { width } = useWindowDimensions();
  const dense = width < 380;
  return (
    <View style={[styles.header, dense && styles.headerDense, { paddingTop: compact ? 8 : 12 }]}>
      <View style={styles.row}>
        {onBack ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Geri dön" onPress={onBack} hitSlop={12} style={[styles.backButton, dense && styles.backButtonDense]}>
            <AppIcon name="back" size={21} color={colors.surface} />
          </Pressable>
        ) : brandOnly ? (
          <View style={styles.headerWordmark}><BrandHeaderLogo height={40} /></View>
        ) : (
          <View style={styles.logoMark}>
            <BrandMark size={34} />
          </View>
        )}
        <View style={styles.titleWrap}>
          {!brandOnly ? <Text style={[styles.title, dense && styles.titleDense]}>{title}</Text> : null}
          {!brandOnly && !compact ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {rightAction}
        {!hideActions ? (
          <MarketHeaderActions
            profilePlayerId={profilePlayerId}
            profileLabel={profileLabel}
            title={title}
            dense={dense}
          />
        ) : null}
      </View>
    </View>
  );
}

function MarketHeaderActions({ profilePlayerId, profileLabel, title, dense }: Pick<Props, 'profilePlayerId' | 'profileLabel'> & { title: string; dense: boolean }) {
  const router = useSafeRouter();
  const pathname = usePathname();
  const isFocused = useIsFocused();
  const navigateTo = (path: any) => router.push(path);

  // Sekmeler geçmişlerini koruduğu için görünmeyen ekranların başlıkları da
  // bağlı kalır. Yalnız odaktaki başlık canlı sayaçları dinlesin.
  const unreadNotificationCount = useUnreadNotificationCount(isFocused);
  const dailyReward = useDailyReward(isFocused);
  const weeklyMissions = useWeeklyMissions(isFocused);
  const dailyWheel = useDailyWheel(isFocused);
  const refreshKey = useMinuteNow();
  const battlePass = useQuery(api.battlePass.status, isFocused ? { refreshKey } : 'skip');
  const availableRewardCount = (dailyReward?.canClaim ? 1 : 0)
    + (dailyWheel?.canSpin ? 1 : 0)
    + claimableMissionCount(weeklyMissions)
    + claimableBattlePassCount(battlePass);

  return (
    <View style={styles.headerActions}>
      {profilePlayerId ? (
        <HeaderAction
          name="profile"
          label={`${profileLabel ?? title} profiline git`}
          disabled={isRouteActive(pathname, `/player/${profilePlayerId}`)}
          onPress={() => navigateTo(`/player/${profilePlayerId}`)}
          dense={dense}
        />
      ) : null}
      <HeaderAction
        name="gift"
        label={availableRewardCount > 0 ? `Ödül merkezini aç, alınabilir ${availableRewardCount} ödül var` : 'Ödül merkezini aç'}
        badgeCount={availableRewardCount}
        disabled={isRouteActive(pathname, '/rewards')}
        onPress={() => navigateTo('/rewards')}
        dense={dense}
      />
      <HeaderAction
        name="bell"
        label={unreadNotificationCount > 0 ? `Bildirimleri aç, ${unreadNotificationCount} okunmamış bildirim` : 'Bildirimleri aç'}
        badgeCount={unreadNotificationCount}
        disabled={isRouteActive(pathname, '/notifications')}
        onPress={() => navigateTo('/notifications')}
        dense={dense}
      />
      <StoreHeaderAction dense={dense} focused={isFocused} disabled={isRouteActive(pathname, '/store')} onPress={() => navigateTo('/store')} />
      <HeaderAction dense={dense} name="heart" label="Favorileri aç" disabled={isRouteActive(pathname, '/watchlist')} onPress={() => navigateTo('/watchlist')} />
    </View>
  );
}

function StoreHeaderAction({ dense, focused, disabled, onPress }: { dense: boolean; focused: boolean; disabled?: boolean; onPress: () => void }) {
  const reducedMotion = useReducedMotion();
  const redOpacity = useSharedValue(reducedMotion ? 1 : 0);

  useEffect(() => {
    cancelAnimation(redOpacity);
    if (reducedMotion || !focused || disabled) {
      redOpacity.set(1);
      return;
    }

    // Fast Refresh can preserve the previous opacity at the red endpoint.
    redOpacity.set(0);
    redOpacity.set(
      withRepeat(
        withTiming(1, {
          duration: 700,
          easing: Easing.bezier(0.77, 0, 0.175, 1),
          reduceMotion: ReduceMotion.Never,
        }),
        -1,
        true,
      ),
    );

    return () => cancelAnimation(redOpacity);
  }, [redOpacity, reducedMotion, focused, disabled]);

  const redIconStyle = useAnimatedStyle(() => ({ opacity: redOpacity.get() }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Oyun parası mağazasını aç"
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={4}
      onPress={onPress}
      style={[styles.action, dense && styles.actionDense, disabled && styles.actionDisabled]}
    >
      <AppIcon name="cart" size={20} color={colors.surface} />
      <Animated.View pointerEvents="none" style={[styles.animatedIcon, redIconStyle]}>
        <AppIcon name="cart" size={20} color={colors.danger} />
      </Animated.View>
    </Pressable>
  );
}

function HeaderAction({ name, label, badgeCount = 0, disabled, onPress, dense }: { name: AppIconName; label: string; badgeCount?: number; disabled?: boolean; onPress: () => void; dense: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.action, dense && styles.actionDense, disabled && styles.actionDisabled]}>
      <AppIcon name={name} size={20} color={colors.surface} />
      {badgeCount > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badgeCount > 99 ? '99+' : badgeCount}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: '#000000', paddingHorizontal: spacing.lg, paddingBottom: 10, borderBottomWidth: 3, borderBottomColor: colors.primary },
  headerDense: { paddingHorizontal: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center' },
  logoMark: {
    height: 38, borderRadius: 10, backgroundColor: '#000000', paddingHorizontal: 4,
    alignItems: 'center', justifyContent: 'center', marginRight: spacing.md,
  },
  headerWordmark: { height: 40, justifyContent: 'center', marginRight: spacing.md },
  backButton: {
    width: 36, height: 36, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)', marginRight: spacing.md,
  },
  backButtonDense: { marginRight: spacing.xs },
  titleWrap: { flex: 1, minWidth: 0 },
  title: { color: colors.surface, fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  titleDense: { fontSize: 16 },
  subtitle: { color: '#BDBDBD', fontSize: 9, fontWeight: '600', marginTop: 1 },
  headerActions: { flexDirection: 'row', gap: 2 },
  action: {
    width: 36, height: 36, alignItems: 'center', justifyContent: 'center',
  },
  actionDense: { width: 31 },
  actionDisabled: { opacity: 0.38 },
  animatedIcon: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute', top: 0, right: -1, minWidth: 17, minHeight: 17, paddingVertical: 2,
    paddingHorizontal: 4, borderRadius: 9, borderWidth: 1.5, borderColor: '#000000',
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.danger,
  },
  badgeText: { color: colors.surface, fontSize: 8, lineHeight: 10, fontWeight: '900' },
});
