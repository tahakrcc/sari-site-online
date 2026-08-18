import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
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
};

export function MarketHeader({ title = 'Sarı Site Online', subtitle = "Türkiye'nin genel ilan ve ticaret pazarı", compact, brandOnly, onBack }: Props) {
  const router = useRouter();
  const unreadNotificationCount = useUnreadNotificationCount();
  const dailyReward = useDailyReward();
  const weeklyMissions = useWeeklyMissions();
  const availableRewardCount = (dailyReward?.canClaim ? 1 : 0)
    + (weeklyMissions?.missions.filter((mission) => mission.completed && !mission.claimed).length ?? 0);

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
        <View style={styles.headerActions}>
          <HeaderAction
            name="gift"
            label={availableRewardCount > 0 ? `Ödül merkezini aç, alınabilir ${availableRewardCount} ödül var` : 'Ödül merkezini aç'}
            badgeCount={availableRewardCount}
            onPress={() => router.push('/rewards')}
          />
          <HeaderAction
            name="bell"
            label={unreadNotificationCount > 0 ? `Bildirimleri aç, ${unreadNotificationCount} okunmamış bildirim` : 'Bildirimleri aç'}
            badgeCount={unreadNotificationCount}
            onPress={() => router.push('/notifications')}
          />
          <HeaderAction name="heart" label="Favorileri aç" onPress={() => router.push('/watchlist')} />
        </View>
      </View>
    </View>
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
    width: 38, height: 38, borderRadius: 10, backgroundColor: '#000000',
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
  badge: {
    position: 'absolute', top: 0, right: -1, minWidth: 17, height: 17,
    paddingHorizontal: 4, borderRadius: 9, borderWidth: 1.5, borderColor: '#000000',
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.danger,
  },
  badgeText: { color: colors.surface, fontSize: 8, lineHeight: 10, fontWeight: '900' },
});
