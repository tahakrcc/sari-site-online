import type { GalleryBuildingState } from '@/shared/galleryBuilding';
import { AppModal as Modal } from '@/components/ui/AppModal';
import { PhotoThumbnail } from './PhotoThumbnail';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, Pressable, ScrollView, Platform } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { captureRefSafe as captureRef } from '@/lib/viewShot';
import { ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
const VehicleCanvas = lazy(() => import('../3d/VehicleCanvas').then((module) => ({ default: module.VehicleCanvas })));
import { WebViewVehicleStudio, type StudioHandle } from '../3d/WebViewVehicleStudio';
import { WebViewGalleryViewer } from '../3d/WebViewGalleryViewer';
import { vehicleModelSlug } from '@/data/catalog';
import { useStudioModelSource } from '@/hooks/useVehicleModel';
import * as FileSystemLegacy from 'expo-file-system/legacy';
import { AppIcon } from '../ui/AppIcon';
import { colors, spacing } from '@/constants/theme';

type Props = {
  visible: boolean;
  onClose: () => void;
  onPhotosTaken: (uris: string[]) => void;
  onPhotosChanged?: (uris: string[]) => void;
  uploadMessage?: string;
  onRetryUpload?: () => void;
  color: string;
  category: string;
  initialPhotos?: string[];
  maxPhotos?: number;
  brand?: string;
  model?: string;
  model3d?: string;
  vehicleId?: string;
  studioScene: 'white' | 'showroom' | 'gallery-studio';
  galleryName?: string;
  galleryBuildingState?: GalleryBuildingState;
  galleryMonogram?: string;
  galleryTier?: 1 | 2 | 3;
  galleryCustomizationIds?: string[];
};

export function PhotoStudioModal(props: Props) {
  return props.visible ? <PhotoStudioSession key={`${props.vehicleId}:${props.model3d}:${props.brand}:${props.model}:${props.studioScene}`} {...props} /> : null;
}

function PhotoStudioSession({ visible, onClose, onPhotosTaken, onPhotosChanged, uploadMessage, onRetryUpload, color, category, initialPhotos = [], maxPhotos = 4, brand, model, model3d, vehicleId, studioScene, galleryName, galleryBuildingState, galleryMonogram, galleryTier = 1, galleryCustomizationIds = [] }: Props) {
  const [photos, setPhotos] = useState<string[]>(initialPhotos.slice(0, maxPhotos));
  const photosChanged = useRef(onPhotosChanged);
  photosChanged.current = onPhotosChanged;
  useEffect(() => { photosChanged.current?.(photos); }, [photos]);
  const [capturing, setCapturing] = useState(false);
  const photosComplete = photos.length >= maxPhotos;
  const capturingRef = useRef(false);
  const canvasRef = useRef<View>(null);
  const studioRef = useRef<StudioHandle>(null);
  const isWeb = Platform.OS === 'web';
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const captureTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; clearTimeout(captureTimer.current); }; }, []);

  useEffect(() => {
    if (visible) {
      setPhotos(initialPhotos.slice(0, maxPhotos));
      capturingRef.current = false;
      setCapturing(false);
    }
  }, [visible]);

  // 3D model kaynağı yalnızca modal açıkken çözülür (kapalıyken indirme yok).
  const slug = visible ? model3d || vehicleModelSlug(brand, model) : undefined;
  const remoteUrl = useStudioModelSource(slug);
  const noModel = visible && slug === undefined; // katalogda 3D modeli yok
  const loadingModel = !noModel && !ready && !loadError;
  useEffect(() => {
    if (ready || noModel || loadError) return;
    const timer = setTimeout(() => setLoadError('3D araç yüklenemedi. Bağlantını kontrol edip tekrar dene.'), 30_000);
    return () => clearTimeout(timer);
  }, [ready, noModel, loadError, attempt]);
  const handleLoadError = (message: string) => {
    setLoadError(message); setReady(false);
    capturingRef.current = false; setCapturing(false);
    clearTimeout(captureTimer.current);
  };

  const takePhoto = async () => {
    if (!ready || loadError || capturingRef.current || photos.length >= maxPhotos) return;

    capturingRef.current = true;
    setCapturing(true);

    // Native: WebView model-viewer'dan yakala (sonuç handleStudioPhoto'da gelir).
    if (!isWeb) {
      studioRef.current?.capture();
      // Yanıt gelmezse takılı kalmasın:
      captureTimer.current = setTimeout(() => {
        if (capturingRef.current) handleLoadError('Fotoğraf alınamadı. Tekrar dene.');
      }, 6000);
      return;
    }

    if (!canvasRef.current) { capturingRef.current = false; setCapturing(false); return; }
    try {
      const uri = await captureRef(canvasRef, { format: 'jpg', quality: 0.8, result: 'data-uri' });
      setPhotos((current) =>
        current.length >= maxPhotos ? current : [...current, uri].slice(0, maxPhotos),
      );
    } catch (e) {
      console.error('Failed to take photo', e);
    } finally {
      capturingRef.current = false;
      setCapturing(false);
    }
  };

  // Native WebView stüdyosundan gelen base64 foto'yu geçici dosyaya yazıp listeye ekler.
  const handleStudioPhoto = async (dataUri: string) => {
    if (!capturingRef.current || !alive.current) return;
    try {
      const base64 = dataUri.split(',')[1];
      if (base64) {
        const fileUri = `${FileSystemLegacy.cacheDirectory}studio-${Date.now()}.jpg`;
        await FileSystemLegacy.writeAsStringAsync(fileUri, base64, { encoding: FileSystemLegacy.EncodingType.Base64 });
        if (!alive.current) return;
        setPhotos((current) =>
          current.length >= maxPhotos ? current : [...current, fileUri].slice(0, maxPhotos),
        );
      }
    } catch (e) {
      console.error('Studio photo save failed', e);
    } finally {
      clearTimeout(captureTimer.current);
      capturingRef.current = false;
      setCapturing(false);
    }
  };

  const removePhoto = (index: number) => {
    setPhotos((current) => current.filter((_, i) => i !== index));
  };

  const handleDone = () => {
    onPhotosTaken(photos.slice(0, maxPhotos));
    onClose();
  };

  return (
    <Modal systemBarStyle="light" visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={handleDone}>
      <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
        <View style={styles.header}>
          <Pressable onPress={handleDone} style={styles.headerBtn}>
            <AppIcon name="left" size={24} color={colors.surface} />
          </Pressable>
          <Text style={styles.title}>Fotoğraf Stüdyosu</Text>
          <Pressable onPress={handleDone} style={styles.headerBtnText}>
            <Text style={styles.doneText}>Bitti</Text>
          </Pressable>
        </View>

        <View style={styles.studioArea}>

          <View
            style={[
              styles.canvasWrapper,
              { backgroundColor: studioScene === 'gallery-studio' ? '#08090B' : studioScene === 'showroom' ? '#26323A' : '#FFFFFF' },
            ]}
            ref={canvasRef}
            collapsable={false}
          >
            {isWeb ? (
              <Suspense fallback={null}>
              <VehicleCanvas
                key={attempt}
                onReady={() => setReady(true)}
                onError={() => handleLoadError('3D araç yüklenemedi. Tekrar dene.')}
                brand={brand}
                model={model}
                model3dSlug={slug}
                vehicleId={vehicleId}
                color={color}
                category={category}
                autoRotate={false}
                cameraPosition={[-6, 3.4, 8]}
                studioScene={studioScene}
                galleryBuildingState={galleryBuildingState}
                galleryName={studioScene === 'showroom' || studioScene === 'gallery-studio' ? galleryName : undefined}
                galleryMonogram={galleryMonogram}
                galleryTier={galleryTier}
                galleryCustomizationIds={galleryCustomizationIds}
                preserveDrawingBuffer
              />
              </Suspense>
            ) : !remoteUrl ? null : studioScene === 'showroom' || studioScene === 'gallery-studio' ? (
              <WebViewGalleryViewer
                key={attempt}
                onReady={() => setReady(true)}
                onError={handleLoadError}
                ref={studioRef}
                carUrls={remoteUrl ? [remoteUrl] : []}
                carCategories={category ? [category] : []}
                buildingState={galleryBuildingState}
                galleryName={galleryName}
                monogram={galleryMonogram}
                tier={galleryTier}
                customizationIds={galleryCustomizationIds}
                onPhoto={handleStudioPhoto}
                focusCar
                photoStudio={studioScene === 'gallery-studio'}
                backgroundColor={studioScene === 'gallery-studio' ? '#08090B' : undefined}
              />
            ) : (
              <WebViewVehicleStudio
                key={attempt}
                onReady={() => setReady(true)}
                onError={handleLoadError}
                ref={studioRef}
                glbUrl={remoteUrl}
                onPhoto={handleStudioPhoto}
                backgroundColor="#FFFFFF"
              />
            )}
          {loadingModel && (
            <View style={styles.studioLoading} pointerEvents="none">
              <ActivityIndicator color={colors.brandBlue} />
              <Text accessibilityLiveRegion="polite" style={styles.studioLoadingText}>{remoteUrl ? '3D araç yükleniyor, sahne hazırlanıyor…' : '3D model bulunuyor…'}</Text>
            </View>
          )}
          {loadError ? <View style={styles.studioLoading}>
            <Text accessibilityRole="alert" style={styles.studioLoadingText}>{loadError}</Text>
            <Pressable accessibilityRole="button" onPress={() => { setLoadError(''); setReady(false); setAttempt((value) => value + 1); }}><Text style={[styles.studioLoadingText, { color: colors.brandBlue, padding: 12 }]}>Tekrar dene</Text></Pressable>
          </View> : null}
          {noModel && (
            <View style={styles.studioLoading} pointerEvents="none">
              <Text style={styles.studioLoadingText}>Bu araç için 3D model bulunmuyor.</Text>
            </View>
          )}
          </View>

          <Text style={styles.instruction}>
            Aracı parmağınızla döndürüp istediğiniz açıyı ayarlayın, ardından çekim tuşuna basın.
          </Text>

          {/* Shutter Button */}
          <Pressable 
            accessibilityRole="button"
            accessibilityLabel={photosComplete ? `${maxPhotos} fotoğraf hazır` : capturing ? 'Fotoğraf çekiliyor' : 'Fotoğraf çek'}
            accessibilityState={{ disabled: !ready || Boolean(loadError) || capturing || photosComplete, busy: capturing }}
            onPress={takePhoto} 
            disabled={!ready || Boolean(loadError) || capturing || photos.length >= maxPhotos}
            style={[styles.shutterBtn, (!ready || Boolean(loadError) || capturing || photos.length >= maxPhotos) && styles.shutterBtnDisabled]}
          >
            <View style={styles.shutterInner}>
              {capturing ? <ActivityIndicator size="small" color={colors.ink} /> : <AppIcon name="camera" size={28} color={colors.ink} />}
            </View>
          </Pressable>
          <Text accessibilityLiveRegion="polite" style={styles.shutterLabel}>{photosComplete ? `${maxPhotos} fotoğraf hazır` : capturing ? 'Çekiliyor…' : 'Fotoğraf çek'}</Text>
          <Text style={styles.counter}>{photos.length}/{maxPhotos} fotoğraf</Text>
        </View>

        <View style={styles.galleryArea}>
          {uploadMessage ? <Text accessibilityLiveRegion="polite" style={{ color: colors.muted, padding: spacing.sm, textAlign: 'center' }}>{uploadMessage}</Text> : null}
          {onRetryUpload ? <Pressable accessibilityRole="button" onPress={onRetryUpload} style={{ padding: spacing.sm }}><Text style={{ color: colors.brandBlue, textAlign: 'center' }}>Yüklemeyi tekrar dene</Text></Pressable> : null}
          <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.galleryScroll}>
            {photos.map((uri, index) => (
              <PhotoThumbnail key={uri} uri={uri} index={index} onRemove={() => removePhoto(index)} />
            ))}
            {photos.length === 0 && (
              <View style={styles.emptyGallery}>
                <Text style={styles.emptyGalleryText}>Henüz fotoğraf çekilmedi</Text>
              </View>
            )}
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#111',
  },
  header: {
    height: 56,
    minHeight: 56,
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: '#222',
    backgroundColor: '#111',
    position: 'relative',
    zIndex: 20,
    elevation: 20,
  },
  headerBtn: {
    width: 44,
    height: 44,
    justifyContent: 'center',
  },
  headerBtnText: {
    height: 44,
    justifyContent: 'center',
  },
  title: {
    color: '#fff',
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
  },
  doneText: {
    color: colors.brandBlue,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
  },
  studioArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    backgroundColor: '#fff',
  },
  studioLoading: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  studioLoadingText: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  canvasWrapper: {
    width: '100%',
    aspectRatio: 1.33,
    backgroundColor: '#E9EBEE',
    position: 'relative',
    zIndex: 0,
  },
  doorToggle: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 6, marginTop: spacing.md, paddingHorizontal: 14, height: 34, borderRadius: 17, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.surface },
  doorToggleActive: { backgroundColor: colors.brandBlue },
  doorToggleText: { color: colors.brandBlue, fontSize: 11, fontWeight: '800' },
  doorToggleTextActive: { color: colors.surface },
  instruction: {
    color: '#888',
    fontSize: 11,
    textAlign: 'center',
    marginTop: spacing.xl,
    paddingHorizontal: spacing.xl,
  },
  shutterBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xxl,
  },
  shutterBtnDisabled: {
    opacity: 0.5,
  },
  shutterInner: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 3,
    borderColor: '#111',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterLabel: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '700',
    marginTop: spacing.xs,
  },
  counter: {
    color: '#888',
    fontSize: 11,
    marginTop: spacing.sm,
  },
  galleryArea: {
    minHeight: 120,
    flexShrink: 0,
    borderTopWidth: 1,
    borderTopColor: '#E3E6E8',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  galleryScroll: {
    minHeight: 135,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    gap: spacing.md,
  },
  viewModeToggle: {
    flexDirection: 'row',
    alignSelf: 'center',
    backgroundColor: '#EEF5F8',
    borderRadius: 8,
    padding: 4,
    marginBottom: 10,
  },
  viewModeBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 6,
  },
  viewModeBtnActive: {
    backgroundColor: colors.brandBlue,
  },
  viewModeText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  viewModeTextActive: {
    color: colors.surface,
  },
  emptyGallery: {
    flex: 1,
    width: 300,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyGalleryText: {
    color: '#444',
    fontSize: 12,
  },
});
