import React, { useMemo } from 'react';
import { Text } from '@react-three/drei';
import { VehicleCategory, VehicleColor } from '@/types/vehicle';

const vehicleColors: Record<VehicleColor, string> = {
  graphite: '#30343B',
  blue: '#315D80',
  red: '#9E3D3A',
  white: '#D9DBDE',
  green: '#385B4B',
};

type Props = {
  color: VehicleColor;
  category?: VehicleCategory;
  brand?: string;
  plateText?: string;
};

export function ProceduralCar({ color, category = 'automobile', brand, plateText }: Props) {
  const hexColor = vehicleColors[color] || vehicleColors.white;

  // Kategori ve markaya göre özel oranlar ve detaylar
  const config = useMemo(() => {
    const b = brand?.toLowerCase();
    
    // Auron: Sportif, yere yakın, agresif hatlı
    if (b === 'auron') {
      return {
        bodySize: [2.1, 0.65, 4.6] as [number, number, number],
        cabinSize: [1.6, 0.5, 2.0] as [number, number, number],
        cabinOffset: [0, 0.55, -0.3] as [number, number, number],
        wheelSize: [0.4, 0.4, 0.3] as [number, number, number],
        wheelY: -0.25,
        wheelZ: 1.5,
        grille: true,
        headlightStyle: 'sharp'
      };
    }

    // Velora: Uzun, geniş, lüks makam aracı
    if (b === 'velora') {
      return {
        bodySize: [2.2, 0.75, 5.2] as [number, number, number],
        cabinSize: [1.8, 0.65, 2.4] as [number, number, number],
        cabinOffset: [0, 0.7, -0.2] as [number, number, number],
        wheelSize: [0.38, 0.38, 0.28] as [number, number, number],
        wheelY: -0.3,
        wheelZ: 1.7,
        grille: true,
        headlightStyle: 'wide'
      };
    }

    // Eon: Aerodinamik, fütüristik, ızgarasız (Elektrikli)
    if (b === 'eon') {
      return {
        bodySize: [2.0, 0.7, 4.7] as [number, number, number],
        cabinSize: [1.7, 0.65, 2.5] as [number, number, number],
        cabinOffset: [0, 0.65, 0] as [number, number, number],
        wheelSize: [0.35, 0.35, 0.25] as [number, number, number],
        wheelY: -0.3,
        wheelZ: 1.5,
        grille: false,
        headlightStyle: 'led-strip'
      };
    }

    // Nord veya Rivon: Heybetli, yüksek SUV/Arazi
    if (b === 'nord' || b === 'rivon' || category === 'suv') {
      return {
        bodySize: [2.2, 1.0, 4.9] as [number, number, number],
        cabinSize: [1.9, 0.7, 2.8] as [number, number, number],
        cabinOffset: [0, 0.85, -0.2] as [number, number, number],
        wheelSize: [0.5, 0.5, 0.35] as [number, number, number],
        wheelY: -0.5,
        wheelZ: 1.6,
        grille: true,
        headlightStyle: 'blocky'
      };
    }

    // Provan: Panelvan / Ticari
    if (b === 'provan' || category === 'commercial') {
      return {
        bodySize: [2.2, 1.8, 5.4] as [number, number, number],
        cabinSize: [2.1, 0.1, 2.0] as [number, number, number],
        cabinOffset: [0, 0.95, 1.3] as [number, number, number],
        wheelSize: [0.4, 0.4, 0.35] as [number, number, number],
        wheelY: -0.8,
        wheelZ: 1.7,
        grille: true,
        headlightStyle: 'large'
      };
    }

    // Motosiklet (Ravena vb.)
    if (category === 'motorcycle' || b === 'ravena') {
      return {
        bodySize: [0.8, 0.7, 2.2] as [number, number, number],
        cabinSize: [0.7, 0.4, 1.0] as [number, number, number], // Gövde üstü depo/sele
        cabinOffset: [0, 0.55, -0.1] as [number, number, number],
        wheelSize: [0.4, 0.4, 0.15] as [number, number, number],
        wheelY: -0.3,
        wheelZ: 0.8,
        grille: false,
        headlightStyle: 'single'
      };
    }

    // Tekne (Maris)
    if (category === 'marine' || b === 'maris') {
      return {
        bodySize: [2.5, 1.2, 6.5] as [number, number, number], // Tekne gövdesi
        cabinSize: [2.0, 1.2, 3.0] as [number, number, number], // Kamara
        cabinOffset: [0, 1.2, 0.5] as [number, number, number],
        wheelSize: [0, 0, 0] as [number, number, number], // Tekerlek yok
        wheelY: 0,
        wheelZ: 0,
        grille: false,
        headlightStyle: 'none'
      };
    }

    // Standart Sedan / Diğer
    return {
      bodySize: [2.0, 0.7, 4.5] as [number, number, number],
      cabinSize: [1.7, 0.6, 2.2] as [number, number, number],
      cabinOffset: [0, 0.65, -0.2] as [number, number, number],
      wheelSize: [0.35, 0.35, 0.25] as [number, number, number],
      wheelY: -0.3,
      wheelZ: 1.4,
      grille: true,
      headlightStyle: 'normal'
    };
  }, [category, brand]);

  const bodyMaterial = (
    <meshPhysicalMaterial
      color={hexColor}
      metalness={0.6}
      roughness={0.2}
      clearcoat={1.0}
      clearcoatRoughness={0.1}
    />
  );

  const windowMaterial = (
    <meshPhysicalMaterial
      color="#111111"
      metalness={0.9}
      roughness={0.1}
      transparent={true}
      opacity={0.8}
    />
  );

  const Wheel = ({ position }: { position: [number, number, number] }) => {
    if (config.wheelSize[0] === 0) return null; // Tekerlek yoksa çizme (örn. tekne)
    return (
      <group position={position}>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[config.wheelSize[0], config.wheelSize[1], config.wheelSize[2], 32]} />
          <meshStandardMaterial color="#222222" roughness={0.9} />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[config.wheelSize[0] * 0.7, config.wheelSize[1] * 0.7, config.wheelSize[2] + 0.02, 16]} />
          <meshStandardMaterial color="#cccccc" metalness={0.8} roughness={0.2} />
        </mesh>
      </group>
    );
  };

  const isMotorcycle = config.headlightStyle === 'single';

  return (
    <group position={[0, Math.abs(config.wheelY) + config.wheelSize[0], 0]}>
      {/* Alt Gövde */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={config.bodySize} />
        {bodyMaterial}
      </mesh>

      {/* Kabin (Üst Gövde / Camlar) */}
      <mesh position={config.cabinOffset} castShadow receiveShadow>
        <boxGeometry args={config.cabinSize} />
        {windowMaterial}
      </mesh>
      
      {/* Ön Izgara (Elektrikli Eon hariç) */}
      {config.grille && (
        <mesh position={[0, 0, config.bodySize[2] / 2 + 0.01]}>
          <boxGeometry args={[config.bodySize[0] * 0.4, config.bodySize[1] * 0.4, 0.05]} />
          <meshStandardMaterial color="#111111" metalness={0.8} roughness={0.5} />
        </mesh>
      )}

      {/* Ön Farlar */}
      {config.headlightStyle !== 'none' && (
        <>
          {config.headlightStyle === 'led-strip' ? (
            // Eon fütüristik ince LED şerit far
            <mesh position={[0, 0.2, config.bodySize[2] / 2 + 0.01]}>
              <boxGeometry args={[config.bodySize[0] * 0.9, 0.05, 0.05]} />
              <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={1} />
            </mesh>
          ) : config.headlightStyle === 'single' ? (
            // Motosiklet tek far
            <mesh position={[0, 0.2, config.bodySize[2] / 2 + 0.01]}>
              <boxGeometry args={[0.2, 0.2, 0.05]} />
              <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.8} />
            </mesh>
          ) : config.headlightStyle === 'sharp' ? (
            // Auron agresif keskin farlar
            <>
              <mesh position={[(config.bodySize[0] / 2) - 0.25, 0.1, config.bodySize[2] / 2 + 0.01]} rotation={[0, 0, 0.1]}>
                <boxGeometry args={[0.4, 0.1, 0.05]} />
                <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.8} />
              </mesh>
              <mesh position={[-(config.bodySize[0] / 2) + 0.25, 0.1, config.bodySize[2] / 2 + 0.01]} rotation={[0, 0, -0.1]}>
                <boxGeometry args={[0.4, 0.1, 0.05]} />
                <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.8} />
              </mesh>
            </>
          ) : (
            // Standart / Geniş farlar
            <>
              <mesh position={[(config.bodySize[0] / 2) - 0.3, 0.1, config.bodySize[2] / 2 + 0.01]}>
                <boxGeometry args={[config.headlightStyle === 'wide' ? 0.5 : 0.3, 0.2, 0.05]} />
                <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.5} />
              </mesh>
              <mesh position={[-(config.bodySize[0] / 2) + 0.3, 0.1, config.bodySize[2] / 2 + 0.01]}>
                <boxGeometry args={[config.headlightStyle === 'wide' ? 0.5 : 0.3, 0.2, 0.05]} />
                <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.5} />
              </mesh>
            </>
          )}
        </>
      )}
      
      {/* Arka Stop Farları */}
      {config.headlightStyle !== 'none' && (
        config.headlightStyle === 'led-strip' || config.headlightStyle === 'sharp' ? (
           // Eon / Auron İnce Şerit Arka Stop
           <mesh position={[0, 0.2, -(config.bodySize[2] / 2) - 0.01]}>
             <boxGeometry args={[config.bodySize[0] * 0.9, 0.08, 0.05]} />
             <meshStandardMaterial color="#ff0000" emissive="#ff0000" emissiveIntensity={1} />
           </mesh>
        ) : config.headlightStyle === 'single' ? (
           // Motosiklet stop
           <mesh position={[0, 0.2, -(config.bodySize[2] / 2) - 0.01]}>
             <boxGeometry args={[0.2, 0.1, 0.05]} />
             <meshStandardMaterial color="#ff0000" emissive="#ff0000" emissiveIntensity={0.8} />
           </mesh>
        ) : (
          // Standart Arka Farlar
          <>
            <mesh position={[(config.bodySize[0] / 2) - 0.25, 0.1, -(config.bodySize[2] / 2) - 0.01]}>
              <boxGeometry args={[0.4, 0.15, 0.05]} />
              <meshStandardMaterial color="#ff0000" emissive="#ff0000" emissiveIntensity={0.8} />
            </mesh>
            <mesh position={[-(config.bodySize[0] / 2) + 0.25, 0.1, -(config.bodySize[2] / 2) - 0.01]}>
              <boxGeometry args={[0.4, 0.15, 0.05]} />
              <meshStandardMaterial color="#ff0000" emissive="#ff0000" emissiveIntensity={0.8} />
            </mesh>
          </>
        )
      )}

      {/* Tekerlekler */}
      {isMotorcycle ? (
        // Motosiklet için 2 tekerlek
        <>
          <Wheel position={[0, config.wheelY, config.wheelZ]} />
          <Wheel position={[0, config.wheelY, -config.wheelZ]} />
        </>
      ) : (
        // Arabalar için 4 tekerlek
        <>
          <Wheel position={[(config.bodySize[0] / 2) + 0.05, config.wheelY, config.wheelZ]} />
          <Wheel position={[-(config.bodySize[0] / 2) - 0.05, config.wheelY, config.wheelZ]} />
          <Wheel position={[(config.bodySize[0] / 2) + 0.05, config.wheelY, -config.wheelZ]} />
          <Wheel position={[-(config.bodySize[0] / 2) - 0.05, config.wheelY, -config.wheelZ]} />
        </>
      )}

      {/* Plakalar */}
      {plateText && (
        <>
          {/* Ön Plaka */}
          <mesh position={[0, -0.1, config.bodySize[2] / 2 + 0.01]}>
            <boxGeometry args={[0.8, 0.2, 0.02]} />
            <meshStandardMaterial color="#ffffff" />
            <Text position={[0, 0, 0.015]} fontSize={0.12} color="#000000" anchorX="center" anchorY="middle">
              {plateText}
            </Text>
          </mesh>
          {/* Arka Plaka */}
          <mesh position={[0, -0.1, -(config.bodySize[2] / 2) - 0.01]} rotation={[0, Math.PI, 0]}>
            <boxGeometry args={[0.8, 0.2, 0.02]} />
            <meshStandardMaterial color="#ffffff" />
            <Text position={[0, 0, 0.015]} fontSize={0.12} color="#000000" anchorX="center" anchorY="middle">
              {plateText}
            </Text>
          </mesh>
        </>
      )}
    </group>
  );
}
