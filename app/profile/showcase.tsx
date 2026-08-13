import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehicleArtwork } from '@/components/ui/VehicleArtwork';
import { colors, radius, spacing } from '@/constants/theme';
import { useToggleShowcaseMutation } from '@/hooks/api';
import { useAllVehicles } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';

export default function ShowcaseScreen() {
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  const vehicles = useAllVehicles();
  const toggleShowcase = useToggleShowcaseMutation();
  const showcaseLimit = player.gallery?.benefits?.showcaseSlots ?? 3;
  const toggleShowcaseVehicle = (vehicleId: string) => { toggleShowcase({ vehicleGameId: vehicleId }).catch(() => {}); };
  const ownedVehicles = player.ownedVehicleIds
    .map((id) => vehicles.find((vehicle) => vehicle.id === id))
    .filter((vehicle) => vehicle !== undefined);

  return (
    <View style={styles.screen}>
      <MarketHeader title="Araç Vitrini" compact onBack={() => router.back()} />
      <View style={styles.counter}>
        <Text style={styles.counterTitle}>Profilinde sergilenecek araçları seç</Text>
        <Text style={styles.counterValue}>{player.showcaseVehicleIds.length} / {showcaseLimit}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {ownedVehicles.map((vehicle) => {
          const selected = player.showcaseVehicleIds.includes(vehicle.id);
          const disabled = !selected && player.showcaseVehicleIds.length >= showcaseLimit;
          return (
            <Pressable
              key={vehicle.id}
              disabled={disabled}
              onPress={() => toggleShowcaseVehicle(vehicle.id)}
              style={[styles.vehicleRow, disabled && styles.disabled]}>
              <VehicleArtwork color={vehicle.color} category={vehicle.category} compact />
              <View style={styles.vehicleCopy}>
                <Text style={styles.vehicleTitle}>{vehicle.brand} {vehicle.model}</Text>
                <Text style={styles.vehicleMeta}>{vehicle.year} · {vehicle.trim} · {vehicle.id}</Text>
                <Text style={styles.vehicleStatus}>{selected ? 'Vitrinde sergileniyor' : 'Garajında'}</Text>
              </View>
              <View style={[styles.selection, selected && styles.selectionActive]}>
                {selected && <AppIcon name="verified" size={18} color={colors.surface} />}
              </View>
            </Pressable>
          );
        })}
        <Text style={styles.footerNote}>Vitrin araçları yalnızca prestij ve profil görünümü içindir. Araç sahipliğini veya satış durumunu değiştirmez.</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  counter: { height: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  counterTitle: { color: colors.text, fontSize: 11, fontWeight: '600' },
  counterValue: { color: colors.brandBlue, fontSize: 13, fontWeight: '700' },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxxl },
  vehicleRow: { flexDirection: 'row', alignItems: 'center', padding: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.surface },
  disabled: { opacity: 0.45 },
  vehicleCopy: { flex: 1, marginLeft: spacing.md },
  vehicleTitle: { color: colors.text, fontSize: 13, fontWeight: '700' },
  vehicleMeta: { color: colors.muted, fontSize: 9, marginTop: 4 },
  vehicleStatus: { color: colors.brandBlue, fontSize: 9, fontWeight: '600', marginTop: 7 },
  selection: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  selectionActive: { borderColor: colors.brandBlue, backgroundColor: colors.brandBlue },
  footerNote: { color: colors.muted, fontSize: 9, lineHeight: 15, marginTop: spacing.md },
});
