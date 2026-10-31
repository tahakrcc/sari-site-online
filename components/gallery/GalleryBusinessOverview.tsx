import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { colors, spacing } from '@/constants/theme';
import { useGalleryDashboard } from '@/hooks/api/useGalleryDashboard';
import { useSafeRouter } from '@/lib/navigation';
import { GalleryUpgradeModal } from './GalleryUpgradeModal';
import type { GalleryUpgradeKind } from '@/shared/galleryUpgrades';

export function GalleryBusinessOverview({ ownedCount, listingCount }: { ownedCount: number; listingCount?: number }) {
  const router = useSafeRouter();
  const focused = useIsFocused();
  const dashboard = useGalleryDashboard(focused);
  const [expanded, setExpanded] = useState(false);
  const [upgradeKind, setUpgradeKind] = useState<GalleryUpgradeKind | null>(null);
  const progression = dashboard?.gallery.progression;
  const actions = [
    { label: 'Araçlarım', value: ownedCount, route: '/inventory' },
    { label: 'İlanlarım', value: listingCount ?? '—', route: '/my-listings' },
    { label: 'Anlaşmalar', value: dashboard?.metrics.pendingDeals ?? '—', route: '/gallery/deals' },
    { label: 'Vitrin', value: dashboard ? `${dashboard.capacity.showcase.used}/${dashboard.capacity.showcase.limit}` : '—', route: '/profile/showcase' },
  ] as const;
  return <>
    {upgradeKind && focused ? <GalleryUpgradeModal key={upgradeKind} kind={upgradeKind} onClose={() => setUpgradeKind(null)} /> : null}
    <View style={styles.actions}>{actions.map(action => <Pressable key={action.label} accessibilityRole="button" accessibilityLabel={`${action.label}, ${action.value}`} onPress={() => router.push(action.route)} style={({ pressed }) => [styles.quick, pressed && styles.pressed]}>
      <Text style={styles.number}>{action.value}</Text><Text style={styles.quickLabel}>{action.label}</Text>
    </Pressable>)}</View>
    <View style={styles.card}>
      <Text style={styles.title}>Kapasite ve alanlar</Text>
      {dashboard ? ([['inventory', 'Depodaki araçlar'], ['listings', 'Aktif ilanlar'], ['consignment', 'Konsinye araçlar']] as const).map(([kind, label]) => {
        const capacity = dashboard.capacity[kind];
        const unlimited = capacity.limit === Number.MAX_SAFE_INTEGER;
        return <View key={kind} style={styles.capacity}>
          <View style={styles.capacityHeading}><Text style={styles.label}>{label}</Text><Text style={styles.count}>{capacity.used} / {unlimited ? '∞' : capacity.limit}</Text>
            {!unlimited ? <Pressable accessibilityRole="button" accessibilityLabel={`${label} kapasitesini artır`} onPress={() => setUpgradeKind(kind)} style={({ pressed }) => [styles.increase, pressed && styles.pressed]}><Text style={styles.increaseText}>+ Artır</Text></Pressable> : null}
          </View>
          <View style={styles.track}><View style={[styles.fill, { width: `${Math.min(100, capacity.used / Math.max(1, capacity.limit) * 100)}%` }]} /></View>
        </View>;
      }) : <Text style={styles.hint}>Kapasiteler hazırlanıyor…</Text>}
    </View>
    <View style={styles.card}>
      <Pressable accessibilityRole="button" accessibilityLabel="Galeri gelişim detayları" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)} style={styles.progressHeading}>
        <View style={styles.progressCopy}><Text style={styles.title}>Galeri gelişimi</Text><Text style={styles.hint}>{dashboard ? `Kademe ${dashboard.gallery.tier} · Güven ${dashboard.gallery.trustScore}/100` : 'Hazırlanıyor…'}</Text></View>
        <Text style={styles.increaseText}>{expanded ? 'Gizle −' : 'Detaylar +'}</Text>
      </Pressable>
      {progression?.nextTier ? <><View style={styles.track}><View style={[styles.fill, { width: `${Math.min(100, progression.earnedSales / Math.max(1, progression.nextTierSales ?? 1) * 100)}%` }]} /></View><Text style={styles.hint}>{progression.earnedSales} / {progression.nextTierSales} başarılı satış · Sonraki kademe {progression.nextTier}</Text></> : null}
      {expanded && dashboard ? <View style={styles.details}>
        <Text style={styles.hint}>{dashboard.gallery.verified ? 'Doğrulanmış galeri' : 'Doğrulanmış galeri için 80 güven puanı ve 5 başarılı satış gerekir.'}</Text>
        {progression?.nextTier ? <Text style={styles.hint}>Bir sonraki kademe için en az {progression.nextTierRating} müşteri puanı gerekir. Kazandığın kademeler korunur.</Text> : <Text style={styles.hint}>En yüksek galeri kademesindesin.</Text>}
        <Text style={styles.hint}>{dashboard.gallery.specialties.filter(item => item.unlocked).length} markada uzmanlık · {dashboard.gallery.milestones.filter(item => item.unlocked).length} satış hedefi tamamlandı</Text>
      </View> : null}
    </View>
  </>;
}
const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: spacing.md },
  quick: { flexGrow: 1, flexBasis: '44%', minHeight: 68, padding: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 8 },
  number: { color: colors.brandBlue, fontSize: 18, fontWeight: '800' },
  quickLabel: { color: colors.ink, fontSize: 12, fontWeight: '600', marginTop: 4 },
  pressed: { opacity: 0.65 },
  card: { marginTop: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: 8 },
  title: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  hint: { color: colors.muted, fontSize: 11, lineHeight: 17, marginTop: 6 },
  capacity: { marginTop: 10 },
  capacityHeading: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  label: { color: colors.ink, fontSize: 11, flexGrow: 1 },
  count: { color: colors.brandBlue, fontSize: 12, fontWeight: '700' },
  increase: { minHeight: 44, minWidth: 64, justifyContent: 'center', alignItems: 'center', backgroundColor: '#EAF3F8', borderRadius: 6, paddingHorizontal: 10 },
  increaseText: { color: colors.brandBlue, fontSize: 12, fontWeight: '700' },
  track: { height: 4, backgroundColor: colors.border, marginTop: 8, borderRadius: 2, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.brandBlue },
  progressHeading: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  progressCopy: { flex: 1 },
  details: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: 10, paddingTop: 4 },
});
