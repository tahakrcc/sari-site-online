import React from 'react';
import { Box, Cylinder, Cone, Sphere } from '@react-three/drei';

type PropertyCategory = 'house-sale' | 'house-rent' | 'daily-rent' | 'workplace' | 'land' | 'building' | string;
type ViewMode = 'exterior' | 'interior';

export function ProceduralProperty({
  category,
  viewMode = 'exterior',
  color = '#E8ECEF',
  brand = ''
}: {
  category: PropertyCategory;
  viewMode?: ViewMode;
  color?: string;
  brand?: string;
}) {
  const b = brand.toLowerCase();
  const hash = b.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0) || 1;
  
  if (viewMode === 'interior') {
    return <InteriorView title={b} hash={hash} />;
  }

  if (category === 'land') {
    return <LandView title={b} hash={hash} />;
  }

  if (category === 'daily-rent' || category === 'villa' || category === 'summer-house' || category === 'mansion') {
    return <VillaView color={color} title={b} hash={hash} />;
  }

  return <ApartmentView isWorkplace={category === 'workplace'} color={color} title={b} hash={hash} />;
}

function InteriorView({ title, hash }: { title: string; hash: number }) {
  const isLuxury = title.includes('lüks') || title.includes('manzara') || title.includes('rezidans');
  const floorColor = isLuxury ? '#e0e0e0' : '#8b5a2b';
  
  return (
    <group position={[0, -2, 0]}>
      {/* Floor */}
      <Box args={[12, 0.2, 12]} position={[0, -0.1, 0]}>
        <meshStandardMaterial color={floorColor} /> 
      </Box>
      {/* Back Wall */}
      <Box args={[12, 6, 0.2]} position={[0, 3, -6]}>
        <meshStandardMaterial color="#f5f5f5" />
      </Box>
      {/* Left Wall */}
      <Box args={[0.2, 6, 12]} position={[-6, 3, 0]}>
        <meshStandardMaterial color="#f5f5f5" />
      </Box>
      {/* Right Wall */}
      <Box args={[0.2, 6, 12]} position={[6, 3, 0]}>
        <meshStandardMaterial color="#f5f5f5" />
      </Box>
      
      {/* Window on Back Wall */}
      <Box args={[5, 3, 0.3]} position={[0, 3.5, -6]}>
        <meshStandardMaterial color="#a0d8ef" opacity={0.6} transparent />
      </Box>
      <Box args={[5.2, 3.2, 0.4]} position={[0, 3.5, -6]}>
        <meshStandardMaterial color="#ffffff" wireframe />
      </Box>

      {/* Sofa */}
      <group position={[0, 0, -2]}>
        {/* Base */}
        <Box args={[6, 0.7, 2]} position={[0, 0.35, 0]}>
          <meshStandardMaterial color="#4a4a4a" />
        </Box>
        {/* Backrest */}
        <Box args={[6, 1.5, 0.6]} position={[0, 1.2, -0.7]}>
          <meshStandardMaterial color="#4a4a4a" />
        </Box>
        {/* Armrests */}
        <Box args={[0.6, 1.1, 2]} position={[-2.7, 0.9, 0]}>
          <meshStandardMaterial color="#4a4a4a" />
        </Box>
        <Box args={[0.6, 1.1, 2]} position={[2.7, 0.9, 0]}>
          <meshStandardMaterial color="#4a4a4a" />
        </Box>
      </group>

      {/* TV Unit & TV */}
      <group position={[-5, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
        <Box args={[4, 0.8, 1]} position={[0, 0.4, 0]}>
          <meshStandardMaterial color="#333" />
        </Box>
        <Box args={[3.2, 1.8, 0.1]} position={[0, 2, 0]}>
          <meshStandardMaterial color="#111" />
        </Box>
        <Box args={[1.2, 2.2, 0.1]} position={[0, 1.1, 3]}>
          <meshStandardMaterial color="#8b5a2b" />
        </Box>
      </group>
      
      {/* Rug */}
      <Box args={[7, 0.05, 4]} position={[0, 0.05, 2]}>
        <meshStandardMaterial color="#b34747" />
      </Box>
      
      {/* Coffee Table */}
      <group position={[0, 0.6, 2]}>
        <Box args={[2.5, 0.15, 1.5]} position={[0, 0, 0]}>
          <meshStandardMaterial color="#d2b48c" />
        </Box>
        <Box args={[0.15, 0.6, 0.15]} position={[-1.1, -0.3, -0.6]}>
          <meshStandardMaterial color="#333" />
        </Box>
        <Box args={[0.15, 0.6, 0.15]} position={[1.1, -0.3, -0.6]}>
          <meshStandardMaterial color="#333" />
        </Box>
        <Box args={[0.15, 0.6, 0.15]} position={[-1.1, -0.3, 0.6]}>
          <meshStandardMaterial color="#333" />
        </Box>
        <Box args={[0.15, 0.6, 0.15]} position={[1.1, -0.3, 0.6]}>
          <meshStandardMaterial color="#333" />
        </Box>
      </group>
    </group>
  );
}

function LandView({ title, hash }: { title: string; hash: number }) {
  const hasTrees = title.includes('zeytin') || title.includes('bahçe') || title.includes('ağaç');
  
  return (
    <group position={[0, -2, 0]}>
      {/* Ground */}
      <Box args={[16, 0.5, 16]} position={[0, -0.25, 0]}>
        <meshStandardMaterial color="#556b2f" />
      </Box>
      {/* Fences */}
      <Box args={[15.8, 1.5, 0.1]} position={[0, 0.75, -7.9]}>
        <meshStandardMaterial color="#8b4513" wireframe />
      </Box>
      <Box args={[15.8, 1.5, 0.1]} position={[0, 0.75, 7.9]}>
        <meshStandardMaterial color="#8b4513" wireframe />
      </Box>
      <Box args={[0.1, 1.5, 15.8]} position={[-7.9, 0.75, 0]}>
        <meshStandardMaterial color="#8b4513" wireframe />
      </Box>
      <Box args={[0.1, 1.5, 15.8]} position={[7.9, 0.75, 0]}>
        <meshStandardMaterial color="#8b4513" wireframe />
      </Box>
      {/* Sign */}
      <group position={[5, 0, 5]} rotation={[0, -Math.PI / 4, 0]}>
        <Box args={[0.3, 3, 0.3]} position={[0, 1.5, 0]}>
          <meshStandardMaterial color="#333" />
        </Box>
        <Box args={[2.5, 1.5, 0.1]} position={[0, 2.5, 0.2]}>
          <meshStandardMaterial color="#f0d32d" />
        </Box>
      </group>

      {hasTrees && (
        <group position={[-3, 0, -3]}>
          <Cylinder args={[0.2, 0.2, 1.5]} position={[0, 0.75, 0]}>
             <meshStandardMaterial color="#3e2723" />
          </Cylinder>
          <Sphere args={[1.5]} position={[0, 2, 0]}>
             <meshStandardMaterial color="#2e7d32" />
          </Sphere>
        </group>
      )}
    </group>
  );
}

function VillaView({ color, title, hash }: { color: string; title: string; hash: number }) {
  const hasPool = title.includes('havuz');
  const isWood = title.includes('ahşap') || title.includes('kütük');
  const roofColor = title.includes('çatı') ? '#333' : '#a0522d';
  
  // Deterministic color
  const villaColors = ['#FFF9E6', '#FDF5E6', '#FAF0E6', '#FFE4C4', '#F5DEB3'];
  const generatedColor = isWood ? '#8b5a2b' : villaColors[hash % villaColors.length];
  
  const width = 8 + (hash % 3);
  const depth = 7 + (hash % 4);
  
  return (
    <group position={[0, -2, 0]}>
      {/* Garden base */}
      <Box args={[16, 0.4, 16]} position={[0, -0.2, 0]}>
        <meshStandardMaterial color="#7cb342" />
      </Box>
      {/* Pool */}
      {hasPool && (
        <Box args={[6, 0.41, 8]} position={[4, -0.2, 3]}>
          <meshStandardMaterial color="#4fc3f7" />
        </Box>
      )}
      
      {/* Main Building Base */}
      <Box args={[width, 5, depth]} position={[-2, 2.5, -2]}>
        <meshStandardMaterial color={generatedColor} />
      </Box>
      {/* Roof */}
      <Cone args={[Math.max(width, depth) * 0.8, 3, 4]} position={[-2, 6.5, -2]} rotation={[0, Math.PI / 4, 0]}>
        <meshStandardMaterial color={roofColor} />
      </Cone>
      
      {/* Entrance Door */}
      <Box args={[1.5, 2.5, 0.1]} position={[-2, 1.25, -2 + depth / 2 + 0.05]}>
        <meshStandardMaterial color="#5d4037" />
      </Box>
      {/* Windows */}
      <Box args={[2, 1.5, 0.1]} position={[-4.5, 2, -2 + depth / 2 + 0.05]}>
        <meshStandardMaterial color="#e0f7fa" opacity={0.8} transparent />
      </Box>
      <Box args={[2, 1.5, 0.1]} position={[0.5, 2, -2 + depth / 2 + 0.05]}>
        <meshStandardMaterial color="#e0f7fa" opacity={0.8} transparent />
      </Box>
      
      {/* Small Tree */}
      <group position={[4, 0, -5]}>
        <Cylinder args={[0.4, 0.4, 2]} position={[0, 1, 0]}>
          <meshStandardMaterial color="#5d4037" />
        </Cylinder>
        <Box args={[2.5, 2.5, 2.5]} position={[0, 3, 0]}>
          <meshStandardMaterial color="#388e3c" />
        </Box>
      </group>
    </group>
  );
}

function ApartmentView({ color, isWorkplace, title, hash }: { color: string; isWorkplace?: boolean; title: string; hash: number }) {
  const windowColor = isWorkplace ? '#81d4fa' : '#b3e5fc';
  
  // Deterministic building color based on hash
  const buildingColors = ['#F5F5DC', '#D2B48C', '#A9A9A9', '#8B4513', '#FFF8DC', '#E8ECEF', '#CFD8DC'];
  const generatedColor = buildingColors[hash % buildingColors.length];
  const buildingColor = isWorkplace ? '#263238' : generatedColor;
  
  const bWidth = 7 + (hash % 3); // 7 to 9
  const bDepth = 7 + ((hash >> 1) % 3); // 7 to 9
  
  // Decide number of floors based on title
  const match = title.match(/(\d+)\s*kat/i);
  let floors = isWorkplace ? (2 + (hash % 4)) : (3 + (hash % 8)); // 2-5 for workplace, 3-10 for regular
  if (match) floors = parseInt(match[1], 10);
  if (title.includes('rezidans') || title.includes('kule')) floors = 10 + (hash % 5);

  // Max visual floors to prevent overlapping
  const visualFloors = Math.min(floors, 12);
  const buildingHeight = visualFloors * 4;
  
  const hasBalcony = hash % 2 === 0 && !isWorkplace;
  
  return (
    <group position={[0, -6, 0]}>
      {/* Pavement base */}
      <Box args={[14, 0.4, 14]} position={[0, -0.2, 0]}>
        <meshStandardMaterial color="#9e9e9e" />
      </Box>
      
      {/* Main Building */}
      <Box args={[bWidth, buildingHeight, bDepth]} position={[0, buildingHeight / 2, -1]}>
        <meshStandardMaterial color={buildingColor} />
      </Box>
      {/* Roof */}
      <Box args={[bWidth + 0.2, 0.2, bDepth + 0.2]} position={[0, buildingHeight + 0.1, -1]}>
        <meshStandardMaterial color="#616161" />
      </Box>
      
      {/* Entrance */}
      <Box args={[2.5, 3, 0.1]} position={[0, 1.5, (-1 + bDepth/2) + 0.05]}>
        <meshStandardMaterial color="#3e2723" />
      </Box>
      {/* Entrance Canopy */}
      <Box args={[4, 0.2, 3]} position={[0, 3, (-1 + bDepth/2) + 1]}>
        <meshStandardMaterial color="#757575" />
      </Box>
      
      {/* Dynamic Windows Front & Sides */}
      {Array.from({ length: visualFloors }).map((_, f) => {
        if (f === 0) return null; // Skip first floor for entrance
        const y = f * 4 + 0.5; // Window height for this floor
        return (
          <group key={`floor-${f}`}>
            {/* Front */}
            <Box args={[2, 1.5, 0.1]} position={[-2, y, (-1 + bDepth/2) + 0.05]}>
              <meshStandardMaterial color={windowColor} opacity={isWorkplace ? 0.9 : 0.6} transparent />
            </Box>
            <Box args={[2, 1.5, 0.1]} position={[2, y, (-1 + bDepth/2) + 0.05]}>
              <meshStandardMaterial color={windowColor} opacity={isWorkplace ? 0.9 : 0.6} transparent />
            </Box>
            
            {/* Balcony */}
            {hasBalcony && (
              <group position={[0, 0, 0]}>
                <Box args={[6.5, 0.2, 1]} position={[0, y - 1, (-1 + bDepth/2) + 0.5]}>
                  <meshStandardMaterial color={buildingColor} />
                </Box>
                <Box args={[6.5, 0.8, 1.1]} position={[0, y - 0.5, (-1 + bDepth/2) + 0.55]}>
                  <meshStandardMaterial color="#81d4fa" opacity={0.4} transparent />
                </Box>
              </group>
            )}
            
            {/* Left */}
            <Box args={[0.1, 1.5, 2]} position={[-bWidth/2 - 0.05, y, 0]}>
              <meshStandardMaterial color={windowColor} opacity={isWorkplace ? 0.9 : 0.6} transparent />
            </Box>
            <Box args={[0.1, 1.5, 2]} position={[-bWidth/2 - 0.05, y, -3]}>
              <meshStandardMaterial color={windowColor} opacity={isWorkplace ? 0.9 : 0.6} transparent />
            </Box>
            
            {/* Right */}
            <Box args={[0.1, 1.5, 2]} position={[bWidth/2 + 0.05, y, 0]}>
              <meshStandardMaterial color={windowColor} opacity={isWorkplace ? 0.9 : 0.6} transparent />
            </Box>
            <Box args={[0.1, 1.5, 2]} position={[bWidth/2 + 0.05, y, -3]}>
              <meshStandardMaterial color={windowColor} opacity={isWorkplace ? 0.9 : 0.6} transparent />
            </Box>
          </group>
        );
      })}
    </group>
  );
}
