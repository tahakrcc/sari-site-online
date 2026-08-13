import React, { Suspense, forwardRef, useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import { Canvas, useThree } from '@react-three/fiber';
import { useIsFocused } from '@/hooks/useIsFocused';
import { OrbitControls, Environment, ContactShadows } from '@react-three/drei';
import { ProceduralCar } from './ProceduralCar';
import { GalleryBuilding } from './GalleryBuilding';
import { VehicleCategory, VehicleColor } from '@/types/vehicle';

type Props = {
  color: VehicleColor;
  category?: VehicleCategory;
  brand?: string;
  autoRotate?: boolean;
  style?: any;
  plateText?: string;
  galleryName?: string;
  galleryTier?: 1 | 2 | 3;
  backgroundColor?: string;
  transparent?: boolean;
  // Sabit kamera pozu (paylaşım stüdyosu poz seçenekleri). Verilirse OrbitControls yerine
  // kamerayı bu konuma sabitler ve merkeze baktırır.
  cameraPosition?: [number, number, number];
  controls?: boolean;
  // Çevre ışığı/yansıma preset'i (sahne seçimi). Aracın ışığını değiştirir.
  environmentPreset?: 'city' | 'sunset' | 'dawn' | 'night' | 'warehouse' | 'studio' | 'park' | 'lobby' | 'apartment' | 'forest';
  preserveDrawingBuffer?: boolean;
};

// OrbitControls yerine kamerayı sabit bir poza yerleştirir (paylaşım pozları için).
function CameraRig({ position }: { position: [number, number, number] }) {
  const { camera } = useThree();
  useEffect(() => {
    camera.position.set(position[0], position[1], position[2]);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }, [camera, position[0], position[1], position[2]]);
  return null;
}

export const VehicleCanvas = forwardRef<View, Props>(({ color, category = 'automobile', brand, autoRotate = true, style, plateText, galleryName, galleryTier = 1, backgroundColor, transparent = false, cameraPosition, controls = true, environmentPreset = 'city', preserveDrawingBuffer = false }, ref) => {
  const isFocused = useIsFocused();
  const camPos = cameraPosition ?? [-5, 3, 6];
  const animates = isFocused && controls && autoRotate;

  return (
    <View ref={ref} collapsable={false} style={[styles.container, style]}>
      <Canvas frameloop={animates ? 'always' : isFocused ? 'demand' : 'never'} dpr={[1, 1.5]} gl={{ preserveDrawingBuffer: preserveDrawingBuffer || !controls, alpha: true }} camera={{ position: camPos, fov: 45 }}>
        {!transparent && <color attach="background" args={[backgroundColor || '#E9EBEE']} />}

        {/* Işıklar */}
        <ambientLight intensity={0.5} />
        <directionalLight position={[10, 10, 5]} intensity={1.5} castShadow />
        <directionalLight position={[-10, 10, -5]} intensity={0.5} />

        <Suspense fallback={null}>
          {galleryName && <GalleryBuilding name={galleryName} tier={galleryTier} />}

          <ProceduralCar color={color} category={category} brand={brand} plateText={plateText} />
          {/* Çevre yansımaları için (daha gerçekçi metalik yüzeyler) */}
          <Environment preset={environmentPreset} />
          {/* Araba altı gölge */}
          <ContactShadows resolution={512} scale={20} blur={2} opacity={0.5} far={10} color="#000000" />
        </Suspense>

        {/* Kontroller: sabit poz istenirse OrbitControls yerine kamerayı sabitle */}
        {controls ? (
          <OrbitControls
            enableZoom={true}
            enablePan={false}
            autoRotate={autoRotate}
            autoRotateSpeed={1.5}
            maxPolarAngle={Math.PI / 2 - 0.05} // Yerin altına inmesini engelle
            minDistance={4}
            maxDistance={12}
          />
        ) : (
          <CameraRig position={camPos} />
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
