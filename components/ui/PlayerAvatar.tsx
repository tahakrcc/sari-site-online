import { useId } from 'react';
import { Platform, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { AvatarArt } from '@/components/ui/AvatarArt';
import type { AvatarStyle, ProfileFrame } from '@/types/player';

// Metalik çerçeve tanımları. stops: 5 duraklı cilalı metal degradesi
// (koyu→parlak→orta→parlak→koyu = ışığın metale vurması). rim: dış/iç koyu kenar.
// glow: dış hâle. sparkle: üst seviyelerde köşe pırıltıları.
type FrameSpec = { stops: [string, string, string, string, string]; rim: string; glow: string; sparkle: boolean };
const FRAMES: Record<Exclude<ProfileFrame, 'standard'>, FrameSpec> = {
  silver: { stops: ['#6E828E', '#D4E0E7', '#96A9B3', '#C4D2DA', '#5C6F7A'], rim: '#41525C', glow: 'rgba(120,140,155,0.35)', sparkle: false },
  gold: { stops: ['#8A5E08', '#FBDE84', '#D79A12', '#F2C64A', '#6B4600'], rim: '#4A3200', glow: 'rgba(214,155,18,0.4)', sparkle: false },
  platinum: { stops: ['#2A6E88', '#CDEBF6', '#7CC6E2', '#AFE0F1', '#24607A'], rim: '#173F4F', glow: 'rgba(80,199,232,0.4)', sparkle: true },
  legend: { stops: ['#4A1A86', '#E9C878', '#B457F5', '#E77FCF', '#3A1268'], rim: '#25104A', glow: 'rgba(170,90,240,0.5)', sparkle: true },
  admin: { stops: ['#1A0000', '#FF1A1A', '#8B0000', '#FF4D4D', '#1A0000'], rim: '#0A0000', glow: 'rgba(255,26,26,0.6)', sparkle: true },
};

export function PlayerAvatar({ style: avatarStyle, frame = 'standard', size = 64 }: { style?: AvatarStyle | string; frame?: ProfileFrame | string; size?: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const specialVehicle = avatarStyle?.startsWith('vehicle:') ? specialVehiclePalette(avatarStyle) : null;
  const spec = frame !== 'standard' ? (FRAMES[frame as Exclude<ProfileFrame, 'standard'>] ?? null) : null;
  // Çerçeveli avatar KARE (köşe boşluğu/kart beyazlığı olmasın); çerçevesiz yuvarlak.
  const outerRadius = spec ? Math.max(2, Math.round(size * 0.05)) : size * 0.26;
  const stroke = spec ? Math.max(3, Math.round(size * 0.075)) : 0;
  // Kanvas, kenarlığın içine oturur (borderRadius kenarlıkla uyumlu).
  const inset = spec ? stroke : 0;
  const canvasRadius = Math.max(2, outerRadius - stroke * 0.75);

  return (
    <View style={[styles.outer, { width: size, height: size }, spec ? glowStyle(spec.glow) : null]}>
      <View
        style={[
          styles.canvas,
          {
            position: 'absolute',
            top: inset,
            left: inset,
            right: inset,
            bottom: inset,
            borderRadius: canvasRadius,
            backgroundColor: specialVehicle?.background ?? '#EAEDF0',
          },
        ]}
      >
        {specialVehicle ? (
          <>
            <View style={[styles.specialGlow, { backgroundColor: specialVehicle.accent }]} />
            <View style={[styles.carBody, { width: size * 0.66, height: size * 0.24, bottom: size * 0.25, borderRadius: size * 0.08, backgroundColor: specialVehicle.car }]}>
              <View style={[styles.carCabin, { backgroundColor: '#DDF5FF' }]} />
              <View style={[styles.wheel, styles.leftWheel, { width: size * 0.16, height: size * 0.16, bottom: -size * 0.08 }]} />
              <View style={[styles.wheel, styles.rightWheel, { width: size * 0.16, height: size * 0.16, bottom: -size * 0.08 }]} />
            </View>
            <View style={[styles.specialStar, { backgroundColor: specialVehicle.accent }]} />
          </>
        ) : (
          <AvatarArt style={avatarStyle} />
        )}
      </View>

      {spec ? <FrameSvg uid={uid} spec={spec} size={size} radius={outerRadius} stroke={stroke} /> : null}
    </View>
  );
}

// Metalik çerçeveyi SVG ile çizer. Eş merkezli şeritlerle kabartma (bevel):
// dış koyu kenar → cilalı metal bandı → beyaz iç highlight → iç koyu kenar.
// Üstte hafif gloss yansıması, üst seviyelerde köşe pırıltıları.
function FrameSvg({ uid, spec, size, radius, stroke }: { uid: string; spec: FrameSpec; size: number; radius: number; stroke: number }) {
  // Belirli bir inset ve strokeWidth için eş merkezli yuvarlatılmış dikdörtgen.
  const ring = (inset: number, sw: number, color: string, opacity = 1) => (
    <Rect
      x={inset}
      y={inset}
      width={size - inset * 2}
      height={size - inset * 2}
      rx={Math.max(1, radius - inset)}
      ry={Math.max(1, radius - inset)}
      fill="none"
      stroke={color}
      strokeWidth={sw}
      strokeOpacity={opacity}
    />
  );
  const rimW = Math.max(1, stroke * 0.16);
  const hiW = Math.max(0.75, stroke * 0.14);
  const sparkleInset = stroke * 0.5;
  const corners: [number, number][] = [
    [sparkleInset, sparkleInset],
    [size - sparkleInset, sparkleInset],
    [sparkleInset, size - sparkleInset],
    [size - sparkleInset, size - sparkleInset],
  ];
  const sparkleR = Math.max(1.5, stroke * 0.42);

  return (
    <Svg width={size} height={size} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id={`f${uid}`} x1="0.08" y1="0" x2="0.92" y2="1">
          <Stop offset="0" stopColor={spec.stops[0]} />
          <Stop offset="0.25" stopColor={spec.stops[1]} />
          <Stop offset="0.5" stopColor={spec.stops[2]} />
          <Stop offset="0.75" stopColor={spec.stops[3]} />
          <Stop offset="1" stopColor={spec.stops[4]} />
        </LinearGradient>
        <LinearGradient id={`gloss${uid}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.28" />
          <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0.05" />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </LinearGradient>
        <RadialGradient id={`sp${uid}`} cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity="1" />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </RadialGradient>
      </Defs>

      {/* Cilalı metal bandı */}
      {ring(stroke / 2, stroke, `url(#f${uid})`)}
      {/* Dış koyu kenar */}
      {ring(rimW / 2, rimW, spec.rim, 0.9)}
      {/* İç koyu kenar (fotoğrafı çerçeveye oturtur) */}
      {ring(stroke - rimW / 2, rimW, spec.rim, 0.85)}
      {/* İç highlight (kabartma parlaması) — hafif */}
      {ring(rimW + hiW, hiW, '#FFFFFF', 0.3)}
      {/* Üst gloss yansıması (yalnızca üst bandta) */}
      {ring(stroke / 2, stroke, `url(#gloss${uid})`)}

      {/* Köşe pırıltıları (platin/efsane) */}
      {spec.sparkle
        ? corners.map(([cx, cy], i) => <Circle key={i} cx={cx} cy={cy} r={sparkleR} fill={`url(#sp${uid})`} />)
        : null}
    </Svg>
  );
}

function glowStyle(color: string): ViewStyle {
  return Platform.OS === 'web'
    ? ({ boxShadow: `0 2px 10px ${color}` } as ViewStyle)
    : { shadowColor: color, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.9, shadowRadius: 8, elevation: 6 };
}

function specialVehiclePalette(value: string) {
  const palettes = [
    { background: '#27213A', car: '#FFD21C', accent: '#B882FF' },
    { background: '#153D49', car: '#52C6E8', accent: '#FFF0A8' },
    { background: '#4A2024', car: '#E44B55', accent: '#FFD66B' },
    { background: '#183A2D', car: '#50A978', accent: '#F3D55B' },
  ];
  const index = [...value].reduce((sum, character) => sum + character.charCodeAt(0), 0) % palettes.length;
  return palettes[index];
}

const styles = StyleSheet.create({
  outer: { overflow: 'visible' },
  canvas: { overflow: 'hidden', alignItems: 'center' },
  specialGlow: { position: 'absolute', width: '115%', height: '22%', top: '12%', opacity: 0.22, transform: [{ rotate: '-15deg' }] },
  carBody: { position: 'absolute' },
  carCabin: { position: 'absolute', width: '46%', height: '65%', left: '24%', top: '-45%', borderTopLeftRadius: 8, borderTopRightRadius: 8, opacity: 0.9 },
  wheel: { position: 'absolute', borderRadius: 99, borderWidth: 3, borderColor: '#AEB7BD', backgroundColor: '#171717' },
  leftWheel: { left: '8%' },
  rightWheel: { right: '8%' },
  specialStar: { position: 'absolute', right: '10%', top: '12%', width: 7, height: 7, transform: [{ rotate: '45deg' }] },
});
