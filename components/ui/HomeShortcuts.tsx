import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeRouter } from '@/lib/navigation';
import { colors } from '@/constants/theme';
import { AppIcon } from './AppIcon';
import { LocalizedText as Text } from './LocalizedText';

export function HomeShortcuts({ enabled, count = 0 }: { enabled: boolean; count?: number }) {
  const router = useSafeRouter();
  if (!enabled) return null;
  return <Pressable accessibilityRole="button" accessibilityLabel={count ? `Aktiviteleri aç, ${count} bekleyen etkinlik` : 'Aktiviteleri aç'}
    onPress={() => router.push('/activities' as never)}
    style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
    <AppIcon name="calendar" size={27} color={colors.surface} />
    {count > 0 ? <View style={styles.badge}><Text style={styles.badgeText}>{count}</Text></View> : null}
  </Pressable>;
}
const styles = StyleSheet.create({
  button: { position: 'absolute', bottom: 86, right: 16, zIndex: 30, width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue, borderWidth: 2, borderColor: colors.surface, shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 4 },
  pressed: { backgroundColor: colors.brandBlueDark },
  badge: { position: 'absolute', top: -7, right: -7, minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 5, backgroundColor: '#D92D39', borderWidth: 2, borderColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: colors.surface, fontSize: 11, fontWeight: '900', lineHeight: 14 },
});
