import { usePlayerStore } from '@/store/player';
import { useSafeRouter } from '@/lib/navigation';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { GalleryVehiclePickerModal } from '@/components/vehicle/GalleryVehiclePickerModal';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useActiveBuyRequest, useGalleryDealMutations, usePublicProfile } from '@/hooks/api';
import { useGallerySaleCandidatesPaged } from '@/hooks/useMarketData';
import { runtimeLocaleTag } from '@/lib/runtimeLocale';
import type { Vehicle } from '@/types/vehicle';
import { KeyboardSafeForm } from '@/components/ui/keyboard-safe-layout';
import { errorMessage } from '@/lib/errors';
import { useWithdrawGalleryDeal } from '@/hooks/useWithdrawGalleryDeal';

const commissionCapForLevel = (level: number) => (level >= 25 ? 6 : level >= 15 ? 8 : 10);

export default function GallerySellScreen() {
  const router = useSafeRouter();
  const params = useLocalSearchParams<{ galleryId?: string; vehicleId?: string; buyRequestId?: string; maxPrice?: string }>();
  const buyRequestId = params.buyRequestId;
  const activeBuyRequest = useActiveBuyRequest(buyRequestId);
  const galleryId = activeBuyRequest?.galleryOwnerId ?? params.galleryId;
  const gallery = usePublicProfile(galleryId);
  const playerId = usePlayerStore(state => state.player.id);
  const requestUnavailable = Boolean(buyRequestId) && !activeBuyRequest;
  const ownGallery = galleryId === playerId;
  const { requestToGallery: request } = useGalleryDealMutations();

  const [vehicleSearch, setVehicleSearch] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | undefined>();
  const candidateState = useGallerySaleCandidatesPaged(vehicleSearch, buyRequestId, 40, pickerOpen || !selectedVehicle);
  const eligibleCandidates = useMemo(
    () => candidateState.items.filter((vehicle) => !vehicle.activeGalleryDeal),
    [candidateState.items],
  );
  const { busyDealId, withdraw: withdrawGalleryDeal } = useWithdrawGalleryDeal();
  const [mode, setMode] = useState<'outright' | 'consignment'>(buyRequestId ? 'outright' : 'outright');
  const [price, setPrice] = useState('');
  const [commission, setCommission] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cap = commissionCapForLevel(gallery?.level ?? 1);
  const maxPrice = activeBuyRequest?.maxPrice ?? (params.maxPrice ? Number(params.maxPrice) : undefined);

  const selectVehicle = (vehicle: Vehicle) => {
    setSelectedVehicle(vehicle);
    setPickerOpen(false);
    setError(null);
    if (!price) setPrice(String(maxPrice ? Math.min(vehicle.marketValue, maxPrice) : vehicle.marketValue));
  };

  useEffect(() => {
    if (selectedVehicle) return;
    const requested = eligibleCandidates.find((vehicle) => vehicle.id === params.vehicleId);
    if (requested) {
      selectVehicle(requested);
      return;
    }
    if (buyRequestId && candidateState.status === 'Exhausted' && eligibleCandidates.length === 1) {
      selectVehicle(eligibleCandidates[0]);
    }
  }, [buyRequestId, candidateState.status, eligibleCandidates, params.vehicleId, selectedVehicle]);

  useEffect(() => {
    if (!buyRequestId || selectedVehicle || candidateState.isLoadingFirst) return;
    if (eligibleCandidates.length !== 1 || candidateState.canLoadMore) setPickerOpen(true);
  }, [buyRequestId, candidateState.canLoadMore, candidateState.isLoadingFirst, eligibleCandidates.length, selectedVehicle]);

  // The server checks request criteria after pagination. A full first page of
  // unrelated garage vehicles can therefore yield an empty result even when a
  // matching vehicle exists later. Continue until a usable match or the end.
  useEffect(() => {
    if (!buyRequestId || !activeBuyRequest || !pickerOpen || selectedVehicle
      || eligibleCandidates.length || !candidateState.canLoadMore) return;
    candidateState.loadMore(40);
  }, [buyRequestId, activeBuyRequest, pickerOpen, selectedVehicle, eligibleCandidates.length, candidateState.canLoadMore, candidateState.loadMore]);

  if (!galleryId) {
    return <View style={styles.screen}><MarketHeader title="Galeriye Sat" compact onBack={() => router.back()} /><View style={styles.center}><Text style={styles.muted}>Galeri seçilmedi.</Text></View></View>;
  }

  const submit = async () => {
    setError(null);
    if (ownGallery) { setError('Kendi galerine teklif gönderemezsin.'); return; }
    if (buyRequestId && activeBuyRequest === undefined) { setError('Alım talebi yükleniyor.'); return; }
    if (buyRequestId && activeBuyRequest === null) { setError('Bu alım talebi artık aktif değil.'); return; }
    if (!selectedVehicle) { setPickerOpen(true); return; }
    const p = Number(price);
    if (!p || p <= 0) { setError('Geçerli bir fiyat girin.'); return; }
    if (maxPrice && p > maxPrice) { setError(`Fiyat galerinin bütçesini (${formatPrice(maxPrice)}) aşamaz.`); return; }
    let commissionRate: number | undefined;
    if (mode === 'consignment') {
      const c = Number(commission);
      if (!c || c <= 0 || c > cap) { setError(`Komisyon %1 ile %${cap} arasında olmalıdır.`); return; }
      commissionRate = c / 100;
    }
    setBusy(true);
    try {
      await request({ vehicleGameId: selectedVehicle.id, galleryOwnerId: galleryId as any, mode, price: p, commissionRate, buyRequestId: buyRequestId as any });
      router.back();
    } catch (e) {
      setError(errorMessage(e, 'Teklif gönderilemedi. Lütfen tekrar dene.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <MarketHeader title={gallery?.gallery?.name ? `${gallery.gallery.name}` : 'Galeriye Sat'} compact onBack={() => router.back()} />
      <KeyboardSafeForm contentPadding={false} contentContainerStyle={styles.content} showKeyboardToolbar>
        <Text style={styles.intro}>
          {buyRequestId
            ? 'Bu galerinin alım talebine aracınızla teklif verin. Galeri kabul ederse araç doğrudan galeriye satılır.'
            : 'Aracınızı bu galeriye doğrudan satın veya konsinye verin. Galeri değerlendirip kabul/karşı teklif yapar.'}
        </Text>

        <View style={styles.vehicleSectionHeader}>
          <Text style={styles.label}>SEÇİLEN ARAÇ</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={selectedVehicle ? 'Seçili aracı değiştir' : 'Araç seç'} onPress={() => setPickerOpen(true)}>
            <Text style={styles.changeVehicle}>{selectedVehicle ? 'ARACI DEĞİŞTİR' : 'ARAÇ SEÇ'}</Text>
          </Pressable>
        </View>
        {selectedVehicle ? (
          <View style={styles.selectedVehicleCard}>
            <VehiclePhoto photoUrls={selectedVehicle.photoUrls} label={selectedVehicle.categoryLabel ?? 'Araç'} style={styles.selectedVehiclePhoto} />
            <View style={styles.selectedVehicleCopy}>
              <Text style={styles.selectedVehicleTitle} numberOfLines={1}>{selectedVehicle.brand} {selectedVehicle.model} {selectedVehicle.trim}</Text>
              <Text style={styles.selectedVehicleMeta}>{selectedVehicle.year} · {selectedVehicle.mileage.toLocaleString(runtimeLocaleTag())} km</Text>
              <Text style={styles.selectedVehicleId}>{selectedVehicle.id}</Text>
              <Text style={styles.selectedVehicleValue}>Tahmini değer: {formatPrice(selectedVehicle.marketValue)}</Text>
            </View>
            <AppIcon name="verified" size={19} color={colors.brandBlue} />
          </View>
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel="Araç seçim penceresini aç" onPress={() => setPickerOpen(true)} style={styles.emptyVehicleCard}>
            <View style={styles.emptyVehicleIcon}><AppIcon name="car" size={24} color={colors.subtle} /></View>
            <View style={styles.emptyVehicleCopy}>
              <Text style={styles.emptyVehicleTitle}>{candidateState.isLoadingFirst ? 'Uygun araçlar hazırlanıyor…' : 'Henüz araç seçmedin'}</Text>
              <Text style={styles.emptyVehicleText}>{buyRequestId ? 'Bu alım talebine uyan araçlarından birini seç.' : 'Satmak veya konsinye vermek istediğin aracı seç.'}</Text>
            </View>
            <AppIcon name="right" size={16} color={colors.brandBlue} />
          </Pressable>
        )}

        {buyRequestId && activeBuyRequest === null ? <Text style={styles.error}>Bu alım talebi kapanmış veya süresi dolmuş.</Text> : null}

        {!buyRequestId ? (
          <>
            <Text style={styles.label}>ANLAŞMA TÜRÜ</Text>
            <View style={styles.modeRow}>
              <Pressable accessibilityLabel="Doğrudan satış" onPress={() => setMode('outright')} style={[styles.modeBtn, mode === 'outright' && styles.modeBtnActive]}>
                <Text style={[styles.modeTitle, mode === 'outright' && styles.modeTitleActive]}>Doğrudan Sat</Text>
                <Text style={styles.modeSub}>Galeri satın alır, para hemen sana</Text>
              </Pressable>
              <Pressable accessibilityLabel="Konsinye" onPress={() => setMode('consignment')} style={[styles.modeBtn, mode === 'consignment' && styles.modeBtnActive]}>
                <Text style={[styles.modeTitle, mode === 'consignment' && styles.modeTitleActive]}>Konsinye Ver</Text>
                <Text style={styles.modeSub}>Galeri senin adına satar, komisyon alır</Text>
              </Pressable>
            </View>
          </>
        ) : null}

        <Text style={styles.label}>{mode === 'outright' ? 'İSTEDİĞİN FİYAT' : 'ÖNERİLEN LİSTE FİYATI'}</Text>
        <TextInput accessibilityLabel="Fiyat" value={price} onChangeText={(t) => setPrice(t.replace(/[^0-9]/g, ''))} keyboardType="number-pad" placeholder="0" placeholderTextColor={colors.subtle} style={styles.input} />
        <Text style={styles.preview}>{price ? formatPrice(Number(price)) : ' '}{maxPrice ? ` · Bütçe: ${formatPrice(maxPrice)}` : ''}</Text>

        {mode === 'consignment' ? (
          <>
            <Text style={styles.label}>KOMİSYON (%) · en fazla %{cap}</Text>
            <TextInput accessibilityLabel="Komisyon yüzdesi" value={commission} onChangeText={(t) => setCommission(t.replace(/[^0-9]/g, ''))} keyboardType="number-pad" placeholder={`${cap}`} placeholderTextColor={colors.subtle} style={styles.input} />
            <Text style={styles.preview}>
              {commission && price
                ? `Satışta ve sen iptal edersen galeriye ${formatPrice(Math.round(Number(price) * Number(commission) / 100))} komisyon`
                : 'İptalde, anlaşmadaki komisyon tutarı bakiyenden galeriye aktarılır.'}
            </Text>
          </>
        ) : null}

        {ownGallery ? <Text style={styles.error}>Kendi galerine teklif gönderemezsin.</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable accessibilityLabel="Teklifi gönder" disabled={busy || requestUnavailable || ownGallery} onPress={submit} style={[styles.submit, busy && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.submitText}>{selectedVehicle ? 'Teklifi Gönder' : 'Araç Seç'}</Text>}
        </Pressable>
      </KeyboardSafeForm>
      <GalleryVehiclePickerModal
        visible={pickerOpen}
        vehicles={candidateState.items}
        selectedId={selectedVehicle?.id}
        search={vehicleSearch}
        loading={candidateState.isLoadingFirst}
        loadingMore={candidateState.isLoadingMore}
        canLoadMore={candidateState.canLoadMore}
        emptyMessage={buyRequestId ? 'Talebin marka, model, yıl ve kilometre koşullarını kontrol et. Aktif ilan veya takastaki araçlar seçilemez.' : 'İlanda veya takas işleminde olmayan aracın yok.'}
        onSearch={setVehicleSearch}
        onLoadMore={() => candidateState.loadMore(40)}
        onRetry={candidateState.refresh}
        onSelect={selectVehicle}
        busyDealId={busyDealId}
        onDealDetails={(vehicle) => {
          if (!vehicle.activeGalleryDeal) return;
          setPickerOpen(false);
          router.push(`/gallery/deal/${vehicle.activeGalleryDeal.id}`);
        }}
        onWithdrawDeal={(vehicle) => {
          if (vehicle.activeGalleryDeal) withdrawGalleryDeal(vehicle.activeGalleryDeal);
        }}
        onClose={() => setPickerOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  muted: { color: colors.muted, fontSize: 10 },
  intro: { color: colors.muted, fontSize: 10, lineHeight: 15, marginBottom: spacing.lg },
  label: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 0.6, marginTop: spacing.lg, marginBottom: spacing.sm },
  vehicleSectionHeader: { marginTop: spacing.lg, marginBottom: spacing.sm, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  changeVehicle: { color: colors.brandBlue, fontSize: 9, fontWeight: '900' },
  selectedVehicleCard: { minHeight: 104, padding: spacing.sm, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: '#F4F8FA' },
  selectedVehiclePhoto: { width: 116, height: 82 },
  selectedVehicleCopy: { flex: 1, marginHorizontal: spacing.md },
  selectedVehicleTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' },
  selectedVehicleMeta: { color: colors.muted, fontSize: 8, marginTop: 4 },
  selectedVehicleId: { color: colors.subtle, fontSize: 7, marginTop: 3 },
  selectedVehicleValue: { color: colors.brandBlue, fontSize: 9, fontWeight: '800', marginTop: 6 },
  emptyVehicleCard: { minHeight: 96, padding: spacing.md, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  emptyVehicleIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F3F4' },
  emptyVehicleCopy: { flex: 1, marginHorizontal: spacing.md },
  emptyVehicleTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' },
  emptyVehicleText: { color: colors.muted, fontSize: 8, lineHeight: 13, marginTop: 4 },
  modeRow: { flexDirection: 'row', gap: spacing.sm },
  modeBtn: { flex: 1, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  modeBtnActive: { borderColor: colors.brandBlue, backgroundColor: '#F4F8FA' },
  modeTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' },
  modeTitleActive: { color: colors.brandBlue },
  modeSub: { color: colors.muted, fontSize: 8, marginTop: 4, lineHeight: 12 },
  input: { minHeight: 50, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.ink, fontSize: 18, fontWeight: '800' },
  preview: { minHeight: 14, color: colors.brandBlue, fontSize: 10, fontWeight: '700', marginTop: 5 },
  error: { color: colors.danger, fontSize: 10, marginTop: spacing.md },
  submit: { minHeight: 52, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, marginTop: spacing.xl, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue },
  submitText: { color: colors.surface, fontSize: 12, fontWeight: '900', letterSpacing: 0.5 },
});
