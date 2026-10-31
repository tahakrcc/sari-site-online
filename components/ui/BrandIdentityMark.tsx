import { Image, type ImageSourcePropType, View } from 'react-native';
import Svg, { Circle, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg';

type MarkShape = 'ring' | 'diamond' | 'shield' | 'hex' | 'orbit' | 'wings';
type MarkDefinition = { code: string; background: string; accent: string; shape: MarkShape };

const brandImageMarks: Partial<Record<string, ImageSourcePropType>> = {
  Chevrol: require('../../assets/images/brand-market/chevrol.png'),
  Jaguor: require('../../assets/images/brand-market/jaguar.png'),
  Jaguar: require('../../assets/images/brand-market/jaguar.png'),
  Cupro: require('../../assets/images/brand-market/cupra.png'),
  Cupra: require('../../assets/images/brand-market/cupra.png'),
  'Alfa Romen': require('../../assets/images/brand-market/alfa-romeo.png'),
  'Alfa Romeo': require('../../assets/images/brand-market/alfa-romeo.png'),
  'Porşe': require('../../assets/images/brand-market/porse.png'),
  BVD: require('../../assets/images/brand-market/byd.png'),
  BYD: require('../../assets/images/brand-market/byd.png'),
  Benley: require('../../assets/images/brand-market/benley.png'),
  Cherio: require('../../assets/images/brand-market/chery.png'),
  Chery: require('../../assets/images/brand-market/chery.png'),
  Vespo: require('../../assets/images/brand-market/vespo.png'),
  Dukati: require('../../assets/images/brand-market/dukati.png'),
  Beneto: require('../../assets/images/brand-market/benetto.png'),
  Lagun: require('../../assets/images/brand-market/lagun.png'),
  'Klab Kar': require('../../assets/images/brand-market/klab-kar.png'),
  Aurin: require('../../assets/images/brand-market/aurin.png'),
  BMV: require('../../assets/images/brand-market/bmv.png'),
  Mersoo: require('../../assets/images/brand-market/mersoo.png'),
  Volksberg: require('../../assets/images/brand-market/volksberg.png'),
  Renoo: require('../../assets/images/brand-market/renoo.png'),
  Forde: require('../../assets/images/brand-market/forde.png'),
  Opal: require('../../assets/images/brand-market/opal.png'),
  Toyoda: require('../../assets/images/brand-market/toyoda.png'),
  Hyundo: require('../../assets/images/brand-market/hyundo.png'),
  Pejo: require('../../assets/images/brand-market/pejo.png'),
  Honva: require('../../assets/images/brand-market/honva.png'),
  Fiot: require('../../assets/images/brand-market/fiot.png'),
  Sitron: require('../../assets/images/brand-market/sitron.png'),
  Skodo: require('../../assets/images/brand-market/skodo.png'),
  Volvi: require('../../assets/images/brand-market/volvi.png'),
  Minor: require('../../assets/images/brand-market/minor.png'),
  Dacyo: require('../../assets/images/brand-market/dacyo.png'),
  Nisson: require('../../assets/images/brand-market/nisson.png'),
  Kya: require('../../assets/images/brand-market/kya.png'),
  Mitsuba: require('../../assets/images/brand-market/mitsuba.png'),
  Jipp: require('../../assets/images/brand-market/jipp.png'),
  Masero: require('../../assets/images/brand-market/masero.png'),
  'Land Rovor': require('../../assets/images/brand-market/land-rovor.png'),
  'Range Rovor': require('../../assets/images/brand-market/range-rovor.png'),
  Ferroni: require('../../assets/images/brand-market/ferroni.png'),
  Lamborni: require('../../assets/images/brand-market/lamborni.png'),
  Bugarti: require('../../assets/images/brand-market/bugarti.png'),
  Tovas: require('../../assets/images/brand-market/tovas.png'),
  Chevron: require('../../assets/images/brand-market/chevrol.png'),
  Dodgo: require('../../assets/images/brand-market/dodgo.png'),
  Harvin: require('../../assets/images/brand-market/harvin.png'),
  Tesva: require('../../assets/images/brand-market/tesva.png'),
  Tugg: require('../../assets/images/brand-market/tugg.png'),
  Yamaho: require('../../assets/images/brand-market/yamaho.png'),
  Kawasoo: require('../../assets/images/brand-market/kawasoo.png'),
  Suzuko: require('../../assets/images/brand-market/suzuko.png'),
  Benetto: require('../../assets/images/brand-market/benetto.png'),
  Azimo: require('../../assets/images/brand-market/azimo.png'),
  Zodyo: require('../../assets/images/brand-market/zodyo.png'),
  Polariz: require('../../assets/images/brand-market/polariz.png'),
  'Kan-Am': require('../../assets/images/brand-market/kan-am.png'),
  'SF Moto': require('../../assets/images/brand-market/sf-moto.png'),
  Adrio: require('../../assets/images/brand-market/adrio.png'),
  Haymer: require('../../assets/images/brand-market/haymer.png'),
  Knauz: require('../../assets/images/brand-market/knauz.png'),
};

// Her ana marka ayrı tanımlıdır. Borsa amblemi modelden modele değişmez ve
// sonraki tasarım turlarında her marka tek başına düzenlenebilir. Bunlar gerçek
// üretici logolarının kopyası değil, oyuna ait geometrik monogramlardır.
const brandMarks: Record<string, MarkDefinition> = {
  Aurin: { code: 'AU', background: '#17263D', accent: '#E6B94A', shape: 'ring' },
  BMV: { code: 'BV', background: '#152D43', accent: '#70C7F5', shape: 'diamond' },
  Mersoo: { code: 'MR', background: '#252B34', accent: '#DDE5EA', shape: 'orbit' },
  Volksberg: { code: 'VB', background: '#163451', accent: '#93CEF5', shape: 'hex' },
  Renoo: { code: 'RN', background: '#342D17', accent: '#F2D354', shape: 'diamond' },
  Forde: { code: 'FD', background: '#183550', accent: '#85BDF0', shape: 'wings' },
  Opal: { code: 'OP', background: '#2E3036', accent: '#E6C84F', shape: 'orbit' },
  Toyoda: { code: 'TY', background: '#3B2024', accent: '#F08288', shape: 'ring' },
  Hyundo: { code: 'HY', background: '#18304A', accent: '#7EB7E8', shape: 'shield' },
  Pejo: { code: 'PJ', background: '#243748', accent: '#B6D8EE', shape: 'shield' },
  Honva: { code: 'HV', background: '#3A2024', accent: '#F18B8F', shape: 'wings' },
  Fiot: { code: 'FT', background: '#44252B', accent: '#F0B6A5', shape: 'ring' },
  Tesva: { code: 'TV', background: '#392127', accent: '#F07482', shape: 'orbit' },
  Tugg: { code: 'TG', background: '#173A36', accent: '#72D7B9', shape: 'hex' },
  Yamaho: { code: 'YM', background: '#292449', accent: '#AFA2ED', shape: 'diamond' },
  Kawasoo: { code: 'KW', background: '#183A2B', accent: '#72D58A', shape: 'wings' },
  Suzuko: { code: 'SZ', background: '#183452', accent: '#F18B87', shape: 'diamond' },
  Benetto: { code: 'BN', background: '#273545', accent: '#A4C6E5', shape: 'shield' },
  Beneto: { code: 'BN', background: '#273545', accent: '#A4C6E5', shape: 'shield' },
  Azimo: { code: 'AZ', background: '#3A3020', accent: '#E9BE62', shape: 'hex' },
  Zodyo: { code: 'ZD', background: '#263B32', accent: '#A9D5B5', shape: 'orbit' },
  Polariz: { code: 'PL', background: '#1D3440', accent: '#6FD4E2', shape: 'ring' },
  'Kan-Am': { code: 'KA', background: '#3F2A1C', accent: '#EBA557', shape: 'hex' },
  'SF Moto': { code: 'SF', background: '#202E3B', accent: '#8FD0E7', shape: 'shield' },
  Adrio: { code: 'AD', background: '#1A3041', accent: '#F0B847', shape: 'orbit' },
  Haymer: { code: 'HM', background: '#3B2E1D', accent: '#E7C26A', shape: 'hex' },
  Knauz: { code: 'KZ', background: '#292C34', accent: '#D5B67B', shape: 'wings' },
  Sitron: { code: 'ST', background: '#39252B', accent: '#E9879B', shape: 'diamond' },
  Skodo: { code: 'SK', background: '#19392E', accent: '#72C69C', shape: 'ring' },
  Volvi: { code: 'VV', background: '#18354A', accent: '#91C8E5', shape: 'orbit' },
  Minor: { code: 'MN', background: '#243340', accent: '#E0A85D', shape: 'ring' },
  Dacyo: { code: 'DC', background: '#213B3A', accent: '#75D0C7', shape: 'shield' },
  Nisson: { code: 'NS', background: '#30343A', accent: '#DAE0E3', shape: 'hex' },
  Kya: { code: 'KY', background: '#3A2228', accent: '#ED8690', shape: 'orbit' },
  Mitsuba: { code: 'MT', background: '#3D2729', accent: '#F09888', shape: 'diamond' },
  Jipp: { code: 'JP', background: '#2C3823', accent: '#B8CB70', shape: 'shield' },
  Masero: { code: 'MS', background: '#20324A', accent: '#83B5E8', shape: 'wings' },
  'Land Rovor': { code: 'LR', background: '#183B2B', accent: '#87D99C', shape: 'ring' },
  'Range Rovor': { code: 'RR', background: '#253A2D', accent: '#C0D6A0', shape: 'orbit' },
  Ferroni: { code: 'FR', background: '#432126', accent: '#F08978', shape: 'shield' },
  Lamborni: { code: 'LB', background: '#342D1D', accent: '#ECC85A', shape: 'diamond' },
  Bugarti: { code: 'BG', background: '#243448', accent: '#8EB7EA', shape: 'ring' },
  Tovas: { code: 'TS', background: '#3B2A22', accent: '#E7A873', shape: 'hex' },
  Chevron: { code: 'CV', background: '#1D3750', accent: '#80C7EA', shape: 'wings' },
  Chevrol: { code: 'CV', background: '#1D3750', accent: '#80C7EA', shape: 'wings' },
  Dodgo: { code: 'DG', background: '#3A2920', accent: '#E5A76D', shape: 'shield' },
  Harvin: { code: 'HR', background: '#252D3A', accent: '#C2B1E9', shape: 'orbit' },
};

function hashName(name: string) {
  let hash = 2166136261;
  for (const char of name.normalize('NFKD').toLocaleUpperCase('tr-TR')) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

function fallbackMark(brand: string): MarkDefinition {
  const seed = hashName(brand);
  return {
    code: brand.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toLocaleUpperCase('tr-TR') || 'SA',
    background: ['#142D38', '#243142', '#302B39'][seed % 3],
    accent: ['#4ED4C8', '#F0B84D', '#9AB5F7'][seed % 3],
    shape: (['ring', 'diamond', 'shield', 'hex', 'orbit', 'wings'] as const)[(seed >>> 3) % 6],
  };
}

export function BrandIdentityMark({ brand, model, size = 42 }: { brand: string; model?: string; size?: number }) {
  const imageMark = brandImageMarks[brand];
  if (imageMark) return <View
    accessible
    accessibilityRole="image"
    accessibilityLabel={`${brand}${model ? ` ${model}` : ''} oyun içi amblemi`}
    style={{ width: size, height: size }}
  >
    <Image source={imageMark} resizeMode="contain" style={{ width: size, height: size }} />
  </View>;
  const mark = brandMarks[brand] ?? fallbackMark(brand);
  const { background, accent } = mark;
  const stroke = { stroke: accent, strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return <Svg width={size} height={size} viewBox="0 0 48 48" accessibilityLabel={`${brand}${model ? ` ${model}` : ''} oyun içi amblemi`}>
    <Rect x="1" y="1" width="46" height="46" rx="12" fill={background} />
    <Rect x="3" y="3" width="42" height="42" rx="10" fill="none" stroke={accent} strokeOpacity="0.36" />
    {mark.shape === 'ring' && <Circle cx="24" cy="24" r="13" fill="none" {...stroke} />}
    {mark.shape === 'diamond' && <Polygon points="24,8 39,24 24,40 9,24" fill="none" {...stroke} />}
    {mark.shape === 'shield' && <Path d="M11 12 H37 V24 C37 32 31 38 24 41 C17 38 11 32 11 24 Z" fill="none" {...stroke} />}
    {mark.shape === 'hex' && <Polygon points="15,9 33,9 41,24 33,39 15,39 7,24" fill="none" {...stroke} />}
    {mark.shape === 'orbit' && <><Path d="M8 24 C13 13 35 13 40 24 C35 35 13 35 8 24 Z" fill="none" {...stroke} /><Circle cx="24" cy="24" r="2" fill={accent} /></>}
    {mark.shape === 'wings' && <><Path d="M5 19 H17 L24 13 L31 19 H43" fill="none" {...stroke} /><Path d="M7 29 H17 L24 35 L31 29 H41" fill="none" {...stroke} /></>}
    <SvgText x="24" y="28" fill={accent} fontSize="10.5" fontWeight="900" textAnchor="middle" letterSpacing="0.7">{mark.code}</SvgText>
  </Svg>;
}
