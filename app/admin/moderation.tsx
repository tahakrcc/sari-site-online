import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { useAdminMutations, useOpenReports, useReportMutations } from '@/hooks/api';
import { usePlayerStore } from '@/store/player';

export default function ModerationScreen() {
  const router = useRouter();
  const role = usePlayerStore((state) => state.player.role);
  const reports = useOpenReports();
  const { markListingReportReviewed, markContentReportReviewed } = useReportMutations();
  const { forceRemoveListing: forceRemove } = useAdminMutations();

  if (role === 'player') {
    return <View style={styles.screen}><MarketHeader title="Moderasyon" compact onBack={() => router.back()} /><View style={styles.denied}><Text style={styles.deniedText}>Bu ekran yalnızca admin hesapları içindir.</Text></View></View>;
  }

  const remove = (gameId: string) =>
    Alert.alert('İlanı kaldır', 'İlan piyasadan kaldırılacak ve şikâyetler kapatılacak.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Kaldır', style: 'destructive', onPress: () => forceRemove({ gameId }).catch((error) => Alert.alert('İlan kaldırılamadı', error instanceof Error ? error.message : 'İşlem tamamlanamadı.')) },
    ]);

  const doResolve = (report: (typeof reports)[number], action: 'no_action' | 'warning' | 'removed') =>
    (report.kind === 'listing'
      ? markListingReportReviewed({ reportId: report.id, action })
      : markContentReportReviewed({ reportId: report.id, action })).catch((error) =>
      Alert.alert('Şikâyet kapatılamadı', error instanceof Error ? error.message : 'İşlem tamamlanamadı.'),
    );

  const resolve = (report: (typeof reports)[number]) =>
    Alert.alert('Şikâyeti sonuçlandır', 'Şikâyetçiye bildirilecek sonucu seç.', [
      { text: 'İşlem Yok', onPress: () => doResolve(report, 'no_action') },
      { text: 'Uyarı Verildi', onPress: () => doResolve(report, 'warning') },
      { text: 'İçerik Kaldırıldı', style: 'destructive', onPress: () => doResolve(report, 'removed') },
      { text: 'Vazgeç', style: 'cancel' },
    ]);

  return (
    <View style={styles.screen}>
      <MarketHeader title="Moderasyon" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sectionTitle}>Açık Şikâyetler ({reports.length})</Text>
        {reports.map((r) => (
          <View key={r.id} style={styles.report}>
            <Pressable accessibilityLabel={`${r.title} içeriğini aç`} onPress={() => router.push(r.route as never)} style={styles.reportTop}>
              <View style={styles.reportCopy}>
                <Text style={styles.reportTitle} numberOfLines={1}>{r.title}</Text>
                <Text style={styles.reportReason}>{r.reason}</Text>
                {r.note ? <Text style={styles.reportNote} numberOfLines={2}>“{r.note}”</Text> : null}
              </View>
              <Text style={[styles.kind, r.kind === 'listing' && !r.listingActive && styles.kindClosed]}>{r.kind === 'listing' ? (r.listingActive ? 'VASITA' : 'KAPALI') : r.kind === 'gallery' ? 'GALERİ' : 'PROFİL'}</Text>
            </Pressable>
            <View style={styles.reportActions}>
              <Pressable accessibilityLabel="Şikâyeti sonuçlandır" onPress={() => resolve(r)} style={[styles.action, styles.reviewed]}><Text style={styles.reviewedText}>Sonuçlandır</Text></Pressable>
              {r.kind === 'listing' && r.listingActive && r.listingGameId ? <Pressable accessibilityLabel="İlanı kaldır" onPress={() => remove(r.listingGameId!)} style={[styles.action, styles.removeBtn]}><Text style={styles.removeText}>İlanı Kaldır</Text></Pressable> : null}
            </View>
          </View>
        ))}
        {reports.length === 0 && <View style={styles.empty}><AppIcon name="verified" size={28} color={colors.success} /><Text style={styles.emptyText}>Açık şikâyet yok.</Text></View>}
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
