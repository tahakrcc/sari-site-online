import { useQuery } from 'convex/react';
import { useSafeRouter } from '@/lib/navigation';
import { Pressable, View, StyleSheet } from 'react-native';
import { api } from '@/convex/_generated/api';
import { useSecondNow } from '@/hooks/useClockRefresh';
import { LocalizedText as Text } from './LocalizedText';
import { colors, spacing } from '@/constants/theme';
import type { Listing } from '@/types/market';
import { MixedShowcaseCard } from './MixedShowcaseCard';
import { SectionHeading } from './SectionHeading';

function remainingLabel(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  if (seconds >= 3600) return `${Math.floor(seconds / 3600)} sa ${Math.floor((seconds % 3600) / 60)} dk`;
  if (seconds >= 60) return `${Math.floor(seconds / 60)} dk ${seconds % 60} sn`;
  return `${seconds} sn`;
}

export function EmergencyListings({ enabled = true }: { enabled?: boolean }) {
  const rows = useQuery(api.emergencyListings.active, enabled ? {} : 'skip');
  const now = useSecondNow();
  const router = useSafeRouter();
  const active = rows?.filter(row => (row.emergencyStartsAt ?? 0) <= now && (row.emergencyEndsAt ?? 0) > now);
  if (!active?.length) return null;
  return <View>
    <SectionHeading title="Fırsat Araçları" subtitle="Ara sıra belirir · süre sınırlı · ekspertiz isteğe bağlı" style={styles.heading} />
    <View style={styles.grid}>{active.map(row => <View key={row.id} style={styles.item}>
      <MixedShowcaseCard item={{ kind: 'vehicle', id: row.id, listing: row as Listing }} now={now} onPress={() => router.push(`/listing/${row.id}`)} />
      <Pressable accessibilityLabel={`${row.brand} ${row.model} acil ilanını incele`} onPress={() => router.push(`/listing/${row.id}`)} style={styles.badge}>
        <Text style={styles.badgeText}>ACİL · {remainingLabel((row.emergencyEndsAt ?? now) - now)}</Text>
      </Pressable>
    </View>)}</View>
  </View>;
}
const styles = StyleSheet.create({
  heading: { marginHorizontal: spacing.lg, marginTop: spacing.xl, marginBottom: spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginHorizontal: spacing.lg },
  item: { width: '48.5%', position: 'relative' },
  badge: { position: 'absolute', left: 0, bottom: 73, minHeight: 22, justifyContent: 'center', paddingHorizontal: 7, backgroundColor: colors.danger },
  badgeText: { color: colors.surface, fontSize: 6, fontWeight: '900', letterSpacing: 0.35 },
});
