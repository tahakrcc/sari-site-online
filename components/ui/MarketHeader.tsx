import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, radius, spacing } from '@/constants/theme';
import { AppIcon, AppIconName } from './AppIcon';
import { GameClock } from './GameClock';

type Props = {
  title?: string;
  subtitle?: string;
  compact?: boolean;
  onBack?: () => void;
};

export function MarketHeader({ title = 'Sarı Site Online', subtitle = "Türkiye'nin genel ilan ve ticaret pazarı", compact, onBack }: Props) {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  return (
    <View style={[styles.header, { paddingTop: compact ? 8 : 12 }]}>
      <View style={styles.row}>
        {onBack ? (
          <Pressable onPress={onBack} hitSlop={12} style={styles.backButton}>
            <AppIcon name="back" size={21} color={colors.surface} />
          </Pressable>
        ) : (
          <View style={styles.logoMark}><Text style={styles.logoText}>SS</Text></View>
        )}
        <View style={styles.titleWrap}>
          <Text style={styles.title}>{title}</Text>
          {!compact && <Text style={styles.subtitle}>{subtitle}</Text>}
        </View>
        <View style={styles.headerActions}>
          <HeaderAction name="bell" onPress={() => router.push('/notifications')} />
          <HeaderAction name="heart" onPress={() => router.push('/watchlist')} />
        </View>
      </View>
    </View>
  );
}

function HeaderAction({ name, onPress }: { name: AppIconName; onPress: () => void }) {
  return (
    <Pressable accessibilityLabel={name === 'bell' ? 'Bildirimleri aç' : 'Favorileri aç'} onPress={onPress} style={styles.action}>
      <AppIcon name={name} size={20} color={colors.surface} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: '#2D2D2D', paddingHorizontal: spacing.lg, paddingBottom: 10, borderBottomWidth: 3, borderBottomColor: colors.primary },
  row: { flexDirection: 'row', alignItems: 'center' },
  logoMark: {
    width: 38, height: 38, borderRadius: radius.sm, backgroundColor: colors.primary,
    alignItems: 'center', justifyContent: 'center', marginRight: spacing.md,
  },
  logoText: { color: colors.ink, fontWeight: '900', fontSize: 14, letterSpacing: -0.4 },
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
});
