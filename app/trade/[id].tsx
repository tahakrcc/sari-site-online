import { AppModal as Modal } from '@/components/ui/AppModal';
import { KeyboardModalFrame } from '@/components/ui/KeyboardModalFrame';
import { useSafeRouter } from '@/lib/navigation';
import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { TradeConfirmation } from '@/components/vehicle/TradeConfirmation';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { AppIcon } from '@/components/ui/AppIcon';
import { BadgeChip } from '@/components/ui/BadgeChip';
import { PlayerAvatar } from '@/components/ui/PlayerAvatar';
import { ActionButton } from '@/components/ui/ActionButton';
import { ScreenState } from '@/components/ui/ScreenState';
import { KeyboardSafeForm } from '@/components/ui/keyboard-safe-layout';
import { colors, radius, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useListingByIdRaw } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';
import { useTradeOfferById, useTradeOfferMutations, useTradeOffersForListing, useTradeVehicleCandidates } from '@/hooks/api';
import { errorMessage } from '@/lib/errors';
import { isLiveTransaction } from '@/lib/transactionDetail';
import { useMinuteNow } from '@/hooks/useClockRefresh';
import type { TradeOffer, TradeVehicleCandidate } from '@/types/trade';

export default function TradeScreen() {
  const { id, tradeOfferId } = useLocalSearchParams<{ id: string; tradeOfferId?: string }>();
  const router = useSafeRouter();
  const screenFocused = useIsFocused();
  const player = usePlayerStore((state) => state.player);
  const listingState = useListingByIdRaw(id);
  const listing = listingState ?? undefined;
  const offers = useTradeOffersForListing(id);
  const focused = useTradeOfferById(tradeOfferId);
  const focusedOffer = focused.offer?.listingGameId === id ? focused.offer : undefined;
  const relatedOffers = focusedOffer && !offers.items.some((offer) => offer.id === focusedOffer.id)
    ? [focusedOffer, ...offers.items]
    : offers.items;
  const now = useMinuteNow();
  const [candidateSearch, setCandidateSearch] = useState('');
  const [candidateSort, setCandidateSort] = useState<'newest' | 'valueHigh' | 'valueLow'>('newest');
  const { submitTradeOffer, respondToTradeOffer } = useTradeOfferMutations();
  // Keep the explicit choice when searching or sorting replaces the candidate page.
  const [selectedChoice, setSelectedChoice] = useState<{ listingId: string; vehicle: TradeVehicleCandidate } | null>(null);
  const selected = selectedChoice?.listingId === id ? selectedChoice.vehicle : null;
  const [cash, setCash] = useState('0');
  const [counterById, setCounterById] = useState<Record<string, string>>({});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [acceptChoice, setAcceptChoice] = useState<{ offer: TradeOffer; action: 'accept' | 'accept_counter' } | null>(null);
  const isSeller = listing?.sellerId === player.id || relatedOffers.some((offer) => offer.recipientId === player.id);
  useEffect(() => {
    setSelectedChoice(null);
    setCandidateSearch('');
    setCash('0');
  }, [id]);
  const myActive = relatedOffers.find((offer) => offer.proposerId === player.id && isLiveTransaction(offer.status, offer.expiresAt, now));
  const myLatest = relatedOffers.find((offer) => offer.proposerId === player.id);
  const displayedOwnOffer = focusedOffer?.proposerId === player.id ? focusedOffer : myActive ?? myLatest;
  const canSubmitNew = Boolean(listing && !offers.isLoading && !myActive);
  const candidates = useTradeVehicleCandidates(id, candidateSearch, candidateSort, screenFocused && !isSeller && canSubmitNew && (pickerOpen || !selected));
  const incoming = useMemo(() => relatedOffers.filter((offer) => offer.recipientId === player.id)
    .sort((a, b) => a.id === focusedOffer?.id ? -1 : b.id === focusedOffer?.id ? 1 : b.updatedAt.localeCompare(a.updatedAt)), [relatedOffers, player.id, focusedOffer?.id]);

  const submit = async () => {
    if (!selected || busyId || !canSubmitNew) return;
    setBusyId('new');
    setError('');
    try {
      await submitTradeOffer({ listingGameId: id, offeredVehicleGameId: selected.id, cashAmount: Number(cash || 0) });
    } catch (reason) {
      setError(errorMessage(reason, 'Takas teklifi gönderilemedi. Lütfen tekrar dene.'));
    } finally {
      setBusyId(null);
    }
  };

  const respond = async (offer: TradeOffer, action: 'accept' | 'reject' | 'counter' | 'withdraw_counter' | 'accept_counter' | 'cancel', confirmed = false): Promise<boolean> => {
    if (busyId) return false;
    if (!confirmed && (action === 'accept' || action === 'accept_counter')) {
      setError(''); setAcceptChoice({ offer, action }); return false;
    }
    const counterText = counterById[offer.id]?.trim();
    if (action === 'counter' && !counterText) {
      setError('Karşı teklif göndermek için önce yeni nakit farkını yazmalısın.');
      return false;
    }
    setBusyId(offer.id);
    setError('');
    try {
      const result = await respondToTradeOffer({
        tradeOfferId: offer.id as any,
        action,
        counterCashAmount: action === 'counter' ? Number(counterText) : undefined,
      });
      if (result?.outcome === 'expired') { setError('Takas teklifinin 24 saatlik süresi doldu.'); return false; }
      return action === 'accept' || action === 'accept_counter';
    } catch (reason) {
      setError(errorMessage(reason, 'Takas işlemi tamamlanamadı. Lütfen tekrar dene.'));
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const confirmation = acceptChoice ? <TradeConfirmation key={acceptChoice.offer.id} offer={acceptChoice.offer} action={acceptChoice.action} playerId={player.id} error={error} onConfirm={() => respond(acceptChoice.offer, acceptChoice.action, true)} onClose={() => setAcceptChoice(null)} /> : null;

  if ((tradeOfferId && focused.isLoading) || (!tradeOfferId && (listingState === undefined || (!listing && offers.isLoading)))) {
    return <View style={styles.screen}>{confirmation}<MarketHeader title="Takas" compact onBack={() => router.back()} /><ScreenState kind="loading" title="Takas hazırlanıyor" description="Araçlar ve teklifler kontrol ediliyor." /></View>;
  }
  if ((tradeOfferId && !focusedOffer) || (!listing && relatedOffers.length === 0)) {
    return <View style={styles.screen}>{confirmation}<MarketHeader title="Takas" compact onBack={() => router.back()} /><ScreenState kind="empty" title="Takas bulunamadı" description="İlan kapanmış veya takas kaydı kaldırılmış olabilir." /></View>;
  }

  return <View style={styles.screen}>
    {confirmation}
    <MarketHeader title="Araç Takası" compact onBack={() => router.back()} />
    <KeyboardSafeForm contentPadding={false} contentContainerStyle={styles.content} showKeyboardToolbar showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        <Text style={styles.eyebrow}>TAKAS EDİLECEK İLAN</Text>
        <Text style={styles.heroTitle}>{listing ? `${listing.brand} ${listing.model} ${listing.trim}` : focusedOffer?.targetVehicleTitle ?? relatedOffers[0]?.targetVehicleTitle}</Text>
        <Text style={styles.heroPrice}>{formatPrice(listing?.price ?? focusedOffer?.targetVehicleValue ?? relatedOffers[0]?.targetVehicleValue ?? 0)}</Text>
        <Text style={styles.heroNote}>Takas işlem bedeli, araçlardan yüksek değerli olanın %1’idir ve teklif verenden kesilir.</Text>
      </View>

      {isSeller ? (
        <>
          <Text style={styles.sectionTitle}>Gelen takas teklifleri</Text>
          {incoming.length ? incoming.map((offer) => <TradeOfferCard key={offer.id} offer={offer} role="recipient" now={now} busy={busyId === offer.id} counterValue={counterById[offer.id]} onCounter={(value) => setCounterById((state) => ({ ...state, [offer.id]: value.replace(/[^0-9]/g, '') }))} onAction={(action) => respond(offer, action)} />) : <ScreenState kind="empty" compact title="Henüz takas teklifi yok" description="Oyuncular araç ve nakit farkı teklif ettiğinde burada görünecek." />}
        </>
      ) : <>
        {displayedOwnOffer ? <TradeOfferCard offer={displayedOwnOffer} role="proposer" now={now} busy={busyId === displayedOwnOffer.id} onCounter={() => {}} onAction={(action) => respond(displayedOwnOffer, action)} /> : null}
        {myActive && displayedOwnOffer?.id !== myActive.id ? <TradeOfferCard offer={myActive} role="proposer" now={now} busy={busyId === myActive.id} onCounter={() => {}} onAction={(action) => respond(myActive, action)} /> : null}
        {canSubmitNew ? (!selected && candidates.isLoading ? (
        <View style={styles.loading}><ActivityIndicator color={colors.brandBlue} /><Text style={styles.loadingText}>Garajın kontrol ediliyor</Text></View>
      ) : !selected && candidates.items.length === 0 && !candidates.canLoadMore && !candidates.isLoadingMore && !candidateSearch.trim() ? (
        <ScreenState kind="empty" icon="car" title="Takasa uygun araç yok" description="İlandaki, başka işlemdeki veya başarısız tamir görmüş parçalık araçlar takasa sunulamaz." />
      ) : (
        <>
          <Text style={styles.sectionTitle}>Senin teklifin</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={selected ? `${selected.title} takas aracını değiştir` : 'Takasa verilecek aracı seç'} onPress={() => setPickerOpen(true)} style={styles.selector}>
            {selected ? <VehiclePhoto photoUrls={selected.photoUrls} label={selected.title} compact style={styles.vehiclePhoto} /> : <View style={styles.offerPhotoFallback}><AppIcon name="car" size={24} color={colors.brandBlue} /></View>}
            <View style={styles.selectorCopy}>
              <Text style={styles.vehicleTitle}>{selected?.title ?? 'Takasa vereceğin aracı seç'}</Text>
              {selected ? <><Text style={styles.vehicleMeta}>{selected.year} · {selected.mileage.toLocaleString('tr-TR')} km</Text>
              <Text style={styles.tradeValue}>Takas değeri: {formatPrice(selected.tradeValue)}</Text>
              {selected.scrapHistory ? <View style={styles.scrapBadge}><AppIcon name="warning" size={12} color={colors.danger} /><Text style={styles.scrapBadgeText}>HURDALIK GEÇMİŞLİ · DEĞER HURDA ALIMINA GÖRE</Text></View> : selected.hasDamage ? <Text style={styles.damageText}>HASARLI ARAÇ</Text> : null}</> : null}
            </View>
            <AppIcon name="down" size={18} color={colors.subtle} />
          </Pressable>
          <View style={styles.cashBox}>
            <Text style={styles.inputLabel}>EKLEYECEĞİN NAKİT FARKI</Text>
            <TextInput value={cash} onChangeText={(value) => setCash(value.replace(/[^0-9]/g, ''))} keyboardType="number-pad" returnKeyType="done" onSubmitEditing={submit} style={styles.input} accessibilityLabel="Takas nakit farkı" />
            <Text style={styles.cashPreview}>{formatPrice(Number(cash || 0))}</Text>
          </View>
          <View style={styles.summary}>
            <SummaryRow label="Verdiğin araç" value={selected ? formatPrice(selected.tradeValue) : 'Araç seçilmedi'} />
            <SummaryRow label="Nakit farkı" value={formatPrice(Number(cash || 0))} />
            <SummaryRow label="Tahmini işlem bedeli" value={selected ? formatPrice(selected.feeEstimate) : '—'} strong />
          </View>
          <ActionButton label="Takas Teklifini Gönder" icon="refresh" busy={busyId === 'new'} disabled={!selected || busyId !== null} onPress={submit} />
        </>
      )) : null}
      </>}
      {error ? <View style={styles.error}><AppIcon name="warning" size={16} color={colors.danger} /><Text style={styles.errorText}>{error}</Text></View> : null}
    </KeyboardSafeForm>

    <VehiclePicker
      visible={pickerOpen}
      vehicles={candidates.items}
      selectedId={selected?.id}
      search={candidateSearch}
      sort={candidateSort}
      canLoadMore={candidates.canLoadMore}
      isLoadingMore={candidates.isLoadingMore}
      onSearch={setCandidateSearch}
      onSort={setCandidateSort}
      onLoadMore={candidates.loadMore}
      onClose={() => { setCandidateSearch(''); setPickerOpen(false); }}
      onSelect={(vehicle) => { setSelectedChoice({ listingId: id, vehicle }); setCandidateSearch(''); setPickerOpen(false); }}
    />
  </View>;
}

function TradeOfferCard({ offer, role, now, busy, counterValue, onCounter, onAction }: { offer: TradeOffer; role: 'proposer' | 'recipient'; now: number; busy: boolean; counterValue?: string; onCounter: (value: string) => void; onAction: (action: 'accept' | 'reject' | 'counter' | 'withdraw_counter' | 'accept_counter' | 'cancel') => void }) {
  const cash = offer.counterCashAmount ?? offer.cashAmount;
  const counterAmount = Number(counterValue);
  const counterReady = counterValue !== undefined && counterValue.trim() !== '' && Number.isSafeInteger(counterAmount) && counterAmount >= 0 && counterAmount !== offer.cashAmount;
  const live = isLiveTransaction(offer.status, offer.expiresAt, now);
  const status = !live && ['pending', 'countered'].includes(offer.status) ? 'SÜRESİ DOLDU' : { pending: 'YANIT BEKLİYOR', countered: 'KARŞI TEKLİF', accepted: 'TAKAS TAMAMLANDI', rejected: 'REDDEDİLDİ', cancelled: 'İPTAL EDİLDİ', expired: 'SÜRESİ DOLDU' }[offer.status];
  return <View style={[styles.offerCard, offer.status === 'accepted' && styles.accepted]}>
    <Text style={styles.offerDirection}>{role === 'recipient' ? 'GELEN TAKAS TEKLİFİ' : 'GÖNDERDİĞİN TAKAS TEKLİFİ'} · {new Date(offer.createdAt).toLocaleString('tr-TR')}</Text>
    <View style={styles.offerHeader}><PlayerAvatar style={offer.otherAvatar} frame={offer.otherFrame} size={42} /><View style={styles.offerPersonRow}><Text style={styles.offerPerson} numberOfLines={1}>{role === 'recipient' ? offer.proposerName : offer.recipientName}</Text><BadgeChip badgeId={offer.otherBadge} showLabel={false} size={18} /></View><Text style={styles.status}>{status}</Text></View>
    <View style={styles.offerVehicleRow}>
      {offer.offeredVehiclePhotoUrl ? <VehiclePhoto photoUrls={[offer.offeredVehiclePhotoUrl]} label={offer.offeredVehicleTitle} compact style={styles.offerPhoto} /> : <View style={styles.offerPhotoFallback}><AppIcon name="car" size={24} color={colors.brandBlue} /></View>}
      <View style={styles.selectorCopy}><Text style={styles.vehicleTitle}>{offer.offeredVehicleTitle}</Text><Text style={styles.tradeValue}>{formatPrice(offer.offeredVehicleValue)}</Text>{offer.offeredVehicleScrapHistory ? <Text style={styles.damageText}>HURDALIK GEÇMİŞLİ</Text> : null}</View>
    </View>
    <SummaryRow label="Nakit farkı" value={formatPrice(cash)} />
    <SummaryRow label="İşlem bedeli (teklif veren)" value={formatPrice(offer.feeEstimate)} />
    {offer.status === 'countered' ? <View style={styles.counterInfo}><AppIcon name="info" size={15} color={colors.brandBlue} /><Text style={styles.counterInfoText}>{role === 'proposer' ? `İlan sahibi nakit farkını ${formatPrice(offer.cashAmount)} yerine ${formatPrice(cash)} olarak değiştirdi. Kabul edersen aracını verip bu nakit farkını ve işlem bedelini ödersin.` : `Nakit farkını ${formatPrice(offer.cashAmount)} yerine ${formatPrice(cash)} olarak önerdin. Takas, teklif veren kabul ederse tamamlanır.`}</Text></View> : null}
    {offer.events.length ? <View style={styles.timeline}>{offer.events.map((event) => <View key={event.id} style={styles.eventRow}><View style={styles.eventDot} /><Text style={styles.eventText}>{tradeEventLabel(event.type, event.actorName)}{event.cashAmount !== undefined ? ` · ${formatPrice(event.cashAmount)}` : ''}</Text></View>)}</View> : null}
    <Text style={styles.expiry}>Son geçerlilik: {new Date(offer.expiresAt).toLocaleString('tr-TR')}</Text>
    {role === 'recipient' && offer.status === 'pending' && live ? <><Text style={styles.counterHelp}>Karşı teklif verirsen araçlar aynı kalır; yalnızca teklif verenin ödeyeceği nakit farkını değiştirirsin.</Text><TextInput value={counterValue ?? ''} onChangeText={onCounter} keyboardType="number-pad" returnKeyType="done" onSubmitEditing={() => counterReady && onAction('counter')} placeholder={`Yeni nakit farkı · mevcut ${formatPrice(offer.cashAmount)}`} placeholderTextColor={colors.subtle} style={styles.counterInput} accessibilityLabel="Takas karşı teklif nakit farkı" /><View style={styles.actions}><OfferButton label="Reddet" outline onPress={() => onAction('reject')} disabled={busy} /><OfferButton label="Bu Tutarı Öner" outline onPress={() => onAction('counter')} disabled={busy || !counterReady} /><OfferButton label="Kabul Et" onPress={() => onAction('accept')} disabled={busy} /></View></> : null}
    {role === 'recipient' && offer.status === 'countered' && live ? <OfferButton label="Karşı Teklifimi Geri Çek" outline onPress={() => onAction('withdraw_counter')} disabled={busy} /> : null}
    {role === 'proposer' && offer.status === 'countered' && live ? <View style={styles.actions}><OfferButton label="Reddet" outline onPress={() => onAction('reject')} disabled={busy} /><OfferButton label="Kabul Et" onPress={() => onAction('accept_counter')} disabled={busy} /></View> : null}
    {role === 'proposer' && offer.status === 'pending' && live ? <OfferButton label="Teklifi İptal Et" outline onPress={() => onAction('cancel')} disabled={busy} /> : null}
  </View>;
}

const tradeEventLabel = (type: TradeOffer['events'][number]['type'], actor: string) => ({
  offer: `${actor} teklif gönderdi`,
  counter: `${actor} nakit farkını değiştirdi`,
  counter_withdrawn: `${actor} karşı teklifini geri çekti`,
  accepted: `${actor} kabul etti`,
  rejected: `${actor} reddetti`,
  cancelled: `${actor} iptal etti`,
  expired: 'Teklifin süresi doldu',
})[type] ?? `${actor} işlem yaptı`;

function VehiclePicker({ visible, vehicles, selectedId, search, sort, canLoadMore, isLoadingMore, onSearch, onSort, onLoadMore, onClose, onSelect }: { visible: boolean; vehicles: TradeVehicleCandidate[]; selectedId?: string; search: string; sort: 'newest' | 'valueHigh' | 'valueLow'; canLoadMore: boolean; isLoadingMore: boolean; onSearch: (value: string) => void; onSort: (value: 'newest' | 'valueHigh' | 'valueLow') => void; onLoadMore: () => void; onClose: () => void; onSelect: (vehicle: TradeVehicleCandidate) => void }) {
  return <Modal visible={visible} transparent animationType="slide"  onRequestClose={onClose}><KeyboardModalFrame style={styles.overlay}><View style={[styles.sheet, { paddingBottom: spacing.lg }]}><View style={styles.sheetHeader}><Text style={styles.sheetTitle}>Takasa vereceğin aracı seç</Text><Pressable accessibilityRole="button" accessibilityLabel="Araç seçimini kapat" hitSlop={8} onPress={onClose} style={styles.sheetClose}><AppIcon name="close" size={22} color={colors.ink} /></Pressable></View><TextInput value={search} onChangeText={onSearch} placeholder="Marka, model veya araç kodu ara" placeholderTextColor={colors.subtle} style={styles.pickerSearch} accessibilityLabel="Takasa verilecek araçlarda ara" /><View style={styles.pickerSorts}>{search.trim() ? <Text style={styles.loadingText}>Eşleşmeye göre · Değer sıralaması için aramayı temizle</Text> : <><SortChip label="En yeni" active={sort === 'newest'} onPress={() => onSort('newest')} /><SortChip label="Değer: yüksek" active={sort === 'valueHigh'} onPress={() => onSort('valueHigh')} /><SortChip label="Değer: düşük" active={sort === 'valueLow'} onPress={() => onSort('valueLow')} /></>}</View><FlatList
        data={visible ? vehicles : []}
        keyExtractor={vehicle => vehicle.id}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item: vehicle }) => <Pressable onPress={() => onSelect(vehicle)} style={[styles.pickerRow, selectedId === vehicle.id && styles.pickerSelected]}><VehiclePhoto photoUrls={vehicle.photoUrls} label={vehicle.title} compact style={styles.pickerPhoto} /><View style={styles.selectorCopy}><Text style={styles.vehicleTitle}>{vehicle.title}</Text><Text style={styles.vehicleMeta}>{vehicle.year} · {formatPrice(vehicle.tradeValue)}</Text>{vehicle.scrapHistory ? <Text style={styles.damageText}>HURDALIK GEÇMİŞLİ</Text> : vehicle.hasDamage ? <Text style={styles.damageText}>HASARLI</Text> : null}</View><AppIcon name="right" size={17} color={colors.subtle} /></Pressable>}
        ListEmptyComponent={!isLoadingMore ? <Text style={styles.pickerEmpty}>{canLoadMore ? 'Bu sayfada uygun araç yok. Sonraki araçları yükleyebilirsin.' : 'Aramana uygun takas aracı bulunamadı.'}</Text> : null}
        ListFooterComponent={canLoadMore ? <Pressable disabled={isLoadingMore} onPress={onLoadMore} style={styles.pickerMore}><Text style={styles.pickerMoreText}>{isLoadingMore ? 'ARAÇLAR TARANIYOR…' : 'DAHA FAZLA ARAÇ YÜKLE'}</Text></Pressable> : null}
      /></View></KeyboardModalFrame></Modal>;
}

function SortChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) { return <Pressable onPress={onPress} style={[styles.sortChip, active && styles.sortChipActive]}><Text style={[styles.sortChipText, active && styles.sortChipTextActive]}>{label}</Text></Pressable>; }

function SummaryRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) { return <View style={styles.summaryRow}><Text style={styles.summaryLabel}>{label}</Text><Text style={[styles.summaryValue, strong && styles.summaryStrong]}>{value}</Text></View>; }
function OfferButton({ label, outline, onPress, disabled }: { label: string; outline?: boolean; onPress: () => void; disabled?: boolean }) { return <Pressable disabled={disabled} onPress={onPress} style={[styles.offerButton, outline && styles.offerButtonOutline, disabled && { opacity: 0.5 }]}><Text style={[styles.offerButtonText, outline && styles.offerButtonTextOutline]}>{label}</Text></Pressable>; }

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.lg },
  hero: { padding: spacing.xl, borderTopWidth: 4, borderTopColor: colors.primary, backgroundColor: colors.ink }, eyebrow: { color: colors.primary, fontSize: 10, fontWeight: '900', letterSpacing: 1 }, heroTitle: { marginTop: spacing.sm, color: colors.surface, fontSize: 21, fontWeight: '900' }, heroPrice: { marginTop: spacing.sm, color: colors.primary, fontSize: 24, fontWeight: '900' }, heroNote: { marginTop: spacing.md, color: '#C7C7C7', fontSize: 11, lineHeight: 17 },
  sectionTitle: { color: colors.ink, fontSize: 18, fontWeight: '900' }, selector: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, vehiclePhoto: { width: 82, height: 68 }, selectorCopy: { flex: 1, minWidth: 0 }, vehicleTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' }, vehicleMeta: { marginTop: 4, color: colors.muted, fontSize: 10 }, tradeValue: { marginTop: 5, color: colors.brandBlue, fontSize: 11, fontWeight: '900' }, scrapBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 7 }, scrapBadgeText: { flex: 1, color: colors.danger, fontSize: 7, fontWeight: '900' }, damageText: { marginTop: 5, color: colors.danger, fontSize: 8, fontWeight: '900' },
  cashBox: { padding: spacing.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, inputLabel: { color: colors.muted, fontSize: 9, fontWeight: '900' }, input: { height: 50, marginTop: spacing.sm, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, color: colors.ink, fontSize: 17, fontWeight: '900' }, cashPreview: { marginTop: spacing.sm, color: colors.brandBlue, fontSize: 16, fontWeight: '900' },
  summary: { padding: spacing.lg, backgroundColor: colors.infoSoft }, summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 34, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }, summaryLabel: { color: colors.muted, fontSize: 10 }, summaryValue: { color: colors.ink, fontSize: 11, fontWeight: '800' }, summaryStrong: { color: colors.brandBlue },
  error: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: '#E8BABA', backgroundColor: '#FFF5F5' }, errorText: { flex: 1, color: colors.danger, fontSize: 11, lineHeight: 16 }, loading: { alignItems: 'center', padding: spacing.xxxl }, loadingText: { marginTop: spacing.sm, color: colors.muted },
  offerCard: { padding: spacing.lg, borderWidth: 1, borderTopWidth: 4, borderColor: '#D9BD45', backgroundColor: '#FFF9E2', gap: spacing.sm }, accepted: { borderColor: colors.success, backgroundColor: colors.successSoft }, offerDirection: { color: colors.brandBlue, fontSize: 8, fontWeight: '900', letterSpacing: 0.7 }, offerHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm }, offerPersonRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.xs }, offerPerson: { flexShrink: 1, color: colors.ink, fontSize: 14, fontWeight: '900' }, status: { color: colors.brandBlue, fontSize: 8, fontWeight: '900', textAlign: 'right' }, offerVehicleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm }, offerPhoto: { width: 76, height: 58 }, offerPhotoFallback: { width: 76, height: 58, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface }, expiry: { color: colors.muted, fontSize: 8 }, counterHelp: { color: colors.muted, fontSize: 9, lineHeight: 14 }, counterInfo: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' }, counterInfoText: { flex: 1, color: colors.info, fontSize: 9, lineHeight: 14 }, timeline: { gap: 6, paddingVertical: spacing.sm }, eventRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm }, eventDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.brandBlue }, eventText: { flex: 1, color: colors.muted, fontSize: 8, lineHeight: 12 }, counterInput: { height: 46, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.ink, fontWeight: '900' }, actions: { flexDirection: 'row', gap: 6 }, offerButton: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', marginTop: spacing.sm, paddingHorizontal: 6, backgroundColor: colors.brandBlue }, offerButtonOutline: { borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.surface }, offerButtonText: { color: colors.surface, fontSize: 8, fontWeight: '900', textAlign: 'center' }, offerButtonTextOutline: { color: colors.brandBlue },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' }, sheet: { maxHeight: '78%', padding: spacing.lg, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, backgroundColor: colors.surface }, sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm, paddingBottom: spacing.md }, sheetTitle: { flex: 1, minWidth: 0, color: colors.ink, fontSize: 17, fontWeight: '900' }, sheetClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, pickerSearch: { height: 46, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, color: colors.ink, backgroundColor: colors.background }, pickerSorts: { flexDirection: 'row', gap: 6, paddingVertical: spacing.sm }, sortChip: { flex: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderWidth: 1, borderColor: colors.border }, sortChipActive: { borderColor: colors.brandBlue, backgroundColor: colors.infoSoft }, sortChipText: { color: colors.muted, fontSize: 7, fontWeight: '800', textAlign: 'center' }, sortChipTextActive: { color: colors.brandBlue }, pickerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 82, padding: spacing.sm, borderTopWidth: 1, borderColor: colors.border }, pickerSelected: { backgroundColor: colors.infoSoft }, pickerPhoto: { width: 72, height: 56 }, pickerEmpty: { padding: spacing.xl, color: colors.muted, fontSize: 10, textAlign: 'center' }, pickerMore: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: spacing.sm, borderWidth: 1, borderColor: colors.brandBlue }, pickerMoreText: { color: colors.brandBlue, fontSize: 8, fontWeight: '900' },
});
