import { AppModal as Modal } from '@/components/ui/AppModal';
import { memo } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';

import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { SystemStatusBar } from '@/components/ui/SystemStatusBar';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { runtimeLocaleTag } from '@/lib/runtimeLocale';
import type { Vehicle } from '@/types/vehicle';

type Props = {
  visible: boolean;
  vehicles: Vehicle[];
  selectedId?: string;
  search: string;
  loading: boolean;
  loadingMore: boolean;
  canLoadMore: boolean;
  emptyMessage: string;
  onSearch: (value: string) => void;
  onLoadMore: () => void;
  onRetry: () => void;
  onSelect: (vehicle: Vehicle) => void;
  onDealDetails: (vehicle: Vehicle) => void;
  onWithdrawDeal: (vehicle: Vehicle) => void;
  busyDealId?: string | null;
  onClose: () => void;
};

export function GalleryVehiclePickerModal({
  visible,
  vehicles,
  selectedId,
  search,
  loading,
  loadingMore,
  canLoadMore,
  emptyMessage,
  onSearch,
  onLoadMore,
  onRetry,
  onSelect,
  onDealDetails,
  onWithdrawDeal,
  busyDealId,
  onClose,
}: Props) {
  return (
    <Modal systemBarStyle="light" visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <View style={styles.screen}>
        <SystemStatusBar />
        <KeyboardAvoidingView style={styles.fill} behavior="padding" automaticOffset>
          <ScreenSafeArea style={styles.fill}>
            <MarketHeader title="Araç Seç" compact onBack={onClose} />
            <View style={styles.searchWrap}>
              <AppIcon name="search" size={17} color={colors.subtle} />
              <TextInput
                accessibilityLabel="Uygun araçlarda ara"
                autoCapitalize="none"
                autoCorrect={false}
                value={search}
                onChangeText={onSearch}
                returnKeyType="done"
                placeholder="Marka, model, paket, yıl veya araç kodu ara"
                placeholderTextColor={colors.subtle}
                style={styles.searchInput}
              />
              {search ? (
                <Pressable accessibilityLabel="Aramayı temizle" hitSlop={8} onPress={() => onSearch('')}>
                  <AppIcon name="close" size={16} color={colors.muted} />
                </Pressable>
              ) : null}
            </View>
            <View style={styles.resultBar}>
              <Text style={styles.resultText}>{vehicles.length} araç</Text>
              <Text style={styles.resultHint}>Galeri teklifindekiler durumuyla birlikte gösterilir</Text>
            </View>
            <FlatList
              data={vehicles}
              keyExtractor={(item) => item.id}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              contentContainerStyle={styles.list}
              initialNumToRender={10}
              maxToRenderPerBatch={8}
              updateCellsBatchingPeriod={40}
              windowSize={7}
              removeClippedSubviews
              onEndReachedThreshold={0.35}
              onEndReached={() => {
                if (canLoadMore && !loadingMore) onLoadMore();
              }}
              renderItem={({ item }) => (
                <VehicleRow
                  vehicle={item}
                  selected={item.id === selectedId}
                  busy={Boolean(item.activeGalleryDeal && item.activeGalleryDeal.id === busyDealId)}
                  onPress={() => onSelect(item)}
                  onDetails={() => onDealDetails(item)}
                  onWithdraw={() => onWithdrawDeal(item)}
                />
              )}
              ListEmptyComponent={
                loading ? (
                  <View style={styles.empty}>
                    <ActivityIndicator color={colors.brandBlue} />
                    <Text style={styles.emptyText}>Uygun araçlar yükleniyor…</Text>
                  </View>
                ) : (
                  <View style={styles.empty}>
                    <AppIcon name={search ? 'search' : 'car'} size={28} color={colors.subtle} />
                    <Text style={styles.emptyTitle}>{canLoadMore && !search ? 'Garajın devamı aranıyor…' : search ? 'Aramana uygun araç bulunamadı' : 'Uygun araç bulunamadı'}</Text>
                    <Text style={styles.emptyText}>{canLoadMore && !search ? 'Eşleşen araç sonraki sayfalarda olabilir.' : search ? 'Arama kelimesini değiştir veya temizle.' : emptyMessage}</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={canLoadMore ? 'Garajın devamında uygun araç ara' : 'Uygun araçları tekrar kontrol et'}
                      onPress={canLoadMore ? onLoadMore : onRetry}
                      style={styles.retryButton}
                    >
                      <Text style={styles.retryText}>{canLoadMore ? 'DEVAMINI ARA' : 'TEKRAR DENE'}</Text>
                    </Pressable>
                  </View>
                )
              }
              ListFooterComponent={
                loadingMore ? (
                  <View style={styles.footer}>
                    <ActivityIndicator color={colors.brandBlue} />
                    <Text style={styles.footerText}>Garajın devamı yükleniyor…</Text>
                  </View>
                ) : null
              }
            />
          </ScreenSafeArea>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const VehicleRow = memo(function VehicleRow({ vehicle, selected, busy, onPress, onDetails, onWithdraw }: { vehicle: Vehicle; selected: boolean; busy: boolean; onPress: () => void; onDetails: () => void; onWithdraw: () => void }) {
  const deal = vehicle.activeGalleryDeal;
  return (
    <View style={[styles.row, selected && styles.rowSelected, deal && styles.rowDeal]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={deal ? `${vehicle.brand} ${vehicle.model} galeri teklifini gör` : `${vehicle.brand} ${vehicle.model} ${vehicle.trim} aracını seç`}
        accessibilityState={{ selected, disabled: Boolean(deal) }}
        onPress={deal ? onDetails : onPress}
        style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}
      >
        <VehiclePhoto photoUrls={vehicle.photoUrls} label={vehicle.categoryLabel ?? 'Araç'} compact style={styles.photo} />
        <View style={styles.copy}>
          <Text style={styles.title}>{vehicle.brand} {vehicle.model} {vehicle.trim}</Text>
          <Text style={styles.meta}>{vehicle.year} · {vehicle.mileage.toLocaleString(runtimeLocaleTag())} km</Text>
          <Text style={styles.id}>{deal ? `${deal.galleryName} · ${deal.status === 'countered' ? 'Karşı teklif var' : 'Yanıt bekleniyor'}` : vehicle.id}</Text>
        </View>
        <View style={styles.valueWrap}>
          <Text style={styles.value}>{formatPrice(deal?.price ?? vehicle.marketValue)}</Text>
          {deal ? <Text style={styles.dealBadge}>GALERİ TEKLİFİNDE</Text> : selected ? (
            <View style={styles.selectedBadge}>
              <AppIcon name="verified" size={11} color={colors.surface} />
              <Text style={styles.selectedText}>SEÇİLİ</Text>
            </View>
          ) : <Text style={styles.selectText}>SEÇ</Text>}
        </View>
      </Pressable>
      {deal ? (
        <View style={styles.dealActions}>
          <Pressable accessibilityRole="button" accessibilityLabel="Galeri teklifini gör" onPress={onDetails} style={styles.dealAction}>
            <Text style={styles.detailsText}>TEKLİFİ GÖR</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Galeri teklifini geri çek" disabled={busy} onPress={onWithdraw} style={[styles.dealAction, styles.withdrawAction, busy && styles.disabled]}>
            <Text style={styles.withdrawText}>{busy ? 'GERİ ÇEKİLİYOR…' : 'GERİ ÇEK'}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  fill: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.background },
  searchWrap: { minHeight: 50, margin: spacing.lg, marginBottom: spacing.sm, paddingHorizontal: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  searchInput: { flex: 1, minHeight: 44, color: colors.ink, fontSize: 11 },
  resultBar: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  resultText: { color: colors.ink, fontSize: 10, fontWeight: '900' },
  resultHint: { color: colors.subtle, fontSize: 7 },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxxl, flexGrow: 1 },
  row: { minHeight: 84, marginBottom: spacing.sm, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  rowMain: { minHeight: 84, padding: spacing.sm, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  rowSelected: { borderColor: colors.brandBlue, backgroundColor: '#F4F8FA' },
  rowDeal: { borderColor: '#D9BD45', backgroundColor: '#FFFDF4' },
  pressed: { opacity: 0.7 },
  photo: { width: 94, height: 66 },
  copy: { flex: 1, minWidth: 0, flexBasis: 120, marginHorizontal: spacing.md },
  title: { color: colors.ink, fontSize: 10, fontWeight: '900' },
  meta: { color: colors.muted, fontSize: 8, marginTop: 4 },
  id: { color: colors.subtle, fontSize: 7, marginTop: 3 },
  valueWrap: { width: '100%', marginTop: spacing.sm, alignItems: 'flex-end' },
  value: { color: colors.brandBlue, fontSize: 10, fontWeight: '900' },
  selectedBadge: { marginTop: 7, paddingHorizontal: 6, paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.brandBlue },
  selectedText: { color: colors.surface, fontSize: 6, fontWeight: '900' },
  selectText: { color: colors.brandBlue, fontSize: 7, fontWeight: '900', marginTop: 8 },
  dealBadge: { color: colors.primaryDark, fontSize: 6, fontWeight: '900', marginTop: 7 },
  dealActions: { minHeight: 38, flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#E7D98F' },
  dealAction: { flex: 1, padding: spacing.sm, alignItems: 'center', justifyContent: 'center' },
  withdrawAction: { borderLeftWidth: 1, borderLeftColor: '#E7D98F' },
  detailsText: { color: colors.brandBlue, fontSize: 8, fontWeight: '900' },
  withdrawText: { color: colors.danger, fontSize: 8, fontWeight: '900' },
  disabled: { opacity: 0.5 },
  empty: { flex: 1, minHeight: 260, padding: spacing.xxl, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  emptyTitle: { color: colors.ink, fontSize: 12, fontWeight: '900', marginTop: spacing.md },
  emptyText: { color: colors.muted, fontSize: 9, lineHeight: 14, textAlign: 'center', marginTop: 5 },
  retryButton: { paddingVertical: 8, minWidth: 126, minHeight: 38, marginTop: spacing.md, paddingHorizontal: spacing.md, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.brandBlue },
  retryText: { color: colors.brandBlue, fontSize: 8, fontWeight: '900' },
  footer: { padding: spacing.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  footerText: { color: colors.muted, fontSize: 8 },
});
