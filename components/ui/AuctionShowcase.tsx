import { useQuery } from 'convex/react';
import { Pressable, StyleSheet, View } from 'react-native';
import { api } from '@/convex/_generated/api';
import { useSafeRouter } from '@/lib/navigation';
import { LocalizedText as Text } from './LocalizedText';
import { colors, spacing } from '@/constants/theme';

export function AuctionShowcase({ enabled = true }: { enabled?: boolean }) {
  const data = useQuery(api.auctions.browse, enabled ? {} : 'skip');
  const router = useSafeRouter();
  const count = (data?.live.length ?? 0) + (data?.upcoming.length ?? 0);
  if (!count) return null;
  return <View style={styles.wrap}><Pressable accessibilityRole="button" accessibilityLabel="Açık artırmaları gör" onPress={() => router.push('/auctions' as never)} style={styles.card}>
    <View style={styles.dot} /><View style={styles.text}><Text style={styles.title}>Açık artırma var</Text><Text style={styles.meta}>{count} açık artırma · Katılanları ve araçları gör</Text></View><Text style={styles.arrow}>›</Text>
  </Pressable></View>;
}

const styles = StyleSheet.create({
  wrap: { marginTop: spacing.xl, marginHorizontal: spacing.lg },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, borderLeftColor: colors.primary, padding: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 70 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.danger },
  text: { flex: 1, gap: 4 }, title: { color: colors.ink, fontSize: 16, fontWeight: '900' }, meta: { color: colors.muted, fontSize: 11 }, arrow: { color: colors.brandBlue, fontSize: 25, fontWeight: '700' },
});
