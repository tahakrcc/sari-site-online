import React from 'react';
import { Box, Cylinder, Sphere } from '@react-three/drei';

type ItemCategory = 'phone' | 'computer' | 'electronics' | 'furniture' | 'appliance' | 'hobby' | string;

export function ProceduralItem({ category, brand = '' }: { category: ItemCategory, brand?: string }) {
  const b = brand.toLowerCase();
  
  // Simple hash function for procedural generation
  const hash = b.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);

  switch (category) {
    case 'phone': return <PhoneView brand={b} hash={hash} />;
    case 'computer': return <ComputerView brand={b} hash={hash} />;
    case 'electronics': return <ElectronicsView brand={b} hash={hash} />;
    case 'furniture': return <FurnitureView brand={b} hash={hash} />;
    case 'appliance': return <ApplianceView brand={b} hash={hash} />;
    default: return <HobbyView brand={b} hash={hash} />;
  }
}

function PhoneView({ brand, hash }: { brand: string, hash: number }) {
  const isApple = brand.includes('iphone') || brand.includes('apple');
  const isSamsung = brand.includes('samsung') || brand.includes('galaxy');
  
  const colors = ['#1A1A1A', '#E3E4E5', '#9E3D3A', '#315D80', '#F0E68C'];
  const baseColor = isApple ? '#E3E4E5' : isSamsung ? '#1A1A1A' : colors[hash % colors.length];
  const cameraColor = isApple ? '#f0f0f0' : '#222';
  
  const width = 2.8 + (hash % 10) / 20; // 2.8 to 3.25
  const height = 5.8 + (hash % 20) / 20; // 5.8 to 6.75
  const camPos: [number, number, number] = isApple ? [-0.8, height/2 - 0.7, -0.21] : [0, height/2 - 0.8, -0.21];

  return (
    <group position={[0, 0, 0]} rotation={[-Math.PI / 8, 0, 0]}>
      {/* Body */}
      <Box args={[width, height, 0.4]} position={[0, 0, 0]}>
        <meshStandardMaterial color={baseColor} />
      </Box>
      {/* Screen */}
      <Box args={[width - 0.2, height - 0.3, 0.1]} position={[0, 0, 0.21]}>
        <meshStandardMaterial color="#a0c0d0" opacity={0.9} transparent />
      </Box>
      {/* Camera Module */}
      <Box args={[isApple ? 1.4 : 1.0, isApple ? 1.4 : 2.0, 0.1]} position={camPos}>
        <meshStandardMaterial color={cameraColor} />
      </Box>
      {isApple ? (
        <>
          <Cylinder args={[0.25, 0.25, 0.15]} position={[-1.1, height/2 - 0.4, -0.21]} rotation={[Math.PI / 2, 0, 0]}>
            <meshStandardMaterial color="#111" />
          </Cylinder>
          <Cylinder args={[0.25, 0.25, 0.15]} position={[-0.5, height/2 - 1.0, -0.21]} rotation={[Math.PI / 2, 0, 0]}>
            <meshStandardMaterial color="#111" />
          </Cylinder>
        </>
      ) : (
        <Cylinder args={[0.25, 0.25, 0.15]} position={camPos} rotation={[Math.PI / 2, 0, 0]}>
          <meshStandardMaterial color="#111" />
        </Cylinder>
      )}
    </group>
  );
}

function ComputerView({ brand, hash }: { brand: string, hash: number }) {
  const isDesktop = brand.includes('masaüstü') || brand.includes('kasa') || brand.includes('pc');
  const isMac = brand.includes('mac') || brand.includes('apple');
  
  const colors = ['#D9D9D9', '#1A1A1A', '#333333', '#C0C0C0', '#4A4A4A'];
  const bodyColor = isMac ? '#D9D9D9' : colors[hash % colors.length];

  const screenWidth = isDesktop ? 6 + (hash % 4) : 5 + (hash % 3) * 0.5;
  const screenHeight = isDesktop ? 4 + (hash % 3) * 0.5 : 3.5 + (hash % 2) * 0.5;

  if (isDesktop) {
    return (
      <group position={[0, -2, 0]}>
        {/* Monitor */}
        <Box args={[screenWidth, screenHeight, 0.3]} position={[0, 3, 0]}>
          <meshStandardMaterial color={bodyColor} />
        </Box>
        <Box args={[screenWidth - 0.4, screenHeight - 0.4, 0.1]} position={[0, 3, 0.16]}>
          <meshStandardMaterial color="#2b2b2b" />
        </Box>
        <Box args={[1, 1.5, 0.5]} position={[0, 1, 0]}>
          <meshStandardMaterial color={bodyColor} />
        </Box>
        <Box args={[3, 0.2, 2]} position={[0, 0.1, 0]}>
          <meshStandardMaterial color={bodyColor} />
        </Box>
        {/* PC Tower */}
        <Box args={[2.5, 5, 5]} position={[5, 2.5, 0]}>
          <meshStandardMaterial color="#111" />
        </Box>
        <Box args={[2.3, 4.8, 0.1]} position={[5, 2.5, 2.55]}>
          <meshStandardMaterial color="#222" />
        </Box>
      </group>
    );
  }

  return (
    <group position={[0, -1.5, 0]}>
      {/* Base */}
      <Box args={[6, 0.3, 4]} position={[0, 0, 0]}>
        <meshStandardMaterial color={bodyColor} />
      </Box>
      {/* Keyboard Area */}
      <Box args={[5, 0.1, 2]} position={[0, 0.16, 0]}>
        <meshStandardMaterial color="#333" />
      </Box>
      {/* Trackpad */}
      <Box args={[2, 0.1, 1]} position={[0, 0.16, 1.3]}>
        <meshStandardMaterial color={isMac ? '#B3B3B3' : '#444'} />
      </Box>
      
      {/* Screen/Lid */}
      <group position={[0, 0.15, -2]} rotation={[-Math.PI / 8, 0, 0]}>
        {/* Lid Body */}
        <Box args={[screenWidth + 0.4, screenHeight + 0.6, 0.2]} position={[0, 2, 0]}>
          <meshStandardMaterial color={bodyColor} />
        </Box>
        {/* Display */}
        <Box args={[screenWidth, screenHeight, 0.1]} position={[0, 2.1, 0.11]}>
          <meshStandardMaterial color="#2b2b2b" />
        </Box>
      </group>
    </group>
  );
}

function ElectronicsView({ brand, hash }: { brand: string, hash: number }) {
  const isAudio = brand.includes('kulaklık') || brand.includes('hoparlör') || brand.includes('ses') || brand.includes('airpods') || brand.includes('buds');
  const isConsole = brand.includes('playstation') || brand.includes('xbox') || brand.includes('konsol') || brand.includes('nintendo');
  
  const colors = ['#111111', '#ECEFF1', '#8B0000', '#00008B', '#555555'];
  const deviceColor = colors[hash % colors.length];
  
  if (isAudio) {
    const isEarbuds = brand.includes('airpods') || brand.includes('buds') || brand.includes('tws');
    if (isEarbuds) {
      return (
        <group position={[0, -1, 0]}>
          {/* Charging Case */}
          <Box args={[2.5, 2, 1]} position={[0, 1, 0]}>
            <meshStandardMaterial color={deviceColor} />
          </Box>
          <Sphere args={[0.4]} position={[-0.6, 2.5, 0]}>
            <meshStandardMaterial color={deviceColor} />
          </Sphere>
          <Sphere args={[0.4]} position={[0.6, 2.5, 0]}>
            <meshStandardMaterial color={deviceColor} />
          </Sphere>
        </group>
      );
    }
    return (
      <group position={[0, -1, 0]}>
        {/* Headphone Band */}
        <Box args={[4, 0.5, 1]} position={[0, 4, 0]}>
          <meshStandardMaterial color={deviceColor} />
        </Box>
        <Box args={[0.5, 3, 1]} position={[-2, 2.5, 0]}>
          <meshStandardMaterial color={deviceColor} />
        </Box>
        <Box args={[0.5, 3, 1]} position={[2, 2.5, 0]}>
          <meshStandardMaterial color={deviceColor} />
        </Box>
        {/* Earcups */}
        <Cylinder args={[1.5, 1.5, 1]} position={[-2, 1, 0]} rotation={[0, 0, Math.PI/2]}>
          <meshStandardMaterial color="#333" />
        </Cylinder>
        <Cylinder args={[1.5, 1.5, 1]} position={[2, 1, 0]} rotation={[0, 0, Math.PI/2]}>
          <meshStandardMaterial color="#333" />
        </Cylinder>
      </group>
    );
  }

  if (isConsole) {
    return (
      <group position={[0, -1.5, 0]}>
        {/* Console Body */}
        <Box args={[3, 5, 1]} position={[0, 2.5, 0]}>
          <meshStandardMaterial color={deviceColor} />
        </Box>
        <Box args={[3.2, 5.2, 0.2]} position={[0, 2.5, 0]}>
          <meshStandardMaterial color={deviceColor === '#111111' ? '#333' : '#111'} />
        </Box>
      </group>
    );
  }

  // TV by default
  return (
    <group position={[0, -1, 0]}>
      {/* TV Screen */}
      <Box args={[8, 5, 0.3]} position={[0, 3, 0]}>
        <meshStandardMaterial color="#222" />
      </Box>
      <Box args={[7.6, 4.6, 0.1]} position={[0, 3, 0.16]}>
        <meshStandardMaterial color="#111" />
      </Box>
      {/* Stand Neck */}
      <Box args={[1, 1, 0.4]} position={[0, 0.5, 0]}>
        <meshStandardMaterial color="#444" />
      </Box>
      {/* Stand Base */}
      <Box args={[4, 0.2, 2]} position={[0, 0, 0]}>
        <meshStandardMaterial color="#444" />
      </Box>
    </group>
  );
}

function FurnitureView({ brand, hash }: { brand: string, hash: number }) {
  const isBed = brand.includes('yatak') || brand.includes('baza');
  const isTable = brand.includes('masa');
  
  const colors = ['#8b5a2b', '#D2B48C', '#CD853F', '#F4A460'];
  const woodColor = colors[hash % colors.length];
  
  const fabricColors = ['#111', '#8d6e63', '#708090', '#2F4F4F', '#800000'];
  const fabricColor = brand.includes('deri') ? '#111' : fabricColors[hash % fabricColors.length];

  if (isBed) {
    return (
      <group position={[0, -2, 0]}>
        <Box args={[6, 1, 9]} position={[0, 0.5, 0]}>
          <meshStandardMaterial color={woodColor} />
        </Box>
        <Box args={[5.6, 0.8, 8.6]} position={[0, 1.4, 0]}>
          <meshStandardMaterial color="#fdfdfd" />
        </Box>
        {/* Headboard */}
        <Box args={[6.2, 3, 0.5]} position={[0, 2, -4.5]}>
          <meshStandardMaterial color={woodColor} />
        </Box>
        {/* Pillows */}
        <Box args={[2, 0.3, 1]} position={[-1.5, 1.95, -3.5]}>
          <meshStandardMaterial color="#ffffff" />
        </Box>
        <Box args={[2, 0.3, 1]} position={[1.5, 1.95, -3.5]}>
          <meshStandardMaterial color="#ffffff" />
        </Box>
      </group>
    );
  }

  if (isTable) {
    return (
      <group position={[0, -2, 0]}>
        {/* Top */}
        <Box args={[8, 0.2, 5]} position={[0, 3, 0]}>
          <meshStandardMaterial color={woodColor} />
        </Box>
        {/* Legs */}
        <Box args={[0.3, 3, 0.3]} position={[-3.5, 1.5, -2]}>
          <meshStandardMaterial color="#333" />
        </Box>
        <Box args={[0.3, 3, 0.3]} position={[3.5, 1.5, -2]}>
          <meshStandardMaterial color="#333" />
        </Box>
        <Box args={[0.3, 3, 0.3]} position={[-3.5, 1.5, 2]}>
          <meshStandardMaterial color="#333" />
        </Box>
        <Box args={[0.3, 3, 0.3]} position={[3.5, 1.5, 2]}>
          <meshStandardMaterial color="#333" />
        </Box>
      </group>
    );
  }

  // Sofa by default
  return (
    <group position={[0, -1.5, 0]}>
      {/* Sofa Base */}
      <Box args={[7, 1, 3]} position={[0, 0.5, 0]}>
        <meshStandardMaterial color={fabricColor} />
      </Box>
      {/* Sofa Backrest */}
      <Box args={[7, 2, 1]} position={[0, 2, -1]}>
        <meshStandardMaterial color={fabricColor} />
      </Box>
      {/* Armrest Left */}
      <Box args={[1, 1.5, 3]} position={[-3.5, 1.25, 0]}>
        <meshStandardMaterial color={fabricColor} />
      </Box>
      {/* Armrest Right */}
      <Box args={[1, 1.5, 3]} position={[3.5, 1.25, 0]}>
        <meshStandardMaterial color={fabricColor} />
      </Box>
      {/* Cushions */}
      <Box args={[2.5, 0.5, 2]} position={[-1.3, 1.25, 0.2]}>
        <meshStandardMaterial color={fabricColor} />
      </Box>
      <Box args={[2.5, 0.5, 2]} position={[1.3, 1.25, 0.2]}>
        <meshStandardMaterial color={fabricColor} />
      </Box>
    </group>
  );
}

function ApplianceView({ brand, hash }: { brand: string, hash: number }) {
  const isWashingMachine = brand.includes('çamaşır') || brand.includes('bulaşık');
  const isOven = brand.includes('fırın') || brand.includes('ocak');
  
  const colors = ['#ECEFF1', '#B0BEC5', '#263238', '#FAFAFA'];
  const color = brand.includes('inox') || brand.includes('gri') ? '#B0BEC5' : colors[hash % colors.length];

  if (isWashingMachine) {
    return (
      <group position={[0, -2, 0]}>
        <Box args={[3.5, 4, 3]} position={[0, 2, 0]}>
          <meshStandardMaterial color={color} />
        </Box>
        <Cylinder args={[1.2, 1.2, 0.2]} position={[0, 1.8, 1.5]} rotation={[Math.PI/2, 0, 0]}>
          <meshStandardMaterial color="#111" />
        </Cylinder>
        <Cylinder args={[1, 1, 0.25]} position={[0, 1.8, 1.5]} rotation={[Math.PI/2, 0, 0]}>
          <meshStandardMaterial color="#555" transparent opacity={0.8} />
        </Cylinder>
        <Box args={[1, 0.4, 0.1]} position={[-0.8, 3.5, 1.5]}>
          <meshStandardMaterial color="#333" />
        </Box>
      </group>
    );
  }

  if (isOven) {
    return (
      <group position={[0, -2, 0]}>
        <Box args={[3.5, 4, 3.5]} position={[0, 2, 0]}>
          <meshStandardMaterial color={color} />
        </Box>
        <Box args={[3, 2, 0.1]} position={[0, 1.5, 1.76]}>
          <meshStandardMaterial color="#111" transparent opacity={0.9} />
        </Box>
        {/* Knobs */}
        <Cylinder args={[0.15, 0.15, 0.2]} position={[-1, 3.5, 1.76]} rotation={[Math.PI/2, 0, 0]}>
          <meshStandardMaterial color="#333" />
        </Cylinder>
        <Cylinder args={[0.15, 0.15, 0.2]} position={[-0.4, 3.5, 1.76]} rotation={[Math.PI/2, 0, 0]}>
          <meshStandardMaterial color="#333" />
        </Cylinder>
        <Cylinder args={[0.15, 0.15, 0.2]} position={[0.2, 3.5, 1.76]} rotation={[Math.PI/2, 0, 0]}>
          <meshStandardMaterial color="#333" />
        </Cylinder>
        <Cylinder args={[0.15, 0.15, 0.2]} position={[0.8, 3.5, 1.76]} rotation={[Math.PI/2, 0, 0]}>
          <meshStandardMaterial color="#333" />
        </Cylinder>
      </group>
    );
  }

  // Fridge by default
  return (
    <group position={[0, -3, 0]}>
      {/* Fridge Body */}
      <Box args={[3.5, 7, 3.5]} position={[0, 3.5, 0]}>
        <meshStandardMaterial color={color} />
      </Box>
      {/* Top Door (Freezer) */}
      <Box args={[3.6, 2, 0.2]} position={[0, 5.8, 1.8]}>
        <meshStandardMaterial color="#ffffff" />
      </Box>
      {/* Bottom Door */}
      <Box args={[3.6, 4.5, 0.2]} position={[0, 2.4, 1.8]}>
        <meshStandardMaterial color="#ffffff" />
      </Box>
      {/* Handles */}
      <Box args={[0.2, 0.8, 0.3]} position={[1.2, 5.8, 1.95]}>
        <meshStandardMaterial color="#90a4ae" />
      </Box>
      <Box args={[0.2, 1.5, 0.3]} position={[1.2, 3.5, 1.95]}>
        <meshStandardMaterial color="#90a4ae" />
      </Box>
    </group>
  );
}

function HobbyView({ brand, hash }: { brand: string, hash: number }) {
  const isGuitar = brand.includes('gitar') || brand.includes('saz');
  
  if (isGuitar) {
    return (
      <group position={[0, 0, 0]} rotation={[0, 0, Math.PI/4]}>
        {/* Body */}
        <Box args={[3, 4, 1]} position={[0, -2, 0]}>
          <meshStandardMaterial color="#8b5a2b" />
        </Box>
        {/* Neck */}
        <Box args={[0.6, 5, 0.3]} position={[0, 2.5, 0]}>
          <meshStandardMaterial color="#3e2723" />
        </Box>
        {/* Head */}
        <Box args={[1, 1.5, 0.3]} position={[0, 5.5, 0]}>
          <meshStandardMaterial color="#8b5a2b" />
        </Box>
      </group>
    );
  }

  // A simple bicycle or dumbbell representation by default
  return (
    <group position={[0, 0, 0]}>
      {/* Dumbbell Handle */}
      <Cylinder args={[0.2, 0.2, 4]} position={[0, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <meshStandardMaterial color="#9e9e9e" />
      </Cylinder>
      {/* Weights Left */}
      <Cylinder args={[1.5, 1.5, 0.5]} position={[-1.5, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <meshStandardMaterial color="#424242" />
      </Cylinder>
      <Cylinder args={[1.2, 1.2, 0.5]} position={[-2.2, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <meshStandardMaterial color="#424242" />
      </Cylinder>
      {/* Weights Right */}
      <Cylinder args={[1.5, 1.5, 0.5]} position={[1.5, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <meshStandardMaterial color="#424242" />
      </Cylinder>
      <Cylinder args={[1.2, 1.2, 0.5]} position={[2.2, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <meshStandardMaterial color="#424242" />
      </Cylinder>
    </group>
  );
}
