import { useEffect } from 'react';
import { useRouter, useSegments } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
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

type Props = {
  title?: string;
  subtitle?: string;
  compact?: boolean;
  brandOnly?: boolean;
  onBack?: () => void;
  profilePlayerId?: string;
  profileLabel?: string;
  hideActions?: boolean;
};

export function MarketHeader({ title = 'Sarı Araba', subtitle = "Türkiye'nin genel ilan ve ticaret pazarı", compact, brandOnly, onBack, profilePlayerId, profileLabel, hideActions = false }: Props) {
  return (
    <View style={[styles.header, { paddingTop: compact ? 8 : 12 }]}>
      <View style={styles.row}>
        {onBack ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Geri dön" onPress={onBack} hitSlop={12} style={styles.backButton}>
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
          {!brandOnly ? <Text style={styles.title}>{title}</Text> : null}
          {!brandOnly && !compact ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {!hideActions ? (
          <MarketHeaderActions
            profilePlayerId={profilePlayerId}
            profileLabel={profileLabel}
            title={title}
          />
        ) : null}
      </View>
    </View>
  );
}

function MarketHeaderActions({ profilePlayerId, profileLabel, title }: Pick<Props, 'profilePlayerId' | 'profileLabel'> & { title: string }) {
  const router = useRouter();
  const segments = useSegments();
  const isTab = segments[0] === '(tabs)';

  const navigateTo = (path: any) => {
    if (isTab) {
      router.push(path);
    } else {
      router.replace(path);
    }
  };

  const unreadNotificationCount = useUnreadNotificationCount();
  const dailyReward = useDailyReward();
  const weeklyMissions = useWeeklyMissions();
  const availableRewardCount = (dailyReward?.canClaim ? 1 : 0)
    + (weeklyMissions?.missions.filter((mission) => mission.completed && !mission.claimed).length ?? 0);

  return (
    <View style={styles.headerActions}>
      {profilePlayerId ? (
        <HeaderAction
          name="profile"
          label={`${profileLabel ?? title} profiline git`}
          onPress={() => navigateTo(`/player/${profilePlayerId}`)}
        />
      ) : null}
      <HeaderAction
        name="gift"
        label={availableRewardCount > 0 ? `Ödül merkezini aç, alınabilir ${availableRewardCount} ödül var` : 'Ödül merkezini aç'}
        badgeCount={availableRewardCount}
        onPress={() => navigateTo('/rewards')}
      />
      <HeaderAction
        name="bell"
        label={unreadNotificationCount > 0 ? `Bildirimleri aç, ${unreadNotificationCount} okunmamış bildirim` : 'Bildirimleri aç'}
        badgeCount={unreadNotificationCount}
        onPress={() => navigateTo('/notifications')}
      />
      <StoreHeaderAction onPress={() => navigateTo('/store')} />
      <HeaderAction name="heart" label="Favorileri aç" onPress={() => navigateTo('/watchlist')} />
    </View>
  );
}

function StoreHeaderAction({ onPress }: { onPress: () => void }) {
  const reducedMotion = useReducedMotion();
  const redOpacity = useSharedValue(reducedMotion ? 1 : 0);

  useEffect(() => {
    cancelAnimation(redOpacity);
    if (reducedMotion) {
      redOpacity.set(1);
      return;
    }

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
  }, [redOpacity, reducedMotion]);

  const redIconStyle = useAnimatedStyle(() => ({ opacity: redOpacity.get() }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Oyun parası mağazasını aç"
      hitSlop={4}
      onPress={onPress}
      style={styles.action}
    >
      <AppIcon name="cart" size={20} color={colors.surface} />
      <Animated.View pointerEvents="none" style={[styles.animatedIcon, redIconStyle]}>
        <AppIcon name="cart" size={20} color={colors.danger} />
      </Animated.View>
    </Pressable>
  );
}

function HeaderAction({ name, label, badgeCount = 0, onPress }: { name: AppIconName; label: string; badgeCount?: number; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.action}>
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
  titleWrap: { flex: 1 },
  title: { color: colors.surface, fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  subtitle: { color: '#BDBDBD', fontSize: 9, fontWeight: '600', marginTop: 1 },
  headerActions: { flexDirection: 'row', gap: 2 },
  action: {
    width: 36, height: 36, alignItems: 'center', justifyContent: 'center',
  },
  animatedIcon: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute', top: 0, right: -1, minWidth: 17, height: 17,
    paddingHorizontal: 4, borderRadius: 9, borderWidth: 1.5, borderColor: '#000000',
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.danger,
  },
  badgeText: { color: colors.surface, fontSize: 8, lineHeight: 10, fontWeight: '900' },
});
