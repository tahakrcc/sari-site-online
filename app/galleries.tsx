import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';

import { useSafeRouter } from '@/lib/navigation';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { ScreenState } from '@/components/ui/ScreenState';
import { colors, spacing } from '@/constants/theme';
import { usePlayerGalleriesState, usePreviousGarageContestWinner } from '@/hooks/api';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';

const themeStyle: Record<string, { bg: string; fg: string }> = {
  official: { bg: colors.brandBlue, fg: colors.surface },
  midnight: { bg: '#25202B', fg: '#F4D66A' },
  heritage: { bg: '#5B4931', fg: '#FFF1D6' },
};

export default function GalleriesScreen() {
  const router = useSafeRouter();
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 250);
  const galleryState = usePlayerGalleriesState(undefined, true, debouncedQuery);
  const galleries = galleryState.items;
  const champion = usePreviousGarageContestWinner();

  return (
    <ScreenSafeArea keyboardAvoiding style={styles.screen}>
      <MarketHeader title="Galeriler" compact onBack={() => router.back()} />
      <View style={styles.searchBar}>
        <AppIcon name="search" size={17} color={colors.muted} />
        <TextInput accessibilityLabel="Galeri ara" value={query} onChangeText={setQuery} placeholder="Galeri, oyuncu veya şehir ara" placeholderTextColor={colors.subtle} style={styles.input} />
      </View>
      <FlatList
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        data={galleries}
        keyExtractor={(gallery) => gallery.ownerId}
        contentContainerStyle={styles.content}
        initialNumToRender={10}
        maxToRenderPerBatch={8}
        windowSize={7}
        onEndReached={() => { if (galleryState.canLoadMore && !galleryState.isLoadingMore) galleryState.loadMore(); }}
        onEndReachedThreshold={0.35}
        ListHeaderComponent={
          <View>
            <Pressable accessibilityRole="button" accessibilityLabel="Şehirler Galeri" onPress={() => router.push('/gallery/district')} style={styles.requestsButton}>
            <AppIcon name="map" size={20} color={colors.brandBlue} /><View style={styles.requestsCopy}><Text style={styles.requestsTitle}>Şehirler Galeri</Text><Text style={styles.requestsSub}>İl seç, galerileri gez ve içeri gir</Text></View><AppIcon name="right" size={14} color={colors.subtle} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Galeri alım taleplerini gör"
              onPress={() => router.push('/buy-requests')}
              style={styles.requestsButton}
            >
              <AppIcon name="document" size={17} color={colors.brandBlue} />
              <View style={styles.requestsCopy}>
                <Text style={styles.requestsTitle}>Galeri Alım Talepleri</Text>
                <Text style={styles.requestsSub}>Galerilerin aradığı araçlar — uygun aracını sat</Text>
              </View>
              <AppIcon name="right" size={14} color={colors.subtle} />
            </Pressable>
            <Text style={styles.count}>{galleryState.canLoadMore || galleryState.isLoadingMore ? `${galleries.length} galeri yüklendi` : `${galleries.length} galeri`}</Text>
          </View>
        }
        renderItem={({ item: g }) => {
          const t = themeStyle[g.theme] ?? themeStyle.official;
          return (
            <Pressable accessibilityLabel={`${g.name} galerisini aç`} onPress={() => router.push(`/gallery/${g.ownerId}`)} style={styles.card}>
              <View style={[styles.logo, { backgroundColor: t.bg }]}><Text style={[styles.logoText, { color: t.fg }]}>{g.logoText ?? 'SA'}</Text></View>
              <View style={styles.copy}>
                <View style={styles.nameRow}>{champion && g.ownerId === champion.winnerPlayerId ? <Text style={styles.champion}>♛</Text> : null}<Text style={styles.name}>{g.name}</Text>{g.verified ? <AppIcon name="verified" size={13} color={colors.success} /> : null}</View>
                <Text style={styles.owner}>{g.city}</Text>
                <Text style={styles.stats}>Tier {g.tier} · Güven {g.trustScore} · ★ {g.rating.toFixed(1)} · {g.followerCount} takipçi</Text>
              </View>
              <AppIcon name="right" size={15} color={colors.subtle} />
            </Pressable>
          );
        }}
        ListFooterComponent={galleryState.isLoadingMore ? <ScreenState kind="loading" compact title="Daha fazla galeri yükleniyor" description="Keşif listesi genişletiliyor." /> : null}
        ListEmptyComponent={galleryState.isLoading || galleryState.isLoadingMore ? <ScreenState kind="loading" compact title="Galeriler yükleniyor" description="Galeri profilleri hazırlanıyor." /> : <View style={styles.empty}><AppIcon name="shield" size={30} color={colors.subtle} /><Text style={styles.emptyTitle}>{galleryState.canLoadMore ? 'Diğer sonuçlar yüklenebilir' : 'Galeri bulunamadı'}</Text><Text style={styles.emptyText}>{query.trim() ? 'Başka bir isim veya şehir deneyin.' : 'Seviye 25 oyuncular galeri kurduğunda burada listelenir.'}</Text>{galleryState.canLoadMore ? <Pressable onPress={galleryState.loadMore}><Text style={styles.requestsTitle}>Daha fazla galeri ara</Text></Pressable> : null}</View>}
      />
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, margin: spacing.lg, marginBottom: 0, paddingHorizontal: spacing.md, minHeight: 46, borderWidth: 1, borderColor: '#BFC2C4', backgroundColor: colors.surface },
  input: { flex: 1, height: '100%', color: colors.text, fontSize: 12 },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxxl },
  requestsButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, marginBottom: spacing.md, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 3, borderLeftColor: colors.brandBlue, backgroundColor: colors.surface },
  requestsCopy: { flex: 1 },
  requestsTitle: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  requestsSub: { color: colors.muted, fontSize: 9, marginTop: 3 },
  count: { color: colors.muted, fontSize: 9, fontWeight: '700', marginBottom: spacing.xs },
  card: { flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  logo: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.primary },
  logoText: { fontSize: 12, fontWeight: '900' },
  copy: { flex: 1, marginLeft: spacing.md },
  name: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  champion: { color: '#C69A2E', fontSize: 13, fontWeight: '900' },
  owner: { color: colors.muted, fontSize: 8, marginTop: 3 },
  stats: { color: colors.brandBlue, fontSize: 8, fontWeight: '700', marginTop: 4 },
  empty: { alignItems: 'center', padding: spacing.xxxl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  emptyTitle: { color: colors.ink, fontSize: 13, fontWeight: '700', marginTop: spacing.md },
  emptyText: { color: colors.muted, fontSize: 9, lineHeight: 14, textAlign: 'center', marginTop: 4 },
});
