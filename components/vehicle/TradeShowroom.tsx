import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShowroomScene } from '@/components/3d/ShowroomScene';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { AppIcon } from '@/components/ui/AppIcon';
import { formatPrice } from '@/data/mock';

type Props = {
  givenUrl?: string; receivedUrl?: string;
  givenName: string; receivedName: string; cashDelta: number;
  active: boolean; processing: boolean; focused: boolean; onDone: () => void;
};

export function TradeShowroom({ givenUrl, receivedUrl, givenName, receivedName, cashDelta, active, processing, focused, onDone }: Props) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [ready, setReady] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState(0);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const done = useRef(onDone); done.current = onDone;
  const initialReveal = useRef(false);
  const introduction = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stopIntroduction = useCallback(() => { clearTimeout(introduction.current); introduction.current = undefined; }, []);
  const position = useSharedValue(0);
  const origin = useSharedValue(0);
  const hasCash = cashDelta !== 0;
  const receivedIndex = hasCash ? 2 : 1;
  const prepared = Boolean(givenUrl && receivedUrl && ready.includes(givenUrl) && ready.includes(receivedUrl) && !failed);
  const shown = active || processing;
  const revealed = active && !processing && prepared && foreground && focused;
  const onReady = useCallback((url: string) => setReady((urls) => urls.includes(url) ? urls : [...urls, url]), []);
  const onError = useCallback(() => setFailed(true), []);
  const reload = useCallback(() => { setFailed(false); setReady([]); setRetry((value) => value + 1); }, []);
  const choose = useCallback((index: number) => {
    stopIntroduction();

    position.set(withTiming(index, { duration: reduced ? 0 : 480, easing: Easing.bezier(0.77, 0, 0.175, 1) }));
  }, [position, reduced, stopIntroduction]);
  useEffect(() => {
    if (!revealed || initialReveal.current) return;
    initialReveal.current = true;
    introduction.current = setTimeout(() => {
      if (reduced) { position.set(receivedIndex); return; }
      const config = { duration: 480, easing: Easing.bezier(0.77, 0, 0.175, 1) };
      position.set(hasCash ? withSequence(withTiming(1, config), withDelay(600, withTiming(2, config))) : withTiming(1, config));
    }, reduced ? 0 : 1100);
    return stopIntroduction;
  }, [revealed, reduced, position, hasCash, receivedIndex, stopIntroduction]);
  useEffect(() => {
    if (!shown || prepared || failed || !foreground) return;
    const timer = setTimeout(() => setFailed(true), 20000);
    return () => clearTimeout(timer);
  }, [shown, prepared, failed, retry, foreground]);
  useEffect(() => {
    setForeground(AppState.currentState === 'active' || AppState.currentState == null);
    const sub = AppState.addEventListener('change', (state) => {
      setForeground(state === 'active');
      if (state !== 'active') {
        setReady([]);
        stopIntroduction();
        cancelAnimation(position);
      }
    });
    return () => sub.remove();
  }, [position, stopIntroduction]);
  useEffect(() => {
    if (!focused) { setReady([]); stopIntroduction(); cancelAnimation(position); }
  }, [focused, position, stopIntroduction]);
  useEffect(() => {
    if (!active) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { done.current(); return true; });
    return () => sub.remove();
  }, [active]);
  useEffect(() => () => { cancelAnimation(position); }, [position]);
  useAnimatedReaction(() => Math.max(0, Math.min(receivedIndex, Math.round(position.get()))), (index, previous) => {
    if (index !== previous) scheduleOnRN(setSelected, index);
  }, [receivedIndex]);
  const pan = Gesture.Pan().enabled(revealed).activeOffsetX([-12, 12]).failOffsetY([-24, 24])
    .onStart(() => { cancelAnimation(position); origin.set(position.get()); scheduleOnRN(stopIntroduction); })
    .onUpdate((event) => { position.set(Math.max(-0.08, Math.min(receivedIndex + 0.08, origin.get() - event.translationX / width))); })
    .onEnd((event) => {
      const target = Math.max(0, Math.min(receivedIndex, event.velocityX < -450 ? Math.floor(position.get() + 1) : event.velocityX > 450 ? Math.ceil(position.get() - 1) : Math.round(position.get())));
      scheduleOnRN(choose, target);
    })
    .onFinalize((_event, success) => { if (!success) scheduleOnRN(choose, Math.max(0, Math.min(receivedIndex, Math.round(position.get())))); });
  const givenStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - position.get()), transform: [{ translateX: reduced ? 0 : -width * position.get() }] }));
  const receivedStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, position.get() - receivedIndex + 1)), transform: [{ translateX: reduced ? 0 : width * (receivedIndex - position.get()) }] }));
  const moneyStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - Math.abs(position.get() - 1)), transform: [{ translateX: reduced ? 0 : width * (1 - position.get()) }] }));
  if (!focused) return null;
  return <GestureHandlerRootView style={[styles.overlay, { opacity: shown ? 1 : 0 }]} pointerEvents={shown ? 'auto' : 'none'} accessibilityElementsHidden={!shown} importantForAccessibility={shown ? 'yes' : 'no-hide-descendants'} accessibilityViewIsModal={shown}>
    <View style={[styles.top, { paddingTop: insets.top + 24 }]}><View style={styles.rule} /><Text style={styles.eyebrow}>YENİ BİR ANLAŞMA</Text><Text style={styles.role}>{revealed ? selected === 0 ? 'Verdiğin Araç' : selected === receivedIndex ? 'Aldığın Araç' : 'Nakit Farkı' : 'Takas hazırlanıyor'}</Text></View>
    <GestureDetector gesture={pan}><View style={styles.stage} collapsable={false}>
      {foreground ? <View style={styles.scene} pointerEvents="none">
        {givenUrl ? <Animated.View style={[styles.scene, givenStyle]}><ShowroomScene key={`given-${retry}`} glbUrl={givenUrl} playing={revealed} reducedMotion={reduced} onReady={() => onReady(givenUrl)} onError={onError} /></Animated.View> : null}
        {receivedUrl ? <Animated.View style={[styles.scene, receivedStyle]}><ShowroomScene key={`received-${retry}`} glbUrl={receivedUrl} playing={revealed} reducedMotion={reduced} onReady={() => onReady(receivedUrl)} onError={onError} /></Animated.View> : null}
      </View> : null}
      {revealed && hasCash ? <Animated.View style={[styles.moneyStage, moneyStyle]} pointerEvents="none">
        <View style={styles.moneyRow}><View style={styles.moneyLine} /><View style={styles.moneyText}><Text style={[styles.cash, cashDelta > 0 ? styles.incomeText : styles.expenseText]}>{`${cashDelta > 0 ? '+' : '−'}${formatPrice(Math.abs(cashDelta))}`}</Text><Text style={styles.note}>{cashDelta > 0 ? 'Hesabına eklendi' : 'Takas için ödedin'}</Text></View><View style={styles.moneyLine} /></View>
      </Animated.View> : null}
      {!revealed ? <View style={styles.curtain} /> : null}
    </View></GestureDetector>
    {shown && !revealed ? <View style={styles.center} pointerEvents="box-none">
      <ActivityIndicator color="#E9C56B" animating={!failed || processing} hidesWhenStopped /><Text style={styles.title}>{failed && !processing ? 'Takas tamamlandı' : 'Araçlar takas ediliyor'}</Text>
      <Text style={styles.note}>{processing ? 'Anlaşman kontrol ediliyor' : failed ? 'Araçların 3D gösterimi yüklenemedi. Takas tamamlandı; tekrar deneyebilirsin.' : 'Anlaşma tamamlandı. Araçların hazırlanıyor.'}</Text>
      {failed && !processing ? <Pressable style={styles.retry} onPress={reload} accessibilityRole="button"><Text style={styles.skipText}>Yeniden yükle</Text></Pressable> : null}
    </View> : null}
    {revealed ? <View style={styles.caption}>
      <Text style={styles.vehicle}>{selected === 0 ? givenName : selected === receivedIndex ? receivedName : 'Takasın para farkı'}</Text>
      <Text style={styles.note}>{selected === 0 ? 'Yeni sahibine uğurlandı' : selected === receivedIndex ? 'Garajına eklendi' : 'Anlaşma kapsamında aktarıldı'}</Text>
      <Text style={styles.note}>Araçlar arasında geçmek için sağa veya sola kaydır</Text>
    </View> : null}
    {active && !processing ? <Pressable onPress={() => done.current()} accessibilityRole="button" accessibilityLabel="Takas ekranını kapat" style={[styles.skip, { paddingBottom: Math.max(20, insets.bottom) }]}><Text style={styles.skipText}>Devam et</Text><AppIcon name="right" size={16} color="#B9B5A9" /></Pressable> : <View style={{ height: 60 }} />}
  </GestureHandlerRootView>;
}
const styles = StyleSheet.create({
  role: { color: '#F5F2EA', fontSize: 17, fontWeight: '500' },
  retry: { padding: 16, borderWidth: 1, borderColor: '#625438', borderRadius: 12 },
  moneyStage: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'center', paddingHorizontal: 24 },
  moneyRow: { flexDirection: 'row', alignItems: 'center', gap: 18 }, moneyLine: { height: 1, flex: 1, backgroundColor: '#625438' }, moneyText: { alignItems: 'center', gap: 10, flexShrink: 1 }, incomeText: { color: '#8AD8B5' }, expenseText: { color: '#F28B82' },
  overlay: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, zIndex: 80, backgroundColor: '#101216' },
  top: { alignItems: 'center', gap: 14 }, rule: { width: 32, height: 2, backgroundColor: '#D7B568' }, eyebrow: { color: '#C8AD73', fontSize: 10, fontWeight: '600', letterSpacing: 2.4 },
  stage: { flex: 1, overflow: 'hidden' }, scene: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }, curtain: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: '#101216' },
  center: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, gap: 14 },
  caption: { alignItems: 'center', gap: 9, paddingHorizontal: 24, paddingBottom: 24 }, check: { padding: 10, borderRadius: 24, borderWidth: 1, borderColor: '#625438', marginBottom: 7 },
  title: { color: '#F5F2EA', fontSize: 25, fontWeight: '600', textAlign: 'center' }, vehicle: { color: '#E9C56B', fontSize: 15, fontWeight: '500', textAlign: 'center' }, note: { color: '#94959A', fontSize: 12, textAlign: 'center' }, cash: { color: '#E9C56B', fontSize: 24, fontWeight: '600', marginTop: 8 },
  touch: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }, skip: { minHeight: 48, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, paddingTop: 14 }, skipText: { color: '#B9B5A9', fontSize: 12 },
});
