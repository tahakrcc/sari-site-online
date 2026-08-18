import { Platform, StyleSheet, View, ViewStyle } from 'react-native';

import { AvatarArt } from '@/components/ui/AvatarArt';
import type { AvatarStyle, ProfileFrame } from '@/types/player';

export function PlayerAvatar({ style: avatarStyle, frame = 'standard', size = 64 }: { style?: AvatarStyle | string; frame?: ProfileFrame | string; size?: number }) {
  const specialVehicle = avatarStyle?.startsWith('vehicle:') ? specialVehiclePalette(avatarStyle) : null;
  const hasFrame = frame !== 'standard';
  const border = hasFrame ? Math.max(3, Math.round(size * 0.06)) : 0;
  const ornament = Math.max(5, Math.round(size * 0.11));
  return <View style={[styles.outer, hasFrame ? (frameStyles[frame as ProfileFrame] ?? frameStyles.standard) : styles.noFrame, { width: size, height: size, borderRadius: size * 0.24, borderWidth: border, padding: hasFrame ? 3 : 0 }]}> 
    {hasFrame ? <><View style={[styles.gem, styles.gemTop, gemStyles[frame as ProfileFrame], { width: ornament, height: ornament }]} /><View style={[styles.gem, styles.gemBottom, gemStyles[frame as ProfileFrame], { width: ornament, height: ornament }]} /></> : null}
    <View style={[styles.canvas, { borderRadius: size * 0.17, backgroundColor: specialVehicle?.background ?? '#EAEDF0' }]}>
      {specialVehicle ? <><View style={[styles.specialGlow, { backgroundColor: specialVehicle.accent }]} /><View style={[styles.carBody, { width: size * 0.66, height: size * 0.24, bottom: size * 0.25, borderRadius: size * 0.08, backgroundColor: specialVehicle.car }]}><View style={[styles.carCabin, { backgroundColor: '#DDF5FF' }]} /><View style={[styles.wheel, styles.leftWheel, { width: size * 0.16, height: size * 0.16, bottom: -size * 0.08 }]} /><View style={[styles.wheel, styles.rightWheel, { width: size * 0.16, height: size * 0.16, bottom: -size * 0.08 }]} /></View><View style={[styles.specialStar, { backgroundColor: specialVehicle.accent }]} /></> : <AvatarArt style={avatarStyle} />}
    </View>
  </View>;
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

const frameStyles = StyleSheet.create({
  standard: { borderColor: '#AEBCC4', backgroundColor: '#DDE5E9' },
  silver: { borderColor: '#728793', backgroundColor: '#D9E3E8', ...frameShadow('#7D929D', 0.42, 5, 4) },
  gold: { borderColor: '#D29D00', backgroundColor: '#FFE888', ...frameShadow('#E5B400', 0.55, 7, 6) },
  platinum: { borderColor: '#3E8BA8', backgroundColor: '#BDEEFF', ...frameShadow('#50C7E8', 0.65, 8, 7) },
  legend: { borderColor: '#713AB1', backgroundColor: '#FFD21C', ...frameShadow('#8E4FE0', 0.8, 10, 9) },
});

function frameShadow(color: string, opacity: number, radius: number, elevation: number): ViewStyle {
  return Platform.OS === 'web'
    ? { boxShadow: `0 0 ${radius}px rgba(0,0,0,${opacity})` }
    : { shadowColor: color, shadowOffset: { width: 0, height: 1 }, shadowOpacity: opacity, shadowRadius: radius, elevation };
}

const gemStyles = StyleSheet.create({ standard: {}, silver: { backgroundColor: '#E8F2F7' }, gold: { backgroundColor: '#FFF2A8' }, platinum: { backgroundColor: '#E2FAFF' }, legend: { backgroundColor: '#FFD21C' } });

const styles = StyleSheet.create({
  outer: { overflow: 'visible' }, noFrame: { backgroundColor: 'transparent' },
  canvas: { flex: 1, overflow: 'hidden', alignItems: 'center' },
  backdrop: { position: 'absolute', width: '150%', height: '34%', opacity: 0.18, transform: [{ rotate: '-18deg' }] },
  body: { position: 'absolute' }, neck: { position: 'absolute' }, head: { position: 'absolute', overflow: 'hidden', alignItems: 'center' },
  hair: { position: 'absolute', left: 0, right: 0, top: 0, borderBottomLeftRadius: 10, borderBottomRightRadius: 4 },
  eye: { position: 'absolute', top: '48%', borderRadius: 99, backgroundColor: '#191919' }, leftEye: { left: '25%' }, rightEye: { right: '25%' },
  smile: { position: 'absolute', height: 2, borderRadius: 2, backgroundColor: '#6E3A2A' }, shirtAccent: { position: 'absolute', borderRadius: 5 },
  gem: { position: 'absolute', zIndex: 2, borderWidth: 1, borderColor: 'rgba(255,255,255,0.9)', transform: [{ rotate: '45deg' }] },
  gemTop: { top: -3, right: -3 }, gemBottom: { bottom: -3, left: -3 },
  specialGlow: { position: 'absolute', width: '115%', height: '22%', top: '12%', opacity: 0.22, transform: [{ rotate: '-15deg' }] },
  carBody: { position: 'absolute' }, carCabin: { position: 'absolute', width: '46%', height: '65%', left: '24%', top: '-45%', borderTopLeftRadius: 8, borderTopRightRadius: 8, opacity: 0.9 },
  wheel: { position: 'absolute', borderRadius: 99, borderWidth: 3, borderColor: '#AEB7BD', backgroundColor: '#171717' }, leftWheel: { left: '8%' }, rightWheel: { right: '8%' },
  specialStar: { position: 'absolute', right: '10%', top: '12%', width: 7, height: 7, transform: [{ rotate: '45deg' }] },
});
