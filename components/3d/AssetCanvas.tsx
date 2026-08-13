import React, { Suspense, forwardRef } from 'react';
import { View, StyleSheet } from 'react-native';
import { Canvas } from '@react-three/fiber';
import { useIsFocused } from '@/hooks/useIsFocused';
import { OrbitControls, Environment, ContactShadows } from '@react-three/drei';
import { ProceduralCar } from './ProceduralCar';

import { GalleryBuilding } from './GalleryBuilding';
import { VehicleCategory, VehicleColor } from '@/types/vehicle';
import { ClassifiedSection } from '@/data/classifieds';

type Props = {
  section?: ClassifiedSection | 'vehicle';
  category?: string;
  color?: string;
  brand?: string;
  autoRotate?: boolean;
  style?: any;
  plateText?: string;
  galleryName?: string;
  galleryTier?: 1 | 2 | 3;
  viewMode?: 'exterior' | 'interior';
  preserveDrawingBuffer?: boolean;
};

export const AssetCanvas = forwardRef<View, Props>(({ 
  section = 'vehicle', 
  category = 'automobile', 
  color = '#E8ECEF', 
  brand, 
  autoRotate = true, 
  style, 
  plateText, 
  galleryName, 
  galleryTier = 1,
  viewMode = 'exterior',
  preserveDrawingBuffer = false,
}, ref) => {
  const isFocused = useIsFocused();

  // Adjust camera based on section/viewMode
  let cameraPos: [number, number, number] = [-5, 3, 6];

  return (
    <View ref={ref} collapsable={false} style={[styles.container, style]}>
      <Canvas frameloop={isFocused && autoRotate ? 'always' : isFocused ? 'demand' : 'never'} dpr={[1, 1.5]} gl={{ preserveDrawingBuffer }} camera={{ position: cameraPos, fov: 45 }}>
        <color attach="background" args={['#E9EBEE']} />
        
        <ambientLight intensity={0.5} />
        <directionalLight position={[10, 10, 5]} intensity={1.5} castShadow />
        <directionalLight position={[-10, 10, -5]} intensity={0.5} />

        <Suspense fallback={null}>
          {section === 'vehicle' && galleryName && <GalleryBuilding name={galleryName} tier={galleryTier} />}

          {section === 'vehicle' && <ProceduralCar color={color as VehicleColor} category={category as VehicleCategory} brand={brand} plateText={plateText} />}
          {section === 'rental' && <ProceduralCar color={color as VehicleColor} category={category as VehicleCategory} brand={brand} plateText={plateText} />}
          

          
          <Environment preset="city" />
          {viewMode !== 'interior' && <ContactShadows resolution={512} scale={20} blur={2} opacity={0.5} far={10} color="#000000" />}
        </Suspense>

        <OrbitControls
          enableZoom={true}
          enablePan={false}
          autoRotate={autoRotate}
          autoRotateSpeed={1.5}
          maxPolarAngle={viewMode === 'interior' ? Math.PI : Math.PI / 2 - 0.05}
          minDistance={viewMode === 'interior' ? 2 : 4}
          maxDistance={viewMode === 'interior' ? 20 : 80}
        />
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
