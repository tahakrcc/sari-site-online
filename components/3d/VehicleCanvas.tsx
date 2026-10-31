import type { GalleryBuildingState } from '@/shared/galleryBuilding';
import { Component, ReactNode, Suspense, forwardRef, useEffect, useRef } from 'react';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { Platform, View, StyleSheet } from 'react-native';
import { Canvas as R3FCanvas, useThree, useFrame } from '@react-three/fiber/native';
// Native ve web fiber'ın CanvasProps tipleri farklı; runtime native doğru, tipi gevşetiyoruz.
const Canvas: any = R3FCanvas;
import { useIsFocused } from '@/hooks/useIsFocused';
import { OrbitControls } from '@react-three/drei/native';
import { StudioEnvironment, StudioScene } from './StudioEnvironment';
import { VehicleModel } from './VehicleModel';
import { GalleryBuilding } from './GalleryBuilding';
import { vehicleModelSlug, vehicleModelYaw, GALLERY_CAR_HEADING } from '@/data/catalog';
import { useVehicleModelSource } from '@/hooks/useVehicleModel';

type Props = {
  color?: string; // artık kullanılmıyor (modeller baked renkle gelir); geriye dönük uyum için kabul edilir
  category?: string; // 3D ölçek için kategori (motosiklet/araba/SUV/tekne farklı boyda görünür)
  brand?: string;
  model?: string;
  // Aracın kendi 3D slug'ı (admin'den yüklenen). Verilirse katalog eşlemesi yerine bu kullanılır.
  model3dSlug?: string;
  vehicleId?: string;
  autoRotate?: boolean;
  style?: any;
  plateText?: string; // artık kullanılmıyor
  galleryName?: string;
  galleryBuildingState?: GalleryBuildingState;
  galleryMonogram?: string;
  galleryTier?: 1 | 2 | 3;
  galleryCustomizationIds?: string[];
  backgroundColor?: string;
  transparent?: boolean;
  // Sabit kamera pozu (paylaşım stüdyosu poz seçenekleri).
  cameraPosition?: [number, number, number];
  controls?: boolean;
  environmentPreset?: 'city' | 'sunset' | 'dawn' | 'night' | 'warehouse' | 'studio' | 'park' | 'lobby' | 'apartment' | 'forest';
  preserveDrawingBuffer?: boolean;
  onInteractionStart?: () => void;
  onInteractionEnd?: () => void;
  onReady?: () => void;
  onError?: () => void;
  quality?: 'low' | 'medium' | 'high';
  doorsOpen?: boolean; // artık kullanılmıyor (glb modelde ayrık kapı yok)
  viewMode?: 'exterior' | 'interior'; // artık kullanılmıyor (glb'de iç mekân yok)
  condition?: number; // Araç hasar/kondisyon yüzdesi (0-100)
  studioScene?: StudioScene;
};

// OrbitControls yerine kamerayı sabit bir poza yerleştirir (paylaşım pozları için).
function CameraRig({ position, target = [0, 0, 0] }: { position: [number, number, number]; target?: [number, number, number] }) {
  const { camera } = useThree();
  useEffect(() => {
    camera.position.set(position[0], position[1], position[2]);
    camera.lookAt(target[0], target[1], target[2]);
    camera.updateProjectionMatrix();
  }, [camera, position[0], position[1], position[2], target[0], target[1], target[2]]);
  return null;
}

// Web'de WebGL buffer'ı kaybolmadan tam anında sahneyi çizip fotoğrafını çıkarmak için helper
function CanvasCaptureHelper() {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    if (Platform.OS !== 'web') return;

    // @react-three/fiber/native, web'de renderer'a gerçek DOM canvas'ı yerine
    // expo-gl tarafından oluşturulan sanal bir domElement verir. Fotoğrafı bu
    // sanal nesneden almaya çalışmak boş/siyah kare üretir. Gerçek canvas,
    // WebGL context'inin `canvas` alanındadır.
    const context = gl.getContext() as WebGLRenderingContext;
    const canvas = context.canvas as HTMLCanvasElement & {
      __captureFrame?: () => string;
    };

    if (!canvas || typeof canvas.toDataURL !== 'function') return;

    const captureFrame = () => {
      // Tam yakalama anında sahneyi yeniden çiz; WebGL çizim tamponu tarayıcı
      // tarafından temizlenmeden gerçek DOM canvas'ından görüntüyü al.
      gl.render(scene, camera);
      return canvas.toDataURL('image/jpeg', 0.95);
    };

    canvas.__captureFrame = captureFrame;

    return () => {
      if (canvas.__captureFrame === captureFrame) {
        delete canvas.__captureFrame;
      }
    };
  }, [gl, scene, camera]);
  return null;
}

// 3D model/texture yüklemesi native'de başarısız olursa (ör. Expo Go'da glb texture
// kısıtı) TÜM ekranı çökertmesin; bunun yerine sade bir yer tutucu gösterilir.
class ThreeBoundary extends Component<{ children: ReactNode; fallback: ReactNode; onError?: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError?.(); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function ThreeFallback({ backgroundColor, label }: { backgroundColor?: string; label?: string }) {
  return (
    <View style={[styles.fallback, backgroundColor ? { backgroundColor } : null]}>
      <Text style={styles.fallbackText}>{label ?? '3D görünüm bu sürümde kullanılamıyor'}</Text>
    </View>
  );
}

function FirstModelFrame({ onReady }: { onReady?: () => void }) {
  const notified = useRef(false);
  const frame = useRef<number | undefined>(undefined);
  useEffect(() => () => { if (frame.current !== undefined) cancelAnimationFrame(frame.current); }, []);
  useFrame(() => {
    if (notified.current) return;
    notified.current = true;
    frame.current = requestAnimationFrame(() => onReady?.());
  });
  return null;
}

export const VehicleCanvas = forwardRef<View, Props>(({ category, brand, model, model3dSlug, autoRotate = true, style, galleryName, galleryBuildingState, galleryMonogram, galleryTier = 1, galleryCustomizationIds = [], backgroundColor, cameraPosition, controls = true, preserveDrawingBuffer = false, onInteractionStart, onInteractionEnd, onReady, onError, quality = 'medium', condition = 100, studioScene = 'neutral' }, ref) => {
  const isFocused = useIsFocused();
  // Galeri binası gösterildiğinde araç+kamera rig'ini öne (açık cepheye, +Z) kaydır ki
  // araç showroom'un içinde kalmasın; kullanıcı arkasını da çekebilsin (kamera içeri girmesin).
  const showsGalleryBuilding = Boolean(galleryName && studioScene !== 'gallery-studio');
  const galleryForward = showsGalleryBuilding ? 5 : 0;
  const baseCam = cameraPosition ?? [-5, 3, 6];
  const camPos: [number, number, number] = [baseCam[0], baseCam[1], baseCam[2] + galleryForward];
  const orbitTarget: [number, number, number] = [0, 0, galleryForward];
  const animates = isFocused && controls && autoRotate;
  const hasStudioOrbitLimits = studioScene === 'white' || studioScene === 'showroom' || studioScene === 'gallery-studio' || studioScene === 'repair';

  // 3D model kaynağı — Convex storage'dan (Canvas dışında çözülür).
  const slug = model3dSlug ?? vehicleModelSlug(brand, model);
  // Native only displays a placeholder; do not download or retain an unused model.
  const source = useVehicleModelSource(Platform.OS === 'web' ? slug : undefined);

  const qualityProfile = quality === 'high'
    ? { dpr: [1, 1.75] as [number, number], shadowResolution: 512, shadowBlur: 2 }
    : quality === 'low'
      ? { dpr: 1, shadowResolution: 128, shadowBlur: 1.5 }
      : { dpr: [1, 1.35] as [number, number], shadowResolution: 256, shadowBlur: 1.8 };

  const effectiveBg = backgroundColor || (studioScene === 'white' ? '#FFFFFF' : studioScene === 'gallery-studio' ? '#08090B' : studioScene === 'road' ? '#9DAAB5' : studioScene === 'showroom' ? '#161A1F' : studioScene === 'repair' ? '#11161B' : '#E9EBEE');

  // 3D (expo-gl/three) native release build'inde JS-fatal çökmeye yol açıyor
  // (bkz. memory: 3d-expo-gl-release-crash). Native'de 3D render EDİLMEZ; statik
  // yer tutucu gösterilir. 3D yalnızca web'de çalışır (admin foto üretimi de web'de).
  // r3f Canvas yalnızca web'de. Native'de statik (araç "3D Gör" WebView kullanır; bkz. Vehicle3DModal).
  if (Platform.OS !== 'web') {
    return (
      <View ref={ref} collapsable={false} style={[styles.container, { backgroundColor: effectiveBg }, style]}>
        <ThreeFallback backgroundColor={effectiveBg} label={brand ? `${brand} ${model ?? ''}`.trim() : undefined} />
      </View>
    );
  }

  return (
    <View ref={ref} collapsable={false} style={[styles.container, { backgroundColor: effectiveBg }, style]}>
      <ThreeBoundary onError={onError} fallback={<ThreeFallback backgroundColor={effectiveBg} label={brand ? `${brand} ${model ?? ''}` : undefined} />}>
      <Canvas frameloop={preserveDrawingBuffer || animates ? 'always' : isFocused ? 'demand' : 'never'} dpr={qualityProfile.dpr} gl={{ preserveDrawingBuffer: true, antialias: true }} camera={{ position: camPos, fov: 45 }}>
        <color attach="background" args={[effectiveBg]} />
        <ambientLight intensity={studioScene === 'white' ? 0.7 : 0.5} />
        <directionalLight position={[10, 12, 6]} intensity={studioScene === 'white' ? 1.8 : 1.5} castShadow />
        <directionalLight position={[-10, 8, -6]} intensity={0.6} />

        <Suspense fallback={null}>
          {showsGalleryBuilding && galleryName && <GalleryBuilding buildingState={galleryBuildingState} name={galleryName} monogram={galleryMonogram} tier={galleryTier} customizationIds={galleryCustomizationIds} />}

          {/* Galeri binası arka planı gösteriliyorsa aracı da galerideki gibi cepheye döndür
              (yan durmasın, düz/öne dönük dursun) ve öne kaydır. */}
          {source ? (
            <group position={[0, studioScene === 'gallery-studio' ? 0.12 : 0, galleryForward]}>
              <VehicleModel source={source} category={category} headingOffset={vehicleModelYaw(slug) + (showsGalleryBuilding ? GALLERY_CAR_HEADING : 0)} condition={condition} />
              <FirstModelFrame key={source} onReady={onReady} />
            </group>
          ) : null}
          {/* Prosedürel stüdyo ortamı — HDR indirmez (environmentPreset yön uyumu için
              kabul edilir ama artık ağ isteği yapmaz). */}
          {!showsGalleryBuilding && <StudioEnvironment resolution={quality === 'low' ? 128 : 256} scene={studioScene} galleryName={galleryName} />}
          {/* ContactShadows (render-to-texture) expo-gl release'de çökmeye katkı
              veriyordu; kaldırıldı. Zemin gölgesi yerine sade fill ışık yeterli. */}
        </Suspense>

        <CameraRig position={camPos} target={orbitTarget} />
        <CanvasCaptureHelper />
        {controls && (
          <OrbitControls
            target={orbitTarget}
            enableZoom={true}
            enableRotate={true}
            enablePan={false}
            enableDamping={true}
            dampingFactor={0.08}
            autoRotate={autoRotate}
            autoRotateSpeed={1.5}
            minPolarAngle={hasStudioOrbitLimits ? Math.PI * 0.34 : 0}
            maxPolarAngle={hasStudioOrbitLimits ? Math.PI * 0.46 : Math.PI / 2 - 0.05}
            minAzimuthAngle={hasStudioOrbitLimits ? -Math.PI : -Infinity}
            maxAzimuthAngle={hasStudioOrbitLimits ? Math.PI : Infinity}
            minDistance={hasStudioOrbitLimits ? 8.5 : 6.5}
            maxDistance={hasStudioOrbitLimits ? 11.5 : 12}
            onStart={onInteractionStart}
            onEnd={onInteractionEnd}
          />
        )}
      </Canvas>
      </ThreeBoundary>
    </View>
  );
});

const styles = StyleSheet.create({
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E9EBEE', padding: 16 },
  fallbackText: { color: '#7A8690', fontSize: 11, fontWeight: '800', textAlign: 'center' },
  container: {
    flex: 1,
    backgroundColor: '#E9EBEE',
  },
});
