import { memo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import Svg, { Circle, G, Path, Rect, Text as SvgText } from 'react-native-svg';

import { AppIcon } from '@/components/ui/AppIcon';
import { colors, radius, spacing } from '@/constants/theme';
import { BodyConditionMap, BodyPartId, BodyPartStatus } from '@/types/market';
import { CAR_PART_IDS, usesCarConditionDiagram, vehiclePartEntries, vehiclePartLabel } from '@/shared/vehicleParts';

const statusOrder: BodyPartStatus[] = ['original', 'local_paint', 'painted', 'replaced', 'damaged'];

export const bodyStatusMeta: Record<BodyPartStatus, { label: string; short: string; color: string }> = {
  original: { label: 'Orijinal', short: 'O', color: '#DDE2E6' },
  local_paint: { label: 'Lokal Boyalı', short: 'LB', color: '#F59232' },
  painted: { label: 'Boyalı', short: 'B', color: '#3B82C4' },
  replaced: { label: 'Değişen', short: 'D', color: '#E25241' },
  damaged: { label: 'Hasarlı', short: 'H', color: '#1A1A1A' },
};

type CarPartId = (typeof CAR_PART_IDS)[number];
type DiagramPart = {
  id: CarPartId;
  path: string;
  labelX: number;
  labelY: number;
};

// Sahibinden.com orijinaline en yakın araç ekspertiz şeması geometrisi (Oval kaput/bagaj kesimleri, Büyük cam delikleri, Geniş çamurluklar)
// viewBox: "0 0 360 470" (Merkez X: 180)
const CAR_DIAGRAM_PARTS: readonly DiagramPart[] = [
  // --- 1. ORTA SÜTUN (ÖN TAMPON, KAPUT, TAVAN, BAGAJ, ARKA TAMPON) ---
  {
    id: 'front_bumper',
    path: 'M 125 35 Q 180 25 235 35 Q 240 45 235 50 Q 180 40 125 50 Q 120 45 125 35 Z M 140 40 L 160 40 L 160 45 L 140 45 Z M 200 40 L 220 40 L 220 45 L 200 45 Z',
    labelX: 180,
    labelY: 52,
  },
  {
    id: 'hood',
    path: 'M 130 55 Q 180 45 230 55 L 240 145 Q 180 135 120 145 Z',
    labelX: 180,
    labelY: 100,
  },
  {
    id: 'roof',
    path: 'M 122 155 Q 180 145 238 155 Q 248 245 238 335 Q 180 345 122 335 Q 112 245 122 155 Z',
    labelX: 180,
    labelY: 245,
  },
  {
    id: 'trunk',
    path: 'M 120 345 Q 180 335 240 345 L 230 415 Q 180 425 130 415 Z',
    labelX: 180,
    labelY: 380,
  },
  {
    id: 'rear_bumper',
    path: 'M 125 425 Q 180 435 235 425 Q 240 435 235 440 Q 180 450 125 440 Q 120 435 125 425 Z M 140 430 L 160 430 L 160 435 L 140 435 Z M 200 430 L 220 430 L 220 435 L 200 435 Z',
    labelX: 180,
    labelY: 418,
  },

  // --- 2. SOL SÜTUN ---
  {
    id: 'left_front_fender',
    path: 'M 124 55 L 115 130 Q 125 137 114 145 L 40 145 L 45 135 A 25 25 0 0 0 45 85 L 60 55 Z',
    labelX: 85,
    labelY: 105,
  },
  {
    id: 'left_front_door',
    path: 'M 116 155 L 40 155 Q 35 200 35 245 L 111 245 Q 115 200 116 155 Z M 108 165 L 60 165 Q 56 200 55 235 L 103 235 Z',
    labelX: 65,
    labelY: 200,
  },
  {
    id: 'left_rear_door',
    path: 'M 111 255 L 35 255 Q 35 300 40 335 L 116 335 Q 115 300 111 255 Z M 103 265 L 55 265 Q 56 300 60 325 L 108 325 Z',
    labelX: 65,
    labelY: 290,
  },
  {
    id: 'left_rear_fender',
    path: 'M 116 345 L 40 345 L 42 350 A 25 25 0 0 0 42 390 L 60 415 L 124 415 Z',
    labelX: 85,
    labelY: 385,
  },

  // --- 3. SAĞ SÜTUN ---
  {
    id: 'right_front_fender',
    path: 'M 236 55 L 245 130 Q 235 137 246 145 L 320 145 L 315 135 A 25 25 0 0 1 315 85 L 300 55 Z',
    labelX: 275,
    labelY: 105,
  },
  {
    id: 'right_front_door',
    path: 'M 244 155 L 320 155 Q 325 200 325 245 L 249 245 Q 245 200 244 155 Z M 252 165 L 300 165 Q 304 200 305 235 L 257 235 Z',
    labelX: 295,
    labelY: 200,
  },
  {
    id: 'right_rear_door',
    path: 'M 249 255 L 325 255 Q 325 300 320 335 L 244 335 Q 245 300 249 255 Z M 257 265 L 305 265 Q 304 300 300 325 L 252 325 Z',
    labelX: 295,
    labelY: 290,
  },
  {
    id: 'right_rear_fender',
    path: 'M 244 345 L 320 345 L 318 350 A 25 25 0 0 1 318 390 L 300 415 L 236 415 Z',
    labelX: 275,
    labelY: 385,
  },
];

// İçteki Tekerlek Diskleri (Prototip 16 düzenlemesi)
const CAR_WHEEL_DISKS = [
  { cx: 55, cy: 110, r: 22 },  // Sol Ön Tekerlek
  { cx: 305, cy: 110, r: 22 }, // Sağ Ön Tekerlek
  { cx: 55, cy: 360, r: 22 },  // Sol Arka Tekerlek
  { cx: 305, cy: 360, r: 22 }, // Sağ Arka Tekerlek
] as const;

// Ön ve Arka Tampon Far Çentikleri (Artık evenodd ile tampon path içine gömüldüğü için boş dizi)
const BUMPER_LIGHTS: any[] = [];

type VehiclePartShapeProps = {
  part: DiagramPart;
  status: BodyPartStatus;
  active: boolean;
  readonly: boolean;
  onOpen: (partId: CarPartId) => void;
  onActiveChange: (partId: CarPartId | null) => void;
};

const VehiclePartShape = memo(function VehiclePartShape({
  part,
  status,
  active,
  readonly,
  onOpen,
  onActiveChange,
}: VehiclePartShapeProps) {
  const handlePress = () => {
    if (!readonly) {
      onOpen(part.id);
    }
  };

  const shape = (
    <Path
      d={part.path}
      fill={bodyStatusMeta[status].color}
      fillRule="evenodd"
      stroke={active ? colors.brandBlue : '#FFFFFF'}
      strokeWidth={active ? 4.5 : 3.5}
      strokeLinejoin="round"
      strokeLinecap="round"
      opacity={active ? 0.78 : 1}
      vectorEffect="non-scaling-stroke"
    />
  );

  if (process.env.EXPO_OS === 'web') {
    const webEvents = readonly
      ? {}
      : {
          onClick: handlePress,
          onPointerEnter: () => onActiveChange(part.id),
          onPointerLeave: () => onActiveChange(null),
          style: { cursor: 'pointer' },
        };

    // react-native-svg's web implementation still enables the deprecated
    // TouchableMixin whenever it receives onPress. Native keeps onPress below;
    // web uses the underlying SVG/DOM events instead.
    return <G {...(webEvents as object)}>{shape}</G>;
  }

  return <G onPress={readonly ? undefined : handlePress}>{shape}</G>;
});

type Props = {
  value: BodyConditionMap;
  onChange?: (value: BodyConditionMap) => void;
  readonly?: boolean;
  category?: string;
  selectableStatuses?: readonly BodyPartStatus[];
};

export function BodyConditionSelector({
  value,
  onChange,
  readonly = false,
  category,
  selectableStatuses,
}: Props) {
  const [selectedPartId, setSelectedPartId] = useState<BodyPartId | null>(null);
  const [activePartId, setActivePartId] = useState<CarPartId | null>(null);
  const entries = vehiclePartEntries(category);
  const carDiagram = usesCarConditionDiagram(category);
  const visibleStatuses = selectableStatuses ?? statusOrder;
  const pickerOpen = !readonly && Boolean(onChange) && selectedPartId !== null;
  const selectedStatus = selectedPartId ? value[selectedPartId] ?? 'original' : 'original';

  const openPartPicker = (partId: BodyPartId) => {
    if (readonly || !onChange) return;
    setSelectedPartId(partId);
  };

  const closePartPicker = () => {
    setSelectedPartId(null);
    setActivePartId(null);
  };

  const selectStatus = (status: BodyPartStatus) => {
    if (!selectedPartId || !onChange) return;
    if (!visibleStatuses.includes(status)) return;
    onChange({ ...value, [selectedPartId]: status });
    closePartPicker();
  };

  return (
    <View style={styles.container}>
      {/* Sahibinden Başlık Çubuğu */}
      <View style={styles.headerBar}>
        <Text style={styles.headerTitle}>Boyalı veya Değişen Parça</Text>
      </View>

      {/* Üst Lejant Barı (Sahibinden Tarzı) */}
      <View style={styles.legend}>
        {visibleStatuses.map((status) => (
          <View key={status} style={styles.legendItem}>
            <View style={[styles.legendColor, { backgroundColor: bodyStatusMeta[status].color }]} />
            <Text style={styles.legendText}>{bodyStatusMeta[status].label}</Text>
          </View>
        ))}
      </View>

      {!readonly && (
        <Text style={styles.hint}>
          Durumunu değiştirmek istediğiniz parçaya dokunun.
        </Text>
      )}

      {carDiagram ? (
        <View style={styles.diagram}>
          <View style={styles.canvas}>
            <Svg width="100%" height="100%" viewBox="0 0 360 470">
              {/* 1. Tekerlek Diskleri (İçe Gömülü Açık Gri Daireler) */}
              {CAR_WHEEL_DISKS.map((disk, i) => (
                <Circle
                  key={`wheel-${i}`}
                  cx={disk.cx}
                  cy={disk.cy}
                  r={disk.r}
                  fill="#DDE2E6"
                  stroke="#FFFFFF"
                  strokeWidth="2.5"
                  pointerEvents="none"
                />
              ))}

              {/* 2. Kaporta Parçaları (Orta Gövde, Ayrık Tamponlar ve Yan Kanatlar) */}
              {CAR_DIAGRAM_PARTS.map((part) => {
                const status = value[part.id] ?? 'original';
                return (
                  <VehiclePartShape
                    key={part.id}
                    part={part}
                    status={status}
                    active={activePartId === part.id || selectedPartId === part.id}
                    readonly={readonly || !onChange}
                    onOpen={openPartPicker}
                    onActiveChange={setActivePartId}
                  />
                );
              })}

              {/* 3. Ön ve Arka Tampon Far Çentikleri */}
              {BUMPER_LIGHTS.map((light, i) => (
                <Rect
                  key={`light-${i}`}
                  x={light.x}
                  y={light.y}
                  width={light.width}
                  height={light.height}
                  rx={light.rx}
                  fill="#FFFFFF"
                  pointerEvents="none"
                />
              ))}

              {/* 4. Harf Kısaltma Etiketleri (LB, B, D vb.) */}
              {CAR_DIAGRAM_PARTS.map((part) => {
                const status = value[part.id] ?? 'original';
                if (status === 'original') return null;
                return (
                  <SvgText
                    key={`${part.id}-label`}
                    x={part.labelX}
                    y={part.labelY + 4}
                    fill="#FFFFFF"
                    fontSize={13}
                    fontWeight="900"
                    textAnchor="middle"
                    alignmentBaseline="middle"
                    pointerEvents="none"
                  >
                    {bodyStatusMeta[status].short}
                  </SvgText>
                );
              })}
            </Svg>
          </View>
        </View>
      ) : (
        <View style={styles.partList}>
          <Text style={styles.partListTitle}>HASAR VE PARÇA DURUMU</Text>
          {entries.map(([partId, label]) => {
            const status = value[partId] ?? 'original';
            return (
              <Pressable
                key={partId}
                accessibilityRole={readonly ? undefined : 'button'}
                accessibilityLabel={`${label}: ${bodyStatusMeta[status].label}`}
                disabled={readonly || !onChange}
                onPress={() => openPartPicker(partId)}
                style={({ pressed }) => [styles.partRow, pressed && styles.partRowPressed]}
              >
                <View style={[styles.partStatusBar, { backgroundColor: bodyStatusMeta[status].color }]} />
                <Text style={styles.partName}>{label}</Text>
                <Text style={[styles.partStatus, { color: bodyStatusMeta[status].color }]}>
                  {bodyStatusMeta[status].label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {/* İşlem Gören Parçaların Bilgi Özeti */}
      {carDiagram ? (
        <View style={styles.changedParts}>
          {statusOrder
            .filter((status) => status !== 'original')
            .map((status) => {
              const parts = Object.entries(value).filter(([, partStatus]) => partStatus === status);
              if (parts.length === 0) return null;
              return (
                <View key={status} style={styles.changedGroup}>
                  <View style={[styles.changedDot, { backgroundColor: bodyStatusMeta[status].color }]} />
                  <View style={styles.changedCopy}>
                    <Text style={styles.changedTitle}>{bodyStatusMeta[status].label} Parçalar ({parts.length})</Text>
                    <Text style={styles.changedText}>
                      {parts.map(([partId]) => vehiclePartLabel(partId, category)).join(' · ')}
                    </Text>
                  </View>
                </View>
              );
            })}
        </View>
      ) : null}

      {/* Durum Sayacı Alt Barı */}
      <View style={styles.summary}>
        {statusOrder
          .filter((status) => status !== 'original')
          .map((status) => {
            const count = Object.values(value).filter((item) => item === status).length;
            return (
              <View key={status} style={styles.summaryItem}>
                <View style={[styles.summaryDot, { backgroundColor: bodyStatusMeta[status].color }]} />
                <Text style={styles.summaryText}>
                  {bodyStatusMeta[status].label}: <Text style={styles.summaryValue}>{count}</Text>
                </Text>
              </View>
            );
          })}
      </View>

      {/* Durum Seçim Modalı (Sheet) */}
      <Modal
        visible={pickerOpen}
        transparent
        animationType="fade"
        onRequestClose={closePartPicker}
      >
        <View style={styles.pickerOverlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Parça durumu seçimini kapat"
            onPress={closePartPicker}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.pickerSheet}>
            <View style={styles.pickerHandle} />
            <View style={styles.pickerHeader}>
              <View style={styles.pickerTitleGroup}>
                <Text style={styles.pickerEyebrow}>PARÇA DURUMU SEÇ</Text>
                <Text style={styles.pickerTitle}>
                  {selectedPartId ? vehiclePartLabel(selectedPartId, category) : ''}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Kapat"
                onPress={closePartPicker}
                hitSlop={8}
                style={({ pressed }) => [styles.pickerClose, pressed && styles.optionPressed]}
              >
                <AppIcon name="close" size={20} color={colors.ink} />
              </Pressable>
            </View>

            <View style={styles.options}>
              {visibleStatuses.map((status) => {
                const selected = selectedStatus === status;
                return (
                  <Pressable
                    key={status}
                    accessibilityRole="radio"
                    accessibilityLabel={bodyStatusMeta[status].label}
                    accessibilityState={{ checked: selected }}
                    onPress={() => selectStatus(status)}
                    style={({ pressed }) => [
                      styles.option,
                      selected && styles.optionSelected,
                      pressed && styles.optionPressed,
                    ]}
                  >
                    <View
                      style={[
                        styles.optionSwatch,
                        { backgroundColor: bodyStatusMeta[status].color },
                      ]}
                    />
                    <View style={styles.optionCopy}>
                      <Text
                        style={[
                          styles.optionLabel,
                          selected && styles.optionLabelSelected,
                        ]}
                      >
                        {bodyStatusMeta[status].label}
                      </Text>
                      {status !== 'original' ? (
                        <Text style={styles.optionCode}>{bodyStatusMeta[status].short}</Text>
                      ) : null}
                    </View>
                    {selected ? (
                      <AppIcon name="verified" size={20} color={colors.brandBlue} />
                    ) : (
                      <View style={styles.optionRadio} />
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 520,
    borderWidth: 1,
    borderColor: '#EFE2B8',
    backgroundColor: '#FFFCF2',
    borderRadius: radius.sm,
    overflow: 'hidden',
    marginTop: spacing.sm,
  },
  headerBar: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  headerTitle: {
    color: colors.brandBlue,
    fontSize: 13,
    fontWeight: '800',
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendColor: {
    width: 14,
    height: 14,
    borderRadius: 2,
  },
  legendText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '700',
  },
  hint: {
    color: colors.muted,
    fontSize: 10,
    textAlign: 'center',
    marginTop: 2,
    marginBottom: spacing.xs,
    fontWeight: '600',
  },
  diagram: {
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  canvas: {
    width: '100%',
    maxWidth: 320,
    aspectRatio: 360 / 470,
  },
  changedParts: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  changedGroup: {
    minHeight: 38,
    padding: spacing.sm,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#EFE2B8',
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255,255,255,0.7)',
  },
  changedDot: {
    width: 10,
    height: 10,
    borderRadius: 2,
    marginRight: spacing.sm,
  },
  changedCopy: { flex: 1 },
  changedTitle: {
    color: colors.ink,
    fontSize: 11,
    fontWeight: '800',
  },
  changedText: {
    marginTop: 2,
    color: colors.muted,
    fontSize: 10,
    lineHeight: 14,
  },
  partList: {
    padding: spacing.md,
  },
  partListTitle: {
    marginBottom: spacing.sm,
    color: colors.brandBlue,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  partRow: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
  },
  partRowPressed: { opacity: 0.72 },
  partStatusBar: {
    width: 6,
    height: 26,
    marginRight: spacing.sm,
    borderRadius: 3,
  },
  partName: {
    flex: 1,
    color: colors.ink,
    fontSize: 12,
    fontWeight: '700',
  },
  partStatus: {
    fontSize: 11,
    fontWeight: '900',
  },
  summary: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 16,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderTopWidth: 1,
    borderTopColor: '#EFE2B8',
    backgroundColor: 'rgba(255,255,255,0.6)',
  },
  summaryItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  summaryDot: {
    width: 8,
    height: 8,
    borderRadius: 2,
  },
  summaryText: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '600',
  },
  summaryValue: {
    color: colors.ink,
    fontWeight: '800',
  },
  pickerOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.55)',
    zIndex: 9999,
  },
  pickerSheet: {
    width: '100%',
    maxWidth: 500,
    alignSelf: 'center',
    paddingTop: 10,
    paddingHorizontal: spacing.lg,
    paddingBottom: 28,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    backgroundColor: colors.surface,
    boxShadow: '0 -4px 8px rgba(0,0,0,0.15)',
  },
  pickerHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    marginBottom: spacing.md,
    borderRadius: 2,
    backgroundColor: '#D1D5DB',
  },
  pickerHeader: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: spacing.sm,
  },
  pickerTitleGroup: { flex: 1 },
  pickerEyebrow: {
    color: colors.brandBlue,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  pickerTitle: {
    marginTop: 2,
    color: colors.ink,
    fontSize: 16,
    fontWeight: '900',
  },
  pickerClose: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    backgroundColor: '#F3F4F6',
  },
  options: {
    paddingTop: spacing.md,
    gap: 8,
  },
  option: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: '#FAFAFA',
  },
  optionSelected: {
    borderColor: colors.brandBlue,
    backgroundColor: '#EFF7FC',
  },
  optionPressed: { opacity: 0.72 },
  optionSwatch: {
    width: 22,
    height: 22,
    marginRight: spacing.md,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.06)',
  },
  optionCopy: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  optionLabel: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  optionLabelSelected: {
    color: colors.brandBlue,
    fontWeight: '900',
  },
  optionCode: {
    minWidth: 26,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 3,
    backgroundColor: '#E5E7EB',
    color: colors.muted,
    fontSize: 9,
    fontWeight: '900',
    textAlign: 'center',
  },
  optionRadio: {
    width: 18,
    height: 18,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: 9,
  },
});
