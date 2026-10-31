import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useEffect, useMemo, useState, useRef } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { GalleryDistrict } from '@/components/3d/GalleryDistrict';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { usePlayerGalleriesState } from '@/hooks/api/usePlayers';
import { provinces } from '@/data/locations';
import { useSafeRouter } from '@/lib/navigation';
import { colors, spacing } from '@/constants/theme';
import { useDistrictShowcase } from '@/hooks/useDistrictShowcase';
import type { DistrictView } from '@/components/3d/galleryDistrictScene';
import { useReducedMotion } from 'react-native-reanimated';
import { startFlowTiming } from '@/lib/flowPerformance';

export default function GalleryDistrictScreen() {
  const [city, setCity] = useState<string>();
  const [search, setSearch] = useState('');
  const focused = useIsFocused();
  const galleries = usePlayerGalleriesState(city, focused && Boolean(city), '', 4);
  const router = useSafeRouter();
  const [position, setPosition] = useState(0);
  const [failed, setFailed] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [waitingForPage, setWaitingForPage] = useState(false);
  const [pageDelayed, setPageDelayed] = useState(false);
  const [transitionDirection, setTransitionDirection] = useState<-1 | 1>(1);
  const [fromPosition, setFromPosition] = useState(0);
  const transitionTarget = useRef<string | undefined>(undefined);
  const pendingNext = useRef(false);
  const reducedMotion = useReducedMotion();
  const metadataTiming = useRef<ReturnType<typeof startFlowTiming> | null>(null);
  const firstBuildingTiming = useRef<ReturnType<typeof startFlowTiming> | null>(null);
  const transitionTiming = useRef<ReturnType<typeof startFlowTiming> | null>(null);
  useEffect(() => () => {
    metadataTiming.current?.('cancelled');
    firstBuildingTiming.current?.('cancelled');
    transitionTiming.current?.('cancelled');
  }, []);
  useEffect(() => { setPosition(0); setFromPosition(0); setFailed(false); setTransitioning(false); setWaitingForPage(false); setPageDelayed(false); transitionTarget.current = undefined; pendingNext.current = false; }, [city]);
  useEffect(() => {
    if (!waitingForPage) return;
    const timeout = setTimeout(() => {
      pendingNext.current = false;
      setWaitingForPage(false);
      setPageDelayed(true);
    }, 15_000);
    return () => clearTimeout(timeout);
  }, [waitingForPage, city]);
  // A city page can contain only ordinary/blocked accounts; continue until a
  // visible gallery is found, or the cursor reaches the end.
  useEffect(() => { if (city && focused && galleries.canLoadMore && galleries.items.length <= position + 1) galleries.loadMore(); }, [city, focused, galleries.canLoadMore, galleries.items.length, position, galleries.isLoadingMore]);
  useEffect(() => {
    if (!pendingNext.current) return;
    const next = galleries.items[position + 1];
    if (next) {
      pendingNext.current = false;
      setWaitingForPage(false);
      setPageDelayed(false);
      setFromPosition(position);
      transitionTarget.current = next.ownerId;
      setTransitionDirection(1);
      setFailed(false);
      setTransitioning(true);
      transitionTiming.current = startFlowTiming('district_transition');
      setPosition(position + 1);
    } else if (!galleries.canLoadMore && !galleries.isLoadingMore && !galleries.isLoading) {
      pendingNext.current = false;
      setWaitingForPage(false);
      setPageDelayed(false);
    }
  }, [galleries.items, galleries.canLoadMore, galleries.isLoadingMore, galleries.isLoading, position]);
  const safePosition = Math.min(position, Math.max(0, galleries.items.length - 1));
  const selected = galleries.items[safePosition];
  useEffect(() => {
    if (!transitioning || !transitionTarget.current) return;
    const target = transitionTarget.current;
    const timeout = setTimeout(() => {
      if (transitionTarget.current !== target) return;
      transitionTarget.current = undefined;
      transitionTiming.current?.('error');
      transitionTiming.current = null;
      setTransitioning(false);
      setFailed(true);
    }, 20_000);
    return () => clearTimeout(timeout);
  }, [transitioning, selected?.ownerId]);
  useEffect(() => {
    if (selected && metadataTiming.current) {
      metadataTiming.current('success');
      metadataTiming.current = null;
    } else if (city && !selected && !galleries.isLoading && !galleries.canLoadMore && !galleries.isLoadingMore) {
      metadataTiming.current?.('success'); metadataTiming.current = null;
      firstBuildingTiming.current?.('cancelled'); firstBuildingTiming.current = null;
    }
  }, [city, selected?.ownerId, galleries.isLoading, galleries.canLoadMore, galleries.isLoadingMore]);
  const cardGallery = transitioning ? galleries.items[fromPosition] ?? selected : selected;
  const scene = useMemo(() => selected ? [{ ownerId: selected.ownerId, name: selected.name, logoText: selected.logoText, tier: selected.tier, theme: selected.theme, floorCount: selected.floorCount, garageOwned: selected.garageOwned, ownedCustomizationIds: selected.ownedCustomizationIds, equippedCustomizationIds: selected.equippedCustomizationIds }] : [], [JSON.stringify(selected)]);
  const views = useRef<Record<string, DistrictView>>({});
  const viewKey = `${city}-${selected?.ownerId ?? ''}`;
  const cars = useDistrictShowcase(selected ? [selected.ownerId] : [], 0, focused && Boolean(city));
  const step = (delta: number) => {
    if (transitioning || waitingForPage) return;
    setPageDelayed(false);
    const next = safePosition + delta;
    if (next < 0) return;
    if (next >= galleries.items.length) {
      if (delta > 0 && (galleries.canLoadMore || galleries.isLoadingMore)) {
        pendingNext.current = true;
        setWaitingForPage(true);
        if (galleries.canLoadMore) galleries.loadMore();
      }
      return;
    }
    if (next === safePosition) return;
    pendingNext.current = false;
    setFromPosition(safePosition);
    transitionTarget.current = galleries.items[next].ownerId;
    setTransitionDirection(delta > 0 ? 1 : -1);
    setFailed(false);
    setTransitioning(true);
    transitionTiming.current = startFlowTiming('district_transition');
    setPosition(next);
  };
  const open = () => { if (selected) router.push(`/gallery/${selected.ownerId}`); };
  if (!city) return <ScreenSafeArea keyboardAvoiding style={styles.screen}>
    <MarketHeader title="Şehirler Galeri" compact onBack={() => router.back()} />
    <View style={styles.heading}><Text style={styles.title}>Hangi ili gezmek istersin?</Text><Text style={styles.hint}>Bir il seçerek o ildeki galerileri keşfet.</Text>
      <TextInput accessibilityLabel="İl ara" placeholder="İl ara" placeholderTextColor={colors.muted} value={search} onChangeText={setSearch} style={styles.search} />
    </View>
    <FlatList data={provinces.filter(name => name.toLocaleLowerCase('tr').includes(search.trim().toLocaleLowerCase('tr')))} keyExtractor={name => name} keyboardShouldPersistTaps="handled" renderItem={({item}) => <Pressable accessibilityRole="button" accessibilityLabel={`${item} galerilerini aç`} style={styles.cityRow} onPress={() => { metadataTiming.current?.('cancelled'); firstBuildingTiming.current?.('cancelled'); transitionTiming.current?.('cancelled'); metadataTiming.current = startFlowTiming('district_metadata'); firstBuildingTiming.current = startFlowTiming('district_first_building'); transitionTiming.current = null; setPosition(0); setFailed(false); views.current = {}; setCity(item); }}><Text style={styles.title}>{item}</Text><Text style={styles.meta}>›</Text></Pressable>} ListEmptyComponent={<Text style={styles.emptyText}>Bu isimde bir il bulunamadı.</Text>} />
  </ScreenSafeArea>;
  return <ScreenSafeArea keyboardAvoiding style={styles.screen}>
    <MarketHeader title={`${city} · Galeriler`} compact onBack={() => setCity(undefined)} />
    <View style={styles.heading}><Pressable accessibilityRole="button" onPress={() => { metadataTiming.current?.('cancelled'); firstBuildingTiming.current?.('cancelled'); transitionTiming.current?.('cancelled'); metadataTiming.current = null; firstBuildingTiming.current = null; transitionTiming.current = null; setCity(undefined); }}><Text style={styles.retry}>İli değiştir</Text></Pressable><Text style={styles.title}>Galeri bölgesi</Text><Text style={styles.hint}>Oklarla galeri değiştir · İki parmakla yakınlaştır · Binaya veya araca dokun</Text></View>
    <View style={styles.scene}>
      {selected && focused && !failed ? <GalleryDistrict key={city} galleries={scene} cars={cars} initialView={views.current[viewKey]} onView={view => { views.current[viewKey] = view; }} onVehicle={id => router.push(`/vehicle/${id}`)} selected={0} onSelect={() => {}} onOpen={open} transitionDirection={transitionDirection} reducedMotion={reducedMotion} onInitialReady={() => { firstBuildingTiming.current?.('success'); firstBuildingTiming.current = null; }} onReady={ownerId => {
        if (transitionTarget.current !== ownerId || selected.ownerId !== ownerId) return;
        transitionTarget.current = undefined;
        transitionTiming.current?.('success'); transitionTiming.current = null;
        setTransitioning(false);
      }} onError={() => { firstBuildingTiming.current?.('error'); firstBuildingTiming.current = null; transitionTiming.current?.('error'); transitionTiming.current = null; transitionTarget.current = undefined; setTransitioning(false); setFailed(true); }} /> : <View style={styles.empty}><Text style={styles.emptyText}>{!city ? 'Profilinden şehir seçerek galeri bölgesine katılabilirsin.' : failed ? 'Galeri alanı açılamadı. Galerilere aşağıdaki karttan ulaşabilirsin.' : galleries.isLoading || galleries.canLoadMore || galleries.isLoadingMore ? 'Şehirdeki galeriler hazırlanıyor…' : 'Bu şehirde henüz ziyaret edilebilir bir galeri yok.'}</Text>{failed ? <Pressable onPress={() => setFailed(false)}><Text style={styles.retry}>Tekrar dene</Text></Pressable> : null}</View>}
      {transitioning || waitingForPage || pageDelayed ? <View pointerEvents="none" style={styles.travelStatus}>{!pageDelayed ? <ActivityIndicator size="small" color="#FFD600" /> : null}<Text style={styles.travelText}>{waitingForPage ? 'Sonraki galeri aranıyor…' : pageDelayed ? 'Galeri gecikti · Oku yeniden dene' : `Hedef: ${selected?.name}`}</Text></View> : null}
      {selected ? <View pointerEvents="box-none" style={styles.navigation}>
        <Pressable accessibilityRole="button" accessibilityLabel="Önceki galeri" disabled={transitioning || safePosition === 0} onPress={() => step(-1)} style={[styles.arrow, (transitioning || safePosition === 0) && styles.disabled]}><Text style={styles.arrowText}>‹</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Sonraki galeri" disabled={transitioning || waitingForPage || (safePosition + 1 >= galleries.items.length && !galleries.canLoadMore && !galleries.isLoadingMore)} onPress={() => step(1)} style={[styles.arrow, (transitioning || waitingForPage || (safePosition + 1 >= galleries.items.length && !galleries.canLoadMore && !galleries.isLoadingMore)) && styles.disabled]}><Text style={styles.arrowText}>›</Text></Pressable>
      </View> : null}
    </View>
    {cardGallery ? <View style={styles.card}>
      <Text style={styles.title}>{cardGallery.name}</Text><Text style={styles.meta}>★ {cardGallery.rating.toFixed(1)} · Güven {cardGallery.trustScore} · {cardGallery.showcaseCount} vitrin aracı</Text>
      <Text style={styles.meta}>Galeri {(transitioning ? fromPosition : safePosition) + 1}</Text>
      <Pressable accessibilityRole="button" disabled={transitioning} onPress={open} style={[styles.enter, transitioning && styles.disabled]}><Text style={styles.enterText}>Galeriyi incele</Text></Pressable>
    </View> : null}
  </ScreenSafeArea>;
}
const styles = StyleSheet.create({
  search: { color: colors.text, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: 12, marginTop: 16, borderRadius: 8 }, cityRow: { flexDirection: "row", justifyContent: "space-between", padding: 18, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  screen: { flex: 1, backgroundColor: colors.background }, heading: { padding: spacing.lg }, title: { color: colors.ink, fontSize: 15, fontWeight: '800' }, hint: { color: colors.muted, fontSize: 11, marginTop: 6 }, scene: { flex: 1, minHeight: 180 }, empty: { flex: 1, padding: 24, justifyContent: 'center' }, emptyText: { color: colors.muted, textAlign: 'center', lineHeight: 20 }, retry: { color: colors.brandBlue, textAlign: 'center', padding: 16 }, card: { padding: spacing.lg, paddingBottom: 30, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface }, meta: { color: colors.muted, fontSize: 11, marginTop: 6 }, navigation: { position: 'absolute', zIndex: 2, left: 8, right: 8, top: '45%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }, arrow: { width: 50, height: 50, justifyContent: 'center', alignItems: 'center', backgroundColor: '#20262D', borderRadius: 25, borderWidth: 2, borderColor: '#FFD600', shadowColor: '#000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: .22, shadowRadius: 5, elevation: 5 }, arrowText: { color: '#fff', fontSize: 34, lineHeight: 38, fontWeight: '700' }, disabled: { backgroundColor: '#9299A1', borderColor: '#D5D9DE', shadowOpacity: 0, elevation: 0 }, enter: { minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue, marginTop: 12 }, enterText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  travelStatus: { position: 'absolute', zIndex: 1, left: 24, right: 24, bottom: 20, minHeight: 38, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, borderRadius: 20, backgroundColor: '#172934DD' },
  travelText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
});
