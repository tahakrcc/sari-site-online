import { Environment, Lightformer } from '@react-three/drei';

// Prosedürel stüdyo ortamı — HDR dosyası İNDİRMEDEN yansıma/ışık verir.
// Eskiden drei'nin `Environment preset="city"` kullanımı her açılışta GitHub'dan
// bir HDR çekiyordu; CDN 429 verince 3D sahne çöküyordu. Bu sürüm tamamen çevrimdışı
// çalışır (mağaza için harici bağımlılık yok). frames={1} ile bir kez pişirilir.
export function StudioEnvironment({ resolution = 256 }: { resolution?: number }) {
  return (
    <Environment resolution={resolution} frames={1}>
      <Lightformer intensity={2.2} position={[0, 4, -6]} scale={[12, 6, 1]} color="#ffffff" />
      <Lightformer intensity={1.1} position={[5, 3, 4]} scale={[6, 6, 1]} color="#eaf3ff" />
      <Lightformer intensity={1.0} position={[-5, 2, 4]} scale={[6, 6, 1]} color="#dfe8ef" />
      <Lightformer intensity={0.7} position={[0, -4, 2]} scale={[12, 6, 1]} color="#ffffff" />
    </Environment>
  );
}
