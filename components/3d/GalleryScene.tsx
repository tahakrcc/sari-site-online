import type { GalleryBuildingState } from '@/shared/galleryBuilding';
import { Suspense } from 'react';
import { Canvas } from '@react-three/fiber/native';
import { OrbitControls } from '@react-three/drei/native';

import { GalleryBuilding } from '@/components/3d/GalleryBuilding';
import { VehicleModel } from '@/components/3d/VehicleModel';
import { vehicleModelSlug, vehicleModelYaw, GALLERY_CAR_HEADING } from '@/data/catalog';

const SHOWCASE_HEADING = GALLERY_CAR_HEADING;

export type GallerySceneVehicle = {
  id: string;
  category?: string;
  model3d?: string | null;
  brand?: string;
  model?: string;
};

export type GallerySceneProps = {
  buildingState?: GalleryBuildingState;
  isFocused: boolean;
  lowPower3D: boolean;
  tier: 1 | 2 | 3;
  name: string;
  monogram?: string;
  customizationIds: string[];
  stagedShowcase: readonly (GallerySceneVehicle | undefined)[];
  showcaseSources: readonly (string | undefined)[];
  showcaseCount: number;
};

// WEB-ONLY: galeri hero'sunun r3f/three 3D sahnesi. Metro native'de GalleryScene.native.tsx
// (null stub) seçtiği için @react-three/three MOBİL bundle'a HİÇ girmez ("Multiple instances
// of Three.js" uyarısı + ~1.78MB bundan). Native ekran bunun yerine WebViewGalleryViewer
// kullanır ve bu bileşeni RENDER ETMEZ (yalnızca Platform.OS==='web' dalında çağrılır).
export function GalleryScene({
  buildingState,
  isFocused,
  lowPower3D,
  tier,
  name,
  monogram,
  customizationIds,
  stagedShowcase,
  showcaseSources,
  showcaseCount,
}: GallerySceneProps) {
  return (
    <Canvas
      frameloop={!isFocused ? 'never' : lowPower3D ? 'demand' : 'always'}
      camera={{ position: [-8, 6, 14], fov: 45 }}
    >
      <ambientLight intensity={0.5} />
      <directionalLight position={[5, 10, 5]} intensity={1.5} />
      <Suspense fallback={null}>
        <GalleryBuilding buildingState={buildingState} tier={tier} name={name} monogram={monogram} customizationIds={customizationIds} />

        {stagedShowcase.map((v, i) => {
          const source = showcaseSources[i];
          if (!v || !source) return null;
          const xPos = (i - (showcaseCount - 1) / 2) * 4.5;
          return (
            <group key={v.id} position={[xPos, 0, 2]} rotation={[0, SHOWCASE_HEADING, 0]}>
              <VehicleModel
                source={source}
                category={v.category}
                headingOffset={vehicleModelYaw(v.model3d ?? vehicleModelSlug(v.brand, v.model))}
              />
            </group>
          );
        })}


      </Suspense>
      <OrbitControls
        enableZoom={false}
        enablePan={false}
        autoRotate={!lowPower3D}
        autoRotateSpeed={1.5}
        maxPolarAngle={Math.PI / 2 - 0.05}
      />
    </Canvas>
  );
}
