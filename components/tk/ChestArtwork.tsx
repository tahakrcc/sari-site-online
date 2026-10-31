import { useEffect, useState } from 'react';
import { Image } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Polygon, Rect, Stop } from 'react-native-svg';
import type { ChestTier } from '@/shared/tkChests';

const palettes = {
  city: { dark: '#3F2A1C', mid: '#825736', bright: '#E7B46F', glow: '#EFC88A' },
  garage: { dark: '#24323F', mid: '#566F83', bright: '#C3D8E6', glow: '#C9E6F2' },
  prestige: { dark: '#062F29', mid: '#0B725D', bright: '#EFC465', glow: '#FAE09B' },
} as const;

const chestImages = {
  city: {
    closed: require('@/assets/tk-chests/city-closed.png'),
    open: require('@/assets/tk-chests/city-open.png'),
  },
  garage: {
    closed: require('@/assets/tk-chests/garage-closed.png'),
    open: require('@/assets/tk-chests/garage-open.png'),
  },
  prestige: {
    closed: require('@/assets/tk-chests/prestige-closed.png'),
    open: require('@/assets/tk-chests/prestige-open.png'),
  },
} as const;

export function ChestImage({ tier, size = 90, artworkUrl, opened = false }: {
  tier: ChestTier; size?: number; artworkUrl?: string; opened?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [artworkUrl]);
  if (artworkUrl && !failed && !opened) {
    return <Image source={{ uri: artworkUrl }} resizeMode="contain" style={{ width: size, height: size }}
      onError={() => setFailed(true)} accessibilityLabel={`${tier} sandığı`} />;
  }
  return <Image source={chestImages[tier][opened ? 'open' : 'closed']} resizeMode="contain"
    style={{ width: size, height: size }} accessibilityLabel={`${tier} sandığı`} />;
}

export function ChestArtwork({ tier, size = 90, opened = false }: { tier: ChestTier; size?: number; opened?: boolean }) {
  const color = palettes[tier];
  return <Svg width={size} height={size} viewBox="0 0 200 200" accessibilityLabel={`${tier} sandığı`}>
    <Defs>
      <LinearGradient id="lid" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={color.bright} /><Stop offset="0.36" stopColor={color.mid} /><Stop offset="1" stopColor={color.dark} /></LinearGradient>
      <LinearGradient id="body" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={color.mid} /><Stop offset="0.55" stopColor={color.dark} /><Stop offset="1" stopColor="#101915" /></LinearGradient>
    </Defs>
    <Circle cx="100" cy="102" r="87" fill={color.glow} opacity="0.09" />
    <Circle cx="100" cy="102" r="67" fill={color.glow} opacity="0.1" />
    <Path d="M30 73 100 48 170 73 170 150 100 173 30 150Z" fill="url(#body)" stroke={color.bright} strokeWidth="5" />
    <Path d="M100 91v82M30 73l70 18 70-18M30 150l70 23 70-23" fill="none" stroke={color.bright} strokeWidth="4" opacity="0.72" />
    <Path d="M39 88v56l52 17V102ZM161 88v56l-52 17V102Z" fill="none" stroke={color.bright} strokeWidth="2" opacity="0.54" />
    <G transform={opened ? 'translate(0,-27) rotate(-10 100 70)' : undefined}>
      <Path d="M26 75 100 46 174 75 100 102Z" fill="url(#lid)" stroke={color.bright} strokeWidth="5" />
      <Path d="M26 75v19l74 28 74-28V75l-74 27Z" fill={color.dark} stroke={color.bright} strokeWidth="4" />
      <Path d="M100 102v20" stroke={color.bright} strokeWidth="5" />
    </G>
    <Rect x="88" y="104" width="24" height="34" rx="4" fill={color.bright} stroke="#FFF4CB" strokeWidth="2" />
    <Polygon points="100,110 104,118 112,121 104,124 100,133 96,124 88,121 96,118" fill={color.dark} />
    {tier === 'prestige' ? <Path d="M73 39 79 28 90 35 100 23 110 35 121 28 127 39Z" fill={color.bright} /> : null}
    <Circle cx="49" cy="58" r="3" fill={color.glow} />
    <Circle cx="151" cy="47" r="2.5" fill={color.glow} />
    <Circle cx="164" cy="122" r="2" fill={color.glow} />
  </Svg>;
}
