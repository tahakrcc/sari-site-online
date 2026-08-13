import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery } from 'convex/react';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { api } from '@/convex/_generated/api';
import { classifiedSections, ClassifiedSection } from '@/data/classifieds';
import { useClassifiedListings } from '@/hooks/useClassifiedData';
import { usePlayerStore } from '@/store/player';

export default function ModerationScreen() {
  const router = useRouter();
  const role = usePlayerStore((state) => state.player.role);
  const reports = useQuery(api.reports.openReports) ?? [];
  const classifieds = useClassifiedListings();
  const markReviewed = useMutation(api.reports.markReviewed);
  const forceRemove = useMutation(api.admin.forceRemoveListing);

  const overview = useMemo(() => (['real-estate', 'second-hand', 'rental'] as ClassifiedSection[]).map((section) => {
    const meta = classifiedSections[section];
    const list = classifieds.filter((c) => c.section === section);
    return { section, label: meta.label, total: list.length, categories: meta.categories.map((cat) => ({ label: cat.label, count: list.filter((c) => c.category === cat.id).length })) };
  }), [classifieds]);

  if (role !== 'admin') {
    return <View style={styles.screen}><MarketHeader title="Moderasyon" compact onBack={() => router.back()} /><View style={styles.denied}><Text style={styles.deniedText}>Bu ekran yalnızca admin hesapları içindir.</Text></View></View>;
  }

  const remove = (gameId: string, kind: 'vehicle' | 'classified') =>
    Alert.alert('İlanı kaldır', 'İlan piyasadan kaldırılacak ve şikâyetler kapatılacak.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Kaldır', style: 'destructive', onPress: () => forceRemove({ gameId, kind }).catch(() => {}) },
    ]);

  return (
    <View style={styles.screen}>
      <MarketHeader title="Moderasyon" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sectionTitle}>Açık Şikâyetler ({reports.length})</Text>
        {reports.map((r) => (
          <View key={r.id} style={styles.report}>
            <Pressable accessibilityLabel={`${r.listingTitle} ilanını aç`} onPress={() => router.push(r.listingKind === 'vehicle' ? `/listing/${r.listingGameId}` : `/classified/${r.listingGameId}`)} style={styles.reportTop}>
              <View style={styles.reportCopy}>
                <Text style={styles.reportTitle} numberOfLines={1}>{r.listingTitle}</Text>
                <Text style={styles.reportReason}>{r.reason}</Text>
                {r.note ? <Text style={styles.reportNote} numberOfLines={2}>“{r.note}”</Text> : null}
              </View>
              <Text style={[styles.kind, !r.listingActive && styles.kindClosed]}>{r.listingActive ? (r.listingKind === 'vehicle' ? 'VASITA' : 'İLAN') : 'KAPALI'}</Text>
            </Pressable>
            <View style={styles.reportActions}>
              <Pressable accessibilityLabel="Şikâyeti incelendi işaretle" onPress={() => markReviewed({ reportId: r.id as any }).catch(() => {})} style={[styles.action, styles.reviewed]}><Text style={styles.reviewedText}>İncelendi</Text></Pressable>
              {r.listingActive ? <Pressable accessibilityLabel="İlanı kaldır" onPress={() => remove(r.listingGameId, r.listingKind)} style={[styles.action, styles.removeBtn]}><Text style={styles.removeText}>İlanı Kaldır</Text></Pressable> : null}
            </View>
          </View>
        ))}
        {reports.length === 0 && <View style={styles.empty}><AppIcon name="verified" size={28} color={colors.success} /><Text style={styles.emptyText}>Açık şikâyet yok.</Text></View>}

        <Text style={styles.sectionTitle}>Kategori Genel Bakış</Text>
        {overview.map((o) => (
          <View key={o.section} style={styles.catBlock}>
            <View style={styles.catHeader}><Text style={styles.catTitle}>{o.label}</Text><Text style={styles.catTotal}>{o.total} ilan</Text></View>
            {o.categories.map((c) => <View key={c.label} style={styles.catRow}><Text style={styles.catLabel}>{c.label}</Text><Text style={styles.catCount}>{c.count}</Text></View>)}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  sectionTitle: { color: colors.ink, fontSize: 13, fontWeight: '900', marginTop: spacing.lg, marginBottom: spacing.sm },
  report: { borderWidth: 1, borderColor: '#E8BABA', backgroundColor: colors.surface, marginBottom: spacing.sm },
  reportTop: { flexDirection: 'row', alignItems: 'center', padding: spacing.md },
  reportCopy: { flex: 1 },
  reportTitle: { color: colors.ink, fontSize: 11, fontWeight: '800' },
  reportReason: { color: colors.danger, fontSize: 9, fontWeight: '700', marginTop: 4 },
  reportNote: { color: colors.muted, fontSize: 8, fontStyle: 'italic', marginTop: 3 },
  kind: { color: colors.muted, fontSize: 7, fontWeight: '900', marginLeft: spacing.sm },
  kindClosed: { color: colors.subtle },
  reportActions: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.border },
  action: { flex: 1, height: 40, alignItems: 'center', justifyContent: 'center' },
  reviewed: { borderRightWidth: 1, borderRightColor: colors.border },
  reviewedText: { color: colors.muted, fontSize: 9, fontWeight: '800' },
  removeBtn: { backgroundColor: colors.danger },
  removeText: { color: colors.surface, fontSize: 9, fontWeight: '900' },
  empty: { alignItems: 'center', padding: spacing.xl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  emptyText: { color: colors.muted, fontSize: 10, marginTop: spacing.sm },
  catBlock: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginBottom: spacing.sm },
  catHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: '#F4F8FA' },
  catTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' },
  catTotal: { color: colors.brandBlue, fontSize: 10, fontWeight: '800' },
  catRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 34, paddingHorizontal: spacing.md, borderBottomWidth: 1, borderBottomColor: '#EEEEEE' },
  catLabel: { color: colors.text, fontSize: 10 },
  catCount: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  denied: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  deniedText: { color: colors.ink, fontSize: 13, fontWeight: '700', textAlign: 'center' },
});
