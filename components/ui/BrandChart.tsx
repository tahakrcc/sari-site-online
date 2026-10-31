import { useAppFontScale } from '@/hooks/useAppFontScale';
import Svg, { Circle, Defs, LinearGradient, Line, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';

type Props = { values: number[]; rising: boolean; height?: number; volumes?: number[]; previousClose?: number; selectedIndex?: number };

export function BrandChart({ values, rising, height = 108, volumes, previousClose, selectedIndex }: Props) {
  const fontScale = useAppFontScale();
  const detailed = height >= 120;
  const data = values.filter(Number.isFinite).slice(-49);
  const observed = data.length ? data : [previousClose ?? 1_000];
  const bottom = detailed ? 88 : 101;
  const top = detailed ? 12 : 14;
  const maxValue = Math.max(...observed, previousClose ?? -Infinity);
  const minValue = Math.min(...observed, previousClose ?? Infinity);
  const padding = Math.max(0.5, (maxValue - minValue) * 0.16);
  const low = minValue - padding;
  const high = maxValue + padding;
  const x = (index: number) => observed.length === 1 ? 160 : 9 + index / (observed.length - 1) * 285;
  const y = (value: number) => bottom - (value - low) / (high - low) * (bottom - top);
  const line = observed.map((value, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)} ${y(value).toFixed(1)}`).join(' ');
  const fill = `${line} L${x(observed.length - 1).toFixed(1)} ${bottom} L${x(0).toFixed(1)} ${bottom} Z`;
  const color = rising ? '#28C894' : '#F06A76';
  const selected = selectedIndex !== undefined && selectedIndex >= 0 && selectedIndex < observed.length ? selectedIndex : null;
  const maxVolume = Math.max(...(volumes ?? [0]), 1);
  const label = (n: number) => n.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
  return <Svg width="100%" height={height} viewBox="0 0 320 120" accessibilityLabel={`${observed.length} kayıtlı oyun içi fiyat noktalı ${rising ? 'yükselen' : 'düşen'} grafik`}>
    <Defs><LinearGradient id="marketFill" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={color} stopOpacity="0.26" /><Stop offset="1" stopColor={color} stopOpacity="0.01" /></LinearGradient></Defs>
    {[top, (top + bottom) / 2, bottom].map((level, index) => <Line key={index} x1="8" y1={level} x2="312" y2={level} stroke="#7A9AAB" strokeOpacity="0.24" strokeDasharray="3 5" />)}
    {previousClose !== undefined && detailed && <Line x1="8" x2="294" y1={y(previousClose)} y2={y(previousClose)} stroke="#F4C765" strokeOpacity="0.68" strokeWidth="1" strokeDasharray="4 4" />}
    {observed.length > 1 && <Path d={fill} fill="url(#marketFill)" />}
    {observed.length > 1 && <Path d={line} fill="none" stroke={color} strokeWidth={detailed ? 2.5 : 3} strokeLinecap="round" strokeLinejoin="round" />}
    <Circle cx={x(observed.length - 1)} cy={y(observed[observed.length - 1])} r={detailed ? 4 : 3.5} fill={color} stroke="#0D1A25" strokeWidth="1.5" />
    {selected !== null && detailed && <>
      <Line x1={x(selected)} x2={x(selected)} y1={top} y2={bottom} stroke="#FFFFFF" strokeOpacity="0.75" strokeWidth="1" strokeDasharray="3 3" />
      <Circle cx={x(selected)} cy={y(observed[selected])} r={7} fill="#0D1A25" stroke="#FFFFFF" strokeWidth="2" />
      <Circle cx={x(selected)} cy={y(observed[selected])} r={3.5} fill={color} />
    </>}
    {detailed && volumes?.slice(-49).map((volume, index) => <Rect key={index} x={x(index) - 2} y={116 - Math.max(1, volume / maxVolume * 20)} width="4" height={Math.max(1, volume / maxVolume * 20)} fill="#7096A5" opacity="0.52" />)}
    {detailed && <><SvgText x="312" y={top + 2} textAnchor="end" fill="#9AB1BE" fontSize={8 * fontScale}>{label(high)}</SvgText><SvgText x="312" y={bottom - 3} textAnchor="end" fill="#9AB1BE" fontSize={8 * fontScale}>{label(low)}</SvgText></>}
  </Svg>;
}
