import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, radius } from '@/constants/theme';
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
  compact?: boolean;
  category?: VehicleCategory;
};

export const VehicleArtwork = memo(function VehicleArtwork({ color, compact = false, category = 'automobile' }: Props) {
  if (category === 'marine') return <SpecialArtwork compact={compact} color={vehicleColors[color]} label="YAT / TEKNE" type="marine" />;
  if (category === 'motorcycle') return <SpecialArtwork compact={compact} color={vehicleColors[color]} label="MOTOSİKLET" type="motorcycle" />;
  if (category === 'atv' || category === 'utv') return <SpecialArtwork compact={compact} color={vehicleColors[color]} label={category.toLocaleUpperCase('tr-TR')} type="offroad" />;
  if (category === 'caravan') return <SpecialArtwork compact={compact} color={vehicleColors[color]} label="KARAVAN" type="caravan" />;
  return (
    <View style={[styles.canvas, compact && styles.canvasCompact]}>
      <View style={[styles.glow, { backgroundColor: vehicleColors[color] }]} />
      <View style={[styles.car, { backgroundColor: vehicleColors[color] }]}>
        <View style={styles.roof} />
        <View style={styles.window} />
        <View style={[styles.wheel, styles.wheelLeft]} />
        <View style={[styles.wheel, styles.wheelRight]} />
        <View style={styles.light} />
      </View>
      <View style={styles.road} />
    </View>
  );
});

function SpecialArtwork({ compact, color, label, type }: { compact: boolean; color: string; label: string; type: 'marine' | 'motorcycle' | 'offroad' | 'caravan' }) {
  return <View style={[styles.canvas, compact && styles.canvasCompact]}><Text style={styles.categoryLabel}>{label}</Text>{type === 'marine' ? <><View style={[styles.boatCabin, { borderBottomColor: color }]} /><View style={[styles.boatHull, { borderTopColor: color }]} /><View style={styles.water} /></> : type === 'motorcycle' ? <><View style={[styles.bikeBody, { backgroundColor: color }]} /><View style={[styles.bikeWheel, styles.bikeWheelLeft]} /><View style={[styles.bikeWheel, styles.bikeWheelRight]} /><View style={styles.bikeFork} /></> : type === 'caravan' ? <><View style={[styles.caravan, { backgroundColor: color }]}><View style={styles.caravanWindow} /></View><View style={[styles.bikeWheel, styles.caravanWheel]} /></> : <><View style={[styles.offroadBody, { backgroundColor: color }]} /><View style={[styles.offroadWheel, styles.offroadWheelLeft]} /><View style={[styles.offroadWheel, styles.offroadWheelRight]} /></>}</View>;
}

const styles = StyleSheet.create({
  canvas: {
    height: 168,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E9EBEE',
  },
  canvasCompact: { height: 94, width: 116, borderRadius: radius.sm },
  glow: {
    position: 'absolute',
    width: 180,
    height: 90,
    borderRadius: 90,
    opacity: 0.12,
  },
  car: {
    width: '72%',
    maxWidth: 250,
    height: '27%',
    borderRadius: 12,
    borderTopRightRadius: 26,
    borderBottomRightRadius: 8,
    transform: [{ skewX: '-3deg' }],
  },
  roof: {
    position: 'absolute',
    width: '48%',
    height: '86%',
    left: '25%',
    top: '-52%',
    backgroundColor: '#454B54',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 30,
    transform: [{ skewX: '-14deg' }],
  },
  window: {
    position: 'absolute',
    width: '37%',
    height: '48%',
    left: '31%',
    top: '-39%',
    backgroundColor: '#A9BDC8',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 20,
    opacity: 0.8,
  },
  wheel: {
    position: 'absolute',
    width: 27,
    height: 27,
    bottom: -13,
    borderRadius: 20,
    backgroundColor: colors.ink,
    borderWidth: 6,
    borderColor: '#737980',
  },
  wheelLeft: { left: '15%' },
  wheelRight: { right: '14%' },
  light: {
    position: 'absolute',
    right: 2,
    top: 7,
    width: 11,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFE7A3',
  },
  road: {
    position: 'absolute',
    bottom: '24%',
    width: '78%',
    height: 2,
    backgroundColor: '#C9CDD1',
  },
  categoryLabel: { position: 'absolute', left: 10, top: 9, color: '#747B80', fontSize: 7, fontWeight: '900', letterSpacing: 0.7 },
  boatCabin: { position: 'absolute', width: '34%', height: 0, top: '35%', left: '36%', borderLeftWidth: 22, borderRightWidth: 8, borderBottomWidth: 30, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
  boatHull: { position: 'absolute', width: '67%', height: 0, top: '53%', borderLeftWidth: 30, borderRightWidth: 18, borderTopWidth: 42, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
  water: { position: 'absolute', width: '78%', height: 2, bottom: '24%', backgroundColor: '#8AA8B6' },
  bikeBody: { position: 'absolute', width: '40%', height: 30, top: '43%', borderRadius: 20, transform: [{ rotate: '-5deg' }] },
  bikeWheel: { position: 'absolute', width: 38, height: 38, top: '53%', borderRadius: 22, borderWidth: 7, borderColor: '#2A2D30' },
  bikeWheelLeft: { left: '22%' }, bikeWheelRight: { right: '20%' }, bikeFork: { position: 'absolute', width: 4, height: 48, top: '35%', right: '31%', backgroundColor: '#596269', transform: [{ rotate: '-18deg' }] },
  caravan: { position: 'absolute', width: '66%', height: '38%', top: '36%', borderRadius: 8, borderTopRightRadius: 28 }, caravanWindow: { position: 'absolute', width: '34%', height: '39%', right: '13%', top: '15%', backgroundColor: '#A9BDC8' }, caravanWheel: { left: '29%', top: '65%' },
  offroadBody: { position: 'absolute', width: '55%', height: '25%', top: '47%', borderRadius: 8 }, offroadWheel: { position: 'absolute', width: 42, height: 42, top: '58%', borderRadius: 24, borderWidth: 8, borderColor: '#292D2F' }, offroadWheelLeft: { left: '22%' }, offroadWheelRight: { right: '20%' },
});
