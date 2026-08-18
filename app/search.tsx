import { runtimeLocaleTag } from '@/lib/runtimeLocale';

import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { BottomTabBar } from '@/components/ui/BottomTabBar';
import { ScreenState } from '@/components/ui/ScreenState';
import { PlayerAvatar } from '@/components/ui/PlayerAvatar';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { usePlayerDirectoryState } from '@/hooks/api';
import { useAllListingsState } from '@/hooks/useMarketData';
import { Listing } from '@/types/market';

type SearchRow =
  | { kind: 'header'; id: string; title: string; count: number; unit: string }
  | { kind: 'vehicle'; id: string; item: Listing }
  | { kind: 'player'; id: string; item: ReturnType<typeof usePlayerDirectoryState>['items'][number] };

export default function GlobalSearchScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string }>();
  const vehiclesState = useAllListingsState();
  const playerState = usePlayerDirectoryState();
  const vehicles = vehiclesState.items;
  const [query, setQuery] = useState(params.q ?? '');
  const normalized = query.trim().toLocaleLowerCase(runtimeLocaleTag());

  const vehicleResults = useMemo(() => {
    return vehicles.filter((item) => !normalized || `${item.brand} ${item.model} ${item.trim} ${item.categoryLabel} ${item.location} ${item.id}`.toLocaleLowerCase(runtimeLocaleTag()).includes(normalized));
  }, [normalized, vehicles]);
  const playerResults = useMemo(() => {
    if (!normalized) return [];
    return playerState.items.filter((player) =>
      `${player.displayName} @${player.username} ${player.city} ${player.gallery?.name ?? ''}`
        .toLocaleLowerCase(runtimeLocaleTag())
        .includes(normalized),
    );
  }, [normalized, playerState.items]);
  const total = vehicleResults.length + playerResults.length;
  const rows = useMemo<SearchRow[]>(() => {
    const result: SearchRow[] = [];
    if (vehicleResults.length) {
      result.push({ kind: 'header', id: 'header-vehicle', title: 'Vasıta', count: vehicleResults.length, unit: 'ilan' });
      result.push(...vehicleResults.map((item) => ({ kind: 'vehicle' as const, id: `vehicle-${item.id}`, item })));
    }
    if (playerResults.length) {
      result.push({ kind: 'header', id: 'header-player', title: 'Oyuncular', count: playerResults.length, unit: 'oyuncu' });
      result.push(...playerResults.map((item) => ({ kind: 'player' as const, id: `player-${item.id}`, item })));
    }
    return result;
  }, [playerResults, vehicleResults]);

  return <View style={styles.screen}>
    <MarketHeader title="İlan ve Oyuncu Ara" compact onBack={() => router.back()} />
    <View style={styles.searchBar}><AppIcon name="search" size={18} color={colors.muted} /><TextInput accessibilityLabel="İlan veya oyuncu ara" autoFocus={!params.q} value={query} onChangeText={setQuery} placeholder="İlan, marka, isim veya @kullanıcı adı" placeholderTextColor={colors.subtle} style={styles.input} /><Pressable accessibilityLabel="Aramayı temizle" onPress={() => setQuery('')} style={styles.clear}><Text style={styles.clearText}>TEMİZLE</Text></Pressable></View>
    <View style={styles.resultStrip}><Text style={styles.resultText}>{normalized ? `“${query.trim()}” için ` : ''}{total} sonuç bulundu</Text></View>
    <FlatList<SearchRow>
      data={rows}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      ListEmptyComponent={vehiclesState.isLoading || playerState.isLoading ? <ScreenState kind="loading" compact title="Sonuçlar aranıyor" description="İlan ve oyuncu bilgileri yükleniyor." /> : <View style={styles.empty}><AppIcon name="search" size={32} color={colors.subtle} /><Text style={styles.emptyTitle}>Sonuç bulunamadı</Text><Text style={styles.emptyText}>İlan bilgisini veya kullanıcı adını değiştirin.</Text></View>}
      renderItem={({ item: row }) => {
        if (row.kind === 'header') return <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>{row.title}</Text><Text style={styles.sectionCount}>{row.count} {row.unit}</Text></View>;
        if (row.kind === 'player') {
          const player = row.item;
          return <Pressable accessibilityLabel={`${player.displayName} profilini aç`} onPress={() => router.push(`/player/${player.id}`)} style={styles.playerResult}><PlayerAvatar style={player.avatarStyle} frame={player.profileFrame} size={58} /><View style={styles.copy}><Text style={styles.playerName}>{player.displayName}</Text><Text style={styles.playerUsername}>@{player.username} · {player.city}</Text><Text style={styles.playerMeta}>Seviye {player.level} · ★ {player.rating.toFixed(1)} · {player.followerCount} takipçi</Text>{player.gallery ? <Text style={styles.playerGallery}>{player.gallery.name}</Text> : null}</View><AppIcon name="right" size={16} color={colors.subtle} /></Pressable>;
        }
        const item = row.item; return <Pressable accessibilityLabel={`${item.brand} ${item.model} ilanını aç`} onPress={() => router.push(`/listing/${item.id}`)} style={styles.result}><View style={styles.visual}><Text style={styles.visualLabel}>VASITA</Text><Text style={styles.visualMark}>{item.brand.slice(0, 2).toLocaleUpperCase(runtimeLocaleTag())}</Text></View><View style={styles.copy}><Text style={styles.title} numberOfLines={2}>{item.brand} {item.model} {item.trim}</Text><Text style={styles.meta}>{item.year} · {item.fuel} · {item.transmission}</Text><Text style={styles.location}>{item.location}</Text></View><Text style={styles.price}>{formatPrice(item.price)}</Text></Pressable>;
      }}
    />
    <BottomTabBar />
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, searchBar: { height: 50, flexDirection: 'row', alignItems: 'center', margin: spacing.md, marginBottom: 0, paddingLeft: spacing.md, borderWidth: 1, borderColor: '#BFC2C4', backgroundColor: colors.surface }, input: { flex: 1, height: '100%', paddingHorizontal: spacing.sm, color: colors.text, fontSize: 10 }, clear: { height: '100%', justifyContent: 'center', paddingHorizontal: spacing.md }, clearText: { color: colors.brandBlue, fontSize: 7, fontWeight: '900' },
  resultStrip: { minHeight: 35, justifyContent: 'center', paddingHorizontal: spacing.lg, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: '#EBEBEB' }, resultText: { color: colors.muted, fontSize: 8, fontWeight: '800' }, content: { paddingHorizontal: spacing.lg, paddingBottom: 90 }, sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.lg, marginBottom: spacing.sm }, sectionTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' }, sectionCount: { color: colors.brandBlue, fontSize: 8, fontWeight: '800' },
  result: { minHeight: 104, flexDirection: 'row', alignItems: 'center', padding: spacing.sm, borderWidth: 1, borderBottomWidth: 0, borderColor: colors.border, backgroundColor: colors.surface }, visual: { width: 82, height: 82, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E9EBEE' }, visualLabel: { position: 'absolute', left: 5, top: 5, color: colors.subtle, fontSize: 5, fontWeight: '900' }, visualMark: { color: '#39424A', fontSize: 20, fontWeight: '300' }, copy: { flex: 1, alignSelf: 'stretch', justifyContent: 'center', paddingHorizontal: spacing.md }, title: { color: colors.text, fontSize: 9, lineHeight: 13, fontWeight: '900' }, meta: { color: colors.muted, fontSize: 7, marginTop: 5 }, location: { color: colors.brandBlue, fontSize: 7, fontWeight: '700', marginTop: 6 }, priceWrap: { width: 75, alignItems: 'flex-end' }, price: { width: 78, color: colors.brandBlue, fontSize: 9, fontWeight: '900', textAlign: 'right' }, suffix: { color: colors.muted, fontSize: 6, marginTop: 3 },
  playerResult: { minHeight: 82, flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderWidth: 1, borderBottomWidth: 0, borderColor: colors.border, backgroundColor: colors.surface },
  playerName: { color: colors.ink, fontSize: 11, fontWeight: '900' },
  playerUsername: { color: colors.muted, fontSize: 8, marginTop: 4 },
  playerMeta: { color: colors.brandBlue, fontSize: 8, fontWeight: '700', marginTop: 5 },
  playerGallery: { color: colors.ink, fontSize: 7, fontWeight: '700', marginTop: 4 },
  empty: { alignItems: 'center', paddingVertical: 70 }, emptyTitle: { color: colors.ink, fontSize: 13, fontWeight: '900', marginTop: spacing.md }, emptyText: { color: colors.muted, fontSize: 8, marginTop: 5 },
});
