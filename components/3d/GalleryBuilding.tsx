import React from 'react';
import { Text } from '@react-three/drei';

type Props = {
  tier: 1 | 2 | 3;
  name: string;
};

export function getGalleryTier(level: number): 1 | 2 | 3 {
  if (level >= 25) return 3;
  if (level >= 15) return 2;
  return 1;
}

// Reusable Materials
const wallMat = <meshStandardMaterial color="#1f2124" roughness={0.8} metalness={0.2} />;
const pillarMat = <meshStandardMaterial color="#15171a" roughness={0.7} metalness={0.4} />;
const roofMat = <meshStandardMaterial color="#111214" roughness={0.6} metalness={0.5} />;
const interiorFloorMat = <meshPhysicalMaterial color="#c0c5ce" roughness={0.2} metalness={0.1} clearcoat={1.0} />;
const glassMat = <meshPhysicalMaterial color="#c6e2ff" transmission={0.95} opacity={1} transparent roughness={0.05} metalness={0.4} clearcoat={1} thickness={0.1} ior={1.5} />;
const frameMat = <meshStandardMaterial color="#0a0b0c" roughness={0.5} metalness={0.8} />;
const groundMat = <meshStandardMaterial color="#151518" roughness={0.9} metalness={0.2} />;
const woodMat = <meshStandardMaterial color="#3d2b1f" roughness={0.8} metalness={0.1} />;

const Road = () => (
  <group position={[0, -0.04, 14]}>
    <mesh receiveShadow>
      <boxGeometry args={[200, 0.1, 10]} />
      <meshStandardMaterial color="#2c2e33" roughness={1.0} />
    </mesh>
    <mesh position={[0, 0, 55]} receiveShadow>
      <boxGeometry args={[10, 0.1, 100]} />
      <meshStandardMaterial color="#2c2e33" roughness={1.0} />
    </mesh>
    {Array.from({ length: 40 }).map((_, i) => {
      if (i === 19 || i === 20 || i === 21) return null;
      return (
        <mesh key={`h-${i}`} position={[-100 + i * 5, 0.06, 0]} receiveShadow>
          <boxGeometry args={[2.5, 0.02, 0.2]} />
          <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.2} roughness={0.8} />
        </mesh>
      );
    })}
    {Array.from({ length: 20 }).map((_, i) => (
      <mesh key={`v-${i}`} position={[0, 0.06, 10 + i * 5]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
        <boxGeometry args={[2.5, 0.02, 0.2]} />
        <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.2} roughness={0.8} />
      </mesh>
    ))}
  </group>
);

type ShowroomProps = {
  width: number;
  height: number;
  depth: number;
  columns: number;
  name: string;
  hasSecondStory?: boolean;
};

const Showroom = ({ width, height, depth, columns, name, hasSecondStory }: ShowroomProps) => {
  const w2 = width / 2;
  const h2 = height / 2;
  const d2 = depth / 2;
  
  const colWidth = width / columns;

  return (
    <group position={[0, 0, -depth / 2]}>
      {/* Interior Floor */}
      <mesh position={[0, 0.01, 0]} receiveShadow>
        <boxGeometry args={[width, 0.02, depth]} />
        {interiorFloorMat}
      </mesh>

      {/* Back Wall */}
      <mesh position={[0, h2, -d2]} receiveShadow castShadow>
        <boxGeometry args={[width, height, 0.5]} />
        {wallMat}
      </mesh>

      {/* Left Wall */}
      <mesh position={[-w2, h2, 0]} receiveShadow castShadow>
        <boxGeometry args={[0.5, height, depth]} />
        {wallMat}
      </mesh>

      {/* Right Wall */}
      <mesh position={[w2, h2, 0]} receiveShadow castShadow>
        <boxGeometry args={[0.5, height, depth]} />
        {wallMat}
      </mesh>

      {/* Ceiling / Roof */}
      <mesh position={[0, height, 0]} receiveShadow castShadow>
        <boxGeometry args={[width + 1, 0.5, depth + 1]} />
        {roofMat}
      </mesh>

      {/* Overhang / Canopy */}
      <mesh position={[0, height, d2 + 1.5]} receiveShadow castShadow>
        <boxGeometry args={[width + 1, 0.5, 3]} />
        {roofMat}
      </mesh>

      {/* Front Pillars (Left and Right) */}
      <mesh position={[-w2, h2, d2]} receiveShadow castShadow>
        <boxGeometry args={[0.8, height, 0.8]} />
        {pillarMat}
      </mesh>
      <mesh position={[w2, h2, d2]} receiveShadow castShadow>
        <boxGeometry args={[0.8, height, 0.8]} />
        {pillarMat}
      </mesh>

      {/* Front Glass Facade */}
      <mesh position={[0, h2, d2 - 0.2]} receiveShadow>
        <boxGeometry args={[width - 0.5, height - 0.2, 0.1]} />
        {glassMat}
      </mesh>

      {/* Facade Frames (Mullions) */}
      {/* Horizontal Frames */}
      <mesh position={[0, 0.2, d2 - 0.2]} castShadow>
        <boxGeometry args={[width, 0.15, 0.2]} />
        {frameMat}
      </mesh>
      {hasSecondStory && (
        <mesh position={[0, height / 2, d2 - 0.2]} castShadow>
          <boxGeometry args={[width, 0.3, 0.2]} />
          {frameMat}
        </mesh>
      )}
      <mesh position={[0, height - 0.2, d2 - 0.2]} castShadow>
        <boxGeometry args={[width, 0.2, 0.2]} />
        {frameMat}
      </mesh>

      {/* Vertical Frames */}
      {Array.from({ length: columns - 1 }).map((_, i) => (
        <mesh key={i} position={[-w2 + (i + 1) * colWidth, h2, d2 - 0.2]} castShadow>
          <boxGeometry args={[0.15, height, 0.2]} />
          {frameMat}
        </mesh>
      ))}

      {/* Sliding Door Frame (Center) */}
      <mesh position={[0, 1.25, d2 - 0.15]} castShadow>
        <boxGeometry args={[2.5, 2.5, 0.1]} />
        <meshStandardMaterial color="#111" roughness={0.3} metalness={0.9} transparent opacity={0.5} />
      </mesh>

      {/* Reception Desk */}
      <group position={[0, 0, -d2 + 2]}>
        <mesh position={[0, 0.5, 0]} castShadow>
          <boxGeometry args={[3, 1, 0.8]} />
          {woodMat}
        </mesh>
        <mesh position={[0, 1.05, 0]} castShadow>
          <boxGeometry args={[3.1, 0.1, 0.9]} />
          <meshStandardMaterial color="#fff" roughness={0.1} />
        </mesh>
      </group>

      {/* Signboard Backplate */}
      <mesh position={[0, height + 0.8, d2 + 1.6]} castShadow>
        <boxGeometry args={[width * 0.4, 1.2, 0.2]} />
        <meshStandardMaterial color="#111" roughness={0.8} />
      </mesh>

      {/* Signboard Text */}
      <Text 
        position={[0, height + 0.8, d2 + 1.75]} 
        fontSize={0.6} 
        color="#ffffff" 
        anchorX="center" 
        anchorY="middle"
        material-toneMapped={false}
      >
        <meshStandardMaterial emissive="#ffffff" emissiveIntensity={1.5} color="#ffffff" />
        {name.toUpperCase()}
      </Text>

      {/* Interior Lighting */}
      <pointLight position={[0, height - 1, -d2 / 2]} intensity={2.5} color="#fff8e7" distance={depth * 1.5} />
      <pointLight position={[-w2 / 2, height - 1, 0]} intensity={1.5} color="#e0f0ff" distance={depth} />
      <pointLight position={[w2 / 2, height - 1, 0]} intensity={1.5} color="#e0f0ff" distance={depth} />
      
      {/* Downlights (Spots on the floor) */}
      <spotLight position={[0, height - 0.5, -d2 + 2]} angle={0.5} penumbra={0.5} intensity={3} color="#fff" target-position={[0, 0, -d2 + 2]} />

      {/* Flagpole (Left Side) */}
      <group position={[-w2 - 2, 0, d2 + 2]}>
        {/* Pole */}
        <mesh position={[0, height * 0.75, 0]} castShadow>
          <cylinderGeometry args={[0.08, 0.1, height * 1.5, 16]} />
          <meshStandardMaterial color="#888" metalness={0.9} roughness={0.2} />
        </mesh>
        
        {/* Flag (Vertical Banner) */}
        <mesh position={[0, height * 1.5 - 1.6, 0.5]} castShadow>
          <boxGeometry args={[0.05, 3.2, 1.0]} />
          <meshStandardMaterial color="#1a1c1e" />
        </mesh>

        {/* Flag Text (Left Side) - Rotated vertically */}
        <Text 
          position={[-0.03, height * 1.5 - 1.6, 0.5]} 
          rotation={[0, -Math.PI / 2, -Math.PI / 2]} 
          fontSize={0.35} 
          color="#ffffff" 
          anchorX="center" 
          anchorY="middle"
        >
          {name}
        </Text>

        {/* Flag Text (Right Side) - Rotated vertically */}
        <Text 
          position={[0.03, height * 1.5 - 1.6, 0.5]} 
          rotation={[0, Math.PI / 2, Math.PI / 2]} 
          fontSize={0.35} 
          color="#ffffff" 
          anchorX="center" 
          anchorY="middle"
        >
          {name}
        </Text>
      </group>

      {/* Flagpole (Right Side) */}
      <group position={[w2 + 2, 0, d2 + 2]}>
        {/* Pole */}
        <mesh position={[0, height * 0.75, 0]} castShadow>
          <cylinderGeometry args={[0.08, 0.1, height * 1.5, 16]} />
          <meshStandardMaterial color="#888" metalness={0.9} roughness={0.2} />
        </mesh>
        
        {/* Flag (Vertical Banner) */}
        <mesh position={[0, height * 1.5 - 1.6, 0.5]} castShadow>
          <boxGeometry args={[0.05, 3.2, 1.0]} />
          <meshStandardMaterial color="#1a1c1e" />
        </mesh>

        {/* Flag Text (Left Side) - Rotated vertically */}
        <Text 
          position={[-0.03, height * 1.5 - 1.6, 0.5]} 
          rotation={[0, -Math.PI / 2, -Math.PI / 2]} 
          fontSize={0.35} 
          color="#ffffff" 
          anchorX="center" 
          anchorY="middle"
        >
          {name}
        </Text>

        {/* Flag Text (Right Side) - Rotated vertically */}
        <Text 
          position={[0.03, height * 1.5 - 1.6, 0.5]} 
          rotation={[0, Math.PI / 2, Math.PI / 2]} 
          fontSize={0.35} 
          color="#ffffff" 
          anchorX="center" 
          anchorY="middle"
        >
          {name}
        </Text>
      </group>
    </group>
  );
};

export function GalleryBuilding({ tier, name }: Props) {
  return (
    <group>
      {/* Ground (Infinite) */}
      <mesh position={[0, -0.05, 0]} receiveShadow>
        <boxGeometry args={[200, 0.1, 200]} />
        {groundMat}
      </mesh>
      
      <Road />

      {/* Push the building back so it doesn't clip with cars placed at z=2 */}
      <group position={[0, 0, -5]}>
        {tier === 3 && (
          <Showroom width={24} height={6} depth={10} columns={6} name={name} hasSecondStory={true} />
        )}
        
        {tier === 2 && (
          <Showroom width={18} height={4} depth={8} columns={4} name={name} />
        )}
        
        {tier === 1 && (
          <Showroom width={12} height={3.5} depth={6} columns={3} name={name} />
        )}
      </group>
    </group>
  );
}
