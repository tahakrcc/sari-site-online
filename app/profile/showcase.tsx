import { useRouter } from 'expo-router';
import { useState, useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View, TextInput } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { colors, radius, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { FlatList } from 'react-native';
import { useMyVehiclesPaged } from '@/hooks/useMarketData';
import { useShowcaseCapacity, useToggleShowcaseMutation } from '@/hooks/api';
import { usePlayerStore } from '@/store/player';
import { notifyActionError } from '@/lib/errors';
import { MAX_SHOWCASE_VEHICLES } from '@/shared/showcase';

export default function ShowcaseScreen() {
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);

  const [searchQuery, setSearchQuery] = useState('');
  const { items: filteredVehicles, loadMore, canLoadMore } = useMyVehiclesPaged(searchQuery);

  const toggleShowcase = useToggleShowcaseMutation();
  const capacity = useShowcaseCapacity();
  const showcaseLimit = capacity?.limit ?? MAX_SHOWCASE_VEHICLES;
  const toggleShowcaseVehicle = (vehicleId: string) => { toggleShowcase({ vehicleGameId: vehicleId }).catch((error) => notifyActionError('Vitrin güncellenemedi', error)); };

  return (
    <View style={styles.screen}>
      <MarketHeader title="Araç Vitrini" compact onBack={() => router.back()} />
      <View style={styles.counter}>
        <Text style={styles.counterTitle}>Profilinde sergilenecek araçları seç</Text>
        <Text style={styles.counterValue}>{Math.min(player.showcaseVehicleIds.length, showcaseLimit)} / {showcaseLimit}</Text>
      </View>
      <View style={styles.searchContainer}>
        <AppIcon name="search" size={16} color={colors.subtle} />
        <TextInput
          style={styles.searchInput}
          placeholder="Marka, model veya paket ara..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholderTextColor={colors.subtle}
        />
      </View>
      <FlatList
        data={filteredVehicles}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        onEndReached={() => {
          if (canLoadMore) loadMore(20);
        }}
        onEndReachedThreshold={0.5}
        ListFooterComponent={<Text style={styles.footerNote}>Vitrin araçları yalnızca prestij ve profil görünümü içindir. Araç sahipliğini veya satış durumunu değiştirmez.</Text>}
        renderItem={({ item: vehicle }) => {
          const selected = player.showcaseVehicleIds.includes(vehicle.id);
          const disabled = !selected && player.showcaseVehicleIds.length >= showcaseLimit;
          return (
            <Pressable
              disabled={disabled}
              onPress={() => toggleShowcaseVehicle(vehicle.id)}
              style={[styles.vehicleRow, disabled && styles.disabled]}>
              <View style={styles.vehiclePhotoFrame}>
                <View style={{ flex: 1, pointerEvents: 'none' }}>
                  <VehiclePhoto photoUrls={vehicle.photoUrls} label={vehicle.categoryLabel} resizeMode="contain" style={styles.vehiclePhoto} />
                </View>
              </View>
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
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  counter: { height: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  searchContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, marginHorizontal: spacing.lg, marginTop: spacing.md, paddingHorizontal: spacing.md, height: 44, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  searchInput: { flex: 1, marginLeft: spacing.sm, fontSize: 13, color: colors.ink },
  counterTitle: { color: colors.text, fontSize: 11, fontWeight: '600' },
  counterValue: { color: colors.brandBlue, fontSize: 13, fontWeight: '700' },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxxl },
  buySlot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 42, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: '#F2F8FA' },
  buySlotText: { color: colors.brandBlue, fontSize: 10, fontWeight: '900' },
  vehicleRow: { flexDirection: 'row', alignItems: 'center', padding: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.surface },
  vehiclePhotoFrame: { width: 116, height: 88, overflow: 'hidden', borderRadius: radius.sm, backgroundColor: '#E9EBEE' },
  vehiclePhoto: { width: '100%', height: '100%' },
  disabled: { opacity: 0.45 },
  vehicleCopy: { flex: 1, marginLeft: spacing.md },
  vehicleTitle: { color: colors.text, fontSize: 13, fontWeight: '700' },
  vehicleMeta: { color: colors.muted, fontSize: 9, marginTop: 4 },
  vehicleStatus: { color: colors.brandBlue, fontSize: 9, fontWeight: '600', marginTop: 7 },
  selection: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  selectionActive: { borderColor: colors.brandBlue, backgroundColor: colors.brandBlue },
  footerNote: { color: colors.muted, fontSize: 9, lineHeight: 15, marginTop: spacing.md },
});
