import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Image, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useAction, useConvex, useMutation, useQuery } from 'convex/react';
import * as FileSystem from 'expo-file-system/legacy';
import * as Haptics from 'expo-haptics';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { useSafeRouter } from '@/lib/navigation';
import { useStudioModelSourceState } from '@/hooks/useVehicleModel';
import { WebViewVehicleStudio, type StudioHandle } from '@/components/3d/WebViewVehicleStudio';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppModal as Modal } from '@/components/ui/AppModal';
import { retryablePhotoUpload } from '@/lib/retryablePhotoUpload';
import { prepareListingImage } from '@/lib/listingImage';
import { AlbumBook } from '@/components/album/AlbumBook';
import { AlbumMilestoneBar } from '@/components/album/AlbumMilestoneBar';
import { vehicleCatalog } from '@/data/catalog';
import { startFlowTiming } from '@/lib/flowPerformance';
import { usePlayerStore } from '@/store/player';
import { albumMilestones, albumPriceVolume, type AlbumPriceVolume } from '@/shared/vehicleAlbum';

type AlbumVolume = 'road-v1' | 'road-expansion' | 'road-v2';
type AlbumModel = { key: string; brand: string; model: string; baseMarketValue: number; state: 'locked' | 'pending' | 'completed'; acquiredAt?: number; photoUrl: string | null; volumeId: AlbumVolume };
const PRICE_VOLUMES: { id: AlbumPriceVolume; label: string; subtitle: string }[] = [
  { id: 1, label: 'Cilt 1', subtitle: 'EKONOMİK' },
  { id: 2, label: 'Cilt 2', subtitle: 'ORTA' },
  { id: 3, label: 'Cilt 3', subtitle: 'PRESTİJ' },
];
const catalogPrices = new Map(vehicleCatalog.flatMap(brand => brand.models.map(model => [model.model3d, model.baseMarketValue] as const)));
const modelPriceVolume = (model: AlbumModel) => albumPriceVolume(model.baseMarketValue ?? catalogPrices.get(model.key) ?? 2_000_000);

function AlbumCapture({ model, onClose, onComplete }: { model: AlbumModel; onClose: () => void; onComplete: (result: { unlocked: string[] }) => void }) {
  const studio = useRef<StudioHandle>(null);
  const busy = useRef(false);
  const received = useRef(false);
  const startCaptureTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const captureTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const completionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const modelTiming = useRef<ReturnType<typeof startFlowTiming> | null>(null);
  const captureTiming = useRef<ReturnType<typeof startFlowTiming> | null>(null);
  const saveTiming = useRef<ReturnType<typeof startFlowTiming> | null>(null);
  const [phase, setPhase] = useState<'loading' | 'shooting' | 'saving' | 'done'>('loading');
  const [polaroid, setPolaroid] = useState<string | null>(null);
  const [error, setError] = useState('');
  const flash = useRef(new Animated.Value(0)).current;
  const print = useRef(new Animated.Value(0)).current;
  const source = useStudioModelSourceState(model.key);
  const [retryKey, setRetryKey] = useState(0);
  const [sourceWaitExpired, setSourceWaitExpired] = useState(false);
  const convex = useConvex();
  const createUpload = useMutation(api.listings.generateUploadUrl);
  const verifyUpload = useAction(api.imageProcessing.verifyListingImage);
  const completePhoto = useMutation(api.vehicleAlbum.completePhoto);
  useEffect(() => {
    modelTiming.current = startFlowTiming('album_model_ready');
    return () => {
      if (startCaptureTimer.current) clearTimeout(startCaptureTimer.current);
      if (captureTimer.current) clearTimeout(captureTimer.current);
      if (completionTimer.current) clearTimeout(completionTimer.current);
      modelTiming.current?.('cancelled');
      captureTiming.current?.('cancelled');
      saveTiming.current?.('cancelled');
    };
  }, []);
  useEffect(() => {
    if (!source.isLoading) { setSourceWaitExpired(false); return; }
    const timer = setTimeout(() => setSourceWaitExpired(true), 12_000);
    return () => clearTimeout(timer);
  }, [source.isLoading, retryKey]);
  const upload = useMemo(() => retryablePhotoUpload<Id<'_storage'>>({
    create: () => createUpload({}),
    state: token => convex.query(api.listings.uploadState, { token }),
    verify: (token, storageId) => verifyUpload({ token, storageId }),
    transfer: async (url, prepared) => {
      const response = await FileSystem.uploadAsync(url, prepared.uri, {
        httpMethod: 'POST', uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        headers: { 'Content-Type': prepared.contentType },
      });
      if (response.status < 200 || response.status >= 300) throw new Error('Fotoğraf yüklenemedi.');
      const body: unknown = JSON.parse(response.body);
      if (!body || typeof body !== 'object' || !('storageId' in body) || typeof body.storageId !== 'string') throw new Error('Yükleme yanıtı geçersiz.');
      return body.storageId as Id<'_storage'>;
    },
  }), [convex, createUpload, verifyUpload]);

  const fail = (message: string) => { if (startCaptureTimer.current) clearTimeout(startCaptureTimer.current); if (captureTimer.current) clearTimeout(captureTimer.current); modelTiming.current?.('error'); modelTiming.current = null; captureTiming.current?.('error'); captureTiming.current = null; saveTiming.current?.('error'); saveTiming.current = null; busy.current = false; setError(message); setPhase('loading'); };
  const ready = () => {
    if (busy.current) return;
    modelTiming.current?.('success'); modelTiming.current = null;
    captureTiming.current = startFlowTiming('album_capture');
    busy.current = true;
    received.current = false;
    setPhase('shooting');
    startCaptureTimer.current = setTimeout(() => studio.current?.capture(), 120);
    captureTimer.current = setTimeout(() => { if (!received.current) fail('Fotoğraf alınamadı. Tekrar deneyin.'); }, 9000);
  };
  const onPhoto = async (dataUri: string) => {
    if (!busy.current || received.current) return;
    received.current = true;
    if (captureTimer.current) clearTimeout(captureTimer.current);
    captureTiming.current?.('success'); captureTiming.current = null;
    saveTiming.current = startFlowTiming('album_save');
    setPhase('saving');
    setPolaroid(dataUri);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    Animated.sequence([
      Animated.timing(flash, { toValue: 0.85, duration: 100, useNativeDriver: true }),
      Animated.timing(flash, { toValue: 0, duration: 350, useNativeDriver: true }),
    ]).start();
    Animated.timing(print, { toValue: 1, duration: 450, useNativeDriver: true }).start();
    const file = `${FileSystem.cacheDirectory}album-${Date.now()}.jpg`;
    try {
      const base64 = dataUri.split(',')[1];
      if (!base64) throw new Error('Fotoğraf oluşturulamadı.');
      await FileSystem.writeAsStringAsync(file, base64, { encoding: FileSystem.EncodingType.Base64 });
      const prepared = await prepareListingImage(file);
      const storageId = await upload(prepared);
      const result = await completePhoto({ modelKey: model.key, storageId, volumeId: model.volumeId });
      saveTiming.current?.('success'); saveTiming.current = null;
      setPhase('done');
      completionTimer.current = setTimeout(() => onComplete(result), 250);
    } catch (cause) {
      fail(cause instanceof Error ? cause.message : 'Fotoğraf kaydedilemedi. Tekrar deneyin.');
    } finally {
      await FileSystem.deleteAsync(file, { idempotent: true }).catch(() => undefined);
    }
  };
  return <Modal visible animationType="slide" onRequestClose={onClose} systemBarStyle="light">
    <SafeAreaView style={styles.captureScreen} edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.captureHeader}><Pressable accessibilityRole="button" accessibilityLabel="Fotoğraf stüdyosunu kapat" hitSlop={8} onPress={onClose} style={styles.closeButton}><Text style={styles.white}>Kapat</Text></Pressable><Text style={styles.captureTitle}>Albüm Stüdyosu</Text><View style={styles.closeButton} /></View>
      <View style={styles.stage}>
        {Platform.OS === 'web' ? <Text style={styles.white}>Otomatik çekim iPhone ve Android uygulamasında kullanılabilir.</Text> : source.url ?
          <WebViewVehicleStudio key={retryKey} ref={studio} glbUrl={source.url} backgroundColor="#14171C" cameraOrbit="-32deg 76deg auto" onReady={ready} onPhoto={onPhoto} onError={fail} /> :
          source.isUnavailable || sourceWaitExpired ? <Text style={styles.white}>{source.isUnavailable ? 'Bu aracın 3D modeli şu anda bulunamadı.' : 'Model yüklenmesi uzun sürüyor. Bağlantını kontrol edip yeniden deneyebilirsin.'}</Text> :
          <ActivityIndicator color="#F4C542" size="large" />}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#FFFFFF', opacity: flash }]} />
        {polaroid ? <Animated.View pointerEvents="none" style={[styles.polaroid, { opacity: print, transform: [{ translateY: print.interpolate({ inputRange: [0, 1], outputRange: [100, 0] }) }, { rotate: '-3deg' }] }]}><Image source={{ uri: polaroid }} style={styles.polaroidImage} /><Text style={styles.polaroidCaption}>{model.brand} {model.model}</Text></Animated.View> : null}
      </View>
      <View style={styles.captureFooter}>
        <Text style={styles.captureTitle}>{model.brand} {model.model}</Text>
        <Text style={styles.muted}>{phase === 'loading' ? 'Araç hazırlanıyor…' : phase === 'shooting' ? 'Fotoğraf otomatik çekiliyor…' : phase === 'saving' ? 'Polaroid albüme yerleştiriliyor…' : 'Fotoğraf albüme eklendi!'}</Text>
        {error ? <><Text style={styles.error}>{error}</Text><Pressable onPress={() => { modelTiming.current = startFlowTiming('album_model_ready'); setError(''); setPolaroid(null); print.setValue(0); setPhase('loading'); setRetryKey(value => value + 1); }} style={styles.goldButton}><Text>Tekrar dene</Text></Pressable></> : null}
        {sourceWaitExpired && !source.isUnavailable && !source.url ? <Pressable onPress={() => { modelTiming.current?.('cancelled'); modelTiming.current = startFlowTiming('album_model_ready'); setSourceWaitExpired(false); setRetryKey(value => value + 1); }} style={styles.goldButton}><Text>Tekrar dene</Text></Pressable> : null}
        {source.isUnavailable ? <Pressable onPress={onClose} style={styles.goldButton}><Text>Albüme dön</Text></Pressable> : null}
      </View>
    </SafeAreaView>
  </Modal>;
}

export default function VehicleAlbumScreen() {
  const router = useSafeRouter();
  const scrollRef = useRef<ScrollView>(null);
  const avatarStyle = usePlayerStore(state => state.player.avatarStyle);
  const overview = useQuery(api.vehicleAlbum.overview, {});
  const [section, setSection] = useState<AlbumPriceVolume>(1);
  const [selected, setSelected] = useState<AlbumModel | null>(null);
  const [batchKeys, setBatchKeys] = useState<string[]>([]);
  const [unlocked, setUnlocked] = useState<string[]>([]);
  const [showStudio, setShowStudio] = useState(false);
  if (!overview) return <ScreenSafeArea style={styles.screen}><ActivityIndicator style={{ marginTop: 80 }} /></ScreenSafeArea>;
  // The persisted volumeId remains the photo's storage location. The visible
  // books are independent price bands, so existing photos stay accessible.
  const allModels: AlbumModel[] = [...overview.models, ...overview.expansion.models];
  const models = allModels.filter(model => modelPriceVolume(model) === section);
  const completed = models.filter(model => model.state === 'completed').length;
  const priceMilestones = albumMilestones(models.length).map(milestone => ({ ...milestone, earned: models.length > 0 && completed >= milestone.count }));
  const pending = models.filter(model => model.state === 'pending').sort((a, b) => (a.acquiredAt ?? 0) - (b.acquiredAt ?? 0));
  const start = (model: AlbumModel) => { setBatchKeys([]); setUnlocked([]); setSelected(model); setShowStudio(true); };
  const finish = (result: { unlocked: string[] }) => {
    setUnlocked(current => [...current, ...result.unlocked]);
    const remaining = batchKeys[0] === selected?.key ? batchKeys.slice(1) : [];
    const next = remaining.length ? pending.find(model => model.key === remaining[0]) : undefined;
    setBatchKeys(remaining);
    if (next) setSelected(next);
    else { setShowStudio(false); setSelected(null); }
  };
  return <ScreenSafeArea style={styles.screen}>
    <ScrollView ref={scrollRef} contentContainerStyle={styles.content}>
      <View style={styles.top}><Pressable onPress={() => router.back()}><Text style={styles.back}>‹</Text></Pressable><Text style={styles.heading}>Albüm</Text>{pending.length > 1 ? <Pressable accessibilityLabel={`${pending.length} bekleyen fotoğrafı çek`} onPress={() => { setUnlocked([]); setBatchKeys(pending.map(model => model.key)); setSelected(pending[0]); setShowStudio(true); }} style={styles.batchPill}><Text style={styles.batchPillText}>◉ {pending.length}</Text></Pressable> : null}<Text style={styles.count}>{completed} / {models.length}</Text></View>
      <View style={styles.volumeTabs} accessibilityRole="tablist">
        {PRICE_VOLUMES.map(volume => {
          const volumeModels = allModels.filter(model => modelPriceVolume(model) === volume.id);
          const waiting = volumeModels.filter(model => model.state === 'pending').length;
          const volumeCompleted = volumeModels.filter(model => model.state === 'completed').length;
          const volumePercent = volumeModels.length ? Math.round(volumeCompleted / volumeModels.length * 100) : 0;
          return <Pressable key={volume.id} accessibilityRole="tab" accessibilityState={{ selected: section === volume.id }} accessibilityLabel={`${volume.label}, yüzde ${volumePercent} tamamlandı${waiting ? `, ${waiting} fotoğraf bekliyor` : ''}`} onPress={() => { setSection(volume.id); scrollRef.current?.scrollTo({ y: 0, animated: false }); }} style={[styles.volumeTab, section === volume.id && styles.volumeTabActive]}><Text style={styles.volumeTabText}>{volume.label}</Text><Text style={styles.volumeTabPercent}>%{volumePercent}{waiting ? ` · ◉ ${waiting}` : ''}</Text></Pressable>;
        })}
      </View>
      <AlbumBook key={`book-${section}`} models={models} completed={completed} volumeLabel={`CİLT ${section} · ${PRICE_VOLUMES[section - 1].subtitle}`} onSelect={start} />
      <AlbumMilestoneBar key={`milestones-${section}`} completed={completed} total={models.length} milestones={priceMilestones} avatarStyle={avatarStyle} volume={section} />
      {unlocked.length ? <View style={styles.reward}><Text style={styles.rewardTitle}>Yeni albüm ödülü!</Text><Text>{unlocked.length} yeni hedef açıldı. Profilindeki rozet ve çerçeveleri kontrol et.</Text></View> : null}
    </ScrollView>
    {showStudio && selected ? <AlbumCapture key={`${selected.volumeId}:${selected.key}`} model={selected} onClose={() => { setBatchKeys([]); setShowStudio(false); setSelected(null); }} onComplete={finish} /> : null}
  </ScreenSafeArea>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#EDE5D4' }, content: { padding: 16, paddingBottom: 40 }, top: { flexDirection: 'row', alignItems: 'center', gap: 15 }, back: { color: '#513D24', fontSize: 34, lineHeight: 40 }, heading: { flex: 1, fontSize: 25, fontWeight: '800', color: '#29251F' }, count: { fontSize: 13, fontWeight: '800', color: '#856A3D' },
  batchPill: { paddingHorizontal: 9, paddingVertical: 5, backgroundColor: '#FFF8E7', borderWidth: 1, borderColor: '#B78A32', borderRadius: 12 }, batchPillText: { color: '#906416', fontSize: 12, fontWeight: '800' },
  volumeTabs: { flexDirection: 'row', gap: 8, marginTop: 14, marginBottom: 6 }, volumeTab: { flex: 1, alignItems: 'center', paddingHorizontal: 8, paddingVertical: 7, borderRadius: 18, borderWidth: 1, borderColor: '#B9A98B', backgroundColor: '#F7F0E1' }, volumeTabActive: { backgroundColor: '#DAB565', borderColor: '#9C712F' }, volumeTabText: { color: '#4F3B1F', fontWeight: '800', fontSize: 12 }, volumeTabPercent: { color: '#785C31', fontWeight: '700', fontSize: 11, marginTop: 2 },
  polaroid: { position: 'absolute', alignSelf: 'center', bottom: 20, width: 180, padding: 9, paddingBottom: 24, backgroundColor: '#FFFDF8', shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 12, elevation: 8 }, polaroidImage: { width: '100%', height: 115 }, polaroidCaption: { textAlign: 'center', marginTop: 8, fontWeight: '700', fontSize: 12 },
  reward: { backgroundColor: '#FFF2C9', padding: 15, borderRadius: 12, marginTop: 15 }, rewardTitle: { fontWeight: '800', fontSize: 16 }, captureScreen: { flex: 1, backgroundColor: '#101114' }, captureHeader: { paddingHorizontal: 18, minHeight: 56, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, closeButton: { minWidth: 52, minHeight: 44, justifyContent: 'center' }, white: { color: '#FFFFFF' }, captureTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' }, stage: { flex: 1, backgroundColor: '#14171C', justifyContent: 'center' }, captureFooter: { padding: 22, minHeight: 135 }, muted: { color: '#C4C2BA', marginTop: 8 }, error: { color: '#FF8C82', marginTop: 10 }, goldButton: { backgroundColor: '#E9BF58', padding: 12, alignSelf: 'flex-start', marginTop: 10 },
});
