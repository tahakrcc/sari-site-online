import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery } from 'convex/react';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehicleCanvas } from '@/components/3d/VehicleCanvas';
import { AmountDialog } from '@/components/ui/AmountDialog';
import { colors, spacing } from '@/constants/theme';
import { api } from '@/convex/_generated/api';
import { formatPrice } from '@/data/mock';
import { classifiedSections } from '@/data/classifieds';

function confirmAction(title: string, message: string, onConfirm: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onConfirm();
  } else {
    Alert.alert(title, message, [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Kaldır', style: 'destructive', onPress: onConfirm },
    ]);
  }
}

export default function MyListingsScreen() {
  const router = useRouter();
  const listings = useQuery(api.listings.mine) ?? [];
  const classifiedListings = (useQuery(api.classifieds.mine) ?? []).filter((l: any) => l.section in classifiedSections);
  const promote = useMutation(api.listings.promoteListing);
  const remove = useMutation(api.listings.remove);
  const removeClassified = useMutation(api.classifieds.remove);
  const promoteClassified = useMutation(api.classifieds.promote);
  const updateClassifiedPrice = useMutation(api.classifieds.updatePrice);
  const [priceEdit, setPriceEdit] = useState<{ gameId: string; price: number } | null>(null);
  const now = Date.now();

  const onPromoteClassified = (gameId: string) => {
    promoteClassified({ gameId })
      .then(() => Alert.alert('Öne çıkarıldı', 'İlanın 6 saat boyunca üstte görünecek.'))
      .catch((error) => Alert.alert('Öne çıkarılamadı', error instanceof Error ? error.message : 'Hata oluştu.'));
  };

  const onPromote = (gameId: string) => {
    promote({ gameId })
      .then(() => Alert.alert('Öne çıkarıldı', 'İlanın 6 saat boyunca vitrinin üstünde görünecek.'))
      .catch((error) => Alert.alert('Öne çıkarılamadı', error instanceof Error ? error.message : 'Hata oluştu.'));
  };

  const onRemove = (gameId: string) =>
    confirmAction('İlanı kaldır', 'İlan piyasadan kaldırılacak.', () => {
      remove({ gameId }).catch(() => {});
    });
  const onRemoveClassified = (gameId: string) =>
    confirmAction('İlanı kaldır', 'İlan piyasadan kaldırılacak.', () => {
      removeClassified({ gameId }).catch(() => {});
    });

  return (
    <View style={styles.screen}>
      <MarketHeader title="İlanlarım" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.summary}><Text style={styles.summaryValue}>{listings.length + classifiedListings.length}</Text><Text style={styles.summaryText}>aktif ilanın</Text></View>
        {listings.length === 0 ? null : (
          listings.slice(0, 4).map((listing) => {
            const promoted = listing.promotionExpiresAt && Date.parse(listing.promotionExpiresAt) > now;
            return (
              <View key={listing.id} style={styles.card}>
                <Pressable accessibilityLabel={`${listing.brand} ${listing.model} ilanını aç`} onPress={() => router.push(`/listing/${listing.id}`)} style={styles.cardTop}>
                  <View style={{ width: 140, height: 90, backgroundColor: '#E9EBEE' }}>
                    <VehicleCanvas color={listing.color as any} category={listing.category as any} brand={listing.brand} autoRotate={true} />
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
        {listings.length > 4 && (
          <View style={{ padding: 12, alignItems: 'center' }}>
            <Text style={{ color: colors.muted, fontSize: 10, fontWeight: '500' }}>+ {listings.length - 4} ilan daha (3D limiti nedeniyle gizlendi)</Text>
          </View>
        )}
        {classifiedListings.map((listing) => <View key={listing.id} style={styles.card}><Pressable accessibilityLabel={`${listing.title} ilanını aç`} onPress={() => router.push(`/classified/${listing.id}`)} style={styles.cardTop}>{listing.photoUrls?.[0] ? <Image source={{ uri: listing.photoUrls[0] }} resizeMode="cover" style={styles.classifiedImage} /> : <View style={styles.classifiedMark}><Text style={styles.classifiedMarkText}>{listing.monogram}</Text></View>}<View style={styles.copy}><Text style={styles.title} numberOfLines={1}>{listing.title}</Text><Text style={styles.meta}>{listing.location} · {listing.section === 'real-estate' ? 'Emlak' : listing.section === 'second-hand' ? 'İkinci El' : 'Araç Kiralama'}</Text><Text style={styles.price}>{formatPrice(listing.price)}{listing.priceSuffix ?? ''}</Text></View><AppIcon name="right" size={15} color={colors.subtle} /></Pressable><View style={styles.actions}><Pressable accessibilityLabel="Fiyatı düzenle" onPress={() => setPriceEdit({ gameId: listing.id, price: listing.price })} style={styles.action}><AppIcon name="document" size={15} color={colors.brandBlue} /><Text style={styles.actionText}>Fiyat</Text></Pressable><Pressable accessibilityLabel="İlanı öne çıkar" disabled={Boolean(listing.promotionExpiresAt && Date.parse(listing.promotionExpiresAt) > now)} onPress={() => onPromoteClassified(listing.id)} style={[styles.action, styles.actionMid, listing.promotionExpiresAt && Date.parse(listing.promotionExpiresAt) > now && styles.actionDisabled]}><AppIcon name="rare" size={15} color={listing.promotionExpiresAt && Date.parse(listing.promotionExpiresAt) > now ? colors.subtle : colors.primaryDark} /><Text style={[styles.actionText, listing.promotionExpiresAt && Date.parse(listing.promotionExpiresAt) > now && styles.actionTextDisabled]}>{listing.promotionExpiresAt && Date.parse(listing.promotionExpiresAt) > now ? 'Öne Çıkanda' : 'Öne Çıkar'}</Text></Pressable><Pressable accessibilityLabel="İlanı kaldır" onPress={() => onRemoveClassified(listing.id)} style={styles.action}><AppIcon name="warning" size={15} color={colors.danger} /><Text style={[styles.actionText, { color: colors.danger }]}>Kaldır</Text></Pressable></View></View>)}
        {listings.length + classifiedListings.length === 0 && <View style={styles.empty}><AppIcon name="document" size={30} color={colors.subtle} /><Text style={styles.emptyTitle}>Aktif ilanın yok</Text><Text style={styles.emptyText}>İlan Ver sekmesinden vasıta, emlak veya ikinci el ilanı oluşturabilirsin.</Text></View>}
      </ScrollView>
      <AmountDialog visible={Boolean(priceEdit)} title="İlan Fiyatını Güncelle" hint={priceEdit ? `Mevcut: ${formatPrice(priceEdit.price)}` : undefined} initial={priceEdit?.price} cta="Fiyatı Güncelle" onClose={() => setPriceEdit(null)} onSubmit={async (amount) => { if (priceEdit) await updateClassifiedPrice({ gameId: priceEdit.gameId, newPrice: amount }); }} />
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
  classifiedImage: { width: 96, height: 68, backgroundColor: '#E9EBEE' }, classifiedMark: { width: 96, height: 68, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E9EBEE' }, classifiedMarkText: { color: colors.brandBlue, fontSize: 16, fontWeight: '700' },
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
