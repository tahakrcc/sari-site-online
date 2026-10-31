import { useId } from 'react';
import { Image, Platform, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';

import { AvatarArt } from '@/components/ui/AvatarArt';
import { avatarImage } from '@/data/avatarImages';
import type { AvatarStyle, ProfileFrame } from '@/types/player';

// Metalik çerçeve tanımları. stops: 5 duraklı cilalı metal degradesi
// (koyu→parlak→orta→parlak→koyu = ışığın metale vurması). rim: dış/iç koyu kenar.
// glow: dış hâle. sparkle: üst seviyelerde köşe pırıltıları.
type FrameSpec = { stops: [string, string, string, string, string]; rim: string; glow: string; sparkle: boolean };
const FRAMES: Record<Exclude<ProfileFrame, 'standard'>, FrameSpec> = {
  silver: { stops: ['#6E828E', '#D4E0E7', '#96A9B3', '#C4D2DA', '#5C6F7A'], rim: '#41525C', glow: 'rgba(120,140,155,0.35)', sparkle: false },
  gold: { stops: ['#8A5E08', '#FBDE84', '#D79A12', '#F2C64A', '#6B4600'], rim: '#4A3200', glow: 'rgba(214,155,18,0.4)', sparkle: false },
  platinum: { stops: ['#2A6E88', '#CDEBF6', '#7CC6E2', '#AFE0F1', '#24607A'], rim: '#173F4F', glow: 'rgba(80,199,232,0.4)', sparkle: true },
  'gallery-signature': { stops: ['#070A0D', '#FFD21C', '#151A1F', '#F4C20D', '#030405'], rim: '#11171B', glow: 'rgba(255,210,28,0.34)', sparkle: false },
  legend: { stops: ['#4A1A86', '#E9C878', '#B457F5', '#E77FCF', '#3A1268'], rim: '#25104A', glow: 'rgba(170,90,240,0.5)', sparkle: true },
  master: { stops: ['#073B4C', '#5EE6D0', '#118A8C', '#B8FFF1', '#052B36'], rim: '#031F28', glow: 'rgba(45,210,190,0.55)', sparkle: true },
  elite: { stops: ['#17191D', '#F3F6F8', '#951D2A', '#FF4054', '#24272D'], rim: '#111318', glow: 'rgba(231,39,64,0.68)', sparkle: true },
  'album-collector': { stops: ['#543C30', '#D9B99A', '#A97550', '#C49872', '#50382D'], rim: '#493226', glow: 'rgba(165,113,76,0.22)', sparkle: false },
  'album-collector-v2': { stops: ['#112744', '#F4FAFF', '#5887BE', '#D8ECFF', '#122845'], rim: '#153451', glow: 'rgba(75,144,230,0.5)', sparkle: true },
  'album-collector-v3': { stops: ['#251908', '#FFF4C6', '#D5A42C', '#FAE389', '#251908'], rim: '#30210A', glow: 'rgba(238,187,66,0.55)', sparkle: true },
  'bp-season-one': { stops: ['#10382F', '#EBD49A', '#2F8B73', '#D1B26D', '#0D2A24'], rim: '#0F3C31', glow: 'rgba(204,174,99,0.55)', sparkle: true },
  admin: { stops: ['#160E02', '#FFF0A3', '#C88608', '#FFD75A', '#0B0802'], rim: '#221500', glow: 'rgba(255,196,45,0.7)', sparkle: true },
};

export function PlayerAvatar({ style: avatarStyle, frame = 'standard', size = 64 }: { style?: AvatarStyle | string; frame?: ProfileFrame | string; size?: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const specialVehicle = avatarStyle?.startsWith('vehicle:') ? specialVehiclePalette(avatarStyle) : null;
  const portrait = avatarImage(avatarStyle);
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
        ) : portrait ? (
          <Image source={portrait} resizeMode="cover" style={styles.portrait} />
        ) : (
          <AvatarArt style={avatarStyle} />
        )}
      </View>

      {spec ? frame === 'admin'
        ? <AdminFrameSvg uid={uid} size={size} radius={outerRadius} stroke={stroke} />
        : <FrameSvg uid={uid} frame={frame as Exclude<ProfileFrame, 'standard' | 'admin'>} spec={spec} size={size} radius={outerRadius} stroke={stroke} />
      : null}
    </View>
  );
}

// Yöneticiye özel siyah-altın çerçeve. Alt plaka avatar görseline değil
// çerçeveye aittir; bu sayede yönetici avatarı değişse bile TK imzası korunur.
function AdminFrameSvg({ uid, size, radius, stroke }: { uid: string; size: number; radius: number; stroke: number }) {
  const outer = Math.max(1, stroke * 0.38);
  const inner = Math.max(0.8, stroke * 0.14);
  const plaqueX = size * 0.29;
  const plaqueY = size * 0.775;
  const plaqueW = size * 0.42;
  const plaqueH = size * 0.19;
  const corner = size * 0.18;
  const edge = stroke * 0.48;

  return (
    <Svg width={size} height={size} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id={`adminMetal${uid}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#4A2A00" />
          <Stop offset="0.18" stopColor="#FFF3A6" />
          <Stop offset="0.42" stopColor="#C88708" />
          <Stop offset="0.68" stopColor="#FFE47A" />
          <Stop offset="1" stopColor="#5B3400" />
        </LinearGradient>
        <LinearGradient id={`adminDark${uid}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#252018" />
          <Stop offset="0.52" stopColor="#080705" />
          <Stop offset="1" stopColor="#201406" />
        </LinearGradient>
        <RadialGradient id={`adminSpark${uid}`} cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity="1" />
          <Stop offset="0.32" stopColor="#FFF2A0" stopOpacity="0.9" />
          <Stop offset="1" stopColor="#FFCC32" stopOpacity="0" />
        </RadialGradient>
      </Defs>

      {/* Ana metal gövde ve iç parlak çizgi */}
      <Rect x={outer / 2} y={outer / 2} width={size - outer} height={size - outer} rx={radius} fill="none" stroke="#130D04" strokeWidth={outer} />
      <Rect x={stroke / 2} y={stroke / 2} width={size - stroke} height={size - stroke} rx={Math.max(2, radius - stroke * 0.1)} fill="none" stroke={`url(#adminMetal${uid})`} strokeWidth={stroke} />
      <Rect x={stroke + inner / 2} y={stroke + inner / 2} width={size - stroke * 2 - inner} height={size - stroke * 2 - inner} rx={Math.max(1, radius - stroke)} fill="none" stroke="#FFF0A0" strokeOpacity="0.7" strokeWidth={inner} />

      {/* Dört köşedeki yönetici işlemeleri */}
      <Path d={`M ${edge} ${corner} L ${edge} ${edge} L ${corner} ${edge}`} fill="none" stroke="#FFF0A0" strokeWidth={inner} strokeLinecap="round" />
      <Path d={`M ${size - corner} ${edge} L ${size - edge} ${edge} L ${size - edge} ${corner}`} fill="none" stroke="#FFF0A0" strokeWidth={inner} strokeLinecap="round" />
      <Path d={`M ${edge} ${size - corner} L ${edge} ${size - edge} L ${corner} ${size - edge}`} fill="none" stroke="#C88708" strokeWidth={inner} strokeLinecap="round" />
      <Path d={`M ${size - corner} ${size - edge} L ${size - edge} ${size - edge} L ${size - edge} ${size - corner}`} fill="none" stroke="#C88708" strokeWidth={inner} strokeLinecap="round" />

      {/* Üst merkezde sade yönetici mührü */}
      <Path
        d={`M ${size * 0.5} ${size * 0.012} L ${size * 0.565} ${size * 0.075} L ${size * 0.5} ${size * 0.14} L ${size * 0.435} ${size * 0.075} Z`}
        fill={`url(#adminMetal${uid})`}
        stroke="#332000"
        strokeWidth={Math.max(0.7, size * 0.012)}
      />
      <Circle cx={size * 0.5} cy={size * 0.075} r={Math.max(1, size * 0.018)} fill="#101010" stroke="#FFF0A0" strokeWidth={Math.max(0.5, size * 0.007)} />

      {/* Çerçeveye sabitlenen TK isim plakası */}
      <Rect x={plaqueX - size * 0.012} y={plaqueY + size * 0.014} width={plaqueW + size * 0.024} height={plaqueH} rx={size * 0.045} fill="#050403" opacity="0.72" />
      <Rect x={plaqueX} y={plaqueY} width={plaqueW} height={plaqueH} rx={size * 0.04} fill={`url(#adminDark${uid})`} stroke={`url(#adminMetal${uid})`} strokeWidth={Math.max(1, size * 0.022)} />
      <Rect x={plaqueX + size * 0.025} y={plaqueY + size * 0.025} width={plaqueW - size * 0.05} height={plaqueH - size * 0.05} rx={size * 0.022} fill="none" stroke="#FFF0A0" strokeOpacity="0.42" strokeWidth={Math.max(0.5, size * 0.007)} />
      <Circle cx={plaqueX + size * 0.035} cy={plaqueY + plaqueH / 2} r={Math.max(0.8, size * 0.012)} fill="#FFD75A" />
      <Circle cx={plaqueX + plaqueW - size * 0.035} cy={plaqueY + plaqueH / 2} r={Math.max(0.8, size * 0.012)} fill="#FFD75A" />
      <SvgText
        x={size / 2}
        y={plaqueY + plaqueH * 0.7}
        fill="#FFE681"
        fontSize={size * 0.105}
        fontWeight="900"
        letterSpacing={size * 0.018}
        textAnchor="middle"
      >TK</SvgText>

      {/* Metalin ışık yakaladığı küçük noktalar */}
      <Circle cx={edge} cy={edge} r={Math.max(1.5, stroke * 0.48)} fill={`url(#adminSpark${uid})`} />
      <Circle cx={size - edge} cy={edge} r={Math.max(1.5, stroke * 0.48)} fill={`url(#adminSpark${uid})`} />
    </Svg>
  );
}

// Metalik çerçeveyi SVG ile çizer. Eş merkezli şeritlerle kabartma (bevel):
// dış koyu kenar → cilalı metal bandı → beyaz iç highlight → iç koyu kenar.
// Üstte hafif gloss yansıması, üst seviyelerde köşe pırıltıları.
function FrameSvg({ uid, frame, spec, size, radius, stroke }: { uid: string; frame: Exclude<ProfileFrame, 'standard' | 'admin'>; spec: FrameSpec; size: number; radius: number; stroke: number }) {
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
      <FrameOrnaments frame={frame} size={size} stroke={stroke} />
    </Svg>
  );
}

function FrameOrnaments({ frame, size, stroke }: { frame: Exclude<ProfileFrame, 'standard' | 'admin'>; size: number; stroke: number }) {
  const e = stroke * 0.52;
  const c = size * 0.17;
  const thin = Math.max(0.65, size * 0.009);
  const diamond = (cx: number, cy: number, r: number, fill: string, outline: string) => (
    <Path d={`M ${cx} ${cy - r} L ${cx + r} ${cy} L ${cx} ${cy + r} L ${cx - r} ${cy} Z`} fill={fill} stroke={outline} strokeWidth={thin} />
  );

  if (frame === 'album-collector-v2' || frame === 'album-collector-v3') {
    const isThird = frame === 'album-collector-v3';
    const bright = isThird ? '#FFF4C6' : '#F1F8FF';
    const accent = isThird ? '#D5A42C' : '#5EA8E9';
    const dark = isThird ? '#30210A' : '#193E67';
    return <>
      {diamond(e, e, size * 0.034, bright, dark)}
      {diamond(size - e, e, size * 0.034, bright, dark)}
      {diamond(e, size - e, size * 0.034, accent, dark)}
      {diamond(size - e, size - e, size * 0.034, accent, dark)}
      <Path d={`M ${size * 0.37} ${e} Q ${size * 0.44} ${e - size * 0.025} ${size * 0.5} ${e + size * 0.015} Q ${size * 0.56} ${e - size * 0.025} ${size * 0.63} ${e} M ${size * 0.5} ${e + size * 0.015} V ${e + size * 0.064}`} fill="none" stroke={bright} strokeWidth={thin * 1.3} strokeLinecap="round" />
      {isThird ? diamond(size / 2, size - e, size * 0.035, '#FFF0B1', dark) : <Circle cx={size / 2} cy={size - e} r={Math.max(1, size * 0.02)} fill={accent} stroke={bright} strokeWidth={thin} />}
    </>;
  }

  if (frame === 'silver') {
    return <>
      {[e, size - e].flatMap((x) => [e, size - e].map((y) => <Circle key={`${x}-${y}`} cx={x} cy={y} r={Math.max(1, size * 0.021)} fill="#DCE5EA" stroke="#53636C" strokeWidth={thin} />))}
      <Path d={`M ${c} ${e} H ${size - c} M ${c} ${size - e} H ${size - c}`} stroke="#F8FCFE" strokeOpacity="0.72" strokeWidth={thin} strokeLinecap="round" />
    </>;
  }

  if (frame === 'gold') {
    const leaf = (x: number, y: number, flip: number) => `M ${x} ${y} Q ${x + flip * size * 0.035} ${y - size * 0.055}, ${x + flip * size * 0.07} ${y - size * 0.015} Q ${x + flip * size * 0.035} ${y + size * 0.015}, ${x} ${y} Z`;
    return <>
      <Path d={leaf(size * 0.43, e, -1)} fill="#FFF1A1" stroke="#8D5E00" strokeWidth={thin} />
      <Path d={leaf(size * 0.57, e, 1)} fill="#FFF1A1" stroke="#8D5E00" strokeWidth={thin} />
      {diamond(size / 2, e, size * 0.032, '#FFE36E', '#7A4E00')}
      <Path d={`M ${e} ${c} L ${e} ${e} L ${c} ${e} M ${size - c} ${size - e} L ${size - e} ${size - e} L ${size - e} ${size - c}`} fill="none" stroke="#FFF5BD" strokeWidth={thin * 1.3} />
    </>;
  }

  if (frame === 'platinum') {
    return <>
      {diamond(e, e, size * 0.038, '#E8FBFF', '#347E98')}
      {diamond(size - e, e, size * 0.038, '#E8FBFF', '#347E98')}
      {diamond(e, size - e, size * 0.038, '#8FD8EF', '#255B70')}
      {diamond(size - e, size - e, size * 0.038, '#8FD8EF', '#255B70')}
      <Path d={`M ${c} ${e} L ${size * 0.36} ${e} L ${size * 0.42} ${stroke * 1.25} M ${size - c} ${e} L ${size * 0.64} ${e} L ${size * 0.58} ${stroke * 1.25}`} fill="none" stroke="#F4FEFF" strokeWidth={thin} />
    </>;
  }

  if (frame === 'gallery-signature') {
    const roofY = e + size * 0.01;
    return <>
      <Path
        d={`M ${size * 0.27} ${roofY + size * 0.055} L ${size * 0.5} ${roofY - size * 0.018} L ${size * 0.73} ${roofY + size * 0.055}`}
        fill="none"
        stroke="#FFF0A0"
        strokeWidth={thin * 1.45}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <Path d={`M ${size * 0.34} ${roofY + size * 0.052} V ${roofY + size * 0.092} M ${size * 0.66} ${roofY + size * 0.052} V ${roofY + size * 0.092}`} stroke="#FFD21C" strokeWidth={thin * 1.2} />
      <Path d={`M ${c} ${size - e} H ${size - c}`} stroke="#FFD21C" strokeWidth={thin * 1.45} strokeLinecap="round" />
      {diamond(e, e, size * 0.026, '#FFD21C', '#4A3900')}
      {diamond(size - e, e, size * 0.026, '#FFD21C', '#4A3900')}
    </>;
  }

  if (frame === 'legend') {
    return <>
      {diamond(e, e, size * 0.05, '#F3B9FF', '#5A217F')}
      {diamond(size - e, e, size * 0.05, '#FFD976', '#663586')}
      {diamond(e, size - e, size * 0.05, '#FFD976', '#663586')}
      {diamond(size - e, size - e, size * 0.05, '#F3B9FF', '#5A217F')}
      <Path d={`M ${size * 0.39} ${e} L ${size * 0.44} ${stroke * 1.35} L ${size * 0.5} ${e} L ${size * 0.56} ${stroke * 1.35} L ${size * 0.61} ${e}`} fill="none" stroke="#FFE98B" strokeWidth={thin * 1.2} strokeLinejoin="round" />
    </>;
  }

  if (frame === 'master') {
    const node = (cx: number, cy: number) => <Path d={`M ${cx} ${cy - size * 0.035} L ${cx + size * 0.031} ${cy - size * 0.017} L ${cx + size * 0.031} ${cy + size * 0.017} L ${cx} ${cy + size * 0.035} L ${cx - size * 0.031} ${cy + size * 0.017} L ${cx - size * 0.031} ${cy - size * 0.017} Z`} fill="#83F6E3" stroke="#073E45" strokeWidth={thin} />;
    return <>
      {node(e, e)}{node(size - e, e)}{node(e, size - e)}{node(size - e, size - e)}
      <Path d={`M ${c} ${e} H ${size * 0.37} L ${size * 0.42} ${stroke * 1.3} H ${size * 0.58} L ${size * 0.63} ${e} H ${size - c}`} fill="none" stroke="#C4FFF5" strokeWidth={thin * 1.15} strokeLinecap="round" />
      <Circle cx={size / 2} cy={e} r={Math.max(1, size * 0.018)} fill="#052E37" stroke="#B8FFF1" strokeWidth={thin} />
    </>;
  }

  const plaqueX = size * 0.27;
  const plaqueY = size * 0.79;
  const plaqueW = size * 0.46;
  const plaqueH = size * 0.16;
  return <>
    <Path d={`M ${e} ${c} L ${e} ${e} L ${c} ${e} L ${c - size * 0.045} ${stroke * 1.35} L ${stroke * 1.35} ${c - size * 0.045} Z`} fill="#B51F31" stroke="#F5F7FA" strokeWidth={thin} />
    <Path d={`M ${size - c} ${e} L ${size - e} ${e} L ${size - e} ${c} L ${size - stroke * 1.35} ${c - size * 0.045} L ${size - c + size * 0.045} ${stroke * 1.35} Z`} fill="#B51F31" stroke="#F5F7FA" strokeWidth={thin} />
    <Path d={`M ${e} ${size - c} L ${e} ${size - e} L ${c} ${size - e} L ${c - size * 0.045} ${size - stroke * 1.35} L ${stroke * 1.35} ${size - c + size * 0.045} Z`} fill="#5F101B" stroke="#C8CDD2" strokeWidth={thin} />
    <Path d={`M ${size - c} ${size - e} L ${size - e} ${size - e} L ${size - e} ${size - c} L ${size - stroke * 1.35} ${size - c + size * 0.045} L ${size - c + size * 0.045} ${size - stroke * 1.35} Z`} fill="#5F101B" stroke="#C8CDD2" strokeWidth={thin} />
    <Rect x={plaqueX} y={plaqueY} width={plaqueW} height={plaqueH} rx={size * 0.025} fill="#15171B" stroke="#F0F3F5" strokeWidth={Math.max(0.8, size * 0.013)} />
    <Path d={`M ${plaqueX + size * 0.025} ${plaqueY} H ${plaqueX + plaqueW - size * 0.025}`} stroke="#FF4054" strokeWidth={Math.max(1, size * 0.018)} />
    <SvgText x={size / 2} y={plaqueY + plaqueH * 0.72} fill="#FF5366" fontSize={size * 0.072} fontWeight="900" letterSpacing={size * 0.008} textAnchor="middle">ELİT</SvgText>
  </>;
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
  portrait: { width: '100%', height: '100%' },
  specialGlow: { position: 'absolute', width: '115%', height: '22%', top: '12%', opacity: 0.22, transform: [{ rotate: '-15deg' }] },
  carBody: { position: 'absolute' },
  carCabin: { position: 'absolute', width: '46%', height: '65%', left: '24%', top: '-45%', borderTopLeftRadius: 8, borderTopRightRadius: 8, opacity: 0.9 },
  wheel: { position: 'absolute', borderRadius: 99, borderWidth: 3, borderColor: '#AEB7BD', backgroundColor: '#171717' },
  leftWheel: { left: '8%' },
  rightWheel: { right: '8%' },
  specialStar: { position: 'absolute', right: '10%', top: '12%', width: 7, height: 7, transform: [{ rotate: '45deg' }] },
});
