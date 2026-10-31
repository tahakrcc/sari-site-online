import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { BackSide, DoubleSide } from 'three';
import { createGalleryPhotoStudio } from './galleryPhotoStudioScene';

export type StudioScene = 'neutral' | 'white' | 'road' | 'showroom' | 'gallery-studio' | 'repair';

const roadDashes = Array.from({ length: 12 }, (_, index) => -16.5 + index * 3);
const ceilingLights = [
  [-4, -2], [0, -2], [4, -2],
  [-4, 2], [0, 2], [4, 2],
] as const;

function RoadScene() {
  return (
    <group>
      <mesh position={[0, -0.09, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[34, 44]} />
        <meshStandardMaterial color="#6C747B" roughness={1} />
      </mesh>
      <mesh position={[0, -0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[13, 44]} />
        <meshStandardMaterial color="#30343A" roughness={0.96} />
      </mesh>

      {[-5.7, 5.7].map((x) => (
        <mesh key={`edge-${x}`} position={[x, -0.025, 0]} receiveShadow>
          <boxGeometry args={[0.14, 0.025, 44]} />
          <meshStandardMaterial color="#F4F1DF" roughness={0.75} />
        </mesh>
      ))}

      {[-2.85, 2.85].flatMap((x) =>
        roadDashes.map((z) => (
          <mesh key={`dash-${x}-${z}`} position={[x, -0.02, z]} receiveShadow>
            <boxGeometry args={[0.13, 0.03, 1.6]} />
            <meshStandardMaterial color="#F7F4E8" roughness={0.72} />
          </mesh>
        )),
      )}
    </group>
  );
}

function ShowroomScene() {
  return (
    <group>
      <mesh position={[0, -0.08, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[11, 48]} />
        <meshPhysicalMaterial color="#343A40" roughness={0.2} metalness={0.22} clearcoat={0.9} clearcoatRoughness={0.18} />
      </mesh>

      <mesh position={[0, -0.015, 0]} receiveShadow>
        <cylinderGeometry args={[3.6, 3.6, 0.12, 48]} />
        <meshPhysicalMaterial color="#B8BEC4" roughness={0.18} metalness={0.18} clearcoat={1} clearcoatRoughness={0.14} />
      </mesh>

      <mesh position={[0, 2.65, 0]} receiveShadow>
        <cylinderGeometry args={[11, 11, 5.5, 32, 1, true]} />
        <meshStandardMaterial color="#0D1116" roughness={0.7} metalness={0.14} side={BackSide} />
      </mesh>

      <mesh position={[0, 5.4, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <circleGeometry args={[11, 48]} />
        <meshStandardMaterial color="#15191E" roughness={0.72} side={DoubleSide} />
      </mesh>

      <mesh position={[0, 1.05, -10.88]}>
        <boxGeometry args={[13, 0.08, 0.04]} />
        <meshStandardMaterial color="#D6B84C" emissive="#D6B84C" emissiveIntensity={1.3} />
      </mesh>

      {ceilingLights.map(([x, z]) => (
        <group key={`light-${x}-${z}`} position={[x, 5.28, z]}>
          <mesh>
            <boxGeometry args={[2.5, 0.08, 1.15]} />
            <meshStandardMaterial color="#FFFFFF" emissive="#FFFFFF" emissiveIntensity={2.8} />
          </mesh>
          <spotLight
            position={[0, -0.1, 0]}
            angle={0.72}
            penumbra={0.75}
            intensity={1.1}
            distance={11}
            color="#FFF8E8"
          />
        </group>
      ))}
    </group>
  );
}

function GalleryPhotoStudio({ name }: { name?: string }) {
  const group = useMemo(() => createGalleryPhotoStudio(THREE, name), [name]);
  useEffect(() => () => {
    group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => material.dispose());
    });
  }, [group]);
  return <primitive object={group} />;
}

function RepairScene() {
  return (
    <group>
      <mesh position={[0, -0.12, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[24, 24]} />
        <meshStandardMaterial color="#20262B" roughness={0.78} metalness={0.08} />
      </mesh>

      <mesh position={[0, -0.015, 0]} receiveShadow>
        <boxGeometry args={[7.4, 0.16, 3.7]} />
        <meshPhysicalMaterial color="#515A61" roughness={0.28} metalness={0.55} clearcoat={0.45} />
      </mesh>

      {[-3.25, 3.25].map((x) => (
        <group key={`lift-${x}`} position={[x, 1.45, 0]}>
          <mesh>
            <boxGeometry args={[0.28, 3, 0.34]} />
            <meshStandardMaterial color="#E0B71B" roughness={0.42} metalness={0.35} />
          </mesh>
          <mesh position={[-Math.sign(x) * 1.25, -1.25, 0]}>
            <boxGeometry args={[2.4, 0.12, 0.28]} />
            <meshStandardMaterial color="#C99D00" roughness={0.38} metalness={0.45} />
          </mesh>
        </group>
      ))}

      {/* Tek yüzlü arka fon: kamera duvarın arkasına döndüğünde yüzey çizilmez,
          böylece duvar araçla kamera arasına girip tüm görüntüyü kapatamaz. */}
      <mesh position={[0, 2.8, -7.8]}>
        <planeGeometry args={[11.5, 5.8]} />
        <meshStandardMaterial color="#151A1F" roughness={0.78} />
      </mesh>

      <mesh position={[0, 1.25, -7.68]}>
        <boxGeometry args={[6.8, 0.08, 0.04]} />
        <meshStandardMaterial color="#E0B71B" emissive="#E0B71B" emissiveIntensity={1.2} />
      </mesh>

      {[-3.4, 0, 3.4].map((x) => (
        <group key={`service-light-${x}`} position={[x, 5.2, 0]}>
          <mesh>
            <boxGeometry args={[2.5, 0.09, 0.8]} />
            <meshStandardMaterial color="#FFFFFF" emissive="#FFFFFF" emissiveIntensity={3} />
          </mesh>
          <spotLight position={[0, -0.1, 0]} angle={0.72} penumbra={0.7} intensity={1.25} distance={11} color="#FFF9E8" />
        </group>
      ))}
    </group>
  );
}

// Prosedürel stüdyo ortamı — HDR dosyası İNDİRMEDEN yansıma/ışık verir.
// Eskiden drei'nin `Environment preset="city"` kullanımı her açılışta GitHub'dan
// bir HDR çekiyordu; CDN 429 verince 3D sahne çöküyordu. Bu sürüm tamamen çevrimdışı
// çalışır (mağaza için harici bağımlılık yok). frames={1} ile bir kez pişirilir.
export function StudioEnvironment({ resolution = 256, scene = 'neutral', galleryName }: { resolution?: number; scene?: StudioScene; galleryName?: string }) {
  // NOT: drei <Environment> (PMREM render-to-texture) expo-gl'de release build'de
  // JS-fatal çökmeye yol açıyordu (RCTExceptionsManager reportFatal → abort).
  // Yerine hemisphere + yönlü dolgu ışıkları kullanılıyor: IBL yansıması olmaz ama
  // modeller görünür ve uygulama çökmez.
  void resolution;
  return (
    <>
      <hemisphereLight args={['#ffffff', '#9098a0', 1.1]} />
      <directionalLight position={[0, 5, -6]} intensity={1.0} />
      <directionalLight position={[5, 3, 4]} intensity={0.55} color="#eaf3ff" />
      <directionalLight position={[-5, 2, 4]} intensity={0.5} color="#dfe8ef" />
      {scene === 'road' ? <RoadScene /> : null}
      {scene === 'showroom' ? <ShowroomScene /> : null}
      {scene === 'gallery-studio' ? <GalleryPhotoStudio name={galleryName} /> : null}
      {scene === 'repair' ? <RepairScene /> : null}
    </>
  );
}
