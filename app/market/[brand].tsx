import { useScreenActive } from '@/hooks/useScreenActive';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { KeyboardModalFrame } from '@/components/ui/KeyboardModalFrame';
import { AppModal as Modal } from '@/components/ui/AppModal';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery } from 'convex/react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/convex/_generated/api';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { BrandChart } from '@/components/ui/BrandChart';
import { MarketPulse } from '@/components/ui/MarketPulse';
import { AppIcon } from '@/components/ui/AppIcon';
import { BrandIdentityMark } from '@/components/ui/BrandIdentityMark';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { useSafeRouter } from '@/lib/navigation';
import { LocalizedAlert } from '@/lib/localizedAlert';
import { userFacingErrorMessage } from '@/lib/errorPresentation';
import { isSafeTradeQuote, tradeQuote } from '@/shared/brandMarket';
import { colors, spacing } from '@/constants/theme';
import { BrandMarketGate } from '@/components/progression/BrandMarketGate';
import { BrandPriceAlertModal } from '@/components/ui/BrandPriceAlertModal';
import { formatRelativeTime } from '@/lib/dateTime';
import { brandMarketWindowConfig, type BrandMarketWindow } from '@/shared/brandMarketDisplay';

const money = (n: number) => `${new Intl.NumberFormat('tr-TR').format(Math.round(n))} ₺`;
const indexPrice = (n: number) => `${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)} ₺`;
const percent = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2).replace('.', ',')}%`;

export default function BrandMarketDetailScreen() {
  return <BrandMarketGate><BrandMarketDetailContent /></BrandMarketGate>;
}

function BrandMarketDetailContent() {
  const { brand, openAlert } = useLocalSearchParams<{ brand: string; openAlert?: string }>();
  const router = useSafeRouter();
  const insets = useSafeAreaInsets();
  const active = useScreenActive();
  const [chartRange, setChartRange] = useState<BrandMarketWindow>('1d');
  const data = useQuery(api.brandMarket.detail, active && brand ? { brand, window: chartRange } : 'skip');
  const executeTrade = useMutation(api.brandMarket.trade);
  const setWatch = useMutation(api.brandMarket.setWatch);
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [quantityText, setQuantityText] = useState('1');
  const [tradeStep, setTradeStep] = useState<'closed' | 'entry' | 'confirm'>('closed');
  const [busy, setBusy] = useState(false);
  const [selectedCandleAt, setSelectedCandleAt] = useState<number | null>(null);
  const [chartWidth, setChartWidth] = useState(0);
  const [alertOpen, setAlertOpen] = useState(false);
  const [alertBusy, setAlertBusy] = useState(false);
  const handledAlertRoute = useRef(false);
  const quantity = Number(quantityText);
  const validQuantity = Number.isSafeInteger(quantity) && quantity >= 1;
  const quote = data && validQuantity ? tradeQuote(data.price, side, quantity) : null;
  const rising = (data?.changePercent ?? 0) >= 0;
  const candles = useMemo(() => (data?.candles ?? []).filter((row: { price: number; at: number }) => Number.isFinite(row.price) && Number.isFinite(row.at)).slice(-49), [data?.candles]);
  const points = useMemo(() => candles.map((row: { price: number }) => row.price), [candles]);
  const selectedIndex = selectedCandleAt === null ? -1 : candles.findIndex((row: { at: number }) => row.at === selectedCandleAt);
  const selectedCandle = selectedIndex >= 0 ? candles[selectedIndex] : null;
  const positionValue = (data?.position?.quantity ?? 0) * (data?.price ?? 0);
  const chartWindow = `SON ${brandMarketWindowConfig(chartRange).label}`;
  useEffect(() => { setSelectedCandleAt(null); }, [chartRange]);
  const canSubmit = Boolean(quote && isSafeTradeQuote(quote) &&
    (side === 'buy' ? quote.net <= (data?.availableBalance ?? 0) : quantity <= (data?.position?.quantity ?? 0)));
  useEffect(() => {
    if (openAlert === '1' && data && !handledAlertRoute.current) {
      handledAlertRoute.current = true;
      setAlertOpen(true);
    }
  }, [openAlert, data]);
  const selectChartPoint = (locationX: number) => {
    if (!candles.length || chartWidth <= 0) return;
    const plotX = locationX / chartWidth * 320;
    const index = Math.max(0, Math.min(candles.length - 1, Math.round((plotX - 9) / 285 * (candles.length - 1))));
    setSelectedCandleAt(candles[index].at);
  };
  const submit = async () => {
    if (!brand || !data || !canSubmit || busy) return;
    setBusy(true);
    try {
      const result = await executeTrade({ brand, side, quantity, expectedPrice: data.price });
      setTradeStep('closed');
      setQuantityText('1');
      LocalizedAlert.alert(side === 'buy' ? 'Paylar portföyünde' : 'Satış tamamlandı',
        `${result.quantity} ${brand} payı · ${money(result.net)} ${side === 'buy' ? 'ödendi' : 'hesabına eklendi'}.`);
    } catch (error) {
      LocalizedAlert.alert('İşlem tamamlanamadı', userFacingErrorMessage(error, 'Tekrar dene.'));
    } finally { setBusy(false); }
  };
  const openTrade = (nextSide: 'buy' | 'sell') => {
    setSide(nextSide);
    setTradeStep('entry');
  };
  const toggleAlert = async () => {
    if (!brand || !data) return;
    if (!data.alertsEnabled) {
      setAlertOpen(true);
      return;
    }
    try {
      await setWatch({ brand, favorite: data.favorite, alertsEnabled: false });
    } catch (error) {
      LocalizedAlert.alert('Alarm kapatılamadı', userFacingErrorMessage(error, 'Tekrar dene.'));
    }
  };
  const saveAlert = async (targetPrice: number) => {
    if (!brand || !data || alertBusy) return;
    setAlertBusy(true);
    try {
      await setWatch({ brand, favorite: data.favorite, alertsEnabled: true, targetPrice });
      setAlertOpen(false);
      LocalizedAlert.alert('Fiyat alarmı kuruldu', `${indexPrice(targetPrice)} seviyesine ulaşınca bildirim göndereceğiz.`);
    } catch (error) {
      LocalizedAlert.alert('Alarm kurulamadı', userFacingErrorMessage(error, 'Hedef fiyatı kontrol edip tekrar dene.'));
    } finally {
      setAlertBusy(false);
    }
  };
  return <View style={styles.screen}>
    <MarketHeader title={brand ?? 'Marka'} compact onBack={() => router.back()} />
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {!data ? <Text style={styles.loading}>Marka verileri yükleniyor…</Text> : <>
        <View style={styles.hero}>
          <View style={styles.heroTop}><BrandIdentityMark brand={brand ?? ''} size={46} /><View style={{ flex: 1 }}><Text style={styles.eyebrow}>MARKA ENDEKSİ</Text><Text style={styles.brandName}>{brand}</Text></View></View>
          <MarketPulse value={data.price} rising={rising}><Text style={styles.bigPrice}>{indexPrice(data.price)}</Text></MarketPulse>
          <View style={[styles.movePill, { backgroundColor: rising ? '#143C32' : '#4A2532' }]}><Text style={{ color: rising ? '#67E0B0' : '#FF9CA8', fontSize: 15, fontWeight: '900' }}>{rising ? '↗' : '↘'} {percent(data.changePercent)} bugün</Text></View>
          <View style={styles.rangeTabs}>{(['1h', '1d', '3d'] as const).map(range => <Pressable key={range} accessibilityRole="button" accessibilityState={{ selected: chartRange === range }} accessibilityLabel={`${brandMarketWindowConfig(range).label} grafiğini göster`} onPress={() => setChartRange(range)} style={[styles.rangeTab, chartRange === range && styles.rangeTabActive]}><Text style={[styles.rangeTabText, chartRange === range && styles.rangeTabTextActive]}>{range === '1h' ? '1 saat' : range === '1d' ? '1 gün' : '3 gün'}</Text></Pressable>)}</View>
          <View style={styles.chart} onLayout={event => setChartWidth(event.nativeEvent.layout.width)} onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderGrant={event => selectChartPoint(event.nativeEvent.locationX)} onResponderMove={event => selectChartPoint(event.nativeEvent.locationX)} accessibilityRole="adjustable" accessibilityLabel={selectedCandle ? `${brand} seçilen fiyat ${indexPrice(selectedCandle.price)}, ${new Date(selectedCandle.at).toLocaleString('tr-TR')}` : `${brand} geçmiş fiyat grafiği, dokunarak fiyatı incele`} accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={event => { if (!candles.length) return; const direction = event.nativeEvent.actionName === 'increment' ? 1 : -1; const next = Math.max(0, Math.min(candles.length - 1, (selectedIndex < 0 ? candles.length - 1 : selectedIndex) + direction)); setSelectedCandleAt(candles[next].at); }}><BrandChart values={points} volumes={candles.map((row: { volume: number }) => row.volume)} previousClose={data.previousClose} rising={rising} height={168} selectedIndex={selectedIndex} /></View>
          {selectedCandle && <View style={styles.selectedQuote}><View><Text style={styles.selectedQuoteLabel}>SEÇİLEN NOKTA</Text><Text style={styles.selectedQuoteTime}>{new Date(selectedCandle.at).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</Text></View><Text style={styles.selectedQuotePrice}>{indexPrice(selectedCandle.price)}</Text></View>}
          <View style={styles.chartFooter}><Text style={styles.chartLabel}>{chartWindow}</Text><Text style={styles.chartLabel}>ÖNCEKİ KAPANIŞ {money(data.previousClose)}</Text></View>
        </View>
        <View style={styles.watchActions}><Pressable accessibilityLabel={`${brand} ${data.favorite ? 'favorilerden çıkar' : 'favorilere ekle'}`} onPress={() => void setWatch({ brand: brand ?? '', favorite: !data.favorite, alertsEnabled: data.alertsEnabled }).catch(() => undefined)} style={styles.watchButton}><AppIcon name={data.favorite ? 'star' : 'heart'} color={data.favorite ? colors.primaryDark : colors.brandBlue} size={19} /><Text style={styles.watchText}>{data.favorite ? 'Favorilerimde' : 'Favorilere ekle'}</Text></Pressable><Pressable accessibilityLabel={`${brand} ${data.alertsEnabled ? 'fiyat alarmını kapat' : 'fiyat alarmı kur'}`} onPress={() => void toggleAlert()} style={styles.watchButton}><AppIcon name="bell" color={data.alertsEnabled ? colors.success : colors.brandBlue} size={19} /><Text style={styles.watchText}>{data.alertsEnabled ? 'Alarm açık' : 'Fiyat alarmı'}</Text></Pressable></View>
        {data.alertsEnabled && data.alertTargetPrice ? <Text style={styles.alertHint}>Hedef {indexPrice(data.alertTargetPrice)} · Ulaşınca bir kez bildirilir.</Text> : null}
        <View style={styles.position}><View><Text style={styles.smallLabel}>PORTFÖYÜNDE</Text><Text style={styles.positionValue}>{data.position?.quantity ?? 0} pay</Text></View><View style={{ alignItems: 'flex-end' }}><Text style={styles.smallLabel}>GÜNCEL DEĞER</Text><Text style={styles.positionValue}>{money(positionValue)}</Text></View></View>
        <View style={styles.newsHead}><Text style={styles.sectionTitle}>Piyasa gelişmeleri</Text><Text style={styles.newsCount}>{data.news.length ? `Son ${data.news.length} gelişme` : 'Yeni gelişme yok'}</Text></View>
        {data.news.length ? data.news.map((item: { id: string; title: string; summary: string; direction: string; createdAt: number }) => {
          const positive = item.direction === 'up';
          return <View key={item.id} style={styles.news}>
            <View style={[styles.newsIcon, { backgroundColor: positive ? '#123B31' : '#48252D' }]}><Text style={[styles.newsIconText, { color: positive ? '#67E0B0' : '#FF9CA8' }]}>{positive ? '↗' : '↘'}</Text></View>
            <View style={styles.newsBody}><View style={styles.newsMeta}><Text style={[styles.newsDirection, { color: positive ? '#67E0B0' : '#FF9CA8' }]}>{positive ? 'OLUMLU' : 'OLUMSUZ'}</Text><Text style={styles.newsTime}>{formatRelativeTime(item.createdAt)} · {new Date(item.createdAt).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</Text></View><Text style={styles.newsTitle}>{item.title}</Text><Text style={styles.newsSummary}>{item.summary}</Text></View>
          </View>;
        }) : <Text style={styles.quiet}>Yeni bir gelişme yok.</Text>}
      </>}
    </ScrollView>
    {data ? <BrandPriceAlertModal visible={alertOpen} brand={brand ?? ''} currentPrice={data.price} initialTarget={data.alertTargetPrice} busy={alertBusy} onClose={() => { if (!alertBusy) setAlertOpen(false); }} onSave={saveAlert} /> : null}
    <View style={[styles.stickyTrade, { paddingBottom: Math.max(insets.bottom, 12) }]}><View style={styles.stickyInfo}><Text style={styles.stickyBrand} numberOfLines={1}>{brand}</Text><Text style={styles.stickyPrice}>{data ? indexPrice(data.price) : 'Yükleniyor…'}</Text></View><View style={styles.stickyButtons}><Pressable accessibilityRole="button" accessibilityLabel={`${brand} payı al`} disabled={!data} onPress={() => openTrade('buy')} style={[styles.stickyButton, styles.stickyBuy, !data && styles.disabled]}><Text style={styles.stickyButtonText}>Pay al</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`${brand} payı sat`} disabled={!data} onPress={() => openTrade('sell')} style={[styles.stickyButton, styles.stickySell, !data && styles.disabled]}><Text style={styles.stickyButtonText}>Pay sat</Text></Pressable></View></View>
    <Modal visible={tradeStep !== 'closed' && Boolean(data)} transparent animationType="slide" onRequestClose={() => { if (!busy) setTradeStep('closed'); }}><KeyboardModalFrame style={styles.sheetBackdrop}><Pressable accessibilityLabel="İşlem panelini kapat" onPress={() => { if (!busy) setTradeStep('closed'); }} style={styles.sheetDismiss} /><View style={[styles.sheet, { paddingBottom: 16 }]}><View style={styles.sheetHandle} /><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetContent} showsVerticalScrollIndicator={false}>
      {tradeStep === 'entry' ? <><View style={styles.sheetHeading}><View><Text style={styles.modalEyebrow}>{brand?.toLocaleUpperCase('tr-TR')} · SANAL PAY</Text><Text style={styles.modalTitle}>{side === 'buy' ? 'Pay al' : 'Pay sat'}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="İşlem panelini kapat" onPress={() => setTradeStep('closed')} style={styles.closeButton}><AppIcon name="close" size={20} color={colors.ink} /></Pressable></View>
        <View style={styles.segment}><Pressable accessibilityRole="button" accessibilityState={{ selected: side === 'buy' }} onPress={() => setSide('buy')} style={[styles.segmentButton, side === 'buy' && styles.buyActive]}><Text style={[styles.segmentText, side === 'buy' && styles.activeText]}>Pay al</Text></Pressable><Pressable accessibilityRole="button" accessibilityState={{ selected: side === 'sell' }} onPress={() => setSide('sell')} style={[styles.segmentButton, side === 'sell' && styles.sellActive]}><Text style={[styles.segmentText, side === 'sell' && styles.activeText]}>Pay sat</Text></Pressable></View>
        <View style={styles.tradeContext}><Text style={styles.contextText}>Kullanılabilir bakiye <Text style={styles.contextValue}>{money(data?.availableBalance ?? 0)}</Text></Text><Text style={styles.contextText}>Portföyündeki pay <Text style={styles.contextValue}>{data?.position?.quantity ?? 0}</Text></Text></View>
        <Text style={styles.inputLabel}>Pay adedi</Text><TextInput accessibilityLabel="İşlem adedi" keyboardType="number-pad" value={quantityText} onChangeText={setQuantityText} style={styles.input} placeholder="Kaç pay?" placeholderTextColor={colors.subtle} />
        <View style={styles.line}><Text style={styles.lineLabel}>Pay başına fiyat</Text><Text style={styles.lineValue}>{quote ? indexPrice(quote.unitPrice) : '—'}</Text></View><View style={styles.line}><Text style={styles.lineLabel}>İşlem ücreti</Text><Text style={styles.lineValue}>{quote ? money(quote.fee) : '—'}</Text></View>
        <View style={styles.total}><Text style={styles.totalLabel}>{side === 'buy' ? 'Ödenecek' : 'Hesabına geçecek'}</Text><Text style={[styles.totalValue, { color: side === 'buy' ? colors.danger : colors.success }]}>{quote ? money(quote.net) : '—'}</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel={`${side === 'buy' ? 'Pay alımını' : 'Pay satışını'} incele`} disabled={!canSubmit} onPress={() => setTradeStep('confirm')} style={[styles.submit, side === 'sell' && styles.sellSubmit, !canSubmit && styles.disabled]}><Text style={styles.submitText}>{side === 'buy' ? 'Alımı incele' : 'Satışı incele'}</Text></Pressable>
        <Text style={styles.limitText}>Bakiyen kadar alabilir, sahip olduğun payları satabilirsin. Fiyat değişirse yeniden onay gerekir.</Text>
      </> : <><Text style={styles.modalEyebrow}>{side === 'buy' ? 'ALIŞ ONAYI' : 'SATIŞ ONAYI'}</Text><Text style={styles.modalTitle}>{quantity} {brand} payı</Text><Text style={styles.modalDescription}>Fiyat onaydan sonra değişirse işlem yapılmaz; güncel tutarı görüp yeniden onaylarsın.</Text><View style={styles.modalTotal}><Text style={styles.totalLabel}>{side === 'buy' ? 'Ödenecek tutar' : 'Hesabına geçecek'}</Text><Text style={[styles.totalValue, { color: side === 'buy' ? colors.danger : colors.success }]}>{quote ? money(quote.net) : '—'}</Text></View><Pressable accessibilityRole="button" disabled={busy || !canSubmit} onPress={() => void submit()} style={[styles.submit, side === 'sell' && styles.sellSubmit, (busy || !canSubmit) && styles.disabled]}><Text style={styles.submitText}>{busy ? 'İşleniyor…' : 'İşlemi onayla'}</Text></Pressable><Pressable disabled={busy} onPress={() => setTradeStep('entry')} style={styles.cancel}><Text style={styles.cancelText}>Tutarı düzenle</Text></Pressable></>}
    </ScrollView></View></KeyboardModalFrame></Modal>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, content: { padding: spacing.lg, paddingBottom: 28 }, loading: { padding: 24, color: colors.muted },
  hero: { backgroundColor: '#0D1A25', borderRadius: 16, padding: 19 }, heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  eyebrow: { color: '#91A9B9', fontSize: 10, fontWeight: '900', letterSpacing: 1.5 }, brandName: { color: '#FFFFFF', fontSize: 18, fontWeight: '900', marginTop: 2 },
  bigPrice: { color: '#FFFFFF', fontSize: 37, fontWeight: '900', marginTop: 21 }, movePill: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, marginTop: 8 },
  rangeTabs: { flexDirection: 'row', alignSelf: 'flex-start', gap: 5, marginTop: 15, padding: 3, borderRadius: 9, backgroundColor: '#182A36' }, rangeTab: { minHeight: 34, minWidth: 60, paddingHorizontal: 11, alignItems: 'center', justifyContent: 'center', borderRadius: 7 }, rangeTabActive: { backgroundColor: colors.primary }, rangeTabText: { color: '#91A9B9', fontSize: 10, fontWeight: '900' }, rangeTabTextActive: { color: '#101820' },
  chart: { marginTop: 13 }, chartFooter: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 3 }, chartLabel: { color: '#91A9B9', fontSize: 9, fontWeight: '800' },
  selectedQuote: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 9, backgroundColor: '#1B3341', paddingHorizontal: 11, paddingVertical: 8, marginTop: 5 }, selectedQuoteLabel: { color: '#91A9B9', fontSize: 8, fontWeight: '900', letterSpacing: 1 }, selectedQuoteTime: { color: '#FFFFFF', fontSize: 11, fontWeight: '800', marginTop: 2 }, selectedQuotePrice: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  watchActions: { flexDirection: 'row', gap: 10, marginTop: 13 }, watchButton: { flex: 1, minHeight: 48, borderRadius: 10, backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 }, watchText: { fontSize: 12, color: colors.ink, fontWeight: '800' }, alertHint: { color: colors.muted, fontSize: 10, lineHeight: 15, marginTop: 8 },
  position: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: '#FFFFFF', borderRadius: 11, padding: 17, marginTop: 13 }, smallLabel: { color: colors.muted, fontSize: 10, fontWeight: '800' }, positionValue: { color: colors.ink, fontSize: 17, fontWeight: '900', marginTop: 4 },
  sectionTitle: { color: colors.ink, fontSize: 19, fontWeight: '900' }, newsHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 27, marginBottom: 12 }, newsCount: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  segment: { flexDirection: 'row', backgroundColor: '#EDF0F2', borderRadius: 9, padding: 3, marginBottom: 17 }, segmentButton: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 7 }, buyActive: { backgroundColor: colors.success }, sellActive: { backgroundColor: colors.danger }, segmentText: { color: colors.muted, fontWeight: '900' }, activeText: { color: '#FFFFFF' },
  inputLabel: { color: colors.ink, fontSize: 12, fontWeight: '800', marginBottom: 7 }, input: { minHeight: 52, borderWidth: 1, borderColor: '#C9D1D6', borderRadius: 8, paddingHorizontal: 13, color: colors.ink, fontSize: 20, fontWeight: '800', marginBottom: 15 },
  line: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 }, lineLabel: { color: colors.muted, fontSize: 12 }, lineValue: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  total: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 15, marginTop: 5, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, totalLabel: { color: colors.ink, fontSize: 13, fontWeight: '800' }, totalValue: { fontSize: 21, fontWeight: '900' },
  submit: { minHeight: 52, backgroundColor: colors.success, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginTop: 17 }, sellSubmit: { backgroundColor: colors.danger }, disabled: { opacity: 0.45 }, submitText: { color: '#FFFFFF', fontWeight: '900', fontSize: 15 }, limitText: { color: colors.muted, fontSize: 10, marginTop: 10, lineHeight: 15 },
  news: { flexDirection: 'row', backgroundColor: '#0D1A25', borderRadius: 13, padding: 13, marginBottom: 10, borderWidth: 1, borderColor: '#263C49', gap: 11 }, newsIcon: { width: 39, height: 39, borderRadius: 10, alignItems: 'center', justifyContent: 'center' }, newsIconText: { fontSize: 20, fontWeight: '900' }, newsBody: { flex: 1 }, newsMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, newsDirection: { fontSize: 9, fontWeight: '900', letterSpacing: 0.8 }, newsTime: { flexShrink: 1, color: '#8EA6B4', fontSize: 9, fontWeight: '700', textAlign: 'right' }, newsTitle: { color: '#FFFFFF', fontWeight: '900', fontSize: 14, marginTop: 7 }, newsSummary: { color: '#A9B9C4', fontSize: 11, lineHeight: 16, marginTop: 5 }, quiet: { backgroundColor: '#FFFFFF', padding: 16, color: colors.muted, borderRadius: 10 },
  stickyTrade: { backgroundColor: '#FFFFFF', paddingHorizontal: spacing.lg, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#DCE5E9', shadowColor: '#0D1A25', shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: -3 }, elevation: 9 }, stickyInfo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 9 }, stickyBrand: { color: colors.muted, fontSize: 12, fontWeight: '800', flex: 1 }, stickyPrice: { color: colors.ink, fontSize: 15, fontWeight: '900' }, stickyButtons: { flexDirection: 'row', gap: 10 }, stickyButton: { flex: 1, minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center' }, stickyBuy: { backgroundColor: colors.success }, stickySell: { backgroundColor: colors.danger }, stickyButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#071019B8' }, sheetDismiss: { flex: 1 }, sheet: { maxHeight: '87%', backgroundColor: '#FFFFFF', borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 20, paddingTop: 10 }, sheetHandle: { width: 38, height: 4, borderRadius: 2, backgroundColor: '#CBD5DA', alignSelf: 'center', marginBottom: 7 }, sheetContent: { paddingBottom: 8 }, sheetHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }, closeButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#F0F3F5', alignItems: 'center', justifyContent: 'center' }, tradeContext: { flexDirection: 'row', justifyContent: 'space-between', padding: 13, borderRadius: 10, backgroundColor: '#F2F6F7', marginBottom: 18 }, contextText: { color: colors.muted, fontSize: 11 }, contextValue: { color: colors.ink, fontWeight: '900' },
  modalEyebrow: { color: colors.brandBlue, fontSize: 10, fontWeight: '900', letterSpacing: 1.5 }, modalTitle: { color: colors.ink, fontSize: 24, fontWeight: '900', marginTop: 8 }, modalDescription: { color: colors.muted, lineHeight: 19, marginTop: 9, fontSize: 13 }, modalTotal: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 18, marginTop: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, cancel: { minHeight: 48, alignItems: 'center', justifyContent: 'center' }, cancelText: { color: colors.muted, fontWeight: '800' },
});
