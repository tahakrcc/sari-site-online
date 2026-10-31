import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppModal } from '@/components/ui/AppModal';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { useGalleryMatchCandidates } from '@/hooks/api/useGalleryDashboard';
import type { Id } from '@/convex/_generated/dataModel';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';

export function GalleryMatchPicker({ requestId, busy, onClose, onInvite }: {
  requestId: Id<'buyRequests'>; busy: boolean; onClose: () => void;
  onInvite: (vehicleId: string, marketValue: number) => void;
}) {
  const page = useGalleryMatchCandidates(requestId);
  const more = page.status === 'CanLoadMore';
  const loading = page.status === 'LoadingFirstPage' || page.status === 'LoadingMore';
  return <AppModal visible animationType="slide" onRequestClose={onClose}>
    <SafeAreaView style={s.screen} edges={['top', 'bottom', 'left', 'right']}>
      <View style={s.header}><Text style={s.title}>Bütçeye uygun araçlar</Text><Pressable accessibilityRole="button" accessibilityLabel="Eşleşmeleri kapat" onPress={onClose} style={s.button}><Text>KAPAT</Text></Pressable></View>
      <Text style={s.note}>{page.results.length} araç yüklendi{more || loading ? ' · devamı olabilir' : ''}</Text>
      <FlatList data={page.results} keyExtractor={item => item.vehicleGameId} initialNumToRender={8} maxToRenderPerBatch={8} windowSize={5}
        renderItem={({ item }) => <View style={s.row}><View style={s.copy}><Text style={s.title}>{item.title}</Text><Text>{item.ownerName} · {formatPrice(item.marketValue)}</Text></View><Pressable accessibilityRole="button" disabled={busy} onPress={() => onInvite(item.vehicleGameId, item.marketValue)} style={s.button}><Text>TEKLİF GÖNDER</Text></Pressable></View>}
        ListEmptyComponent={<Text style={s.note}>{loading ? 'Araçlar yükleniyor…' : more ? 'Bu sayfada eşleşme yok. Sonraki araçları yükleyebilirsin.' : 'Bu talep için bütçeye uygun araç bulunamadı.'}</Text>}
        ListFooterComponent={loading ? <Text style={s.note}>Yükleniyor…</Text> : more ? <Pressable accessibilityRole="button" onPress={() => page.loadMore(12)} style={s.button}><Text>DAHA FAZLA ARAÇ YÜKLE</Text></Pressable> : null}
      />
    </SafeAreaView>
  </AppModal>;
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: spacing.md },
  title: { color: colors.ink, fontWeight: '700' }, note: { color: colors.muted, padding: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderBottomWidth: 1, borderColor: colors.border },
  copy: { flex: 1 }, button: { minHeight: 44, padding: spacing.md, justifyContent: 'center', alignItems: 'center' },
});
