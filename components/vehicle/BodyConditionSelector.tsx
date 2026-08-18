import { Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { colors, spacing } from '@/constants/theme';
import { BODY_PART_IDS, BodyConditionMap, BodyPartId, BodyPartStatus } from '@/types/market';

const statusOrder: BodyPartStatus[] = ['original', 'local_paint', 'painted', 'replaced'];

export const bodyStatusMeta: Record<BodyPartStatus, { label: string; short: string; color: string }> = {
  original: { label: 'Orijinal', short: 'O', color: '#AEB4B9' },
  local_paint: { label: 'Lokal Boyalı', short: 'LB', color: '#F39A45' },
  painted: { label: 'Boyalı', short: 'B', color: '#4385C4' },
  replaced: { label: 'Değişen', short: 'D', color: '#E95A43' },
};

const partLabels: Record<BodyPartId, string> = {
  front_bumper: 'Ön tampon', hood: 'Kaput', roof: 'Tavan', trunk: 'Bagaj', rear_bumper: 'Arka tampon',
  left_front_fender: 'Sol ön çamurluk', right_front_fender: 'Sağ ön çamurluk',
  left_front_door: 'Sol ön kapı', right_front_door: 'Sağ ön kapı',
  left_rear_door: 'Sol arka kapı', right_rear_door: 'Sağ arka kapı',
};

const touchZones: Record<BodyPartId, { left: `${number}%`; top: `${number}%`; width: `${number}%`; height: `${number}%` }> = {
  front_bumper: { left: '36%', top: '2%', width: '28%', height: '7%' },
  hood: { left: '35%', top: '9%', width: '30%', height: '18%' },
  roof: { left: '37%', top: '27%', width: '26%', height: '34%' },
  trunk: { left: '35%', top: '61%', width: '30%', height: '24%' },
  rear_bumper: { left: '36%', top: '84%', width: '28%', height: '7%' },
  left_front_fender: { left: '22%', top: '10%', width: '15%', height: '17%' },
  right_front_fender: { left: '63%', top: '10%', width: '15%', height: '17%' },
  left_front_door: { left: '23%', top: '25%', width: '15%', height: '19%' },
  right_front_door: { left: '62%', top: '25%', width: '15%', height: '19%' },
  left_rear_door: { left: '23%', top: '42%', width: '15%', height: '23%' },
  right_rear_door: { left: '62%', top: '42%', width: '15%', height: '23%' },
};

type Props = {
  value: BodyConditionMap;
  onChange?: (value: BodyConditionMap) => void;
  readonly?: boolean;
};

export function BodyConditionSelector({ value, onChange, readonly = false }: Props) {
  const changePart = (partId: BodyPartId) => {
    if (readonly || !onChange) return;
    const currentIndex = statusOrder.indexOf(value[partId]);
    onChange({ ...value, [partId]: statusOrder[(currentIndex + 1) % statusOrder.length] });
  };

  const fill = (partId: BodyPartId) => bodyStatusMeta[value[partId]].color;
  const partProps = (partId: BodyPartId) => ({ fill: fill(partId), stroke: '#FFFFFF', strokeWidth: 3 });

  return (
    <View style={styles.container}>
      <View style={styles.legend}>
        {statusOrder.map((status) => <View key={status} style={styles.legendItem}><View style={[styles.legendColor, { backgroundColor: bodyStatusMeta[status].color }]} /><Text style={styles.legendText}>{bodyStatusMeta[status].label}</Text></View>)}
      </View>
      {!readonly && <Text style={styles.hint}>Durumunu değiştirmek için parçaya dokun.</Text>}
      <View style={styles.diagram}>
        <View style={styles.canvas}>
          <Svg width="100%" height="100%" viewBox="0 0 300 430">
            <G>
            <Circle cx="54" cy="115" r="24" fill="#D9DDE0" stroke="#C8CDD1" strokeWidth="2" />
            <Circle cx="246" cy="115" r="24" fill="#D9DDE0" stroke="#C8CDD1" strokeWidth="2" />
            <Circle cx="54" cy="315" r="24" fill="#D9DDE0" stroke="#C8CDD1" strokeWidth="2" />
            <Circle cx="246" cy="315" r="24" fill="#D9DDE0" stroke="#C8CDD1" strokeWidth="2" />

            <Rect x="108" y="12" width="84" height="24" rx="7" {...partProps('front_bumper')} />
            <Path d="M104 43 Q150 31 196 43 L188 112 Q150 95 112 112 Z" {...partProps('hood')} />
            <Path d="M112 117 Q150 98 188 117 L184 260 Q150 277 116 260 Z" {...partProps('roof')} />
            <Path d="M116 266 Q150 282 184 266 L193 354 Q150 370 107 354 Z" {...partProps('trunk')} />
            <Rect x="108" y="365" width="84" height="24" rx="7" {...partProps('rear_bumper')} />

            <Path d="M68 55 Q91 42 105 47 L112 113 L78 101 Q68 88 68 55 Z" {...partProps('left_front_fender')} />
            <Path d="M232 55 Q209 42 195 47 L188 113 L222 101 Q232 88 232 55 Z" {...partProps('right_front_fender')} />
            <Path d="M74 109 L111 119 L114 186 L72 175 Z" {...partProps('left_front_door')} />
            <Path d="M226 109 L189 119 L186 186 L228 175 Z" {...partProps('right_front_door')} />
            <Path d="M72 181 L114 192 L115 257 L74 274 Z" {...partProps('left_rear_door')} />
            <Path d="M228 181 L186 192 L185 257 L226 274 Z" {...partProps('right_rear_door')} />

              <Path d="M125 123 Q150 111 175 123 L173 176 L127 176 Z" fill="#E8ECEF" stroke="#FFFFFF" strokeWidth="2" />
              <Rect x="128" y="184" width="44" height="66" rx="4" fill="#E3E7EA" stroke="#FFFFFF" strokeWidth="2" />
              <Rect x="82" y="286" width="25" height="52" rx="4" fill="#CED3D7" />
              <Rect x="193" y="286" width="25" height="52" rx="4" fill="#CED3D7" />
            </G>
          </Svg>
          {!readonly && onChange && BODY_PART_IDS.map((partId) => (
            <Pressable
              key={partId}
              accessibilityRole="button"
              accessibilityLabel={`${partLabels[partId]}: ${bodyStatusMeta[value[partId]].label}`}
              onPress={() => changePart(partId)}
              style={[styles.touchZone, touchZones[partId]]}
            />
          ))}
        </View>
      </View>
      <View style={styles.summary}>
        {statusOrder.filter((status) => status !== 'original').map((status) => {
          const count = Object.values(value).filter((item) => item === status).length;
          return <Text key={status} style={styles.summaryText}>{bodyStatusMeta[status].label}: <Text style={styles.summaryValue}>{count}</Text></Text>;
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { borderWidth: 1, borderColor: colors.border, backgroundColor: '#FFFCF1' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, padding: spacing.md, borderBottomWidth: 1, borderBottomColor: '#E8DFC0' },
  legendItem: { flexDirection: 'row', alignItems: 'center' },
  legendColor: { width: 12, height: 12, marginRight: 5 },
  legendText: { color: colors.muted, fontSize: 9, fontWeight: '600' },
  hint: { color: colors.brandBlue, fontSize: 9, textAlign: 'center', marginTop: spacing.md },
  diagram: { alignItems: 'center', paddingHorizontal: spacing.lg },
  canvas: { width: '100%', maxWidth: 272, aspectRatio: 300 / 430 },
  touchZone: { position: 'absolute' },
  summary: { flexDirection: 'row', justifyContent: 'space-around', padding: spacing.md, borderTopWidth: 1, borderTopColor: '#E8DFC0', backgroundColor: colors.surface },
  summaryText: { color: colors.muted, fontSize: 9 },
  summaryValue: { color: colors.ink, fontWeight: '700' },
});
