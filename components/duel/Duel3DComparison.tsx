import { Pressable, StyleSheet, View } from 'react-native';
import { memo, useState } from 'react';

import { VehicleCanvas } from '@/components/3d/VehicleCanvas';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { colors } from '@/constants/theme';

type DuelVehicle = { brand: string; model: string; category?: string };

export const Duel3DComparison = memo(function Duel3DComparison({ left, right, deferred }: { left: DuelVehicle; right: DuelVehicle; next?: { left: DuelVehicle; right: DuelVehicle }; deferred?: boolean }) {
  const [opened, setOpened] = useState(false);
  if (deferred && !opened) return <Pressable accessibilityRole="button" onPress={() => setOpened(true)} style={styles.deferred}><Text style={styles.deferredTitle}>{left.brand} {left.model} · {right.brand} {right.model}</Text><Text style={styles.deferredAction}>3D karşılaştırmayı aç</Text></Pressable>;
  return (
    <View style={styles.stage}>
      <View style={styles.vehicle}><VehicleCanvas brand={left.brand} model={left.model} category={left.category} autoRotate quality="low" /></View>
      <View style={styles.vehicle}><VehicleCanvas brand={right.brand} model={right.model} category={right.category} autoRotate quality="low" /></View>
      <View pointerEvents="none" style={styles.vsBadge}><Text style={styles.vsText}>VS</Text></View>
    </View>
  );
}, (previous, next) =>
  previous.left.brand === next.left.brand && previous.left.model === next.left.model && previous.left.category === next.left.category
  && previous.right.brand === next.right.brand && previous.right.model === next.right.model && previous.right.category === next.right.category);

const styles = StyleSheet.create({
  stage: { height: 132, flexDirection: 'row', overflow: 'hidden', backgroundColor: '#F5F8F9', borderBottomWidth: 1, borderBottomColor: colors.border },
  deferred: { height: 132, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 16, backgroundColor: '#F5F8F9', borderBottomWidth: 1, borderBottomColor: colors.border },
  deferredTitle: { color: colors.ink, fontSize: 13, fontWeight: '800', textAlign: 'center' },
  deferredAction: { color: colors.brandBlue, fontSize: 12, fontWeight: '800' },
  vehicle: { flex: 1 },
  vsBadge: { position: 'absolute', left: '50%', top: '50%', width: 34, height: 34, marginLeft: -17, marginTop: -17, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.primary },
  vsText: { color: colors.primaryDark, fontSize: 10, fontWeight: '900' },
});
