import { KeyboardSafeForm } from '@/components/ui/keyboard-safe-layout';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { AppModal as Modal } from '@/components/ui/AppModal';
import { KeyboardModalFrame } from '@/components/ui/KeyboardModalFrame';
import { ModalScrollArea } from '@/components/ui/ModalScrollArea';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { useSafeRouter } from '@/lib/navigation';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { vehicleCatalog } from '@/data/catalog';
import { errorMessage } from '@/lib/errors';
import { usePlayerStore } from '@/store/player';
import { useMyVehiclesPaged } from '@/hooks/useMarketData';
import { useMinuteRefreshKey } from '@/hooks/useClockRefresh';

type Wanted = { _id: Id<'wantedRequests'>; buyerId: Id<'players'>; buyerName: string; brand: string; model: string; price: number; maxMileage?: number; note?: string; status: 'active' | 'closed' | 'fulfilled'; closedReason?: 'user_cancelled' | 'expired'; closedAt?: number; expiresAt: number };

function remainingLabel(expiresAt: number) {
  const remaining = Math.max(0, expiresAt - Date.now());
  const days = Math.floor(remaining / 86_400_000);
  const hours = Math.max(1, Math.ceil((remaining % 86_400_000) / 3_600_000));
  return days > 0 ? `${days} gün ${hours} saat kaldı` : `${hours} saat kaldı`;
}

function requestStatusLabel(row: Wanted) {
  if (row.status === 'active') return `${formatPrice(row.price)} blokede`;
  if (row.status === 'fulfilled') return 'Araç alındı';
  return row.closedReason === 'expired' ? 'Süresi doldu' : 'Talep kapatıldı';
}

export default function WantedScreen() {
  const router = useSafeRouter();
  const player = usePlayerStore(state => state.player);
  const [tab, setTab] = useState<'market' | 'mine'>('market');
  const [brandFilter, setBrandFilter] = useState('');
  const [brandPickerOpen, setBrandPickerOpen] = useState(false);
  const [brandSearch, setBrandSearch] = useState('');
  const market = usePaginatedQuery(api.wantedRequests.browse, tab === 'market' ? { brand: brandFilter || undefined } : 'skip', { initialNumItems: 20 });
  const mine = usePaginatedQuery(api.wantedRequests.mine, tab === 'mine' ? {} : 'skip', { initialNumItems: 20 });
  const [selected, setSelected] = useState<Wanted | null>(null);
  const [vehicleId, setVehicleId] = useState('');
  const [offerPrice, setOfferPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmSell, setConfirmSell] = useState(false);
  const sellNow = useMutation(api.wantedRequests.sellNow);
  const propose = useMutation(api.wantedRequests.propose);
  const vehicles = useMyVehiclesPaged('', 40, Boolean(selected), selected?._id);
  const current = tab === 'market' ? market : mine;
  useMinuteRefreshKey(tab === 'market');
  const visibleRequests = tab === 'market'
    ? current.results.filter((row) => row.expiresAt > Date.now())
    : current.results;
  const filteredBrands = vehicleCatalog.filter(brand => brand.name.toLocaleLowerCase('tr-TR').includes(brandSearch.trim().toLocaleLowerCase('tr-TR')));
  const matching = selected ? vehicles.items : [];
  useEffect(() => {
    if (selected && !vehicles.isLoadingFirst && matching.length === 0 && vehicles.canLoadMore) vehicles.loadMore(40);
  }, [selected, vehicles.isLoadingFirst, vehicles.canLoadMore, vehicles.loadMore, matching.length]);
  const run = async (mode: 'sell' | 'offer') => {
    if (!selected || !vehicleId) { setError('Önce uygun aracını seç.'); return; }
    const amount = Number(offerPrice);
    if (mode === 'offer' && (!Number.isSafeInteger(amount) || amount <= 0)) { setError('Geçerli bir pazarlık fiyatı gir.'); return; }
    setBusy(true); setError('');
    try {
      if (mode === 'sell') await sellNow({ requestId: selected._id, vehicleGameId: vehicleId });
      else await propose({ requestId: selected._id, vehicleGameId: vehicleId, price: amount });
      setSelected(null); setVehicleId(''); setOfferPrice(''); setConfirmSell(false);
    } catch (e) { setError(errorMessage(e, 'İşlem tamamlanamadı.')); }
    finally { setBusy(false); }
  };
  return <ScreenSafeArea style={s.screen}>
    <MarketHeader title="Araç Aranıyor" compact onBack={() => router.back()} />
    <View style={s.tabs}><Pressable onPress={() => setTab('market')} style={[s.tab, tab === 'market' && s.tabActive]}><Text style={s.tabText}>Genel Talepler</Text></Pressable><Pressable onPress={() => setTab('mine')} style={[s.tab, tab === 'mine' && s.tabActive]}><Text style={s.tabText}>Taleplerim</Text></Pressable></View>
    <FlatList data={visibleRequests} keyExtractor={row => row._id} initialNumToRender={8} maxToRenderPerBatch={8} windowSize={5} contentContainerStyle={s.content}
      ListHeaderComponent={<>
      <Pressable style={s.newButton} onPress={() => router.push('/wanted/new' as any)}><Text style={s.newText}>+ Aradığım Arabayı İlan Ver</Text></Pressable>
      {tab === 'market' ? <Pressable accessibilityRole="button" accessibilityLabel={`Marka filtresi, ${brandFilter || 'tüm markalar'}`} onPress={() => { setBrandSearch(''); setBrandPickerOpen(true); }} style={s.filterSelector}><View><Text style={s.filterTitle}>MARKA FİLTRESİ</Text><Text style={s.filterValue}>{brandFilter || 'Tüm markalar'}</Text></View><Text style={s.filterAction}>Değiştir ›</Text></Pressable> : null}
      {tab === 'mine' ? <View style={s.balance}><Text style={s.balanceText}>Kullanılabilir: {formatPrice(player.balance)}</Text><Text style={s.balanceText}>Blokeli para: {formatPrice(player.blockedBalance ?? 0)}</Text></View> : null}
      </>}
      ListEmptyComponent={current.status === 'LoadingFirstPage' || current.status === 'LoadingMore' ? <ActivityIndicator color={colors.brandBlue} style={{ marginTop: 24 }} /> : <Text style={s.empty}>{tab === 'market' && current.status === 'CanLoadMore' ? 'Bu sayfadaki talepler gizlendi. Diğer talepleri görmek için Daha fazla göster.' : brandFilter && tab === 'market' ? `${brandFilter} için aktif talep yok.` : 'Henüz alım talebi bulunmuyor.'}</Text>}
      renderItem={({ item: row }) => <WantedCard key={row._id} row={row} mine={tab === 'mine' || String(row.buyerId) === player.id} onSell={() => { setSelected(row); setVehicleId(''); setOfferPrice(String(row.price)); setError(''); }} />}
      ListFooterComponent={current.status === 'CanLoadMore' ? <Pressable style={s.more} onPress={() => current.loadMore(20)}><Text style={s.moreText}>Daha fazla göster</Text></Pressable> : null}
    />
    <Modal visible={Boolean(selected)} animationType="slide" onRequestClose={() => setSelected(null)}>
      <SafeAreaView style={s.screen} edges={['top', 'bottom', 'left', 'right']}><MarketHeader title={confirmSell ? 'Satışı Onayla' : 'Aracımla Yanıtla'} compact onBack={() => confirmSell ? setConfirmSell(false) : setSelected(null)} />
      {confirmSell ? <View style={s.content}>
        <Text style={s.heading}>Satışı onayla</Text>
        <Text style={s.sub}>Seçtiğin araç {formatPrice(selected?.price ?? 0)} karşılığında alıcıya hemen devredilecek. Satıştan oyun piyasa komisyonu kesilir.</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Aracımı satışı onayla" disabled={busy} onPress={() => void run('sell')} style={[s.primary, busy && s.disabled]}><Text style={s.primaryText}>{busy ? 'İşleniyor…' : 'Aracımı Sat'}</Text></Pressable>
        <Pressable disabled={busy} onPress={() => setConfirmSell(false)} style={s.secondary}><Text style={s.secondaryText}>Vazgeç</Text></Pressable>
        {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      </View> : <KeyboardSafeForm contentPadding={false} safeAreaEdges={[]} contentContainerStyle={s.content} showKeyboardToolbar>
        <Text style={s.heading}>{selected?.brand} {selected?.model}</Text><Text style={s.sub}>Kesin alım fiyatı: {formatPrice(selected?.price ?? 0)}</Text>
        <Text style={s.label}>UYGUN ARACINI SEÇ</Text>
        {matching.length === 0 ? <Text style={s.empty}>{vehicles.isLoadingFirst || vehicles.canLoadMore || vehicles.isLoadingMore ? 'Garajındaki eşleşen araçlar aranıyor…' : 'Bu marka ve modelde aracın bulunamadı.'}</Text> : matching.map(vehicle => {
          const reason = selected?.maxMileage !== undefined && vehicle.mileage > selected.maxMileage
            ? `İlanın ${selected.maxMileage.toLocaleString('tr-TR')} km sınırını aşıyor.`
            : vehicle.listingEligibility === 'listed' ? 'Aktif satış ilanında; önce ilanı kaldır.'
            : vehicle.listingEligibility === 'gallery_deal' ? 'Devam eden galeri anlaşmasında.'
            : vehicle.listingEligibility === 'trade_offer' ? 'Devam eden takas teklifinde.'
            : vehicle.listingEligibility === 'damaged' ? 'Onarılmamış hasarı var.'
            : undefined;
          return <Pressable key={vehicle.id} disabled={Boolean(reason)} onPress={() => setVehicleId(vehicle.id)} style={[s.vehicle, vehicleId === vehicle.id && s.vehicleActive, reason && s.disabled]}><Text style={s.vehicleText}>{vehicle.brand} {vehicle.model} · {vehicle.year} · {vehicle.mileage.toLocaleString('tr-TR')} km</Text>{reason ? <Text style={s.vehicleReason}>{reason}</Text> : null}</Pressable>;
        })}
        {vehicles.canLoadMore ? <Pressable onPress={() => vehicles.loadMore(40)} style={s.more}><Text style={s.moreText}>Garajdaki diğer araçlar</Text></Pressable> : null}
        <Pressable accessibilityRole="button" onPress={() => { setError(''); setConfirmSell(true); }} disabled={!vehicleId || busy} style={[s.primary, (!vehicleId || busy) && s.disabled]}><Text style={s.primaryText}>Bu Fiyata Sat · {formatPrice(selected?.price ?? 0)}</Text></Pressable>
        <Text style={s.label}>PAZARLIK ET</Text><TextInput accessibilityLabel="Önerdiğin satış fiyatı" keyboardType="number-pad" value={offerPrice} onChangeText={setOfferPrice} style={s.input} />
        <Pressable accessibilityRole="button" onPress={() => void run('offer')} disabled={!vehicleId || busy} style={[s.secondary, (!vehicleId || busy) && s.disabled]}><Text style={s.secondaryText}>Fiyat Öner</Text></Pressable>
        {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      </KeyboardSafeForm>}</SafeAreaView>
    </Modal>
    <Modal visible={brandPickerOpen} transparent animationType="fade" onRequestClose={() => setBrandPickerOpen(false)}><KeyboardModalFrame style={s.overlay}><View style={s.brandPicker}><View style={s.pickerHeader}><View><Text style={s.heading}>Marka seç</Text><Text style={s.sub}>Genel talepleri markaya göre daralt.</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Marka seçimini kapat" onPress={() => setBrandPickerOpen(false)} style={s.pickerClose}><Text style={s.pickerCloseText}>×</Text></Pressable></View><TextInput accessibilityLabel="Marka ara" placeholder="Marka ara" value={brandSearch} onChangeText={setBrandSearch} style={s.searchInput} /><ScrollView style={s.brandList} keyboardShouldPersistTaps="handled"><Pressable onPress={() => { setBrandFilter(''); setBrandPickerOpen(false); }} style={[s.brandOption, !brandFilter && s.brandOptionActive]}><Text style={[s.brandOptionText, !brandFilter && s.brandOptionTextActive]}>Tüm markalar</Text>{!brandFilter ? <Text style={s.check}>✓</Text> : null}</Pressable>{filteredBrands.map(brand => <Pressable key={brand.name} onPress={() => { setBrandFilter(brand.name); setBrandPickerOpen(false); }} style={[s.brandOption, brandFilter === brand.name && s.brandOptionActive]}><Text style={[s.brandOptionText, brandFilter === brand.name && s.brandOptionTextActive]}>{brand.name}</Text>{brandFilter === brand.name ? <Text style={s.check}>✓</Text> : null}</Pressable>)}{filteredBrands.length === 0 ? <Text style={s.emptySearch}>Aramana uyan marka yok.</Text> : null}</ScrollView></View></KeyboardModalFrame></Modal>
  </ScreenSafeArea>;
}

function WantedCard({ row, mine, onSell }: { row: Wanted; mine: boolean; onSell: () => void }) {
  const available = usePlayerStore(state => state.player.balance);
  const close = useMutation(api.wantedRequests.close);
  const respond = useMutation(api.wantedRequests.respond);
  const offers = useQuery(api.wantedRequests.offersForMine, mine && row.status === 'active' ? { requestId: row._id } : 'skip');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [confirmOffer, setConfirmOffer] = useState<{ id: Id<'wantedOffers'>; title: string; price: number } | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const act = async (task: () => Promise<unknown>) => { setBusy(true); setError(''); try { await task(); } catch (e) { setError(errorMessage(e, 'İşlem tamamlanamadı.')); } finally { setBusy(false); } };
  return <View style={s.card}><View style={s.cardTop}><Text style={s.cardTitle}>{row.brand} {row.model}</Text><Text style={s.price}>{formatPrice(row.price)}</Text></View>
    <Text style={s.sub}>{mine ? 'Senin talebin' : row.buyerName} · {row.maxMileage !== undefined ? `${row.maxMileage.toLocaleString('tr-TR')} km altı` : 'Km sınırı yok'}</Text>
    <Text style={s.time}>{row.status === 'active' ? remainingLabel(row.expiresAt) : row.closedAt ? new Date(row.closedAt).toLocaleDateString('tr-TR') : ''}</Text>
    {row.note ? <Text style={s.note}>{row.note}</Text> : null}
    {mine ? <><Text style={s.status}>{requestStatusLabel(row)}</Text>
      {offers?.map(offer => <View key={offer._id} style={s.offer}><Text style={s.sub}>{offer.sellerName} · {offer.vehicleTitle} · {formatPrice(offer.price)}</Text><View style={s.offerActions}><Pressable disabled={busy} onPress={() => setConfirmOffer({ id: offer._id, title: offer.vehicleTitle, price: offer.price })} style={s.smallPrimary}><Text style={s.primaryText}>Kabul Et</Text></Pressable><Pressable disabled={busy} onPress={() => void act(() => respond({ offerId: offer._id, accept: false }))} style={s.smallSecondary}><Text style={s.secondaryText}>Reddet</Text></Pressable></View></View>)}
      {row.status === 'active' ? <Pressable disabled={busy} onPress={() => setConfirmClose(true)} style={s.closeButton}><Text style={s.closeText}>Talebi Kapat</Text></Pressable> : null}</> : <Pressable onPress={onSell} style={s.primary}><Text style={s.primaryText}>Aracımla Yanıtla</Text></Pressable>}
    {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
    <Modal visible={Boolean(confirmOffer)} transparent animationType="fade" onRequestClose={() => setConfirmOffer(null)}><ModalScrollArea style={s.overlay}><View style={s.confirm}><Text style={s.heading}>Alımı onayla</Text><Text style={s.sub}>{confirmOffer?.title}</Text><Text style={s.sub}>Satış fiyatı: {formatPrice(confirmOffer?.price ?? 0)}</Text><Text style={s.sub}>Blokeden kullanılacak: {formatPrice(Math.min(row.price, confirmOffer?.price ?? 0))}</Text><Text style={s.sub}>Kullanılabilir bakiyenden ek ödeme: {formatPrice(Math.max(0, (confirmOffer?.price ?? 0) - row.price))}</Text><Pressable disabled={busy || available + row.price < (confirmOffer?.price ?? 0)} onPress={() => { if (!confirmOffer) return; const id = confirmOffer.id; void act(async () => { await respond({ offerId: id, accept: true }); setConfirmOffer(null); }); }} style={[s.primary, (busy || available + row.price < (confirmOffer?.price ?? 0)) && s.disabled]}><Text style={s.primaryText}>{available + row.price < (confirmOffer?.price ?? 0) ? 'Bakiye Yetersiz' : busy ? 'İşleniyor…' : 'Aracı Satın Al'}</Text></Pressable><Pressable onPress={() => setConfirmOffer(null)} style={s.secondary}><Text style={s.secondaryText}>Vazgeç</Text></Pressable>{error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}</View></ModalScrollArea></Modal>
    <Modal visible={confirmClose} transparent animationType="fade" onRequestClose={() => setConfirmClose(false)}><ModalScrollArea style={s.overlay}><View style={s.confirm}><Text style={s.heading}>Talebi kapat?</Text><Text style={s.sub}>{row.brand} {row.model} talebin genel listeden kaldırılacak.</Text><Text style={s.refund}>{formatPrice(row.price)} kullanılabilir bakiyene geri aktarılacak.</Text><Pressable disabled={busy} onPress={() => void act(async () => { await close({ requestId: row._id }); setConfirmClose(false); })} style={s.dangerButton}><Text style={s.primaryText}>{busy ? 'Kapatılıyor…' : 'Talebi Kapat ve Parayı İade Et'}</Text></Pressable><Pressable disabled={busy} onPress={() => setConfirmClose(false)} style={s.secondary}><Text style={s.secondaryText}>Vazgeç</Text></Pressable>{error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}</View></ModalScrollArea></Modal>
  </View>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, tabs: { flexDirection: 'row', backgroundColor: colors.surface, borderBottomWidth: 1, borderColor: colors.border },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 13 }, tabActive: { borderBottomWidth: 3, borderColor: colors.brandBlue }, tabText: { fontSize: 10, fontWeight: '800', color: colors.ink },
  content: { padding: spacing.lg, paddingBottom: 75 }, newButton: { backgroundColor: colors.brandBlue, minHeight: 48, justifyContent: 'center', alignItems: 'center', marginBottom: 14 }, newText: { color: '#fff', fontSize: 10, fontWeight: '900' },
  filterSelector: { minHeight: 58, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginBottom: 14, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, filterTitle: { color: colors.brandBlue, fontWeight: '900', fontSize: 8, letterSpacing: 1 }, filterValue: { color: colors.ink, fontWeight: '900', fontSize: 12, marginTop: 4 }, filterAction: { color: colors.brandBlue, fontSize: 10, fontWeight: '900' },
  balance: { backgroundColor: '#EAF4F9', padding: 14, gap: 7, marginBottom: 14 }, balanceText: { fontSize: 10, fontWeight: '800', color: colors.ink }, empty: { color: colors.muted, fontSize: 10, textAlign: 'center', marginTop: 30 },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: 14, marginBottom: 10 }, cardTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 }, cardTitle: { fontSize: 12, fontWeight: '900', color: colors.ink, flex: 1 }, price: { fontSize: 13, fontWeight: '900', color: colors.brandBlue },
  sub: { color: colors.muted, fontSize: 9, lineHeight: 14, marginTop: 6 }, time: { color: colors.brandBlue, fontSize: 9, fontWeight: '800', marginTop: 5 }, note: { color: colors.ink, fontSize: 10, lineHeight: 15, marginTop: 9 }, status: { color: colors.brandBlue, fontSize: 10, fontWeight: '800', marginTop: 10 }, refund: { color: colors.ink, fontSize: 11, lineHeight: 16, fontWeight: '900', marginTop: 12 },
  heading: { fontSize: 16, fontWeight: '900', color: colors.ink }, label: { color: colors.brandBlue, fontWeight: '900', fontSize: 9, letterSpacing: 0.8, marginTop: 24, marginBottom: 10 },
  vehicle: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 14, marginBottom: 8 }, vehicleActive: { borderColor: colors.brandBlue, backgroundColor: '#EAF4F9' }, vehicleText: { fontSize: 11, fontWeight: '800', color: colors.ink },
  vehicleReason: { marginTop: 5, color: colors.muted, fontSize: 9 },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: 12, color: colors.ink, fontSize: 12 }, primary: { backgroundColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center', minHeight: 46, marginTop: 12 }, primaryText: { color: '#fff', fontSize: 10, fontWeight: '900' },
  secondary: { borderColor: colors.brandBlue, borderWidth: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44, marginTop: 8 }, secondaryText: { color: colors.brandBlue, fontSize: 10, fontWeight: '900' }, disabled: { opacity: 0.45 },
  more: { alignItems: 'center', padding: 14 }, moreText: { color: colors.brandBlue, fontSize: 10, fontWeight: '800' }, error: { color: '#B3261E', fontSize: 10, marginTop: 10 },
  overlay: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.6)' }, confirm: { backgroundColor: colors.surface, padding: 20 },
  brandPicker: { backgroundColor: colors.surface, padding: 18, maxHeight: '78%' }, pickerHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }, pickerClose: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }, pickerCloseText: { color: colors.ink, fontSize: 22, lineHeight: 24 }, searchInput: { minHeight: 46, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 12, marginTop: 16, color: colors.ink, fontSize: 12 }, brandList: { marginTop: 10 }, brandOption: { minHeight: 46, paddingHorizontal: 13, borderBottomWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, brandOptionActive: { backgroundColor: '#EAF4F9' }, brandOptionText: { color: colors.ink, fontSize: 11, fontWeight: '700' }, brandOptionTextActive: { color: colors.brandBlue, fontWeight: '900' }, check: { color: colors.brandBlue, fontSize: 16, fontWeight: '900' }, emptySearch: { color: colors.muted, fontSize: 10, textAlign: 'center', paddingVertical: 24 },
  offer: { borderTopWidth: 1, borderColor: colors.border, marginTop: 12, paddingTop: 10 }, offerActions: { flexDirection: 'row', gap: 8 }, smallPrimary: { backgroundColor: colors.brandBlue, padding: 10, marginTop: 8 }, smallSecondary: { borderWidth: 1, borderColor: colors.brandBlue, padding: 10, marginTop: 8 },
  closeButton: { marginTop: 12, padding: 10, alignItems: 'center' }, closeText: { color: '#B3261E', fontSize: 10, fontWeight: '800' },
  dangerButton: { backgroundColor: '#B3261E', alignItems: 'center', justifyContent: 'center', minHeight: 46, marginTop: 16 },
});
