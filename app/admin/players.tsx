import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';

import { AppIcon } from '@/components/ui/AppIcon';
import { AdminSection, AdminShell } from '@/components/admin/AdminShell';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useAdminPlayers } from '@/hooks/api';

// Tüm oyuncular: arama + hızlı bakış. Satıra dokununca oyuncu yönetim ekranı açılır.
export default function AdminPlayersScreen() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const players = useAdminPlayers(search);

  if (players === undefined) return <AdminShell title="Oyuncular" loading />;
  if (players === null) return <AdminShell title="Oyuncular" denied />;

  return (
    <AdminShell title="Oyuncular">
      <View style={styles.searchBar}>
        <AppIcon name="search" size={16} color={colors.muted} />
        <TextInput
          accessibilityLabel="Oyuncu ara"
          value={search}
          onChangeText={setSearch}
          placeholder="Ad, kullanıcı adı, şehir veya galeri ara"
          placeholderTextColor={colors.subtle}
          style={styles.searchInput}
        />
        {search ? (
          <Pressable accessibilityLabel="Aramayı temizle" onPress={() => setSearch('')} style={styles.clear}>
            <AppIcon name="close" size={14} color={colors.subtle} />
          </Pressable>
        ) : null}
      </View>

      <AdminSection title={`${players.length} oyuncu`} hint="Bakiyeye göre sıralı. Yönetmek için bir oyuncuya dokun.">
        {players.map((player) => (
          <Pressable
            key={player.id}
            accessibilityLabel={`${player.displayName} hesabını yönet`}
            onPress={() => router.push(`/admin/player/${player.id}`)}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
          >
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{player.displayName.slice(0, 2).toLocaleUpperCase('tr-TR')}</Text>
            </View>
            <View style={styles.copy}>
              <View style={styles.titleRow}>
                <Text style={styles.name} numberOfLines={1}>{player.displayName}</Text>
                {player.role === 'admin' ? <Text style={styles.adminTag}>ADMIN</Text> : null}
                {player.galleryName ? <Text style={styles.galleryTag}>GALERİ</Text> : null}
              </View>
              <Text style={styles.meta} numberOfLines={1}>
                @{player.username} · {player.city} · Sv {player.level} {player.levelTitle}
              </Text>
              <Text style={styles.stats}>
                {player.saleCount} satış · {player.purchaseCount} alım
                {player.reservedBalance > 0 ? ` · ${formatPrice(player.reservedBalance)} bloke` : ''}
              </Text>
            </View>
            <View style={styles.right}>
              <Text style={styles.balance}>{formatPrice(player.balance)}</Text>
              <AppIcon name="right" size={14} color={colors.subtle} />
            </View>
          </Pressable>
        ))}
        {players.length === 0 ? <Text style={styles.empty}>Aramanla eşleşen oyuncu bulunamadı.</Text> : null}
      </AdminSection>
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  searchBar: { height: 46, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  searchInput: { flex: 1, height: '100%', paddingHorizontal: spacing.sm, color: colors.text, fontSize: 11 },
  clear: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  row: { minHeight: 68, flexDirection: 'row', alignItems: 'center', padding: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FAFCFD' },
  rowPressed: { opacity: 0.7 },
  avatar: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: colors.ink },
  avatarText: { color: colors.primary, fontSize: 11, fontWeight: '900' },
  copy: { flex: 1, minWidth: 0, marginLeft: spacing.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  name: { flexShrink: 1, color: colors.ink, fontSize: 11, fontWeight: '900' },
  adminTag: { paddingHorizontal: 5, paddingVertical: 2, overflow: 'hidden', color: colors.surface, fontSize: 6, fontWeight: '900', backgroundColor: colors.danger },
  galleryTag: { paddingHorizontal: 5, paddingVertical: 2, overflow: 'hidden', color: colors.primaryDark, fontSize: 6, fontWeight: '900', backgroundColor: '#FFF2A8' },
  meta: { color: colors.muted, fontSize: 8, marginTop: 3 },
  stats: { color: colors.subtle, fontSize: 8, marginTop: 3 },
  right: { alignItems: 'flex-end', gap: 4 },
  balance: { color: colors.brandBlue, fontSize: 11, fontWeight: '900' },
  empty: { color: colors.muted, fontSize: 10, textAlign: 'center', paddingVertical: spacing.lg },
});
