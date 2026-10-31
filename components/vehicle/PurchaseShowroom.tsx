import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, Pressable, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShowroomScene } from '@/components/3d/ShowroomScene';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { AppIcon } from '@/components/ui/AppIcon';
import { showroomSequence } from '@/lib/showroomSequence';

type Props = {
  glbUrl?: string;
  active: boolean;
  processing?: boolean;
  focused: boolean;
  vehicleName: string;
  onDone: () => void;
};

export function PurchaseShowroom({ glbUrl, active, processing = false, focused, vehicleName, onDone }: Props) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const [phase, dispatch] = useReducer(showroomSequence, 'preloading');
  const [readyUrl, setReadyUrl] = useState<string>();
  const [failedUrl, setFailedUrl] = useState<string>();
  const [foreground, setForeground] = useState(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  const done = useRef(onDone);
  done.current = onDone;
  const sentDone = useRef(false);
  const reveal = useSharedValue(0);
  const opacity = useSharedValue(1);
  const onReady = useCallback(() => {
    setReadyUrl(glbUrl);
    dispatch({ type: 'ready' });
  }, [glbUrl]);
  const onError = useCallback(() => {
    setFailedUrl(glbUrl);
    if (active) dispatch({ type: 'unavailable' });
  }, [active, glbUrl]);
  const finish = useCallback(() => dispatch({ type: 'finish' }), []);

  useEffect(() => {
    if (phase !== 'closing') return;
    cancelAnimation(reveal);
    opacity.set(withTiming(0, { duration: 220, easing: Easing.bezier(0.23, 1, 0.32, 1) }));
    const timer = setTimeout(() => dispatch({ type: 'closed' }), 220);
    return () => clearTimeout(timer);
  }, [phase, opacity, reveal]);
  useEffect(() => {
    if (!active) return;
    dispatch({ type: 'start', ready: Boolean(glbUrl && readyUrl === glbUrl),
      unavailable: Boolean(glbUrl && failedUrl === glbUrl) });
  }, [active, glbUrl, readyUrl, failedUrl]);
  useEffect(() => {
    if (phase !== 'waiting') return;
    const timer = setTimeout(() => dispatch({ type: 'timeout' }), 5000);
    return () => clearTimeout(timer);
  }, [phase]);
  useEffect(() => {
    if (phase !== 'revealed' && phase !== 'fallback') return;
    reveal.set(withDelay(reduced || phase === 'fallback' ? 0 : 300, withTiming(1, {
      duration: reduced ? 180 : 600, easing: Easing.bezier(0.23, 1, 0.32, 1),
    })));
    // Without a model, keep the receipt visible until the player continues.
    if (phase === 'fallback') return;

  }, [phase, reduced, reveal, finish]);
  useEffect(() => {
    if (!active || phase !== 'done' || sentDone.current) return;
    sentDone.current = true;
    done.current();
  }, [active, phase]);
  useEffect(() => {
    setForeground(AppState.currentState === 'active' || AppState.currentState == null);
    const sub = AppState.addEventListener('change', (state) => {
      setForeground(state === 'active');
      if (state !== 'active') setReadyUrl(undefined);

    });
    return () => sub.remove();
  }, [active, finish]);
  useEffect(() => {
    if (!focused) setReadyUrl(undefined);

  }, [active, focused, finish]);
  useEffect(() => {
    if (!active || phase === 'done') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { finish(); return true; });
    return () => sub.remove();
  }, [active, phase, finish]);
  const titleStyle = useAnimatedStyle(() => ({
    opacity: reveal.get(), transform: [{ translateY: reduced ? 0 : (1 - reveal.get()) * 12 }],
  }));
  const presentation = useRef<'revealed' | 'fallback'>('revealed');
  if (phase === 'revealed' || phase === 'fallback') presentation.current = phase;
  const fallback = presentation.current === 'fallback';
  const transferring = active && phase === 'waiting';
  const progress = processing || transferring;
  const shown = (active || processing) && phase !== 'done';
  const overlayStyle = useAnimatedStyle(() => ({ opacity: shown ? opacity.get() : 0 }));
  if (phase === 'done' || !focused || !foreground) return null;
  return <Animated.View
    style={[styles.overlay, overlayStyle]}
    pointerEvents={shown ? 'auto' : 'none'}
    accessibilityElementsHidden={!shown}
    importantForAccessibility={shown ? 'yes' : 'no-hide-descendants'}
    accessibilityViewIsModal={shown}
    testID="purchase-showroom"
  >
    <View style={[styles.top, { paddingTop: insets.top + 24 }]}>
      <View style={styles.rule} />
      <Text style={styles.eyebrow}>YENİ BİR YOLCULUK</Text>
    </View>
    <View style={[styles.stage, fallback && styles.fallbackStage]} pointerEvents="none">
      {!fallback && glbUrl && failedUrl !== glbUrl ? <ShowroomScene glbUrl={glbUrl}
        playing={shown && phase === 'revealed'} reducedMotion={reduced}
        onReady={onReady} onError={onError} /> : null}
      {phase !== 'revealed' && phase !== 'closing' ? <View style={styles.curtain} /> : null}
      {fallback ? <View style={styles.emblem}><AppIcon name="verified" size={48} color="#E9C56B" /></View> : null}
    </View>
    {progress ? <View style={styles.progress} accessibilityLiveRegion="polite">
      <ActivityIndicator color="#E9C56B" size="small" />
      <Text style={styles.progressTitle}>{processing ? 'Satın alınıyor' : 'Aracın garaja çekiliyor'}</Text>
      <Text style={styles.vehicle}>{vehicleName}</Text>
      <Text style={styles.note}>{processing ? 'İşlemin tamamlanıyor' : 'Satın alma tamamlandı'}</Text>
    </View> : null}
    <Animated.View style={[styles.caption, fallback && styles.fallbackCaption, progress && styles.hiddenCaption, titleStyle]}>
      {!fallback ? <View style={styles.check}><AppIcon name="verified" size={20} color="#E9C56B" /></View> : null}
      <Text style={styles.title}>Artık senin.</Text>
      <Text style={styles.vehicle}>{vehicleName || 'Yeni aracın'}</Text>
      <Text style={styles.note}>Garajına eklendi</Text>
    </Animated.View>
    {!processing ? <Pressable onPress={finish} accessibilityRole="button" accessibilityLabel="Devam et"
      style={[styles.skip, { paddingBottom: Math.max(insets.bottom, 20) }]}>
      <Text style={styles.skipText}>Devam et</Text>
      <AppIcon name="right" size={16} color="#B9B5A9" />
    </Pressable> : <View style={{ height: Math.max(insets.bottom, 20) + 48 }} />}
  </Animated.View>;
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, zIndex: 80, backgroundColor: '#101216' },
  top: { alignItems: 'center', gap: 14 },
  rule: { height: 2, width: 32, backgroundColor: '#D7B568' },
  eyebrow: { color: '#C8AD73', fontSize: 10, letterSpacing: 2.4, fontWeight: '600' },
  stage: { flex: 1, minHeight: 100 },
  fallbackStage: { flex: 0, marginTop: 'auto', minHeight: 0, alignItems: 'center', paddingBottom: 30 },
  emblem: { width: 100, height: 100, borderRadius: 50, borderWidth: 1, borderColor: '#625438', backgroundColor: '#191A1D', alignItems: 'center', justifyContent: 'center' },
  fallbackCaption: { marginBottom: 'auto', paddingBottom: 0, gap: 12 },
  curtain: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: '#101216' },
  progress: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'center', alignItems: 'center', gap: 16, paddingHorizontal: 24 },
  progressTitle: { color: '#F5F2EA', fontSize: 21, fontWeight: '600', textAlign: 'center' },
  hiddenCaption: { display: 'none' },
  caption: { alignItems: 'center', paddingHorizontal: 24, paddingBottom: 28, gap: 9 },
  check: { borderWidth: 1, borderColor: '#625438', borderRadius: 24, padding: 10, marginBottom: 7 },
  title: { color: '#F5F2EA', fontSize: 28, fontWeight: '600', letterSpacing: -0.6 },
  vehicle: { color: '#E9C56B', fontSize: 15, fontWeight: '500', textAlign: 'center' },
  note: { color: '#94959A', fontSize: 12 },
  skip: { minHeight: 48, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, paddingTop: 14 },
  skipText: { color: '#B9B5A9', fontSize: 12 },
});
