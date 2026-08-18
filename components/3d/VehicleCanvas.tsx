import { Suspense, forwardRef, useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import { Canvas, useThree } from '@react-three/fiber';
import { useIsFocused } from '@/hooks/useIsFocused';
import { OrbitControls, ContactShadows } from '@react-three/drei';
import { StudioEnvironment } from './StudioEnvironment';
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
  quality?: 'low' | 'medium' | 'high';
  doorsOpen?: boolean; // artık kullanılmıyor (glb modelde ayrık kapı yok)
  viewMode?: 'exterior' | 'interior'; // artık kullanılmıyor (glb'de iç mekân yok)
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

export const VehicleCanvas = forwardRef<View, Props>(({ category, brand, model, model3dSlug, autoRotate = true, style, galleryName, galleryMonogram, galleryTier = 1, galleryCustomizationIds = [], backgroundColor, transparent = false, cameraPosition, controls = true, environmentPreset = 'city', preserveDrawingBuffer = false, onInteractionStart, onInteractionEnd, quality = 'medium' }, ref) => {
  const isFocused = useIsFocused();
  // Galeri binası gösterildiğinde araç+kamera rig'ini öne (açık cepheye, +Z) kaydır ki
  // araç showroom'un içinde kalmasın; kullanıcı arkasını da çekebilsin (kamera içeri girmesin).
  const galleryForward = galleryName ? 5 : 0;
  const baseCam = cameraPosition ?? [-5, 3, 6];
  const camPos: [number, number, number] = [baseCam[0], baseCam[1], baseCam[2] + galleryForward];
  const orbitTarget: [number, number, number] = [0, 0, galleryForward];
  const animates = isFocused && controls && autoRotate;

  // 3D model kaynağı — Convex storage'dan (Canvas dışında çözülür).
  const slug = model3dSlug ?? vehicleModelSlug(brand, model);
  const source = useVehicleModelSource(slug);

  const qualityProfile = quality === 'high'
    ? { dpr: [1, 1.75] as [number, number], shadowResolution: 512, shadowBlur: 2 }
    : quality === 'low'
      ? { dpr: 1, shadowResolution: 128, shadowBlur: 1.5 }
      : { dpr: [1, 1.35] as [number, number], shadowResolution: 256, shadowBlur: 1.8 };

  return (
    <View ref={ref} collapsable={false} style={[styles.container, style]}>
      <Canvas frameloop={animates ? 'always' : isFocused ? 'demand' : 'never'} dpr={qualityProfile.dpr} gl={{ preserveDrawingBuffer: preserveDrawingBuffer || !controls, alpha: true }} camera={{ position: camPos, fov: 45 }}>
        {!transparent && <color attach="background" args={[backgroundColor || '#E9EBEE']} />}

        <ambientLight intensity={0.5} />
        <directionalLight position={[10, 10, 5]} intensity={1.5} castShadow />
        <directionalLight position={[-10, 10, -5]} intensity={0.5} />

        <Suspense fallback={null}>
          {galleryName && <GalleryBuilding name={galleryName} monogram={galleryMonogram} tier={galleryTier} customizationIds={galleryCustomizationIds} />}

          {/* Galeri binası arka planı gösteriliyorsa aracı da galerideki gibi cepheye döndür
              (yan durmasın, düz/öne dönük dursun) ve öne kaydır. */}
          {source ? (
            <group position={[0, 0, galleryForward]}>
              <VehicleModel source={source} category={category} headingOffset={vehicleModelYaw(slug) + (galleryName ? GALLERY_CAR_HEADING : 0)} />
            </group>
          ) : null}
          {/* Prosedürel stüdyo ortamı — HDR indirmez (environmentPreset yön uyumu için
              kabul edilir ama artık ağ isteği yapmaz). */}
          <StudioEnvironment />
          <ContactShadows resolution={qualityProfile.shadowResolution} scale={20} blur={qualityProfile.shadowBlur} opacity={0.5} far={10} color="#000000" />
        </Suspense>

        <CameraRig position={camPos} target={orbitTarget} />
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
            maxPolarAngle={Math.PI / 2 - 0.05}
            minDistance={4}
            maxDistance={12}
            onStart={onInteractionStart}
            onEnd={onInteractionEnd}
          />
        )}
      </Canvas>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#E9EBEE',
  },
});
