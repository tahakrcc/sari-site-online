import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useListingMutations, useMyListings } from '@/hooks/api';
import { notifyActionError } from '@/lib/errors';

function confirmAction(title: string, message: string, onConfirm: () => void) {
  Alert.alert(title, message, [
    { text: 'Vazgeç', style: 'cancel' },
    { text: 'Kaldır', style: 'destructive', onPress: onConfirm },
  ]);
}

export default function MyListingsScreen() {
  const router = useRouter();
  const listings = useMyListings();
  const { promoteListing: promote, removeListing: remove } = useListingMutations();
  const now = Date.now();

  const onPromote = (gameId: string, paid = false) => {
    promote({ gameId, paid })
      .then(() => Alert.alert('Öne çıkarıldı', paid ? 'Ücretli öne çıkarma uygulandı. İlanın 6 saat üstte görünecek.' : 'İlanın 6 saat boyunca vitrinin üstünde görünecek.'))
      .catch((error) => {
        const msg = error instanceof Error ? error.message : 'Hata oluştu.';
        if (!paid && msg.includes('Ücretli')) {
          Alert.alert('Ücretli öne çıkar', `Bu ilanı bugün ücretsiz öne çıkardın. ${formatPrice(150_000)} karşılığında tekrar öne çıkarmak ister misin?`, [
            { text: 'Vazgeç', style: 'cancel' },
            { text: 'Öne Çıkar', onPress: () => onPromote(gameId, true) },
          ]);
        } else {
          Alert.alert('Öne çıkarılamadı', msg);
        }
      });
  };

  const onRemove = (gameId: string) =>
    confirmAction('İlanı kaldır', 'İlan piyasadan kaldırılacak.', () => {
      remove({ gameId }).catch((error) => notifyActionError('İlan kaldırılamadı', error));
    });

  return (
    <View style={styles.screen}>
      <MarketHeader title="İlanlarım" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.summary}><Text style={styles.summaryValue}>{listings.length}</Text><Text style={styles.summaryText}>aktif ilanın</Text></View>
        {listings.length === 0 ? null : (
          listings.map((listing) => {
            const promoted = listing.promotionExpiresAt && Date.parse(listing.promotionExpiresAt) > now;
            return (
              <View key={listing.id} style={styles.card}>
                <Pressable accessibilityLabel={`${listing.brand} ${listing.model} ilanını aç`} onPress={() => router.push(`/listing/${listing.id}`)} style={styles.cardTop}>
                  <View style={styles.thumb}>
                    <VehiclePhoto photoUrls={listing.photoUrls} label={listing.categoryLabel} style={styles.thumbImage} />
                  </View>
                  <View style={styles.copy}>
                    <View style={styles.titleRow}><Text style={styles.title} numberOfLines={1}>{listing.brand} {listing.model} {listing.trim}</Text>{promoted ? <View style={styles.badge}><Text style={styles.badgeText}>ÖNE ÇIKAN</Text></View> : null}</View>
                    <Text style={styles.meta}>{listing.year} · {listing.vehicleId}</Text>
                    <Text style={styles.price}>{formatPrice(listing.price)}</Text>
                  </View>
                  <AppIcon name="right" size={15} color={colors.subtle} />
                </Pressable>
                <View style={styles.actions}>
                  <Pressable accessibilityLabel="Fiyatı yönet veya ilanı kaldır" onPress={() => router.push(`/price-alert/${listing.id}`)} style={styles.action}><AppIcon name="document" size={15} color={colors.brandBlue} /><Text style={styles.actionText}>Fiyatı Yönet</Text></Pressable>
                  <Pressable accessibilityLabel="İlanı öne çıkar" disabled={Boolean(promoted)} onPress={() => onPromote(listing.id)} style={[styles.action, styles.actionMid, promoted && styles.actionDisabled]}><AppIcon name="rare" size={15} color={promoted ? colors.subtle : colors.primaryDark} /><Text style={[styles.actionText, promoted && styles.actionTextDisabled]}>{promoted ? 'Öne Çıkanda' : 'Öne Çıkar'}</Text></Pressable>
                  <Pressable accessibilityLabel="İlanı kaldır" onPress={() => onRemove(listing.id)} style={styles.action}><AppIcon name="warning" size={15} color={colors.danger} /><Text style={[styles.actionText, { color: colors.danger }]}>Kaldır</Text></Pressable>
                </View>
              </View>
            );
          })
        )}
        {listings.length === 0 && <View style={styles.empty}><AppIcon name="document" size={30} color={colors.subtle} /><Text style={styles.emptyTitle}>Aktif ilanın yok</Text><Text style={styles.emptyText}>İlan Ver sekmesinden aracını satışa çıkarabilirsin.</Text></View>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxxl },
  summary: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, padding: spacing.lg, borderLeftWidth: 3, borderLeftColor: colors.primary, backgroundColor: colors.surface },
  summaryValue: { color: colors.brandBlue, fontSize: 22, fontWeight: '800' }, summaryText: { color: colors.muted, fontSize: 9 },
  card: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  cardTop: { flexDirection: 'row', alignItems: 'center', padding: spacing.sm },
  thumb: { width: 116, height: 94, overflow: 'hidden', backgroundColor: '#E9EBEE' },
  thumbImage: { width: '100%', height: '100%' },
  copy: { flex: 1, marginLeft: spacing.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flex: 1, color: colors.ink, fontSize: 11, fontWeight: '800' },
  badge: { paddingHorizontal: 5, paddingVertical: 3, backgroundColor: colors.primary },
  badgeText: { color: colors.ink, fontSize: 6, fontWeight: '900' },
  meta: { color: colors.muted, fontSize: 8, marginTop: 3 },
  price: { color: colors.brandBlue, fontSize: 14, fontWeight: '900', marginTop: 5 },
  actions: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.border },
  action: { flex: 1, height: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  actionMid: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.border },
  actionDisabled: { opacity: 0.5 },
  actionText: { color: colors.brandBlue, fontSize: 8, fontWeight: '800' },
  actionTextDisabled: { color: colors.subtle },
  empty: { alignItems: 'center', padding: spacing.xxxl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  emptyTitle: { color: colors.ink, fontSize: 13, fontWeight: '700', marginTop: spacing.md },
  emptyText: { color: colors.muted, fontSize: 9, lineHeight: 14, textAlign: 'center', marginTop: 4 },
});
