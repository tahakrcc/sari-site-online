import { Suspense } from 'react';
import { Canvas } from '@react-three/fiber/native';
import { OrbitControls } from '@react-three/drei/native';

import { StudioEnvironment } from '@/components/3d/StudioEnvironment';
import { GalleryBuilding } from '@/components/3d/GalleryBuilding';

export type GalleryTierSceneProps = { tier: 1 | 2 | 3 };

// WEB-ONLY: galeri katman önizlemesinin r3f/three sahnesi. Metro native'de
// GalleryTierScene.native.tsx (null stub) seçer → @react-three/three mobil bundle'a
// girmez. Native'de GalleryTiersPreview zaten NativeTierPreview (WebView) gösterir ve
// bu bileşeni render etmez (ENABLE_3D === Platform.OS === 'web').
export function GalleryTierScene({ tier }: GalleryTierSceneProps) {
  return (
    <Canvas frameloop="demand" camera={{ position: [-11, 7, 14], fov: 48 }}>
      <color attach="background" args={['#DDE3E7']} />
      <ambientLight intensity={1.15} />
      <directionalLight position={[5, 10, 8]} intensity={2.2} />

      <GalleryBuilding tier={tier} name="GALERİ" showSignage={false} />
      <Suspense fallback={null}>
        <StudioEnvironment />
      </Suspense>

      <OrbitControls target={[0, 1.5, -7]} enableZoom={false} enablePan={false} enableRotate={false} maxPolarAngle={Math.PI / 2.1} />
    </Canvas>
  );
}
