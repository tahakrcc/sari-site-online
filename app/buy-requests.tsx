import { runtimeLocaleTag } from '@/lib/runtimeLocale';

import { useSafeRouter } from '@/lib/navigation';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { ScreenState } from '@/components/ui/ScreenState';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useBuyRequestsState } from '@/hooks/api';

export default function BuyRequestsScreen() {
  const router = useSafeRouter();
  const requestState = useBuyRequestsState();
  const requests = requestState.items;

  return (
    <View style={styles.screen}>
      <MarketHeader title="Galeri Alım Talepleri" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.intro}>Galeriler belirli araçları almak istiyor. Uygun aracın varsa teklif verip galeriye satabilirsin.</Text>
        {requestState.isLoading ? <ScreenState kind="loading" title="Alım talepleri yükleniyor" description="Galerilerin güncel talepleri hazırlanıyor." /> : requests.length === 0 ? (
          <View style={styles.empty}><Text style={styles.emptyText}>Şu anda aktif alım talebi yok.</Text></View>
        ) : requests.map((r: any) => (
          <View key={r.id} style={styles.card}>
            <View style={styles.top}>
              <Pressable onPress={() => router.push(`/gallery/${r.galleryOwnerId}`)}><Text style={styles.gallery}>{r.galleryName}</Text></Pressable>
              <Text style={styles.budget}>{formatPrice(r.maxPrice)}</Text>
            </View>
            <Text style={styles.criteria}>
              {[r.brand, r.model].filter(Boolean).join(' ') || 'Marka/model farketmez'}
              {r.minYear || r.maxYear ? ` · ${r.minYear ?? '…'}-${r.maxYear ?? '…'}` : ''}
              {r.maxMileage ? ` · ≤${new Intl.NumberFormat(runtimeLocaleTag()).format(r.maxMileage)} km` : ''}
            </Text>
            {r.note ? <Text style={styles.note}>{r.note}</Text> : null}
            <Pressable
              accessibilityLabel="Bu talebe aracımla teklif ver"
              onPress={() => router.push({ pathname: '/gallery/sell', params: { galleryId: r.galleryOwnerId, buyRequestId: r.id, maxPrice: String(r.maxPrice) } })}
              style={styles.respond}
            >
              <AppIcon name="right" size={14} color={colors.surface} />
              <Text style={styles.respondText}>Aracımla Teklif Ver</Text>
            </Pressable>
          </View>
        ))}
        {requestState.canLoadMore ? (
          <Pressable
            accessibilityLabel="Daha fazla alım talebi yükle"
            disabled={requestState.isLoadingMore}
            onPress={requestState.loadMore}
            style={styles.loadMore}
          >
            <Text style={styles.loadMoreText}>{requestState.isLoadingMore ? 'Yükleniyor…' : 'Daha fazla göster'}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  intro: { color: colors.muted, fontSize: 10, lineHeight: 15, marginBottom: spacing.lg },
  empty: { padding: spacing.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  emptyText: { color: colors.muted, fontSize: 9 },
  card: { padding: spacing.md, marginBottom: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  gallery: { color: colors.brandBlue, fontSize: 11, fontWeight: '900' },
  budget: { color: colors.ink, fontSize: 13, fontWeight: '900' },
  criteria: { color: colors.text, fontSize: 10, fontWeight: '600', marginTop: 6 },
  note: { color: colors.muted, fontSize: 9, marginTop: 4, lineHeight: 13 },
  respond: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 40, marginTop: spacing.md, backgroundColor: colors.brandBlue },
  respondText: { color: colors.surface, fontSize: 10, fontWeight: '900' },
  loadMore: { minHeight: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.surface },
  loadMoreText: { color: colors.brandBlue, fontSize: 10, fontWeight: '900' },
});
