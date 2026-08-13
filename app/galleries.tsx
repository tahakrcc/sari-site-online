import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { usePlayerGalleries } from '@/hooks/api';

const themeStyle: Record<string, { bg: string; fg: string }> = {
  official: { bg: colors.brandBlue, fg: colors.surface },
  midnight: { bg: '#25202B', fg: '#F4D66A' },
  heritage: { bg: '#5B4931', fg: '#FFF1D6' },
};

export default function GalleriesScreen() {
  const router = useRouter();
  const galleries = usePlayerGalleries();
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('tr-TR');
    if (!q) return galleries;
    return galleries.filter((g) => `${g.name} ${g.ownerName} ${g.username} ${g.city}`.toLocaleLowerCase('tr-TR').includes(q));
  }, [galleries, query]);

  return (
    <View style={styles.screen}>
      <MarketHeader title="Galeriler" compact onBack={() => router.back()} />
      <View style={styles.searchBar}>
        <AppIcon name="search" size={17} color={colors.muted} />
        <TextInput accessibilityLabel="Galeri ara" value={query} onChangeText={setQuery} placeholder="Galeri, oyuncu veya şehir ara" placeholderTextColor={colors.subtle} style={styles.input} />
      </View>
      <FlatList
        data={filtered}
        keyExtractor={(gallery) => gallery.ownerId}
        contentContainerStyle={styles.content}
        initialNumToRender={10}
        maxToRenderPerBatch={8}
        windowSize={7}
        ListHeaderComponent={<Text style={styles.count}>{filtered.length} galeri</Text>}
        renderItem={({ item: g }) => {
          const t = themeStyle[g.theme] ?? themeStyle.official;
          return (
            <Pressable accessibilityLabel={`${g.name} galerisini aç`} onPress={() => router.push(`/gallery/${g.ownerId}`)} style={styles.card}>
              <View style={[styles.logo, { backgroundColor: t.bg }]}><Text style={[styles.logoText, { color: t.fg }]}>{g.logoText ?? 'SS'}</Text></View>
              <View style={styles.copy}>
                <View style={styles.nameRow}><Text style={styles.name}>{g.name}</Text>{g.verified ? <AppIcon name="verified" size={13} color={colors.success} /> : null}</View>
                <Text style={styles.owner}>{g.ownerName} · @{g.username} · {g.city}</Text>
                <Text style={styles.stats}>Tier {g.tier} · Güven {g.trustScore} · ★ {g.rating.toFixed(1)} · {g.followerCount} takipçi</Text>
              </View>
              <AppIcon name="right" size={15} color={colors.subtle} />
            </Pressable>
          );
        }}
        ListEmptyComponent={<View style={styles.empty}><AppIcon name="shield" size={30} color={colors.subtle} /><Text style={styles.emptyTitle}>Galeri bulunamadı</Text><Text style={styles.emptyText}>Seviye 8 oyuncular galeri kurduğunda burada listelenir.</Text></View>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, margin: spacing.lg, marginBottom: 0, paddingHorizontal: spacing.md, height: 46, borderWidth: 1, borderColor: '#BFC2C4', backgroundColor: colors.surface },
  input: { flex: 1, height: '100%', color: colors.text, fontSize: 12 },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxxl },
  count: { color: colors.muted, fontSize: 9, fontWeight: '700', marginBottom: spacing.xs },
  card: { flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  logo: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.primary },
  logoText: { fontSize: 12, fontWeight: '900' },
  copy: { flex: 1, marginLeft: spacing.md },
  name: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  owner: { color: colors.muted, fontSize: 8, marginTop: 3 },
  stats: { color: colors.brandBlue, fontSize: 8, fontWeight: '700', marginTop: 4 },
  empty: { alignItems: 'center', padding: spacing.xxxl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  emptyTitle: { color: colors.ink, fontSize: 13, fontWeight: '700', marginTop: spacing.md },
  emptyText: { color: colors.muted, fontSize: 9, lineHeight: 14, textAlign: 'center', marginTop: 4 },
});
