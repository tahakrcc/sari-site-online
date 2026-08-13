import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useAllListings } from '@/hooks/useMarketData';
import { useClassifiedListings } from '@/hooks/useClassifiedData';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';

export default function WatchlistScreen() {
  const router = useRouter(); const listings = useAllListings(); const classifiedListings = useClassifiedListings();
  const favorites = useQuery(api.watchlist.myFavorites) ?? []; const alerts = useQuery(api.watchlist.myAlerts) ?? [];
  return <View style={styles.screen}><MarketHeader title="Favorilerim" compact onBack={() => router.back()} /><ScrollView contentContainerStyle={styles.content}>
    <View style={styles.summary}><Text style={styles.summaryValue}>{favorites.length}</Text><Text style={styles.summaryText}>favori ilan · {alerts.filter((alert) => alert.active).length} aktif fiyat alarmı</Text></View>
    {favorites.map((favorite) => { const listing = listings.find((item) => item.id === favorite.listingId); const classified = classifiedListings.find((item) => item.id === favorite.listingId); const active = Boolean(listing || classified); const alert = alerts.find((item) => item.listingId === favorite.listingId); return <Pressable key={favorite.id} accessibilityLabel={`${favorite.title} favorisi`} onPress={() => classified ? router.push(`/classified/${classified.id}`) : listing ? router.push(`/listing/${listing.id}`) : undefined} style={styles.card}><View style={styles.icon}><AppIcon name="heart" size={20} color={colors.brandBlue} /></View><View style={styles.copy}><View style={styles.top}><Text style={styles.title}>{favorite.title}</Text><Text style={[styles.status, !active && styles.closed]}>{active ? 'AKTİF' : 'KAPANDI'}</Text></View><Text style={styles.id}>{classified ? 'GENEL İLAN' : favorite.vehicleId ?? 'İLAN'}</Text><Text style={styles.price}>{formatPrice(listing?.price ?? classified?.price ?? favorite.priceAtSave)}</Text>{alert && <Text style={styles.alert}>{alert.active ? `Alarm: ${formatPrice(alert.targetPrice)}` : 'Alarm tamamlandı'}</Text>}</View><AppIcon name="right" size={15} color={colors.subtle} /></Pressable>; })}
    {favorites.length === 0 && <View style={styles.empty}><AppIcon name="heart" size={30} color={colors.subtle} /><Text style={styles.emptyTitle}>Favori ilan yok</Text><Text style={styles.emptyText}>İlan detayındaki Favori düğmesiyle araçları burada takip edebilirsin.</Text></View>}
  </ScrollView></View>;
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.background }, content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxxl }, summary: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, padding: spacing.lg, borderLeftWidth: 3, borderLeftColor: colors.primary, backgroundColor: colors.surface }, summaryValue: { color: colors.brandBlue, fontSize: 22, fontWeight: '800' }, summaryText: { color: colors.muted, fontSize: 9 }, card: { minHeight: 92, flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, icon: { width: 40, height: 40, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA', alignItems: 'center', justifyContent: 'center' }, copy: { flex: 1, marginLeft: spacing.md }, top: { flexDirection: 'row', justifyContent: 'space-between' }, title: { color: colors.ink, fontSize: 11, fontWeight: '700' }, status: { color: colors.success, fontSize: 7, fontWeight: '700' }, closed: { color: colors.danger }, id: { color: colors.muted, fontSize: 7, marginTop: 3 }, price: { color: colors.brandBlue, fontSize: 13, fontWeight: '700', marginTop: 6 }, alert: { color: colors.primaryDark, fontSize: 8, fontWeight: '600', marginTop: 3 }, empty: { alignItems: 'center', padding: spacing.xxxl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, emptyTitle: { color: colors.ink, fontSize: 13, fontWeight: '700', marginTop: spacing.md }, emptyText: { color: colors.muted, fontSize: 9, lineHeight: 14, textAlign: 'center', marginTop: 4 } });
