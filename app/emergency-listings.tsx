import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { usePaginatedQuery } from 'convex/react';
import { FlatList, StyleSheet, View } from 'react-native';

import { api } from '@/convex/_generated/api';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { MixedShowcaseCard } from '@/components/ui/MixedShowcaseCard';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { colors, spacing } from '@/constants/theme';
import { useSecondNow } from '@/hooks/useClockRefresh';
import { useSafeRouter } from '@/lib/navigation';
import type { Listing } from '@/types/market';

function remainingLabel(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  if (seconds >= 3600) return `${Math.floor(seconds / 3600)} sa ${Math.floor((seconds % 3600) / 60)} dk`;
  if (seconds >= 60) return `${Math.floor(seconds / 60)} dk ${seconds % 60} sn`;
  return `${seconds} sn`;
}

export default function EmergencyListingsScreen() {
  const router = useSafeRouter();
  const now = useSecondNow();
  const { results, status, loadMore } = usePaginatedQuery(api.emergencyListings.activePaged, {}, { initialNumItems: 20 });
  const active = results.filter((row) =>
    (row.emergencyStartsAt ?? 0) <= now && (row.emergencyEndsAt ?? 0) > now,
  );

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Acil Satılık" compact onBack={() => router.back()} />
      <FlatList
        data={active}
        keyExtractor={row => row.id}
        numColumns={2}
        columnWrapperStyle={styles.grid}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        onEndReached={() => { if (status === 'CanLoadMore') loadMore(20); }}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={<View style={styles.hero}>
          <View style={styles.heroMark}><Text style={styles.heroMarkText}>!</Text></View>
          <View style={styles.heroCopy}>
            <Text style={styles.heroTitle}>Süreli fırsatlar</Text>
            <Text style={styles.heroText}>İlk başarılı satın alma işlemi aracı alır. Süre dolduğunda ilan otomatik kapanır.</Text>
          </View>
        </View>}
        renderItem={({ item: row }) => <View style={styles.item}>
          <MixedShowcaseCard
            item={{ kind: 'vehicle', id: row.id, listing: row as Listing }}
            now={now}
            onPress={() => router.push(`/listing/${row.id}`)}
          />
          <View pointerEvents="none" style={styles.countdown}>
            <Text style={styles.countdownText}>ACİL · {remainingLabel((row.emergencyEndsAt ?? now) - now)}</Text>
          </View>
        </View>}
        ListEmptyComponent={status === 'LoadingFirstPage' ? (
          <View style={styles.empty}><Text style={styles.emptyTitle}>İlanlar yükleniyor…</Text></View>
        ) : (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}><Text style={styles.emptyIconText}>!</Text></View>
            <Text style={styles.emptyTitle}>Şu anda aktif acil ilan yok</Text>
            <Text style={styles.emptyText}>Yeni bir fırsat yayınlandığında bu sayfada görünecek.</Text>
          </View>
        )}
        ListFooterComponent={status === 'LoadingMore' ? <Text style={styles.loadingMore}>İlanlar yükleniyor…</Text> : null}
      />
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 48 },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: '#CADCE5',
    backgroundColor: '#FFF7D9',
  },
  heroMark: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
    backgroundColor: colors.brandBlueDark,
  },
  heroMarkText: { color: colors.primary, fontSize: 24, lineHeight: 26, fontWeight: '900' },
  heroCopy: { flex: 1 },
  heroTitle: { color: colors.ink, fontSize: 15, fontWeight: '900' },
  heroText: { color: colors.muted, fontSize: 10, lineHeight: 15, marginTop: 3 },
  grid: { justifyContent: 'space-between', marginBottom: spacing.sm },
  item: { width: '48.7%', position: 'relative' },
  countdown: {
    position: 'absolute',
    top: 8,
    left: 8,
    minHeight: 23,
    justifyContent: 'center',
    paddingHorizontal: 7,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.brandBlueDark,
  },
  countdownText: { color: colors.primary, fontSize: 7, fontWeight: '900', letterSpacing: 0.35 },
  empty: {
    minHeight: 230,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  emptyIcon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
    backgroundColor: '#FBEAEA',
  },
  emptyIconText: { color: colors.danger, fontSize: 26, fontWeight: '900' },
  emptyTitle: { color: colors.ink, fontSize: 15, fontWeight: '900', textAlign: 'center' },
  emptyText: { color: colors.muted, fontSize: 11, lineHeight: 17, textAlign: 'center', marginTop: spacing.xs },
  loadingMore: { color: colors.muted, textAlign: 'center', padding: spacing.md },
});
