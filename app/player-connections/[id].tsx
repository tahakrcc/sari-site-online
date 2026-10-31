import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { GalleryIdentityMark } from '@/components/gallery/GalleryIdentityMark';
import { useSafeRouter } from '@/lib/navigation';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { PlayerAvatar } from '@/components/ui/PlayerAvatar';
import { ScreenState } from '@/components/ui/ScreenState';
import { colors, radius, spacing } from '@/constants/theme';
import { usePlayerConnections, usePlayerConnectionsPage } from '@/hooks/api';

export default function PlayerConnectionsScreen() {
  const router = useSafeRouter();
  const params = useLocalSearchParams<{ id: string; tab?: string }>();
  const [tab, setTab] = useState<'followers' | 'following'>(
    params.tab === 'following' ? 'following' : 'followers',
  );
  const connections = usePlayerConnections(params.id);
  const connectionPage = usePlayerConnectionsPage(params.id, tab);

  if (connections === undefined) {
    return (
      <ScreenSafeArea style={styles.screen}>
        <MarketHeader title="Takip Bağlantıları" compact onBack={() => router.back()} />
        <ScreenState kind="loading" title="Oyuncular yükleniyor" />
      </ScreenSafeArea>
    );
  }
  if (!connections) {
    return (
      <ScreenSafeArea style={styles.screen}>
        <MarketHeader title="Takip Bağlantıları" compact onBack={() => router.back()} />
        <ScreenState
          kind="empty"
          icon="lock"
          title="Bu liste görüntülenemez"
          description="Takipçi ve takip listeleri yalnızca kişinin kendi profilinde görünür."
        />
      </ScreenSafeArea>
    );
  }

  const people = connectionPage.items;
  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title={connections.displayName} compact onBack={() => router.back()} />
      <View style={styles.tabs}>
        <ConnectionTab
          label="Takipçiler"
          count={connections.followerCount}
          active={tab === 'followers'}
          onPress={() => setTab('followers')}
        />
        <ConnectionTab
          label="Takip Edilenler"
          count={connections.followingCount}
          active={tab === 'following'}
          onPress={() => setTab('following')}
        />
      </View>
      <FlatList
        data={people}
        keyExtractor={(player) => player.id}
        contentContainerStyle={styles.content}
        onEndReached={() => { if (connectionPage.canLoadMore && !connectionPage.isLoadingMore) connectionPage.loadMore(); }}
        onEndReachedThreshold={0.35}
        renderItem={({ item: player }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${player.galleryName ?? player.displayName} profilini aç`}
            onPress={() => router.push(player.galleryName ? `/gallery/${player.id}` : `/player/${player.id}`)}
            style={({ pressed }) => [styles.person, pressed && styles.pressed]}
          >
            {player.galleryName ? <GalleryIdentityMark name={player.galleryName} logoText={player.galleryLogoText} size={50} /> : <PlayerAvatar style={player.avatarStyle} frame={player.profileFrame} size={50} />}
            <View style={styles.copy}>
              <Text style={styles.name}>{player.galleryName ?? player.displayName}</Text>
              <Text style={styles.username}>{player.galleryName ? "Galeri" : `@${player.username}`} · {player.city}</Text>
              <Text style={styles.meta}>
                Seviye {player.level} · {player.followerCount} takipçi
              </Text>
            </View>
            <AppIcon name="right" size={16} color={colors.subtle} />
          </Pressable>
        )}
        ListEmptyComponent={
          <ScreenState
            kind={connectionPage.isLoading ? 'loading' : 'empty'}
            compact
            icon="profile"
            title={connectionPage.isLoading ? 'Oyuncular yükleniyor' : tab === 'followers' ? 'Henüz takipçisi yok' : 'Henüz kimseyi takip etmiyor'}
          />
        }
        ListFooterComponent={connectionPage.isLoadingMore ? <ScreenState kind="loading" compact title="Daha fazla oyuncu yükleniyor" /> : null}
      />
    </ScreenSafeArea>
  );
}

function ConnectionTab({ label, count, active, onPress }: { label: string; count: number; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.tab, active && styles.tabActive]}
    >
      <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
      <Text style={[styles.tabCount, active && styles.tabTextActive]}>{count}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  tab: { flex: 1, minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: colors.primary },
  tabText: { color: colors.muted, fontSize: 10, fontWeight: '800' },
  tabTextActive: { color: colors.ink },
  tabCount: { minWidth: 22, paddingHorizontal: 6, paddingVertical: 3, borderRadius: radius.sm, overflow: 'hidden', color: colors.muted, fontSize: 8, fontWeight: '900', textAlign: 'center', backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxxl },
  person: { minHeight: 74, flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface },
  pressed: { opacity: 0.7 },
  copy: { flex: 1, marginLeft: spacing.md, paddingRight: spacing.sm },
  name: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  username: { marginTop: 3, color: colors.muted, fontSize: 8 },
  meta: { marginTop: 5, color: colors.brandBlue, fontSize: 8, fontWeight: '700' },
});
