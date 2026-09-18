import { useSafeRouter } from '@/lib/navigation';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, TextInput } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { PhotoStudioModal } from '@/components/vehicle/PhotoStudioModal';
import { colors, radius, spacing } from '@/constants/theme';
import { FlatList } from 'react-native';
import { useMyVehiclesPaged } from '@/hooks/useMarketData';
import { useListingMutations, useSetShowcasePhotoMutation, useShowcaseCapacity, useToggleShowcaseMutation } from '@/hooks/api';
import { usePlayerStore } from '@/store/player';
import { notifyActionError } from '@/lib/errors';
import { prepareListingImage } from '@/lib/listingImage';
import { MAX_SHOWCASE_VEHICLES } from '@/shared/showcase';
import type { Vehicle } from '@/types/vehicle';
import type { Id } from '@/convex/_generated/dataModel';
// expo-file-system v57'de uploadAsync ana modülden çağrılınca runtime'da exception
// fırlatıyor; ikili (binary) yükleme için legacy API kullanılır (bkz. create.tsx).
import * as FileSystem from 'expo-file-system/legacy';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function ShowcaseScreen() {
  const router = useSafeRouter();
  const insets = useSafeAreaInsets();
  const player = usePlayerStore((state) => state.player);

  const [searchQuery, setSearchQuery] = useState('');
  const { items: filteredVehicles, loadMore, canLoadMore } = useMyVehiclesPaged(searchQuery);

  const toggleShowcase = useToggleShowcaseMutation();
  const setShowcasePhoto = useSetShowcasePhotoMutation();
  const { generateUploadUrl, registerMediaUpload } = useListingMutations();
  const capacity = useShowcaseCapacity();
  const showcaseLimit = capacity?.limit ?? MAX_SHOWCASE_VEHICLES;

  // Vitrine eklenirken stüdyo açılan araç ve o an yüklenmekte olan aracın kimliği.
  const [studioVehicle, setStudioVehicle] = useState<Vehicle | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  // Stüdyoda çekilen kareyi ilan foto boru hattıyla yükleyip storageId döndürür.
  const uploadShowcasePhoto = async (uri: string): Promise<Id<'_storage'>> => {
    const { uploadUrl, token } = await generateUploadUrl({});
    const prepared = await prepareListingImage(uri);
    const response = await FileSystem.uploadAsync(uploadUrl, prepared.uri, {
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers: { 'Content-Type': prepared.contentType },
    });
    if (response.status < 200 || response.status >= 300) throw new Error('Fotoğraf yüklenemedi. Lütfen tekrar deneyin.');
    const { storageId } = JSON.parse(response.body) as { storageId: Id<'_storage'> };
    await registerMediaUpload({ token, storageId });
    return storageId;
  };

  // Foto zorunlu: kare çekilmeden vitrine eklenmez. Çekildiyse yükle → araca bağla → vitrine ekle.
  const handleStudioDone = async (vehicle: Vehicle, uris: string[]) => {
    const uri = uris[0];
    if (!uri) return;
    setUploadingId(vehicle.id);
    try {
      const storageId = await uploadShowcasePhoto(uri);
      await setShowcasePhoto({ vehicleGameId: vehicle.id, storageId });
      if (!player.showcaseVehicleIds.includes(vehicle.id)) {
        await toggleShowcase({ vehicleGameId: vehicle.id });
      }
    } catch (error) {
      notifyActionError('Vitrin fotoğrafı kaydedilemedi', error);
    } finally {
      setUploadingId(null);
    }
  };

  const onVehiclePress = (vehicle: Vehicle) => {
    if (uploadingId) return;
    const selected = player.showcaseVehicleIds.includes(vehicle.id);
    if (selected) {
      // Vitrinden çıkar (foto araçta saklı kalır, tekrar eklerken yeniden çekilir).
      toggleShowcase({ vehicleGameId: vehicle.id }).catch((error) => notifyActionError('Vitrin güncellenemedi', error));
    } else {
      // Vitrine eklemeden önce stüdyoda poz fotoğrafı çektir.
      setStudioVehicle(vehicle);
    }
  };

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
          accessibilityLabel="Vitrin araçlarında ara"
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.searchInput}
          placeholder="Marka, model veya paket ara..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholderTextColor={colors.subtle}
          returnKeyType="search"
        />
      </View>
      <FlatList
        data={filteredVehicles}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.content, { paddingBottom: spacing.xxxl + insets.bottom }]}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        onEndReached={() => {
          if (canLoadMore) loadMore(20);
        }}
        onEndReachedThreshold={0.5}
        ListFooterComponent={<Text style={styles.footerNote}>Vitrin araçları yalnızca prestij ve profil görünümü içindir. Araç sahipliğini veya satış durumunu değiştirmez.</Text>}
        renderItem={({ item: vehicle }) => {
          const selected = player.showcaseVehicleIds.includes(vehicle.id);
          const uploading = uploadingId === vehicle.id;
          const disabled = uploading || (!selected && player.showcaseVehicleIds.length >= showcaseLimit) || (Boolean(uploadingId) && !uploading);
          return (
            <Pressable
              disabled={disabled}
              onPress={() => onVehiclePress(vehicle)}
              style={[styles.vehicleRow, disabled && styles.disabled]}>
              <View style={styles.vehiclePhotoFrame}>
                <View style={{ flex: 1, pointerEvents: 'none' }}>
                  <VehiclePhoto photoUrls={vehicle.photoUrls} label={vehicle.categoryLabel} resizeMode="contain" style={styles.vehiclePhoto} />
                </View>
              </View>
              <View style={styles.vehicleCopy}>
                <Text style={styles.vehicleTitle}>{vehicle.brand} {vehicle.model}</Text>
                <Text style={styles.vehicleMeta}>{vehicle.year} · {vehicle.trim} · {vehicle.id}</Text>
                <Text style={styles.vehicleStatus}>{uploading ? 'Vitrin fotoğrafı yükleniyor…' : selected ? 'Vitrinde sergileniyor' : 'Ekle → fotoğraf çek'}</Text>
              </View>
              <View style={[styles.selection, selected && styles.selectionActive]}>
                {uploading ? <ActivityIndicator size="small" color={colors.brandBlue} /> : selected ? <AppIcon name="verified" size={18} color={colors.surface} /> : null}
              </View>
            </Pressable>
          );
        }}
      />
      {studioVehicle && (
        <PhotoStudioModal
          key={studioVehicle.id}
          visible={Boolean(studioVehicle)}
          onClose={() => setStudioVehicle(null)}
          color={studioVehicle.color}
          category={studioVehicle.category ?? 'automobile'}
          brand={studioVehicle.brand}
          model={studioVehicle.model}
          vehicleId={studioVehicle.id}
          maxPhotos={1}
          onPhotosTaken={(uris) => { void handleStudioDone(studioVehicle, uris); }}
          studioScene="white"
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  counter: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  searchContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, marginHorizontal: spacing.lg, marginTop: spacing.md, paddingHorizontal: spacing.md, minHeight: 44, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  searchInput: { flex: 1, minHeight: 44, marginLeft: spacing.sm, paddingVertical: spacing.sm, fontSize: 13, color: colors.ink },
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
