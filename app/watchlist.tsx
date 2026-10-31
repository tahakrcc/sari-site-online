import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useSafeRouter } from '@/lib/navigation';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { ScreenState } from '@/components/ui/ScreenState';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { colors, radius, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useWatchlistState, useWatchlistMutations } from '@/hooks/api';

const statusLabel = (status: 'active' | 'sold' | 'removed' | 'blocked') => {
  if (status === 'blocked') return 'ENGELLENDİ';
  if (status === 'active') return 'AKTİF';
  if (status === 'sold') return 'SATILDI';
  return 'KALDIRILDI';
};

export default function WatchlistScreen() {
  const router = useSafeRouter();
  const watchlistState = useWatchlistState();
  const { favorites, alerts } = watchlistState;
  const { toggleFavorite } = useWatchlistMutations();

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Favorilerim" compact onBack={() => router.back()} />
      <FlatList
        data={watchlistState.isLoading ? [] : favorites}
        keyExtractor={favorite => favorite.id}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        contentContainerStyle={styles.content}
        ListHeaderComponent={watchlistState.isLoading ? null : (
            <View style={styles.summary}>
              <Text style={styles.summaryValue}>{favorites.length}</Text>
              <Text style={styles.summaryText}>yüklenen favori · {alerts.filter((alert) => alert.active).length} yüklenen aktif alarm</Text>
            </View>
        )}
        renderItem={({ item: favorite }) => {
              const alert = favorite.priceAlert;
              const active = favorite.status === 'active';
              return (
                <View key={favorite.id} style={styles.card}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${favorite.title} ilanını aç`}
                    accessibilityState={{ disabled: !favorite.canOpen }}
                    disabled={!favorite.canOpen}
                    onPress={() => router.push(`/listing/${favorite.listingId}`)}
                    style={({ pressed }) => [styles.cardMain, pressed && styles.pressed]}
                  >
                    <View style={styles.photoWrap}>
                      <VehiclePhoto photoUrls={favorite.photoUrls} compact label="Fotoğraf yok" style={styles.photo} />
                      <View style={styles.heartBadge}>
                        <AppIcon name="heartFill" size={15} color={colors.danger} />
                      </View>
                    </View>
                    <View style={styles.copy}>
                      <View style={styles.top}>
                        <Text style={styles.title} numberOfLines={2}>{favorite.title}</Text>
                        <Text style={[styles.status, !active && styles.closed]}>{statusLabel(favorite.status)}</Text>
                      </View>
                      <Text style={styles.id}>{favorite.vehicleId ?? 'İLAN'}</Text>
                      <Text style={styles.price}>{formatPrice(favorite.currentPrice ?? favorite.priceAtSave)}</Text>
                      {alert ? <Text style={styles.alert}>{alert.active ? `Alarm: ${formatPrice(alert.targetPrice)}` : 'Alarm tamamlandı'}</Text> : null}
                    </View>
                    {favorite.canOpen ? <AppIcon name="right" size={18} color={colors.subtle} /> : null}
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${favorite.title} favorisini kaldır`}
                    hitSlop={8}
                    onPress={() => { void toggleFavorite({ listingGameId: favorite.listingId }); }}
                    style={styles.removeBtn}
                  >
                    <Text style={styles.removeText}>Favoriden Kaldır</Text>
                  </Pressable>
                </View>
              );
        }}
        ListEmptyComponent={watchlistState.isLoading ? <ScreenState kind="loading" title="Favoriler yükleniyor" description="Favori ilanların hazırlanıyor." /> : (

              <View style={styles.empty}>
                <AppIcon name="heart" size={30} color={colors.subtle} />
                <Text style={styles.emptyTitle}>Favori ilan yok</Text>
                <Text style={styles.emptyText}>İlan detayındaki Favori düğmesiyle araçları burada takip edebilirsin.</Text>
              </View>
                    )}
            ListFooterComponent={!watchlistState.isLoading && watchlistState.canLoadMore ? (
              <Pressable accessibilityLabel="Daha fazla favori yükle" onPress={watchlistState.loadMore} style={styles.loadMore}>
                <Text style={styles.loadMoreText}>Daha Fazla Yükle</Text>
              </Pressable>
            ) : null}
      />
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxxl },
  summary: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, padding: spacing.lg, borderLeftWidth: 3, borderLeftColor: colors.primary, backgroundColor: colors.surface },
  summaryValue: { color: colors.brandBlue, fontSize: 22, fontWeight: '800' },
  summaryText: { color: colors.muted, fontSize: 9 },
  card: { overflow: 'hidden', borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface },
  cardMain: { minHeight: 112, flexDirection: 'row', alignItems: 'center', padding: spacing.sm },
  pressed: { opacity: 0.78 },
  photoWrap: { position: 'relative' },
  photo: { width: 112, height: 86 },
  heartBadge: { position: 'absolute', right: 5, top: 5, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.92)' },
  copy: { flex: 1, marginLeft: spacing.md },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  title: { flex: 1, color: colors.ink, fontSize: 11, lineHeight: 15, fontWeight: '800' },
  status: { color: colors.success, fontSize: 7, fontWeight: '900' },
  closed: { color: colors.danger },
  id: { color: colors.muted, fontSize: 7, marginTop: 3 },
  price: { color: colors.brandBlue, fontSize: 13, fontWeight: '800', marginTop: 6 },
  alert: { color: colors.primaryDark, fontSize: 8, fontWeight: '700', marginTop: 3 },
  removeBtn: { minHeight: 38, alignItems: 'center', justifyContent: 'center', borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: '#FFF8F8' },
  removeText: { color: colors.danger, fontSize: 9, fontWeight: '900' },
  empty: { alignItems: 'center', padding: spacing.xxxl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  emptyTitle: { color: colors.ink, fontSize: 13, fontWeight: '700', marginTop: spacing.md },
  emptyText: { color: colors.muted, fontSize: 9, lineHeight: 14, textAlign: 'center', marginTop: 4 },
  loadMore: { alignItems: 'center', padding: spacing.md, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.surface },
  loadMoreText: { color: colors.brandBlue, fontSize: 10, fontWeight: '800' },
});
