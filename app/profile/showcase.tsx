import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { useSafeRouter } from '@/lib/navigation';
import { useMemo, useRef, useState } from 'react';
import { useConvex, useMutation, useQuery } from 'convex/react';
import { useLocalSearchParams, useIsFocused } from 'expo-router';
import { modularGalleryEnabled } from '@/shared/galleryBuildingRelease';
import { api } from '@/convex/_generated/api';
import { ListingUploadPipeline } from '@/lib/listingUploadPipeline';
import { retryablePhotoUpload } from '@/lib/retryablePhotoUpload';
import { ActivityIndicator, Pressable, StyleSheet, View, } from 'react-native';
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
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';

export default function ShowcaseScreen() {
  const router = useSafeRouter();
  const focused = useIsFocused();
  const params = useLocalSearchParams<{ destination?: string }>();
  const [destination, setDestination] = useState<'showcase' | 'garage'>(() => modularGalleryEnabled && params.destination === 'garage' ? 'garage' : 'showcase');
  const garageMode = modularGalleryEnabled && destination === 'garage';
  const building = useQuery(api.galleryUpgrades.buildingOffers, modularGalleryEnabled && focused ? {} : 'skip');
  const placement = useQuery(api.players.galleryPlacement, modularGalleryEnabled && focused ? {} : 'skip');
  const placeVehicle = useMutation(api.players.placeGalleryVehicle);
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

  const [pendingPhoto, setPendingPhoto] = useState<{ vehicle: Vehicle; uri: string } | null>(null);
  const busy = useRef(false);
  const convex = useConvex();
  const uploadCalls = useRef({ generateUploadUrl, registerMediaUpload });
  uploadCalls.current = { generateUploadUrl, registerMediaUpload };
  const pipeline = useMemo(() => new ListingUploadPipeline<Id<'_storage'>>({
    prepare: prepareListingImage,
    upload: retryablePhotoUpload<Id<'_storage'>>({
      create: () => uploadCalls.current.generateUploadUrl({}),
      state: token => convex.query(api.listings.uploadState, { token }),
      verify: (token, storageId) => uploadCalls.current.registerMediaUpload({ token, storageId }),
      transfer: async (uploadUrl, prepared) => {
        const response = await FileSystem.uploadAsync(uploadUrl, prepared.uri, {
          httpMethod: 'POST', uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
          headers: { 'Content-Type': prepared.contentType },
        });
        if (response.status < 200 || response.status >= 300) throw new Error('Fotoğraf yüklenemedi. Lütfen tekrar deneyin.');
        const body: unknown = JSON.parse(response.body);
        if (!body || typeof body !== 'object' || !('storageId' in body) || typeof body.storageId !== 'string' || !body.storageId) {
          throw new Error('Fotoğraf yükleme yanıtı geçersiz.');
        }
        return body.storageId as Id<'_storage'>;
      },
    }),
  }), [player.id, convex]);

  // Foto zorunlu: kare çekilmeden vitrine eklenmez. Çekildiyse yükle → araca bağla → vitrine ekle.
  const handleStudioDone = async (vehicle: Vehicle, uris: string[]) => {
    const uri = uris[0];
    if (!uri || busy.current) return;
    busy.current = true;
    setPendingPhoto({ vehicle, uri });
    setUploadingId(vehicle.id);
    try {
      pipeline.retain([uri]);
      const [storageId] = await pipeline.publish([uri], () => {});
      await setShowcasePhoto({ vehicleGameId: vehicle.id, storageId, addToShowcase: true });
      pipeline.clearUploaded();
      setPendingPhoto(null);
    } catch (error) {
      notifyActionError('Vitrin fotoğrafı kaydedilemedi', error);
    } finally {
      busy.current = false;
      setUploadingId(null);
    }
  };

  const onVehiclePress = (vehicle: Vehicle) => {
    if (busy.current) return;
    if (garageMode) {
      if (!building?.garageOwned || !placement) return;
      busy.current = true;
      setUploadingId(vehicle.id);
      placeVehicle({ vehicleGameId: vehicle.id, destination: placement.garageVehicleId === vehicle.id ? 'none' : 'garage' })
        .catch(error => notifyActionError('Garaj güncellenemedi', error))
        .finally(() => { busy.current = false; setUploadingId(null); });
      return;
    }
    const selected = player.showcaseVehicleIds.includes(vehicle.id);
    if (selected) {
      // Vitrinden çıkar (foto araçta saklı kalır, tekrar eklerken yeniden çekilir).
      busy.current = true;
      setUploadingId(vehicle.id);
      toggleShowcase({ vehicleGameId: vehicle.id, selected: false })
        .catch((error) => notifyActionError('Vitrin güncellenemedi', error))
        .finally(() => { busy.current = false; setUploadingId(null); });
    } else {
      // Vitrine eklemeden önce stüdyoda poz fotoğrafı çektir.
      setStudioVehicle(vehicle);
    }
  };

  return (
    <ScreenSafeArea keyboardAvoiding style={styles.screen}>
      <MarketHeader title={garageMode ? "Garaj Aracı" : "Araç Vitrini"} compact onBack={() => router.back()} />
      {modularGalleryEnabled && player.gallery ? <View style={styles.destinationTabs}>
        {(['showcase', 'garage'] as const).map(value => <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: destination === value }} disabled={!!uploadingId || !!pendingPhoto} onPress={() => setDestination(value)} style={[styles.destinationTab, destination === value && styles.destinationActive]}><Text>{value === 'garage' ? 'Garaj' : 'Vitrin'}</Text></Pressable>)}
      </View> : null}
      <View style={styles.counter}>
        <Text style={styles.counterTitle}>{garageMode ? 'Garajda sergilenecek bir araç seç' : 'Profilinde sergilenecek araçları seç'}</Text>
        <Text style={styles.counterValue}>{garageMode ? `${placement?.garageVehicleId ? 1 : 0} / 1` : `${Math.min(player.showcaseVehicleIds.length, showcaseLimit)} / ${showcaseLimit}`}</Text>
      </View>
      {garageMode && !building?.garageOwned ? <View style={styles.counter}><Text style={styles.counterTitle}>{building === undefined ? 'Garaj bilgisi yükleniyor…' : 'Önce yan bina ve garajı satın almalısın.'}</Text><Pressable accessibilityRole="button" onPress={() => router.push('/gallery/dashboard')} style={styles.retryButton}><Text>Galeriyi aç</Text></Pressable></View> : null}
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
      {pendingPhoto && (
        <View style={styles.counter}>
          <Text style={{ flex: 1 }}>{pendingPhoto.vehicle.brand} {pendingPhoto.vehicle.model}: {uploadingId ? 'Kaydediliyor…' : 'Fotoğrafın saklandı. Yeniden deneyebilirsin.'}</Text>
          {!uploadingId && <>
            <Pressable accessibilityRole="button" style={styles.retryButton} onPress={() => { void handleStudioDone(pendingPhoto.vehicle, [pendingPhoto.uri]); }}><Text>Tekrar dene</Text></Pressable>
            <Pressable accessibilityRole="button" style={styles.retryButton} onPress={() => setPendingPhoto(null)}><Text>Vazgeç</Text></Pressable>
          </>}
        </View>
      )}
      <FlatList
        data={filteredVehicles}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        onEndReached={() => {
          if (canLoadMore) loadMore(20);
        }}
        onEndReachedThreshold={0.5}
        ListFooterComponent={<Text style={styles.footerNote}>Vitrin araçları yalnızca prestij ve profil görünümü içindir. Araç sahipliğini veya satış durumunu değiştirmez.</Text>}
        renderItem={({ item: vehicle }) => {
          const selected = garageMode ? placement?.garageVehicleId === vehicle.id : player.showcaseVehicleIds.includes(vehicle.id);
          const uploading = uploadingId === vehicle.id;
          const disabled = garageMode ? (!building?.garageOwned || !placement || Boolean(uploadingId)) : (!selected && Boolean(pendingPhoto) && pendingPhoto?.vehicle.id !== vehicle.id) || uploading || (!selected && player.showcaseVehicleIds.length >= showcaseLimit) || (Boolean(uploadingId) && !uploading);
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
                <Text style={styles.vehicleStatus}>{garageMode ? uploading ? 'Kaydediliyor…' : selected ? 'Garajda · çıkarmak için dokun' : placement?.garageVehicleId ? 'Garajdaki araçla değiştir' : 'Garaja yerleştir' : uploading ? 'Vitrin fotoğrafı yükleniyor…' : selected ? 'Vitrinde sergileniyor' : 'Ekle → fotoğraf çek'}</Text>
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
          initialPhotos={pendingPhoto?.vehicle.id === studioVehicle.id ? [pendingPhoto.uri] : []}
          color={studioVehicle.color}
          category={studioVehicle.category ?? 'automobile'}
          brand={studioVehicle.brand}
          model={studioVehicle.model}
          model3d={studioVehicle.model3d}
          vehicleId={studioVehicle.id}
          maxPhotos={1}
          onPhotosTaken={(uris) => { void handleStudioDone(studioVehicle, uris); }}
          studioScene="white"
        />
      )}
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  retryButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm },
  screen: { flex: 1, backgroundColor: colors.background },
  counter: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  searchContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, marginHorizontal: spacing.lg, marginTop: spacing.md, paddingHorizontal: spacing.md, minHeight: 44, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  searchInput: { flex: 1, minHeight: 44, marginLeft: spacing.sm, paddingVertical: spacing.sm, fontSize: 13, color: colors.ink },
  destinationTabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: spacing.md },
  destinationTab: { minHeight: 44, padding: 12, borderWidth: 1, borderColor: colors.border, flexGrow: 1, alignItems: 'center' },
  destinationActive: { backgroundColor: '#EDF5F8', borderColor: colors.brandBlue },
  counterTitle: { flex: 1, color: colors.text, fontSize: 11, fontWeight: '600' },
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
