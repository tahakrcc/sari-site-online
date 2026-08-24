import { useState } from 'react';
import { View, StyleSheet, ActivityIndicator, Pressable, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AdminShell } from '@/components/admin/AdminShell';
import { useAdminListings, useAdminPanelMutations } from '@/hooks/api/useAdminPanel';
import { colors, radius, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { AppIcon } from '@/components/ui/AppIcon';
import { LocalizedTextInput } from '@/components/ui/LocalizedTextInput';

export default function AdminListingsScreen() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [brand, setBrand] = useState('Tümü');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');

  const listings = useAdminListings(search, brand, sort);
  const { removeListing, systemBuyListing } = useAdminPanelMutations();

  const handleRemove = (gameId: string, title: string) => {
    Alert.prompt(
      'İlanı Kaldır',
      `${title} ilanını sistemden kaldırmak istediğine emin misin? Nedenini yazabilirsin:`,
      [
        { text: 'İptal', style: 'cancel' },
        {
          text: 'Kaldır',
          style: 'destructive',
          onPress: async (note?: string) => {
            try {
              await removeListing({ listingGameId: gameId, note });
            } catch (error: any) {
              Alert.alert('Hata', error.message);
            }
          },
        },
      ]
    );
  };

  const handleSystemBuy = (gameId: string, title: string, price: number) => {
    Alert.prompt(
      'Sistem Olarak Satın Al',
      `${title} ilanını Sistem Bayi olarak ${formatPrice(price)} ₺'ye satın alacaksın. Bu işlem piyasaya nakit enjekte edecektir. Not ekleyebilirsin:`,
      [
        { text: 'İptal', style: 'cancel' },
        {
          text: 'Satın Al',
          onPress: async (note?: string) => {
            try {
              await systemBuyListing({ listingGameId: gameId, note });
            } catch (error: any) {
              Alert.alert('Hata', error.message);
            }
          },
        },
      ]
    );
  };

  return (
    <AdminShell title="İlan Yönetimi">
      <View style={styles.filters}>
        <LocalizedTextInput
          style={styles.searchInput}
          placeholder="İlan ara..."
          value={search}
          onChangeText={setSearch}
        />
        
        <View style={styles.row}>
          <Pressable
            style={[styles.filterBtn, sort === 'newest' && styles.filterBtnActive]}
            onPress={() => setSort('newest')}
          >
            <Text style={[styles.filterBtnText, sort === 'newest' && styles.filterBtnTextActive]}>En Yeni</Text>
          </Pressable>
          <Pressable
            style={[styles.filterBtn, sort === 'oldest' && styles.filterBtnActive]}
            onPress={() => setSort('oldest')}
          >
            <Text style={[styles.filterBtnText, sort === 'oldest' && styles.filterBtnTextActive]}>En Eski</Text>
          </Pressable>
        </View>
      </View>

      {!listings ? (
        <ActivityIndicator color={colors.brandBlue} style={{ marginTop: 40 }} />
      ) : listings.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>Aktif ilan bulunamadı.</Text>
        </View>
      ) : (
        <View style={styles.list}>
          {listings?.map((l: any) => (
            <View key={l.id} style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.title}>{l.title}</Text>
                <Text style={styles.price}>{formatPrice(l.price)}</Text>
              </View>
              
              <View style={styles.cardBody}>
                <Text style={styles.meta}>Satıcı: {l.sellerName}</Text>
                <Text style={styles.meta}>Tarih: {new Date(l.publishedAt).toLocaleDateString('tr-TR')}</Text>
              </View>

              <View style={styles.actions}>
                <Pressable style={styles.actionBtn} onPress={() => handleSystemBuy(l.gameId, l.title, l.price)}>
                  <AppIcon name="rare" size={16} color={colors.brandBlue} />
                  <Text style={styles.actionBtnText}>Satın Al (Sistem)</Text>
                </Pressable>
                
                <Pressable style={[styles.actionBtn, styles.actionBtnDanger]} onPress={() => handleRemove(l.gameId, l.title)}>
                  <AppIcon name="close" size={16} color={colors.danger} />
                  <Text style={styles.actionBtnDangerText}>Kaldır</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      )}
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  filters: { gap: spacing.md, marginBottom: spacing.md },
  searchInput: { height: 44, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: spacing.md, backgroundColor: colors.surface },
  row: { flexDirection: 'row', gap: spacing.sm },
  filterBtn: { flex: 1, height: 36, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.surface },
  filterBtnActive: { backgroundColor: colors.brandBlue, borderColor: colors.brandBlue },
  filterBtnText: { fontSize: 13, fontWeight: '700', color: colors.muted },
  filterBtnTextActive: { color: colors.surface },
  list: { gap: spacing.md },
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, overflow: 'hidden' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { fontSize: 14, fontWeight: '800', color: colors.ink },
  price: { fontSize: 14, fontWeight: '800', color: colors.brandBlue },
  cardBody: { padding: spacing.md, gap: 4 },
  meta: { fontSize: 12, color: colors.muted },
  actions: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.border },
  actionBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 44, gap: 6, backgroundColor: '#F1F7FA' },
  actionBtnText: { fontSize: 12, fontWeight: '800', color: colors.brandBlue },
  actionBtnDanger: { backgroundColor: '#FDF2F2', borderLeftWidth: 1, borderLeftColor: colors.border },
  actionBtnDangerText: { fontSize: 12, fontWeight: '800', color: colors.danger },
  empty: { padding: spacing.xxl, alignItems: 'center' },
  emptyText: { color: colors.muted, fontSize: 14 },
});
