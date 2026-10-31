import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

export type AlbumBookModel = {
  key: string;
  baseMarketValue: number;
  volumeId: 'road-v1' | 'road-expansion' | 'road-v2';
  brand: string;
  model: string;
  state: 'locked' | 'pending' | 'completed';
  photoUrl: string | null;
};

const PAGE_SIZE = 4;

function Paper({ models, number, total, onSelect }: {
  models: AlbumBookModel[];
  number: number;
  total: number;
  onSelect: (model: AlbumBookModel) => void;
}) {
  return <View style={styles.paper}>
    <View style={styles.paperHeader}><Text style={styles.paperKicker}>YOL HİKÂYEM</Text><Text style={styles.paperNumber}>{String(number).padStart(2, '0')}</Text></View>
    <View style={styles.grid}>{models.map((model, index) => <Pressable
      key={model.key}
      style={[styles.slot, { transform: [{ rotate: ['-3deg', '2deg', '2.5deg', '-2deg'][index] }, { translateY: [2, -2, 1, -1][index] }] }]}
      disabled={model.state !== 'pending'}
      onPress={() => onSelect(model)}
      accessibilityLabel={`${model.brand} ${model.model}, ${model.state === 'completed' ? 'albüme eklendi' : model.state === 'pending' ? 'çekim bekliyor' : 'henüz alınmadı'}`}
    >
      <View style={styles.photoMat}>
        {model.photoUrl ? <Image source={{ uri: model.photoUrl }} style={styles.photo} resizeMode="cover" /> :
          <Text style={[styles.placeholder, model.state === 'pending' && styles.pendingMark]}>{model.state === 'pending' ? '◉' : '✦'}</Text>}
      </View>
      <View style={styles.photoTape} />
      {model.state === 'pending' ? <View style={styles.pendingBadge} pointerEvents="none"><Text style={styles.pendingBadgeText}>!</Text></View> : null}
      <Text style={styles.modelName} numberOfLines={1}>{model.brand} {model.model}</Text>
      <Text style={[styles.modelStatus, model.state === 'pending' && styles.pendingStatus]}>{model.state === 'completed' ? '✓' : model.state === 'pending' ? 'FOTOĞRAFLA' : '—'}</Text>
    </Pressable>)}</View>
    <View style={styles.paperFooter}><View style={styles.footerRule} /><Text style={styles.footerNumber}>{number} / {total}</Text><View style={styles.footerRule} /></View>
  </View>;
}

function Cover({ total, completed, volumeLabel, onOpen }: { total: number; completed: number; volumeLabel: string; onOpen?: () => void }) {
  return <Pressable onPress={onOpen} disabled={!onOpen} style={styles.cover} accessibilityLabel="Albümü aç">
    <View style={styles.coverSpine} />
    <View style={styles.coverGrainOne} /><View style={styles.coverGrainTwo} />
    <View style={styles.coverInset}>
      <Text style={styles.coverCornerTop}>◆                                      ◆</Text>
      <Text style={styles.coverEmblem}>✦</Text>
      <Text style={styles.coverTitle}>YOL{`\n`}HİKÂYEM</Text>
      <View style={styles.coverDivider} />
      <Text style={styles.coverVolume}>{volumeLabel}</Text>
      <Text style={styles.coverCount}>{completed} / {total}</Text>
      <Text style={styles.coverHint}>DOKUN VE AÇ  ›</Text>
      <Text style={styles.coverCornerBottom}>◆                                      ◆</Text>
    </View>
  </Pressable>;
}

export function AlbumBook({ models, completed, volumeLabel = 'CİLT I · OTOMOBİLLER', onSelect }: {
  models: AlbumBookModel[];
  completed: number;
  volumeLabel?: string;
  onSelect: (model: AlbumBookModel) => void;
}) {
  const reducedMotion = useReducedMotion();
  const [page, setPage] = useState(-1);
  const [turn, setTurn] = useState<{ target: number; direction: 1 | -1 } | null>(null);
  const [width, setWidth] = useState(0);
  const turning = useRef(false);
  const queuedDirection = useRef<1 | -1 | null>(null);
  const progress = useSharedValue(0);
  const pageCount = Math.max(1, Math.ceil(models.length / PAGE_SIZE));

  const finishTurn = useCallback((target: number) => {
    setPage(target);
    const direction = queuedDirection.current;
    queuedDirection.current = null;
    const next = direction === null ? target : target + direction;
    if (direction !== null && next >= -1 && next < pageCount) {
      setTurn({ target: next, direction });
    } else {
      setTurn(null);
      turning.current = false;
    }
  }, [pageCount]);
  const requestTurn = useCallback((direction: 1 | -1) => {
    if (turning.current) {
      queuedDirection.current = direction;
      return;
    }
    const target = page + direction;
    if (target < -1 || target >= pageCount) return;
    turning.current = true;
    setTurn({ target, direction });
  }, [page, pageCount]);

  useEffect(() => {
    if (!turn) return;
    progress.value = 0;
    progress.value = withTiming(1, {
      duration: reducedMotion ? 160 : 1050,
      easing: Easing.bezier(0.77, 0, 0.175, 1),
    }, finished => { if (finished) scheduleOnRN(finishTurn, turn.target); });
  }, [finishTurn, progress, reducedMotion, turn]);

  const flipStyle = useAnimatedStyle(() => {
    if (!turn) return {};
    if (reducedMotion) return { opacity: turn.direction === 1 ? 1 - progress.value : progress.value };
    const angle = turn.direction === 1 ? -180 * progress.value : -180 * (1 - progress.value);
    return {
      transform: [
        { perspective: 1200 },
        { translateX: -width / 2 },
        { rotateY: `${angle}deg` },
        { translateX: width / 2 },
      ],
    };
  }, [turn, width, reducedMotion]);
  const leafShade = useAnimatedStyle(() => ({ opacity: turn ? Math.sin(progress.value * Math.PI) * 0.28 : 0 }));

  const pan = useMemo(() => Gesture.Pan()
    .activeOffsetX([-24, 24])
    .failOffsetY([-24, 24])
    .onEnd(event => {
      if (Math.abs(event.translationX) < 65 && Math.abs(event.velocityX) < 650) return;
      scheduleOnRN(requestTurn, event.translationX < 0 ? 1 : -1);
    }), [requestTurn]);

  const renderPage = (index: number, coverCanOpen = false) => index < 0
    ? <Cover total={models.length} completed={completed} volumeLabel={volumeLabel} onOpen={coverCanOpen ? () => requestTurn(1) : undefined} />
    : <Paper models={models.slice(index * PAGE_SIZE, (index + 1) * PAGE_SIZE)} number={index + 1} total={pageCount} onSelect={onSelect} />;

  const base = turn?.direction === 1 ? turn.target : page;
  const leaf = turn?.direction === 1 ? page : turn?.target;
  const navigationPage = turn?.target ?? page;
  return <GestureHandlerRootView style={styles.root}>
    <GestureDetector gesture={pan}>
      <View style={styles.book} onLayout={event => setWidth(event.nativeEvent.layout.width)} collapsable={false}>
        <View style={styles.bookEdge} />
        <View style={styles.pageStackBottom} /><View style={styles.pageStackTop} />
        <View style={styles.bookPage}>{renderPage(base ?? page, !turn && page === -1)}</View>
        {turn && leaf !== undefined ? <Animated.View pointerEvents="none" style={[styles.turningLeaf, flipStyle]}>
          {renderPage(leaf)}
          <Animated.View style={[styles.pageTurnShade, leafShade]} />
          <View style={styles.leafBack} />
        </Animated.View> : null}
      </View>
    </GestureDetector>
    <View style={styles.navigation}>
      <Pressable onPressIn={() => { void Haptics.selectionAsync().catch(() => undefined); }} onPress={() => requestTurn(-1)} disabled={navigationPage < 0} style={({ pressed }) => [styles.navButton, pressed && styles.navButtonPressed]} accessibilityRole="button" accessibilityLabel="Önceki sayfa"><Text style={styles.navArrow}>‹</Text></Pressable>
      <Text style={styles.navCount}>{page < 0 ? 'ALBÜM' : `${String(page + 1).padStart(2, '0')} / ${String(pageCount).padStart(2, '0')}`}</Text>
      <Pressable onPressIn={() => { void Haptics.selectionAsync().catch(() => undefined); }} onPress={() => requestTurn(1)} disabled={navigationPage >= pageCount - 1} style={({ pressed }) => [styles.navButton, pressed && styles.navButtonPressed]} accessibilityRole="button" accessibilityLabel={page < 0 ? 'Albümü aç' : 'Sonraki sayfa'}><Text style={styles.navArrow}>›</Text></Pressable>
    </View>
  </GestureHandlerRootView>;
}

const styles = StyleSheet.create({
  root: { marginTop: 18 },
  book: { height: 470, borderRadius: 14, backgroundColor: '#61472B', padding: 7, paddingLeft: 13, shadowColor: '#332819', shadowOpacity: 0.4, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 8 },
  bookEdge: { position: 'absolute', left: 5, top: 7, bottom: 7, width: 8, backgroundColor: '#382B1D', borderTopLeftRadius: 7, borderBottomLeftRadius: 7 },
  pageStackBottom: { position: 'absolute', left: 15, right: 10, top: 13, bottom: 4, backgroundColor: '#D9C9A8', borderRadius: 8 },
  pageStackTop: { position: 'absolute', left: 14, right: 9, top: 10, bottom: 5, backgroundColor: '#EFE2C6', borderRadius: 8 },
  bookPage: { flex: 1, overflow: 'hidden', borderRadius: 8 },
  turningLeaf: { position: 'absolute', top: 7, right: 7, bottom: 7, left: 13, backfaceVisibility: 'hidden', borderRadius: 8, overflow: 'hidden', shadowColor: '#241B12', shadowOpacity: 0.25, shadowRadius: 8 },
  leafBack: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: '#E5D8BA', backfaceVisibility: 'hidden', transform: [{ rotateY: '180deg' }] },
  pageTurnShade: { position: 'absolute', top: 0, bottom: 0, right: 0, left: 0, backgroundColor: '#44341D' },
  cover: { flex: 1, backgroundColor: '#1D3032', borderWidth: 2, borderColor: '#C7A260', borderRadius: 8, padding: 17 },
  coverSpine: { position: 'absolute', left: 12, top: 0, bottom: 0, width: 3, backgroundColor: '#B49358', opacity: 0.65 },
  coverGrainOne: { position: 'absolute', left: 23, top: 2, bottom: 2, width: 1, backgroundColor: '#6A6E59', opacity: 0.45 },
  coverGrainTwo: { position: 'absolute', right: 7, top: 2, bottom: 2, width: 1, backgroundColor: '#425151', opacity: 0.6 },
  coverInset: { flex: 1, borderWidth: 1, borderColor: '#9F824F', alignItems: 'center', justifyContent: 'center', marginLeft: 12, paddingHorizontal: 18 },
  coverCornerTop: { position: 'absolute', top: 8, left: 9, right: 9, color: '#B49358', fontSize: 10, textAlign: 'center' },
  coverCornerBottom: { position: 'absolute', bottom: 8, left: 9, right: 9, color: '#B49358', fontSize: 10, textAlign: 'center' },
  coverEmblem: { color: '#E9CE91', fontSize: 52, marginBottom: 22 },
  coverTitle: { color: '#F1DDA7', fontSize: 32, fontWeight: '900', textAlign: 'center', letterSpacing: 3, lineHeight: 40 },
  coverDivider: { width: 80, height: 1, backgroundColor: '#B49358', marginTop: 25, marginBottom: 18 },
  coverVolume: { color: '#D6BD82', fontSize: 11, fontWeight: '700', letterSpacing: 2 },
  coverCount: { color: '#F1DDA7', marginTop: 40, fontSize: 16, fontWeight: '800' },
  coverHint: { color: '#BFA775', marginTop: 19, fontSize: 10, letterSpacing: 2 },
  paper: { flex: 1, padding: 15, backgroundColor: '#F8F1DF', borderRadius: 7, borderLeftWidth: 5, borderLeftColor: '#CBB891', borderRightWidth: 2, borderRightColor: '#E3D4B5' },
  paperHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: '#D6C6A5' },
  paperKicker: { color: '#7E6542', fontSize: 10, fontWeight: '800', letterSpacing: 2 },
  paperNumber: { color: '#A48B67', fontSize: 15, fontWeight: '800' },
  grid: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', alignContent: 'space-around', paddingTop: 15, paddingBottom: 13, paddingHorizontal: 4 },
  slot: { width: '44%', height: '45%', backgroundColor: '#FFFCF3', padding: 6, paddingBottom: 9, borderWidth: 1, borderColor: '#E1D7C3', shadowColor: '#5A492E', shadowOpacity: 0.25, shadowRadius: 5, shadowOffset: { width: 1, height: 3 }, elevation: 3 },
  photoMat: { flex: 1, backgroundColor: '#ECE6D7', borderWidth: 4, borderColor: '#FFFCF3', justifyContent: 'center', alignItems: 'center' },
  photoTape: { position: 'absolute', top: -4, alignSelf: 'center', width: 37, height: 9, backgroundColor: '#D2BF8F', opacity: 0.68, transform: [{ rotate: '-4deg' }] },
  pendingBadge: { position: 'absolute', top: -8, right: -8, width: 23, height: 23, borderRadius: 12, backgroundColor: '#C83F2F', borderWidth: 2, borderColor: '#FFFCF3', alignItems: 'center', justifyContent: 'center', elevation: 4, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 3 },
  pendingBadgeText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900', lineHeight: 17 },
  photo: { width: '100%', height: '100%' },
  placeholder: { color: '#C8BDA8', fontSize: 29 }, pendingMark: { color: '#007D97' },
  modelName: { fontSize: 10, fontWeight: '800', color: '#40382E', marginTop: 3 },
  modelStatus: { color: '#B39251', fontSize: 9, fontWeight: '700', marginTop: 1 },
  pendingStatus: { color: '#006B83', fontWeight: '900' },
  paperFooter: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  footerRule: { flex: 1, height: 1, backgroundColor: '#D6C6A5' }, footerNumber: { fontSize: 10, color: '#8E7858' },
  navigation: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 28, marginTop: 17 },
  navButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: '#BDA679', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF9EA' },
  navButtonPressed: { backgroundColor: '#E8D3A8', borderColor: '#8A6834', transform: [{ scale: 0.91 }] },
  navArrow: { fontSize: 28, color: '#74572A', lineHeight: 33 },
  navCount: { minWidth: 65, textAlign: 'center', fontSize: 12, color: '#785F3B', fontWeight: '800', letterSpacing: 1 },
});
