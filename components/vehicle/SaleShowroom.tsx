import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Animated, { SlideInLeft, SlideInRight, useReducedMotion } from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShowroomScene } from '@/components/3d/ShowroomScene';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { useModelUrl } from '@/hooks/useVehicleModel';
import { formatPrice } from '@/data/mock';

export type SaleReceipt = { _id: string; vehicleTitle: string; model3d?: string; proceeds: number; kind?: 'sale' | 'purchase' };
type Props = { items: SaleReceipt[]; hasMore?: boolean; animate: boolean; busy: boolean; error: string; onDone: () => void };

export function SaleShowroom({ items, hasMore, animate, busy, error, onDone }: Props) {
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const [index, setIndex] = useState(0);
  const sale = items[index];
  const multiple = items.length > 1;
  const purchasing = sale.kind === 'purchase';
  const mixed = items.some(row => row.kind === 'purchase');
  const [presentedId, setPresentedId] = useState<string | null>(null);
  const [departed, setDeparted] = useState(false);
  const [slideDirection, setSlideDirection] = useState(1);
  const [manuallyBrowsing, setManuallyBrowsing] = useState(false);
  const reduced = useReducedMotion();
  const onPresented = useCallback(() => setPresentedId(sale._id), [sale._id]);
  const onDepartureComplete = useCallback(() => setDeparted(true), []);
  useEffect(() => {
    if (!multiple || manuallyBrowsing || busy || error || (animate && presentedId !== sale._id) || index === items.length - 1) return;
    const timer = setTimeout(() => { setSlideDirection(1); setIndex((value) => Math.min(items.length - 1, value + 1)); }, 4500);
    return () => clearTimeout(timer);
  }, [multiple, manuallyBrowsing, busy, error, animate, presentedId, sale._id, index, items.length]);
  useEffect(() => {
    if (mixed || multiple || busy || error || (animate && !departed)) return;
    const timer = setTimeout(() => doneRef.current(), 2000);
    return () => clearTimeout(timer);
  }, [mixed, multiple, busy, error, animate, departed]);
  const total = items.reduce((sum, row) => sum + row.proceeds, 0);
  const insets = useSafeAreaInsets();
  const go = (direction: number) => {
    if (busy) return;
    setManuallyBrowsing(true);
    setSlideDirection(direction);
    setIndex((value) => Math.max(0, Math.min(items.length - 1, value + direction)));
  };
  const swipe = (translationX: number) => {
    if (busy) return;
    if (translationX > 0 && index === items.length - 1) {
      doneRef.current();
      return;
    }
    go(translationX < 0 ? 1 : -1);
  };
  const pan = Gesture.Pan().activeOffsetX([-12, 12]).failOffsetY([-24, 24]).onEnd((event) => {
    if (Math.abs(event.translationX) > 40) scheduleOnRN(swipe, event.translationX);
  });
  return <GestureHandlerRootView style={[styles.screen, { paddingTop: insets.top + 24, paddingBottom: Math.max(20, insets.bottom) }]}>
    <View style={styles.heading}><View style={styles.rule} /><Text style={styles.eyebrow}>{mixed ? 'İŞLEM ÖZETİN' : 'YENİ BİR SATIŞ'}</Text><Text style={styles.title}>{items.length === 1 ? (purchasing ? 'Artık senin.' : 'Aracın satıldı') : `${items.length}${hasMore ? '+' : ''} ${mixed ? 'işlemin tamamlandı' : 'aracın satıldı'}`}</Text><Text style={styles.note}>{items.length > 1 ? `Bakiye değişimi: ${total >= 0 ? '+' : '−'}${formatPrice(Math.abs(total))}` : purchasing ? 'Garajına eklendi' : 'Yeni sahibine uğurlanıyor'}</Text></View>
    <GestureDetector gesture={pan}><View style={styles.stage} collapsable={false}>
      {animate ? <Animated.View key={sale._id} style={styles.fill} entering={reduced ? undefined : (slideDirection > 0 ? SlideInRight : SlideInLeft).duration(280)}><SaleVehicle slug={sale.model3d} departure={!multiple && !purchasing} onPresented={onPresented} onDepartureComplete={onDepartureComplete} /></Animated.View> : <View style={styles.simple}><Text style={styles.title}>{purchasing ? 'Satın alma tamamlandı' : 'Satış tamamlandı'}</Text></View>}
    </View></GestureDetector>
    <View style={styles.caption}><Text style={styles.vehicle}>{sale.vehicleTitle}</Text><Text style={[styles.money, purchasing && styles.paid]}>{purchasing ? '−' : '+'}{formatPrice(Math.abs(sale.proceeds))}</Text><Text style={styles.note}>{purchasing ? 'Ödendi · Garajına eklendi' : 'Hesabına eklendi'}</Text>
      {items.length > 1 ? <View style={styles.pages}><Pressable accessibilityRole="button" accessibilityLabel="Önceki işlem" disabled={index === 0} onPress={() => go(-1)} style={styles.arrow}><Text style={styles.link}>‹</Text></Pressable><Text style={styles.note}>{index + 1} / {items.length} · {index === items.length - 1 ? 'Kapatmak için sağa kaydır' : 'Kaydırarak incele'}</Text><Pressable accessibilityRole="button" accessibilityLabel="Sonraki işlem" disabled={index === items.length - 1} onPress={() => go(1)} style={styles.arrow}><Text style={styles.link}>›</Text></Pressable></View> : null}
      {!multiple ? <Text style={styles.note}>Kapatmak için sağa kaydır</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </View>
    <Pressable accessibilityRole="button" disabled={busy} onPress={onDone} style={styles.done}>{busy ? <ActivityIndicator color="#E9C56B" /> : <Text style={styles.link}>Devam et ›</Text>}</Pressable>
  </GestureHandlerRootView>;
}
function SaleVehicle({ slug, departure, onPresented, onDepartureComplete }: { slug?: string; departure: boolean; onPresented: () => void; onDepartureComplete: () => void }) {
  const url = useModelUrl(slug);
  const reduced = useReducedMotion();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(!slug);
  const [retry, setRetry] = useState(0);
  const onReady = useCallback(() => { setReady(true); onPresented(); }, [onPresented]);
  const onError = useCallback(() => setFailed(true), []);
  useEffect(() => {
    setReady(false); setFailed(!slug);
  }, [url, slug, retry]);
  useEffect(() => {
    if (ready || failed) return;
    const timer = setTimeout(() => setFailed(true), 15000);
    return () => clearTimeout(timer);
  }, [ready, failed, url, retry]);
  return <View style={styles.fill}>
    {url && !failed ? <View style={[styles.fill, { opacity: ready ? 1 : 0 }]} pointerEvents="none"><ShowroomScene key={retry} glbUrl={url} playing={ready} departure={departure} onDepartureComplete={onDepartureComplete} reducedMotion={reduced} onReady={onReady} onError={onError} /></View> : null}
    {!ready || failed ? <View style={styles.simple}>{failed ? <><Text style={styles.note}>İşlem tamamlandı. Araç gösterimi şu an açılamıyor.</Text>{slug ? <Pressable accessibilityRole="button" onPress={() => setRetry((value) => value + 1)} style={styles.done}><Text style={styles.link}>Yeniden yükle</Text></Pressable> : null}</> : <><ActivityIndicator color="#E9C56B" /><Text style={styles.note}>Araç hazırlanıyor…</Text></>}</View> : null}
  </View>;
}
const styles = StyleSheet.create({
  paid: { color: '#F28B82' },
  screen: { flex: 1, backgroundColor: '#101216' }, heading: { alignItems: 'center', gap: 12, paddingHorizontal: 24 }, rule: { width: 32, height: 2, backgroundColor: '#D7B568' }, eyebrow: { color: '#C8AD73', fontSize: 10, letterSpacing: 2.4 }, title: { color: '#F5F2EA', fontSize: 23, fontWeight: '600', textAlign: 'center' }, note: { color: '#94959A', fontSize: 12, textAlign: 'center' }, stage: { flex: 1, overflow: 'hidden' }, fill: { position: 'absolute', top: 0, left: 0, bottom: 0, right: 0 }, simple: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 14, padding: 24 }, caption: { alignItems: 'center', gap: 10, paddingHorizontal: 24 }, vehicle: { color: '#E9C56B', fontSize: 15, textAlign: 'center' }, money: { color: '#8AD8B5', fontSize: 28, fontWeight: '600' }, pages: { flexDirection: 'row', alignItems: 'center', gap: 12 }, arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, link: { color: '#B9B5A9', fontSize: 15 }, done: { minHeight: 52, marginTop: 20, alignItems: 'center', justifyContent: 'center' }, error: { color: '#F28B82', fontSize: 12, textAlign: 'center' },
});
