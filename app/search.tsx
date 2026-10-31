import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { GalleryIdentityMark } from '@/components/gallery/GalleryIdentityMark';
import { useSafeRouter } from '@/lib/navigation';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { BottomTabBar } from '@/components/ui/BottomTabBar';
import { ScreenState } from '@/components/ui/ScreenState';
import { PlayerAvatar } from '@/components/ui/PlayerAvatar';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { usePlayerDirectoryState } from '@/hooks/api';
import { useGlobalSearchListings } from '@/hooks/useMarketData';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { Listing } from '@/types/market';
import { normalizeSearchText } from '@/shared/search';

type SearchRow =
  | { kind: 'header'; id: string; title: string; count: number; unit: string; hasMore: boolean; isPartial?: boolean }
  | { kind: 'vehicle'; id: string; item: Listing }
  | { kind: 'player'; id: string; item: ReturnType<typeof usePlayerDirectoryState>['items'][number] }
  | { kind: 'more'; id: string; section: 'vehicle' | 'player' };

export default function GlobalSearchScreen() {
  const router = useSafeRouter();
  const params = useLocalSearchParams<{ q?: string }>();
  const [query, setQuery] = useState((params.q ?? '').slice(0, 120));
  const deferredQuery = useDebouncedValue(query, 300);
  const normalized = normalizeSearchText(deferredQuery);
  const searchReady = normalized.length >= 2;
  const vehiclesState = useGlobalSearchListings(searchReady ? deferredQuery : '');
  const playerState = usePlayerDirectoryState(searchReady ? deferredQuery : '');
  const vehicleResults = vehiclesState.items;
  const playerResults = searchReady ? playerState.items : [];
  const initialLoading = searchReady && (vehiclesState.isLoading || playerState.isLoading);
  const total = vehicleResults.length + playerResults.length;
  const hasMore = vehiclesState.hasMore || playerState.canLoadMore || playerState.isLoadingMore;
  const resultSummary = !searchReady
    ? 'En az 2 karakterle akıllı arama yapın'
    : initialLoading
      ? `“${deferredQuery.trim()}” aranıyor`
      : vehiclesState.isPartial
        ? `İlk 100 ilanda ${vehicleResults.length} ilan · ${playerResults.length} oyuncu`
      : hasMore && total === 0
        ? `“${deferredQuery.trim()}” için diğer sayfalar aranabilir`
        : `“${deferredQuery.trim()}” için ${hasMore ? 'şu ana kadar ' : ''}${total} sonuç`;
  const rows = useMemo<SearchRow[]>(() => {
    if (!searchReady || initialLoading) return [];
    const result: SearchRow[] = [];
    if (vehicleResults.length || vehiclesState.hasMore || vehiclesState.isPartial) {
      result.push({ kind: 'header', id: 'header-vehicle', title: 'Vasıta', count: vehicleResults.length, unit: 'ilan', hasMore: vehiclesState.hasMore, isPartial: vehiclesState.isPartial });
      result.push(...vehicleResults.map((item) => ({ kind: 'vehicle' as const, id: `vehicle-${item.id}`, item })));
      if (vehiclesState.hasMore) result.push({ kind: 'more', id: 'more-vehicle', section: 'vehicle' });
    }
    if (playerResults.length || playerState.canLoadMore || playerState.isLoadingMore) {
      result.push({ kind: 'header', id: 'header-player', title: 'Oyuncular', count: playerResults.length, unit: 'oyuncu', hasMore: playerState.canLoadMore || playerState.isLoadingMore });
      result.push(...playerResults.map((item) => ({ kind: 'player' as const, id: `player-${item.id}`, item })));
      if (playerState.canLoadMore || playerState.isLoadingMore) result.push({ kind: 'more', id: 'more-player', section: 'player' });
    }
    return result;
  }, [initialLoading, playerResults, playerState.canLoadMore, playerState.isLoadingMore, searchReady, vehicleResults, vehiclesState.hasMore, vehiclesState.isPartial]);

  return <KeyboardAvoidingView style={styles.screen} behavior="padding" automaticOffset>
    <MarketHeader title="İlan ve Oyuncu Ara" compact onBack={() => router.back()} />
    <View style={styles.searchBar}><AppIcon name="search" size={18} color={colors.muted} /><TextInput accessibilityLabel="Akıllı ilan veya oyuncu araması" autoFocus={!params.q} value={query} onChangeText={setQuery} maxLength={120} placeholder="Marka, model, yıl, şehir, ilan no veya @kullanıcı" placeholderTextColor={colors.subtle} returnKeyType="search" autoCorrect={false} style={styles.input} />{query ? <Pressable accessibilityLabel="Aramayı temizle" onPress={() => setQuery('')} style={styles.clear}><Text style={styles.clearText}>TEMİZLE</Text></Pressable> : null}</View>
    <View style={styles.resultStrip}><View style={styles.resultCopy}><Text style={styles.resultText}>{resultSummary}</Text><Text style={styles.searchHint}>Marka yazmadan model de ara: R25 veya MT07.</Text></View>{searchReady ? <Pressable accessibilityLabel="Aramayı detaylı filtrelerle aç" onPress={() => router.push({ pathname: '/listings', params: { q: deferredQuery.trim() } })} style={styles.detailButton}><AppIcon name="filter" size={14} color={colors.brandBlue} /><Text style={styles.detailButtonText}>DETAYLI</Text></Pressable> : null}</View>
    <FlatList<SearchRow>
      key={searchReady ? normalized : ''}
      data={rows}
      keyExtractor={(item) => item.id}
      // Loading more vehicles inserts rows before the player section. Keep the
      // visible player anchored while the section above it grows.
      maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      ListEmptyComponent={!searchReady ? <View style={styles.empty}><AppIcon name="search" size={32} color={colors.subtle} /><Text style={styles.emptyTitle}>Ne aradığınızı yazın</Text><Text style={styles.emptyText}>Örnek: “2020 BMW otomatik İstanbul” veya “@kullanıcı”.</Text></View> : initialLoading ? <ScreenState kind="loading" compact title="Sonuçlar aranıyor" description="İlan ve oyuncu bilgileri yükleniyor." /> : <View style={styles.empty}><AppIcon name="search" size={32} color={colors.subtle} /><Text style={styles.emptyTitle}>Sonuç bulunamadı</Text><Text style={styles.emptyText}>Yazımı sadeleştirin veya detaylı filtreleri kullanın.</Text></View>}
      renderItem={({ item: row }) => {
        if (row.kind === 'header') return <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>{row.title}</Text><Text style={styles.sectionCount}>{row.isPartial ? `İlk 100 ilanda ${row.count} ${row.unit}` : row.hasMore && row.count === 0 ? 'Diğer sayfalarda ara' : `${row.hasMore ? 'Şu ana kadar ' : ''}${row.count} ${row.unit}`}</Text></View>;
        if (row.kind === 'more') {
          const vehicleSection = row.section === 'vehicle';
          const loading = vehicleSection ? vehiclesState.isLoadingMore : playerState.isLoadingMore;
          const load = vehicleSection ? vehiclesState.loadMore : playerState.loadMore;
          const label = vehicleSection ? 'DAHA FAZLA İLAN' : 'DAHA FAZLA OYUNCU';
          return loading ? <ScreenState kind="loading" compact title={vehicleSection ? 'İlanlar yükleniyor' : 'Oyuncular yükleniyor'} /> : <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={load} style={styles.loadMore}><Text style={styles.loadMoreText}>{label}</Text></Pressable>;
        }
        if (row.kind === 'player') {
          const player = row.item;
          return <Pressable accessibilityLabel={`${player.gallery?.name ?? player.displayName} profilini aç`} onPress={() => router.push(player.gallery ? `/gallery/${player.id}` : `/player/${player.id}`)} style={styles.playerResult}>{player.gallery ? <GalleryIdentityMark name={player.gallery.name} logoText={player.gallery.logoText} size={58} /> : <PlayerAvatar style={player.avatarStyle} frame={player.profileFrame} size={58} />}<View style={styles.copy}><Text style={styles.playerName}>{player.gallery?.name ?? player.displayName}</Text><Text style={styles.playerUsername}>{player.gallery ? "Galeri" : `@${player.username}`} · {player.city}</Text><Text style={styles.playerMeta}>Seviye {player.level} · ★ {player.rating.toFixed(1)} · {player.followerCount} takipçi</Text></View><AppIcon name="right" size={16} color={colors.subtle} /></Pressable>;
        }
        const item = row.item; return <Pressable accessibilityLabel={`${item.title ?? `${item.brand} ${item.model}`} ilanını aç`} onPress={() => router.push(`/listing/${item.id}`)} style={styles.result}><VehiclePhoto photoUrls={item.photoUrls} model3d={item.model3d} label="VASITA" style={styles.visual} /><View style={styles.copy}><Text style={styles.title} numberOfLines={2}>{item.title ?? `${item.brand} ${item.model} ${item.trim}`}</Text><Text style={styles.meta}>{item.year} · {item.fuel} · {item.transmission}</Text><Text style={styles.location}>{item.location}</Text></View><Text style={styles.price}>{formatPrice(item.price)}</Text></Pressable>;
      }}
    />
    <BottomTabBar />
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, searchBar: { minHeight: 50, flexDirection: 'row', alignItems: 'center', margin: spacing.md, marginBottom: 0, paddingLeft: spacing.md, borderWidth: 1, borderColor: '#BFC2C4', backgroundColor: colors.surface }, input: { flex: 1, minHeight: 50, paddingHorizontal: spacing.sm, color: colors.text, fontSize: 10 }, clear: { alignSelf: 'stretch', minHeight: 50, justifyContent: 'center', paddingHorizontal: spacing.md }, clearText: { color: colors.brandBlue, fontSize: 7, fontWeight: '900' },
  resultStrip: { minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: '#EBEBEB' }, resultCopy: { flex: 1, minWidth: 0 }, resultText: { color: colors.muted, fontSize: 8, fontWeight: '800' }, searchHint: { color: colors.subtle, fontSize: 7, marginTop: 3 }, detailButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm }, detailButtonText: { color: colors.brandBlue, fontSize: 7, fontWeight: '900' }, content: { paddingHorizontal: spacing.lg, paddingBottom: 90 }, sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.lg, marginBottom: spacing.sm }, sectionTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' }, sectionCount: { color: colors.brandBlue, fontSize: 8, fontWeight: '800' },
  result: { minHeight: 104, flexDirection: 'row', alignItems: 'center', padding: spacing.sm, borderWidth: 1, borderBottomWidth: 0, borderColor: colors.border, backgroundColor: colors.surface }, visual: { width: 82, height: 82, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E9EBEE' }, copy: { flex: 1, alignSelf: 'stretch', justifyContent: 'center', paddingHorizontal: spacing.md }, title: { color: colors.text, fontSize: 9, lineHeight: 13, fontWeight: '900' }, meta: { color: colors.muted, fontSize: 7, marginTop: 5 }, location: { color: colors.brandBlue, fontSize: 7, fontWeight: '700', marginTop: 6 }, priceWrap: { width: 75, alignItems: 'flex-end' }, price: { width: 78, color: colors.brandBlue, fontSize: 9, fontWeight: '900', textAlign: 'right' }, suffix: { color: colors.muted, fontSize: 6, marginTop: 3 },
  playerResult: { minHeight: 82, flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderWidth: 1, borderBottomWidth: 0, borderColor: colors.border, backgroundColor: colors.surface },
  playerName: { color: colors.ink, fontSize: 11, fontWeight: '900' },
  playerUsername: { color: colors.muted, fontSize: 8, marginTop: 4 },
  playerMeta: { color: colors.brandBlue, fontSize: 8, fontWeight: '700', marginTop: 5 },
  playerGallery: { color: colors.ink, fontSize: 7, fontWeight: '700', marginTop: 4 },
  empty: { alignItems: 'center', paddingVertical: 70 }, emptyTitle: { color: colors.ink, fontSize: 13, fontWeight: '900', marginTop: spacing.md }, emptyText: { color: colors.muted, fontSize: 8, marginTop: 5 },
  loadMore: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: spacing.lg, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.surface },
  loadMoreText: { color: colors.brandBlue, fontSize: 9, fontWeight: '900' },
});
