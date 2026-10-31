import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { GalleryIdentityMark } from '@/components/gallery/GalleryIdentityMark';
import { useSafeRouter } from '@/lib/navigation';

import { type Href } from 'expo-router';
import { usePlayerStore } from '@/store/player';
import { isAdminRole } from '@/shared/roles';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { PlayerAvatar } from '@/components/ui/PlayerAvatar';
import { ScreenState } from '@/components/ui/ScreenState';
import { colors, radius, spacing } from '@/constants/theme';
import { usePlayerDirectoryState } from '@/hooks/api';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';

export default function PlayersScreen() {
  const role = usePlayerStore(state => state.player.role);
  const canBrowse = isAdminRole(role);
  const router = useSafeRouter();
  const [query, setQuery] = useState('');
  const deferredQuery = useDebouncedValue(query, 250);
  const searching = query.trim().length >= 2;
  const searchText = searching && deferredQuery.trim().length >= 2 ? deferredQuery : '';
  const directory = usePlayerDirectoryState(searchText, canBrowse);
  const players = query.trim() && !searchText ? [] : directory.items;

  return (
    <ScreenSafeArea keyboardAvoiding style={styles.screen}>
      <MarketHeader title={canBrowse ? "Oyuncular" : "Arkadaş ara"} compact onBack={() => router.back()} />
      <View style={styles.searchBar}>
        <AppIcon name="search" size={17} color={colors.muted} />
        <TextInput
          accessibilityLabel="Oyuncu ara"
          value={query}
          onChangeText={setQuery}
          placeholder="İsim, kullanıcı adı, şehir veya galeri ara"
          placeholderTextColor={colors.subtle}
          style={styles.input}
        />
      </View>
      <FlatList
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        data={players}
        keyExtractor={(player) => player.id}
        contentContainerStyle={styles.content}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={7}
        onEndReached={() => { if (directory.canLoadMore && !directory.isLoadingMore) directory.loadMore(); }}
        onEndReachedThreshold={0.35}
        ListHeaderComponent={
          <View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Liderlik tablosunu aç"
              onPress={() => router.push('/leaderboard' as Href)}
              style={({ pressed }) => [styles.leaderboardLink, pressed && styles.pressed]}
            >
              <AppIcon name="rare" size={18} color={colors.brandBlue} />
              <View style={styles.leaderboardCopy}>
                <Text style={styles.leaderboardTitle}>Liderlik Tablosu</Text>
                <Text style={styles.leaderboardText}>Kâr, hacim, satış ve seviyede en iyiler</Text>
              </View>
              <AppIcon name="right" size={15} color={colors.subtle} />
            </Pressable>
            <Text style={styles.count}>
              {query.trim()
                ? !searchText ? 'Aramak için en az 2 karakter yaz' : `${directory.canLoadMore || directory.isLoadingMore ? 'En az ' : ''}${players.length} sonuç`
                : !canBrowse ? 'Arkadaşını bulmak için en az 2 karakter yaz' : directory.total == null
                  ? 'Oyuncu sayısı hesaplanıyor'
                  : `Toplam ${directory.total.toLocaleString('tr-TR')} oyuncu`}
            </Text>
          </View>
        }
        renderItem={({ item: player }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${player.gallery?.name ?? player.displayName} profilini aç`}
            onPress={() => router.push(player.gallery ? `/gallery/${player.id}` : `/player/${player.id}`)}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}
          >
            {player.gallery ? <GalleryIdentityMark name={player.gallery.name} logoText={player.gallery.logoText} size={54} /> : <PlayerAvatar
              style={player.avatarStyle}
              frame={player.profileFrame}
              size={54}
            />}
            <View style={styles.copy}>
              <View style={styles.nameRow}>
                <Text style={styles.name} numberOfLines={1}>
                  {player.gallery?.name ?? player.displayName}
                </Text>
                {player.gallery ? (
                  <View style={styles.galleryBadge}>
                    <Text style={styles.galleryBadgeText}>GALERİ</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.username} numberOfLines={1}>
                {player.gallery ? "Galeri" : `@${player.username}`} · {player.city}
              </Text>
              <Text style={styles.stats} numberOfLines={1}>
                Seviye {player.level} · ★ {player.rating.toFixed(1)} · {player.followerCount} takipçi
              </Text>
            </View>
            <AppIcon name="right" size={16} color={colors.subtle} />
          </Pressable>
        )}
        ListEmptyComponent={
          directory.isLoading ? (
            <ScreenState
              kind="loading"
              compact
              title="Oyuncular yükleniyor"
              description="Topluluk profilleri hazırlanıyor."
            />
          ) : (
            <ScreenState
              kind="empty"
              compact
              icon="profile"
              title={!canBrowse && !query ? "Arkadaş ara" : "Oyuncu bulunamadı"}
              description={query.trim().length === 1 ? 'Oyuncu aramak için bir harf daha yaz.' : query ? 'Aramana uygun bir oyuncu yok.' : !canBrowse ? 'İsim veya kullanıcı adıyla ara.' : 'Henüz başka bir oyuncu bulunmuyor.'}
            />
          )
        }
        ListFooterComponent={directory.isLoadingMore ? <ScreenState kind="loading" compact title="Daha fazla oyuncu yükleniyor" /> : null}
      />
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  searchBar: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    margin: spacing.lg,
    marginBottom: 0,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  input: { flex: 1, height: '100%', color: colors.text, fontSize: 12 },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxxl },
  leaderboardLink: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, marginBottom: spacing.sm, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F1F7FA' },
  leaderboardCopy: { flex: 1, minWidth: 0 },
  leaderboardTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  leaderboardText: { color: colors.muted, fontSize: 8, marginTop: 3 },
  count: { marginBottom: spacing.xs, color: colors.muted, fontSize: 9, fontWeight: '700' },
  card: {
    minHeight: 82,
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  pressed: { opacity: 0.7 },
  copy: { flex: 1, marginLeft: spacing.md, paddingRight: spacing.sm },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { flexShrink: 1, color: colors.ink, fontSize: 13, fontWeight: '900' },
  username: { marginTop: 3, color: colors.muted, fontSize: 9 },
  stats: { marginTop: 5, color: colors.brandBlue, fontSize: 8, fontWeight: '700' },
  galleryName: { marginTop: 4, color: colors.ink, fontSize: 8, fontWeight: '700' },
  galleryBadge: { paddingHorizontal: 6, paddingVertical: 3, backgroundColor: colors.primary },
  galleryBadgeText: { color: colors.ink, fontSize: 6, fontWeight: '900' },
});
