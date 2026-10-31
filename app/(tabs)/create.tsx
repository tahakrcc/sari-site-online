import { AppModal as Modal } from '@/components/ui/AppModal';
import { PhotoThumbnail } from '@/components/vehicle/PhotoThumbnail';
import { retryablePhotoUpload } from '@/lib/retryablePhotoUpload';
import { useSafeRouter } from '@/lib/navigation';
import { runtimeLocaleTag } from "@/lib/runtimeLocale";

import { useLocalSearchParams } from "expo-router";
import { lazy, Suspense, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useConvex, usePaginatedQuery } from 'convex/react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from "@/components/ui/LocalizedText";
import { LocalizedTextInput as TextInput } from "@/components/ui/LocalizedTextInput";
import { LocalizedAlert as Alert } from "@/lib/localizedAlert";

import { AppIcon, AppIconName } from "@/components/ui/AppIcon";
import { ActionButton } from "@/components/ui/ActionButton";
import { MarketHeader } from "@/components/ui/MarketHeader";
import { BodyConditionSelector } from "@/components/vehicle/BodyConditionSelector";
import { VehiclePhoto } from "@/components/ui/VehiclePhoto";
import { colors, radius, spacing } from "@/constants/theme";
import { LocationPicker } from "@/components/ui/LocationPicker";
import { formatPrice } from "@/data/mock";
import {
  useMyVehicleDeclarationDefaults,
  useMyVehiclesPaged,
} from "@/hooks/useMarketData";
import { usePlayerStore } from "@/store/player";
import { BodyPartStatus, createOriginalBodyCondition } from "@/types/market";
import { Vehicle } from "@/types/vehicle";
const PhotoStudioModal = lazy(() => import('@/components/vehicle/PhotoStudioModal').then((module) => ({ default: module.PhotoStudioModal })));
import { Id } from "@/convex/_generated/dataModel";
import { api } from '@/convex/_generated/api';
import { useListingFeePreview, useListingMutations } from "@/hooks/api";
import { useTutorialForm } from '@/store/tutorial';
import { GuideKeyboardSafeForm, GuideTarget, useGuideTargets } from "@/components/tutorial/GuideTargets";
import { prepareListingImage } from "@/lib/listingImage";
import { ListingUploadPipeline } from '@/lib/listingUploadPipeline';
import { firstCreateListingError, type CreateListingValidationField } from '@/lib/create-listing-validation';
import { randomUUID } from 'expo-crypto';
import { SafeAreaView } from 'react-native-safe-area-context';
// expo-file-system v57'de uploadAsync/UploadType ana modülden çağrılınca runtime'da
// exception fırlatıyor; ikili (binary) yükleme için legacy API kullanılır.
import * as FileSystem from 'expo-file-system/legacy';
import { errorMessage } from '@/lib/errors';
import { useNetworkStatus } from '@/providers/NetworkStatusProvider';
import { useWithdrawGalleryDeal } from '@/hooks/useWithdrawGalleryDeal';
const LISTING_BODY_STATUSES: readonly BodyPartStatus[] = [
  "original",
  "local_paint",
  "painted",
  "replaced",
];

function getCategoryIcon(category?: string): AppIconName {
  if (category === "suv") return "suv";
  if (category === "electric") return "flame";
  if (category === "motorcycle") return "rare";
  return "car";
}

type VehicleSort = "newest" | "value_desc" | "value_asc";

const VEHICLE_SORT_OPTIONS: { value: VehicleSort; label: string; icon: AppIconName }[] = [
  { value: "newest", label: "Son Eklenen", icon: "refresh" },
  { value: "value_desc", label: "Değeri En Yüksek", icon: "chartUp" },
  { value: "value_asc", label: "Değeri En Düşük", icon: "cart" },
];

export default function CreateScreen() {
  const router = useSafeRouter();
  const guideTargets = useGuideTargets();
  const { vehicleId: requestedVehicleId } = useLocalSearchParams<{
    vehicleId?: string;
  }>();
  const routeVehicleId = typeof requestedVehicleId === 'string' ? requestedVehicleId.trim() : '';
  const player = usePlayerStore((state) => state.player);
  const { createListing: createPlayerListing, generateUploadUrl, registerMediaUpload } =
    useListingMutations();
  const [vehicleSearch, setVehicleSearch] = useState("");
  const [vehicleCategory, setVehicleCategory] = useState("all");
  const [vehicleSort, setVehicleSort] = useState<VehicleSort>("newest");
  const {
    items: garageVehicles,
    loadMore,
    canLoadMore,
    isLoadingFirst: garageLoading,
    isLoadingMore: garageLoadingMore,
  } = useMyVehiclesPaged(vehicleSearch, 40);
  const garageIncomplete = garageLoading || garageLoadingMore || canLoadMore;
  // Search the owner's garage by the requested ID. The ordinary first page may
  // contain another 40 vehicles, and vehicles.get omits listing eligibility.
  const requestedGaragePage = usePaginatedQuery(
    api.vehicles.minePaged,
    routeVehicleId ? { query: routeVehicleId } : 'skip',
    { initialNumItems: 40 },
  );
  const requestedVehicle = (requestedGaragePage.results as Vehicle[]).find((vehicle) => vehicle.id === routeVehicleId);
  const { busyDealId, withdraw: withdrawGalleryDeal } = useWithdrawGalleryDeal();
  const visibleVehicles = useMemo(
    () => garageVehicles.filter((vehicle) => {
      const status = vehicle.listingEligibility ?? (vehicle.isListed ? "listed" : "eligible");
      return status === "eligible" || status === "gallery_deal";
    }),
    [garageVehicles],
  );
  const availableVehicles = useMemo(
    () => visibleVehicles.filter((vehicle) => (vehicle.listingEligibility ?? "eligible") === "eligible"),
    [visibleVehicles],
  );
  const hiddenVehicleCounts = useMemo(() => garageVehicles.reduce(
    (counts, vehicle) => {
      const status = vehicle.listingEligibility ?? (vehicle.isListed ? "listed" : "eligible");
      if (status !== "eligible") counts[status] += 1;
      return counts;
    },
    { listed: 0, damaged: 0, gallery_deal: 0, trade_offer: 0 },
  ), [garageVehicles]);
  const categoryOptions = useMemo(() => {
    const counts = new Map<string, { label: string; count: number }>();
    visibleVehicles.forEach((vehicle) => {
      const cat = vehicle.category ?? "automobile";
      const lbl =
        vehicle.categoryLabel ??
        (cat === "suv"
          ? "Arazi, SUV & Pickup"
          : cat === "electric"
          ? "Elektrikli Araçlar"
          : cat === "motorcycle"
          ? "Motosiklet"
          : "Otomobil");
      const existing = counts.get(cat);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(cat, { label: lbl, count: 1 });
      }
    });

    const list: { value: string; label: string; count: number; icon: AppIconName }[] = [
      { value: "all", label: "Tümü", count: visibleVehicles.length, icon: "car" },
    ];
    counts.forEach((val, key) => {
      list.push({
        value: key,
        label: val.label,
        count: val.count,
        icon: getCategoryIcon(key),
      });
    });
    return list;
  }, [visibleVehicles]);
  const filteredVehicles = useMemo(() => {
    return visibleVehicles
      .filter((vehicle) => vehicleCategory === "all" || (vehicle.category ?? "automobile") === vehicleCategory)
      .sort((a, b) => {
        if (vehicleSort === "value_desc") return b.marketValue - a.marketValue;
        if (vehicleSort === "value_asc") return a.marketValue - b.marketValue;
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      });
  }, [visibleVehicles, vehicleCategory, vehicleSort]);
  const [selectedVehicleId, setSelectedVehicleId] = useState("");
  const [selectedVehicleSnapshot, setSelectedVehicleSnapshot] = useState<Vehicle | null>(null);
  const [requireManualVehicleSelection, setRequireManualVehicleSelection] = useState(false);
  const [routeSelectionError, setRouteSelectionError] = useState('');
  const handledRouteVehicleId = useRef('');

  const [price, setPrice] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState(
    "Aracım düzenli kullanılmıştır. Detaylı bilgi için ekspertiz yaptırabilirsiniz.",
  );
  const [damageRecordClaim, setDamageRecordClaim] = useState("0");
  const [airbagClaim, setAirbagClaim] = useState<
    "original" | "deployed" | "repaired" | "unknown"
  >("original");
  const [bodyParts, setBodyParts] = useState(createOriginalBodyCondition());
  const [location, setLocation] = useState(player.city);
  const [photos, setPhotos] = useState<string[]>([]);
  const { isOffline, status: networkStatus } = useNetworkStatus();
  const [, refreshUploads] = useState(0);
  const [studioOpen, setStudioOpen] = useState(false);
  const [vehicleListOpen, setVehicleListOpen] = useState(false);
  const withGallery = Boolean(player.gallery);
  useEffect(() => {
    useTutorialForm.setState({ vehicleId: selectedVehicleId, photos: photos.length });
    return () => { useTutorialForm.setState({ vehicleId: '', photos: 0 }); };
  }, [selectedVehicleId, photos.length]);
  const [publishing, setPublishing] = useState(false);
  const publishingRef = useRef(false);
  const publishRequest = useRef<{ signature: string; id: string } | undefined>(undefined);
  const [publishStage, setPublishStage] = useState('');
  const [publishError, setPublishError] = useState('');
  const [validationError, setValidationError] = useState<{ field: CreateListingValidationField; message: string } | null>(null);
  const convex = useConvex();
  const uploadCalls = useRef({ generateUploadUrl, registerMediaUpload });
  uploadCalls.current = { generateUploadUrl, registerMediaUpload };
  const uploadPipeline = useMemo(() => new ListingUploadPipeline<Id<'_storage'>>({
    prepare: (uri) => prepareListingImage(uri),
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
          throw new Error('Fotoğraf yükleme yanıtı geçersiz. Lütfen tekrar deneyin.');
        }
        return body.storageId as Id<'_storage'>;
      },
    }),
  }), [player.id, selectedVehicleId, convex]);
  useEffect(() => uploadPipeline.subscribe(() => refreshUploads((value) => value + 1)), [uploadPipeline]);
  const photoStatuses = Object.fromEntries(photos.map((uri) => [uri, uploadPipeline.status(uri)]));
  const readyPhotos = photos.filter((uri) => photoStatuses[uri] === 'ready').length;
  const failedPhotos = photos.some((uri) => photoStatuses[uri] === 'error');
  const photoUploadMessage = !photos.length ? '' : isOffline
    ? 'Bağlantı bekleniyor. Fotoğrafların bu taslakta korunuyor.'
    : failedPhotos ? 'Bazı fotoğraflar yüklenemedi. Tekrar dene.'
    : readyPhotos === photos.length ? 'Fotoğraflar hazır'
    : `Fotoğraflar arka planda yükleniyor (${readyPhotos}/${photos.length})…`;
  const retryPhotos = () => { void uploadPipeline.preload(photos).catch(() => undefined); };
  useEffect(() => {
    uploadPipeline.retain(photos);
    // Capture starts upload immediately; Publish joins in-flight work and retries failures.
    if (!publishing && !isOffline) void uploadPipeline.preload(photos).catch(() => undefined);
  }, [photos, uploadPipeline, publishing, isOffline, networkStatus]);
  const [appliedDefaultsFor, setAppliedDefaultsFor] = useState("");
  const declarationDefaults = useMyVehicleDeclarationDefaults(
    selectedVehicleId || undefined,
  );
  const selectedVehicle = availableVehicles.find((vehicle) => vehicle.id === selectedVehicleId)
    ?? (selectedVehicleSnapshot?.id === selectedVehicleId ? selectedVehicleSnapshot : undefined);
  useEffect(() => {
    if (!selectedVehicleId) return;
    const current = garageVehicles.find((vehicle) => vehicle.id === selectedVehicleId);
    if (!current) return; // Search filters and pagination may hide an eligible car.
    const eligibility = current.listingEligibility ?? (current.isListed ? 'listed' : 'eligible');
    if (current.currentOwner.type === 'player' && current.currentOwner.id === player.id && eligibility === 'eligible') {
      return;
    }
    setSelectedVehicleId('');
    setSelectedVehicleSnapshot(null);
    setRequireManualVehicleSelection(true);
    setPhotos([]);
  }, [garageVehicles, player.id, selectedVehicleId]);
  const declarationLoading = Boolean(selectedVehicleId && appliedDefaultsFor !== selectedVehicleId);
  const usesBodyMap = Boolean(selectedVehicle);
  const usesAirbag = !["motorcycle", "atv", "utv", "marine"].includes(selectedVehicle?.category ?? "automobile");
  const numericPrice = Number(price);
  const feePreview = useListingFeePreview(numericPrice, withGallery);
  const isGallerySeller = feePreview?.isGallery === true;
  const usesGalleryQuota = feePreview?.usesGalleryQuota === true;
  const hasDamage = Object.values(bodyParts).some(status => status === 'damaged');
  const valid = Boolean(
    selectedVehicle &&
    title.trim().length >= 3 &&
    numericPrice > 0 &&
    description.trim().length >= 10 &&
    photos.length >= 1 && photos.length <= 4 &&
    !hasDamage &&
    !declarationLoading
  );
  const clearValidationError = (field: CreateListingValidationField) => {
    setValidationError(current => current?.field === field ? null : current);
  };
  // Galeri olmayan oyuncuda yayın bedeli var ama bakiye yetmiyorsa: ilan verilemez,
  // galeriye konsinye yönlendirilir.
  const isAdmin = player.role !== 'player';
  const insufficientFee = Boolean(
    !isAdmin && feePreview && !usesGalleryQuota && feePreview.fee > 0 && player.balance < feePreview.fee,
  );

  const selectVehicle = useCallback((vehicle: Vehicle) => {
    if (vehicle.currentOwner.type !== 'player' || vehicle.currentOwner.id !== player.id || vehicle.listingEligibility !== 'eligible') return;
    setRequireManualVehicleSelection(false);
    setValidationError(current => current?.field === 'vehicle' ? null : current);
    setRouteSelectionError('');
    if (vehicle.id === selectedVehicleId) return;
    setPhotos([]);
    setStudioOpen(false);
    setSelectedVehicleId(vehicle.id);
    setSelectedVehicleSnapshot(vehicle);
    setVehicleSearch("");
    setTitle(`${vehicle.brand} ${vehicle.model} ${vehicle.trim}`);
    setPrice(vehicle.marketValue.toString());
    setDescription(
      vehicle.description ??
        `${vehicle.brand} ${vehicle.model} düzenli kullanılmıştır. Detaylı bilgi için durum raporunu inceleyebilirsiniz.`,
    );
    setAppliedDefaultsFor("");
    setBodyParts(createOriginalBodyCondition(vehicle.category));
    setDamageRecordClaim("0");
    setAirbagClaim("original");
  }, [player.id, selectedVehicleId]);

  useEffect(() => {
    if (
      !declarationDefaults ||
      declarationDefaults.vehicleGameId !== selectedVehicleId ||
      appliedDefaultsFor === selectedVehicleId
    ) {
      return;
    }
    setBodyParts(declarationDefaults.bodyParts);
    setDamageRecordClaim(declarationDefaults.damageRecordKnown === false ? '' : String(declarationDefaults.damageRecordClaim));
    setAirbagClaim(declarationDefaults.airbagClaim);
    setAppliedDefaultsFor(selectedVehicleId);
  }, [appliedDefaultsFor, declarationDefaults, selectedVehicleId]);

  useEffect(() => {
    if (!routeVehicleId) {
      handledRouteVehicleId.current = '';
      return;
    }
    if (handledRouteVehicleId.current === routeVehicleId || (!requestedVehicle && requestedGaragePage.status === 'LoadingFirstPage')) return;
    handledRouteVehicleId.current = routeVehicleId;
    const finish = () => router.setParams({ vehicleId: undefined });
    if (!requestedVehicle || requestedVehicle.currentOwner.type !== 'player' || requestedVehicle.currentOwner.id !== player.id || requestedVehicle.listingEligibility !== 'eligible') {
      setRouteSelectionError('İstenen araç garajında bulunamadı veya ilana uygun değil. Lütfen aracı kendin seç.');
      if (!selectedVehicleId) {
        setRequireManualVehicleSelection(true);
        setVehicleListOpen(true);
      }
      finish();
      return;
    }
    if (selectedVehicleId && selectedVehicleId !== routeVehicleId) {
      Alert.alert('İlan taslağını değiştir', `${requestedVehicle.brand} ${requestedVehicle.model} (${requestedVehicle.id}) için yeni araca geçersen bu taslaktaki fotoğraf ve beyanlar temizlenecek.`, [
        { text: 'Taslağı koru', style: 'cancel', onPress: finish },
        { text: 'Yeni araca geç', onPress: () => { selectVehicle(requestedVehicle); finish(); } },
      ], { cancelable: false });
      return;
    }
    if (!selectedVehicleId) selectVehicle(requestedVehicle);
    finish();
  }, [player.id, requestedGaragePage.status, requestedVehicle, routeVehicleId, router, selectVehicle, selectedVehicleId]);

  useEffect(() => {
    if (!availableVehicles.length || routeVehicleId || requireManualVehicleSelection) return;
    // Arama sonuçları değişti diye formdaki mevcut araç sessizce değişmemeli.
    if (selectedVehicleId) return;
    selectVehicle(availableVehicles[0]);
  }, [availableVehicles, requireManualVehicleSelection, routeVehicleId, selectVehicle, selectedVehicleId]);

  const clearVehicleFilters = () => {
    setVehicleSearch("");
    setVehicleCategory("all");
    setVehicleSort("newest");
  };

  const openPhotoStudio = () => {
    if (!selectedVehicle) {
      setVehicleListOpen(true);
      return;
    }
    setStudioOpen(true);
  };

  const publish = () => {
    if (publishingRef.current) return;
    const error = firstCreateListingError({
      hasVehicle: Boolean(selectedVehicle), title, location, price: numericPrice,
      description, photoCount: photos.length, hasDamage, declarationLoading,
    });
    if (error) {
      setPublishError('');
      setValidationError(error);
      if (error.field === 'vehicle') {
        setVehicleListOpen(true);
      } else {
        requestAnimationFrame(() => { void guideTargets.revealAndMeasure(`create.${error.field}`); });
      }
      return;
    }
    setValidationError(null);
    if (!selectedVehicle) return;
    if (!isAdmin && usesGalleryQuota && feePreview?.atLimit) {
      Alert.alert(
        "Galeri kapasiten dolu",
        `${feePreview.activeCount}/${feePreview.galleryLimit} ilan aktif. Yeni ilan için Galeri Kontrol Merkezi'nden kapasiteyi yükselt ya da bir ilanını kaldır.`,
      );
      return;
    }
    if (insufficientFee) {
      Alert.alert(
        "Yetersiz bakiye",
        `Bu ilanın yayın bedeli ${formatPrice(feePreview!.fee)}, bakiyen yetmiyor. Aracını bir galeriye komisyon karşılığı sattırabilirsin.`,
      );
      return;
    }
    const fee = isAdmin ? 0 : (feePreview?.fee ?? 0);
    if (fee > 0) {
      Alert.alert(
        "İlan yayın bedeli",
        `İlk ${feePreview?.freeQuota ?? 3} ücretsiz ilan hakkın dolu. Bu ilan için ${formatPrice(fee)} yayın bedeli bakiyenden düşülecek.\n\nYayınlansın mı?`,
        [
          { text: "Vazgeç", style: "cancel" },
          { text: `Öde ve Yayınla (${formatPrice(fee)})`, onPress: () => { void doPublish(); } },
        ],
      );
    } else {
      void doPublish();
    }
  };

  const doPublish = async () => {
    if (!selectedVehicle || !valid || publishingRef.current || isOffline) return;
    publishingRef.current = true;
    setPublishing(true);
    setPublishError('');
    setPublishStage('Fotoğraflar hazırlanıyor…');
    try {
      const mediaStorageIds = await uploadPipeline.publish(photos, (done, total) => {
        setPublishStage(done === total ? 'İlan yayınlanıyor…' : `Fotoğraflar tamamlanıyor (${done}/${total})…`);
      });

      // 2. Create listing (yalnızca satış)
      setPublishStage('İlan yayınlanıyor…');
      const payload = {
        vehicleGameId: selectedVehicle.id,
        title: title.trim(),
        price: numericPrice,
        location: location || player.city,
        withGallery: isGallerySeller ? withGallery : undefined,
        mediaStorageIds:
          mediaStorageIds.length > 0 ? mediaStorageIds : undefined,
        declaration: {
          bodyParts,
          damageRecordClaim: Number(damageRecordClaim) || 0,
          damageRecordKnown: damageRecordClaim.trim() !== '',
          airbagClaim,
          description: description.trim(),
        },
      };
      const signature = JSON.stringify({ playerId: player.id, ...payload });
      if (publishRequest.current?.signature !== signature) publishRequest.current = { signature, id: randomUUID() };
      const listingId = await createPlayerListing({ ...payload, requestId: publishRequest.current!.id });
      uploadPipeline.clearUploaded();
      setPhotos([]);
      setSelectedVehicleId('');
      setSelectedVehicleSnapshot(null);
      setRequireManualVehicleSelection(true);
      publishRequest.current = undefined;
      Alert.alert(
        "İlan yayınlandı",
        "Aracın piyasaya eklendi. Diğer oyuncular artık teklif verebilir.",
      );
      router.push(`/listing/${listingId}`);
    } catch (error) {
      setPublishError(errorMessage(error, 'İlan yayınlanamadı. Taslağın korundu; tekrar deneyebilirsin.'));
      Alert.alert(
        "İlan yayınlanamadı",
        errorMessage(error, "İlan şu anda yayınlanamadı. Lütfen tekrar dene."),
      );
    } finally {
      publishingRef.current = false;
      setPublishing(false);
      setPublishStage('');
    }
  };

  return (
    <View style={styles.screen}>
      <MarketHeader title="İlan Ver" compact />
      {!routeVehicleId ? <View style={{ flexDirection: 'row', backgroundColor: colors.surface, borderBottomWidth: 1, borderColor: colors.border }}><View style={{ flex: 1, alignItems: 'center', paddingVertical: 14, borderBottomWidth: 3, borderColor: colors.brandBlue }}><Text style={{ color: colors.brandBlue, fontWeight: '900' }}>Araç Sat</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Aradığım arabayı ilan ver" onPress={() => router.push('/wanted/new' as any)} style={{ flex: 1, alignItems: 'center', paddingVertical: 14 }}><Text style={{ color: colors.ink, fontWeight: '900' }}>Araç Arıyorum</Text></Pressable></View> : null}
      <GuideKeyboardSafeForm
        contentPadding={false}
        contentContainerStyle={styles.content}
        safeAreaEdges={['left', 'right']}
        showKeyboardToolbar
      >
        {!selectedVehicle && (garageLoading || (garageLoadingMore && visibleVehicles.length === 0) || (routeVehicleId && !requestedVehicle && requestedGaragePage.status === 'LoadingFirstPage')) ? (
          <View style={styles.emptyState}>
            <ActivityIndicator color={colors.brandBlue} />
            <Text style={styles.emptyTitle}>Garajın hazırlanıyor</Text>
            <Text style={styles.emptyText}>İlana uygun araçlar kontrol ediliyor.</Text>
          </View>
        ) : visibleVehicles.length === 0 && !selectedVehicle && !garageIncomplete && !vehicleSearch.trim() ? (
          <View style={styles.emptyState}>
            <AppIcon name="car" size={30} color={colors.muted} />
            <Text style={styles.emptyTitle}>İlana uygun araç bulunamadı</Text>
            <Text style={styles.emptyText}>
              İlandaki, takas işlemindeki veya onarılmamış hasarı bulunan araçlar burada gösterilmez.
            </Text>
            {routeSelectionError ? <Text accessibilityRole="alert" style={styles.emptyText}>{routeSelectionError}</Text> : null}
          </View>
        ) : (
          <>
            <View style={styles.intro}>
              <Text style={styles.introTitle}>Vasıta ilanı oluştur</Text>
              <Text style={styles.introText}>
                Kategori ve teknik bilgiler sahiplik kaydından otomatik gelir.
                Beyan alanlarını eksiksiz doldurun.
              </Text>
              {routeSelectionError ? <Text accessibilityRole="alert" style={styles.emptyText}>{routeSelectionError}</Text> : null}
            </View>
            <SectionHeader index="1" title="Garajından vasıta seç" required />
            <GuideTarget id="create.vehicle">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Garajdan vasıta seç"
                onPress={() => setVehicleListOpen(true)}
                style={({ pressed }) => [
                  styles.vehicleSelector,
                  validationError?.field === 'vehicle' && styles.fieldErrorBorder,
                  pressed && styles.controlPressed,
                ]}
              >
                {selectedVehicle ? (
                  <View style={styles.vehicleSelectorCard}>
                    <VehiclePhoto
                      photoUrls={selectedVehicle.photoUrls}
                      label={selectedVehicle.categoryLabel ?? "Otomobil"}
                      compact
                      style={styles.selectorThumbnail}
                    />
                    <View style={styles.vehicleSelectorCopy}>
                      <Text style={styles.vehicleSelectorTitle} numberOfLines={1}>
                        {selectedVehicle.brand} {selectedVehicle.model} {selectedVehicle.trim}
                      </Text>
                      <Text style={styles.vehicleSelectorMeta} numberOfLines={1}>
                        {selectedVehicle.categoryLabel ?? "Otomobil"} · {selectedVehicle.year} · {selectedVehicle.mileage.toLocaleString(runtimeLocaleTag())} km
                      </Text>
                      <Text style={styles.vehicleSelectorValue}>
                        Piyasa Değeri: {formatPrice(selectedVehicle.marketValue)}
                      </Text>
                    </View>
                    <View style={styles.vehicleSelectorAction}>
                      <Text style={styles.vehicleSelectorActionText}>DEĞİŞTİR</Text>
                      <AppIcon name="right" size={13} color={colors.surface} />
                    </View>
                  </View>
                ) : (
                  <View style={styles.vehicleSelectorEmpty}>
                    <AppIcon name="car" size={20} color={colors.brandBlue} />
                    <Text style={styles.vehicleSelectorPlaceholder}>
                      Vasıta seçmek için dokun ({garageIncomplete ? "yüklenenlerde " : ""}{availableVehicles.length} uygun · {hiddenVehicleCounts.gallery_deal} galeri teklifinde)
                    </Text>
                    <AppIcon name="right" size={15} color={colors.brandBlue} />
                  </View>
                )}
              </Pressable>
            </GuideTarget>
            {validationError?.field === 'vehicle' ? <ValidationMessage message={validationError.message} /> : null}

            <View style={styles.quickSellCallout}>
              <View style={styles.quickSellCopy}>
                <Text style={styles.quickSellTitle}>Beklemeden satmak mı istiyorsun?</Text>
                <Text style={styles.quickSellHint}>Hızlı Sat teklifini gör; kabul etmeden aracın satılmaz.</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={selectedVehicle ? `${selectedVehicle.brand} ${selectedVehicle.model} için Hızlı Sat teklifini gör` : 'Hızlı Sat için önce araç seç'}
                accessibilityState={{ disabled: !selectedVehicle || publishing }}
                disabled={!selectedVehicle || publishing}
                onPress={() => {
                  if (selectedVehicle) router.push(`/vehicle/quick-sell/${selectedVehicle.id}`);
                }}
                style={({ pressed }) => [styles.quickSellButton, (!selectedVehicle || publishing) && styles.quickSellButtonDisabled, pressed && styles.controlPressed]}
              >
                <Text style={styles.quickSellButtonText}>HIZLI SAT</Text>
                <AppIcon name="right" size={14} color={colors.surface} />
              </Pressable>
            </View>

            {selectedVehicle ? (
              <View style={styles.selectedInfo}>
                <Info
                  label="Kategori"
                  value={selectedVehicle.categoryLabel ?? "Otomobil"}
                />
                <Info
                  label="Tip"
                  value={selectedVehicle.bodyType ?? "Otomobil"}
                />
                <Info
                  label="Kullanım"
                  value={
                    selectedVehicle.usageLabel ??
                    `${selectedVehicle.mileage.toLocaleString(runtimeLocaleTag())} km`
                  }
                />
              </View>
            ) : null}

            <SectionHeader index="2" title="İlan bilgileri" required />
            <GuideTarget id="create.title">
              <Text style={styles.label}>İLAN BAŞLIĞI <Text style={styles.requiredStar}>*</Text></Text>
              <TextInput
                accessibilityLabel="İlan başlığı"
                value={title}
                onChangeText={(value) => { setTitle(value); clearValidationError('title'); }}
                maxLength={80}
                placeholder="Örn. Aurin A4 Advanced"
                placeholderTextColor={colors.subtle}
                style={[styles.input, validationError?.field === 'title' && styles.fieldErrorBorder]}
              />
              <Text style={styles.fieldCounter}>{title.trim().length}/80</Text>
              {validationError?.field === 'title' ? <ValidationMessage message={validationError.message} /> : null}
            </GuideTarget>
            <GuideTarget id="create.location">
              <LocationPicker
                label="KONUM (İL, İLÇE) *"
                accessibilityLabel="İlan konumu seç"
                value={location}
                onChange={(value) => { setLocation(value); clearValidationError('location'); }}
              />
              {validationError?.field === 'location' ? <ValidationMessage message={validationError.message} /> : null}
            </GuideTarget>
            <GuideTarget id="create.price"><Text style={styles.label}>SATIŞ FİYATI <Text style={styles.requiredStar}>*</Text></Text>
            <TextInput
              accessibilityLabel="Fiyat"
              value={price}
              onChangeText={(text) => { setPrice(text.replace(/[^0-9]/g, "")); clearValidationError('price'); }}
              keyboardType="number-pad"
              style={[styles.input, validationError?.field === 'price' && styles.fieldErrorBorder]}
            />
            <Text style={styles.pricePreview}>
              {numericPrice
                ? `${formatPrice(numericPrice)} · %2 piyasa komisyonu sonrası eline geçecek: ${formatPrice(numericPrice - Math.round(numericPrice * 0.02))}`
                : "Geçerli fiyat gir"}
            </Text>
            {validationError?.field === 'price' ? <ValidationMessage message={validationError.message} /> : null}
            </GuideTarget>
            {feePreview ? (
              isGallerySeller ? (
                <>
                  <Text style={[styles.pricePreview, feePreview.atLimit && styles.feeWarning]}>
                    {usesGalleryQuota
                      ? feePreview.atLimit
                        ? `Galeri ilan kapasiten dolu: ${feePreview.activeCount}/${feePreview.galleryLimit}. Galeriyi Geliştir bölümünden satış alanını genişlet.`
                        : `Galeri hakkı: ${feePreview.activeCount}/${feePreview.galleryLimit} kullanıldı · ${feePreview.freeRemaining} boş`
                      : feePreview.fee > 0
                        ? `Kişisel ilan yayın bedeli: ${formatPrice(feePreview.fee)} (%${Math.round(feePreview.feeRate * 100)})`
                        : `Kişisel hak: ${feePreview.activeCount}/${feePreview.freeQuota} kullanıldı · ${feePreview.freeRemaining} ücretsiz hak`}
                  </Text>
                  <Pressable onPress={() => router.push("/gallery/dashboard?focus=listings")}><Text style={[styles.pricePreview, { color: colors.brandBlue }]}>Satış alanını geliştir →</Text></Pressable>
                  <Text style={styles.pricePreview}>
                    İlanın galeri adına yayınlanır ve galeri ilan hakkından düşer.
                  </Text>
                </>
              ) : (
                <>
                  <Text style={styles.pricePreview}>
                    Yayın biçimi: Bireysel · Fotoğraf ortamı: Beyaz stüdyo
                  </Text>
                  <Text style={[styles.pricePreview, feePreview.fee > 0 && styles.feeWarning]}>
                    {feePreview.fee > 0
                      ? `İlan yayın bedeli: ${formatPrice(feePreview.fee)} (%${Math.round(feePreview.feeRate * 100)} · her yeni ilanda oran artar)`
                      : `Bu ilan ücretsiz · kalan ücretsiz ilan hakkı: ${feePreview.freeRemaining}/${feePreview.freeQuota}`}
                  </Text>
                  {insufficientFee ? (
                    <View style={styles.insufficientBox}>
                      <Text style={styles.insufficientTitle}>Yetersiz bakiye</Text>
                      <Text style={styles.insufficientText}>
                        Yayın bedeli {formatPrice(feePreview.fee)}, bakiyen {formatPrice(player.balance)}. İlanı yayınlayamazsın — aracını bir galeriye komisyon karşılığı sattırabilirsin.
                      </Text>
                      <Pressable
                        accessibilityLabel="Galerilere teklif ver"
                        onPress={() => router.push({ pathname: "/galleries", params: selectedVehicle ? { vehicleId: selectedVehicle.id } : {} } as any)}
                        style={styles.consignButton}
                      >
                        <AppIcon name="rare" size={15} color={colors.surface} />
                        <Text style={styles.consignButtonText}>Galerilere Teklif Ver</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </>
              )
            ) : null}
            <GuideTarget id="create.description">
              <Text style={styles.label}>İLAN AÇIKLAMASI <Text style={styles.requiredStar}>*</Text></Text>
              <TextInput
                accessibilityLabel="İlan açıklaması"
                value={description}
                onChangeText={(value) => { setDescription(value); clearValidationError('description'); }}
                multiline
                maxLength={500}
                style={[styles.input, styles.textarea, validationError?.field === 'description' && styles.fieldErrorBorder]}
              />
              {validationError?.field === 'description' ? <ValidationMessage message={validationError.message} /> : null}
            </GuideTarget>

            <SectionHeader index="3" title="Fotoğraf ve sunum" required />
            <View style={styles.mediaGrid}>
              <GuideTarget id="create.photos" style={[styles.mediaPrimary, validationError?.field === 'photos' && styles.fieldErrorBorder]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={selectedVehicle ? 'Fotoğraf stüdyosunu aç' : 'Fotoğraf çekmek için araç seç'}
                  onPress={openPhotoStudio}
                  style={styles.guideFill}
                >
                  <AppIcon name="add" size={22} color={colors.brandBlue} />
                  <Text style={styles.mediaTitle}>{selectedVehicle ? 'Kapak fotoğrafı ekle' : 'Fotoğraf için araç seç'}</Text>
                  <Text style={styles.mediaText}>
                    En az 1, en fazla 4 fotoğraf (Şu an: {photos.length})
                  </Text>
                </Pressable>
              </GuideTarget>
              <View style={styles.mediaRules}>
                <Text style={styles.mediaRule}>
                  • 3D stüdyoda aracı döndürerek uygun açıyı bul.
                </Text>
                <Text style={styles.mediaRule}>
                  • Araç rengi ve tipi gerçeğe uygundur.
                </Text>
                <Text style={styles.mediaRule}>
                  • Kapak fotoğrafı, ilan listesinde ilk görünecek olandır.
                </Text>
              </View>
            </View>
            {validationError?.field === 'photos' ? <ValidationMessage message={validationError.message} /> : null}
            {photos.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginTop: spacing.md }}
                contentContainerStyle={{ paddingHorizontal: spacing.lg }}
              >
                {photos.map((uri, idx) => (
                  <View key={uri} style={{ marginRight: spacing.sm }}>
                    <PhotoThumbnail uri={uri} index={idx} onRemove={() => setPhotos(current => current.filter(photo => photo !== uri))} />
                  </View>
                ))}
              </ScrollView>
            )}
            {photos.length > 0 ? <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.sm }}>
              <Text accessibilityLiveRegion="polite" style={styles.publishHint}>{photoUploadMessage}</Text>
              {failedPhotos && !isOffline ? <Pressable accessibilityRole="button" onPress={retryPhotos} style={{ paddingVertical: spacing.sm }}><Text style={{ color: colors.brandBlue }}>Fotoğrafları tekrar yükle</Text></Pressable> : null}
            </View> : null}

            {usesBodyMap ? (
              <>
                <SectionHeader index="4" title="Boyalı veya değişen parçalar" required />
                <GuideTarget id="create.condition">
                <View style={styles.declarationNotice}>
                  <AppIcon
                    name="warning"
                    size={19}
                    color={colors.primaryDark}
                  />
                  <Text style={styles.declarationNoticeText}>
                    Araç kayıtlarındaki mevcut durum otomatik dolduruldu. Her
                    parçaya dokunarak ilan beyanını değiştirebilirsin.
                  </Text>
                </View>
                <BodyConditionSelector
                  category={selectedVehicle?.category}
                  value={bodyParts}
                  onChange={setBodyParts}
                  readonly={declarationLoading}
                  selectableStatuses={LISTING_BODY_STATUSES}
                />
                {declarationLoading ? (
                  <View style={styles.conditionLoading}>
                    <ActivityIndicator size="small" color={colors.brandBlue} />
                    <Text style={styles.conditionLoadingText}>
                      Aracın mevcut kaporta kayıtları yükleniyor.
                    </Text>
                  </View>
                ) : null}
                {validationError?.field === 'condition' ? <ValidationMessage message={validationError.message} /> : null}
                </GuideTarget>
              </>
            ) : null}

            <>
              <SectionHeader
                index={usesBodyMap ? "5" : "4"}
                title="Durum ve güvenlik beyanı"
                required
              />
              <Text style={styles.label}>BEYAN EDİLEN HASAR / KAZA KAYDI</Text>
              <TextInput
                accessibilityLabel="Hasar kaydı"
                placeholder="Bilinmiyor — tutar biliniyorsa yaz"
                value={damageRecordClaim}
                onChangeText={(text) =>
                  setDamageRecordClaim(text.replace(/[^0-9]/g, ""))
                }
                keyboardType="number-pad"
                style={styles.input}
              />
              <Text style={styles.pricePreview}>
                {damageRecordClaim.trim() === '' ? 'Bilinmiyor' : Number(damageRecordClaim)
                  ? formatPrice(Number(damageRecordClaim))
                  : "Hasar kaydı yok"}
              </Text>
              {usesAirbag ? (
                <>
                  <Text style={styles.label}>AIRBAG BEYANI</Text>
                  <View style={styles.chips}>
                    {[
                      { value: "original", label: "Orijinal" },
                      { value: "deployed", label: "Açılmış" },
                      { value: "repaired", label: "Onarılmış" },
                      { value: "unknown", label: "Bilinmiyor" },
                    ].map((item) => (
                      <Pressable
                        key={item.value}
                        onPress={() =>
                          setAirbagClaim(item.value as typeof airbagClaim)
                        }
                        style={[
                          styles.chip,
                          airbagClaim === item.value && styles.chipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            airbagClaim === item.value && styles.chipTextActive,
                          ]}
                        >
                          {item.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              ) : (
                <View style={styles.categoryDeclaration}>
                  <AppIcon name="verified" size={18} color={colors.brandBlue} />
                  <Text style={styles.categoryDeclarationText}>
                    {selectedVehicle?.categoryLabel ?? "Vasıta"} için kategoriye
                    özel teknik bilgiler ilan detayında otomatik
                    gösterilecektir.
                  </Text>
                </View>
              )}

              <View style={styles.securityInfo}>
                <AppIcon name="lock" size={20} color={colors.brandBlue} />
                <Text style={styles.securityText}>
                  Satıcının beyanı ile aracın gerçek kondisyonu ayrı tutulur.
                  Gerçek durum yalnızca ekspertizle görünür.
                </Text>
              </View>
            </>
          </>
        )}

      </GuideKeyboardSafeForm>
      <Modal
        animationType="slide"
        presentationStyle="pageSheet"
        visible={vehicleListOpen}
        onRequestClose={() => setVehicleListOpen(false)}
      >
        <SafeAreaView style={styles.vehiclePickerScreen} edges={['top', 'bottom', 'left', 'right']}>
          <View style={styles.vehiclePickerHeader}>
            <View>
              <Text style={styles.vehiclePickerEyebrow}>SATIŞA UYGUN GARAJ</Text>
              <Text style={styles.vehiclePickerTitle}>Vasıta seç</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Vasıta seçimini kapat"
              hitSlop={8}
              onPress={() => setVehicleListOpen(false)}
              style={({ pressed }) => [
                styles.vehiclePickerClose,
                pressed && styles.controlPressed,
              ]}
            >
              <AppIcon name="close" size={22} color={colors.ink} />
            </Pressable>
          </View>

          <View style={styles.vehicleSearchBox}>
            <AppIcon name="search" size={20} color={colors.brandBlue} />
            <TextInput
              accessibilityLabel="Garajda araç ara"
              autoCapitalize="none"
              placeholder="Marka, model, paket, yıl veya araç kodu ara..."
              placeholderTextColor={colors.subtle}
              value={vehicleSearch}
              onChangeText={setVehicleSearch}
              style={styles.vehicleSearchInput}
            />
            {vehicleSearch ? (
              <Pressable
                accessibilityLabel="Aramayı temizle"
                hitSlop={8}
                onPress={() => setVehicleSearch("")}
                style={styles.vehicleSearchClear}
              >
                <AppIcon name="close" size={16} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>

          <View style={styles.filterSection}>
            <Text style={styles.vehicleFilterLabel}>KATEGORİ</Text>
            <ScrollView
              horizontal
              keyboardShouldPersistTaps="handled"
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.vehicleFilterRow}
            >
              {categoryOptions.map((option) => {
                const active = option.value === vehicleCategory;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setVehicleCategory(option.value)}
                    style={({ pressed }) => [
                      styles.vehicleFilterChip,
                      active && styles.vehicleFilterChipActive,
                      pressed && styles.controlPressed,
                    ]}
                  >
                    <AppIcon
                      name={option.icon}
                      size={15}
                      color={active ? colors.brandBlue : colors.muted}
                    />
                    <Text
                      style={[
                        styles.vehicleFilterChipText,
                        active && styles.vehicleFilterChipTextActive,
                      ]}
                    >
                      {option.label}
                    </Text>
                    <View
                      style={[
                        styles.vehicleFilterBadge,
                        active && styles.vehicleFilterBadgeActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.vehicleFilterBadgeText,
                          active && styles.vehicleFilterBadgeTextActive,
                        ]}
                      >
                        {option.count}{garageIncomplete ? "+" : ""}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <View style={styles.filterSection}>
            <Text style={styles.vehicleFilterLabel}>SIRALAMA</Text>
            <ScrollView
              horizontal
              keyboardShouldPersistTaps="handled"
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.vehicleFilterRow}
            >
              {VEHICLE_SORT_OPTIONS.map((option) => {
                const active = option.value === vehicleSort;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setVehicleSort(option.value)}
                    style={({ pressed }) => [
                      styles.vehicleSortChip,
                      active && styles.vehicleSortChipActive,
                      pressed && styles.controlPressed,
                    ]}
                  >
                    <AppIcon
                      name={option.icon}
                      size={14}
                      color={active ? colors.brandBlue : colors.muted}
                    />
                    <Text
                      style={[
                        styles.vehicleSortChipText,
                        active && styles.vehicleSortChipTextActive,
                      ]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <View style={styles.vehicleResultBar}>
            <View style={styles.vehicleResultCopy}>
              {garageIncomplete ? <Text style={styles.vehicleResultMeta}>Sayılar ve sıralama yüklenen araçlara aittir. Garajın devamını yükleyebilirsin.</Text> : null}
              <Text style={styles.vehicleResultCount}>
                {filteredVehicles.length} araç {garageIncomplete ? "yüklendi · devamı var" : "listeleniyor"}
              </Text>
              {(hiddenVehicleCounts.listed > 0 ||
                hiddenVehicleCounts.damaged > 0 ||
                hiddenVehicleCounts.gallery_deal > 0 ||
                hiddenVehicleCounts.trade_offer > 0) && (
                <Text style={styles.vehicleResultMeta}>
                  {[
                    hiddenVehicleCounts.listed > 0 ? `${hiddenVehicleCounts.listed} ilanda` : "",
                    hiddenVehicleCounts.damaged > 0 ? `${hiddenVehicleCounts.damaged} hasarlı` : "",
                    hiddenVehicleCounts.gallery_deal > 0 ? `${hiddenVehicleCounts.gallery_deal} galeri teklifinde ve listede` : "",
                    hiddenVehicleCounts.trade_offer > 0 ? `${hiddenVehicleCounts.trade_offer} takas teklifinde` : "",
                  ].filter(Boolean).join(' · ')}
                </Text>
              )}
            </View>
            {vehicleSearch || vehicleCategory !== "all" || vehicleSort !== "newest" ? (
              <Pressable
                accessibilityLabel="Araç filtrelerini temizle"
                onPress={clearVehicleFilters}
                style={({ pressed }) => [
                  styles.vehicleClearFilters,
                  pressed && styles.controlPressed,
                ]}
              >
                <AppIcon name="refresh" size={13} color={colors.brandBlue} />
                <Text style={styles.vehicleClearFiltersText}>SIFIRLA</Text>
              </Pressable>
            ) : null}
          </View>

          <FlatList
            data={filteredVehicles}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.vehiclePickerList}
            initialNumToRender={12}
            maxToRenderPerBatch={10}
            windowSize={7}
            onEndReached={() => {
              if (vehicleListOpen && canLoadMore && !garageLoadingMore) loadMore(40);
            }}
            onEndReachedThreshold={0.35}
            renderItem={({ item }) => (
              <VehiclePickerRow
                vehicle={item}
                selected={item.id === selectedVehicleId}
                busy={Boolean(item.activeGalleryDeal && busyDealId === item.activeGalleryDeal.id)}
                onPress={() => {
                  if (routeVehicleId) {
                    handledRouteVehicleId.current = routeVehicleId;
                    router.setParams({ vehicleId: undefined });
                  }
                  selectVehicle(item);
                  setVehicleListOpen(false);
                }}
                onDetails={() => {
                  if (item.activeGalleryDeal) router.push(`/gallery/deal/${item.activeGalleryDeal.id}`);
                }}
                onWithdraw={() => {
                  if (item.activeGalleryDeal) withdrawGalleryDeal(item.activeGalleryDeal);
                }}
              />
            )}
            ListEmptyComponent={
              <View style={styles.vehiclePickerEmpty}>
                <AppIcon name="search" size={26} color={colors.subtle} />
                <Text style={styles.vehiclePickerEmptyTitle}>{garageLoading ? "Araçlar yükleniyor" : garageIncomplete ? "Yüklenen araçlarda eşleşme yok" : "Araç bulunamadı"}</Text>
                <Text style={styles.vehiclePickerEmptyText}>
                  Arama veya kategori filtresini değiştir. İlandaki, takastaki ve hasarlı araçlar seçim listesine alınmaz.
                </Text>
              </View>
            }
            ListFooterComponent={
              garageLoadingMore ? (
                <View style={styles.vehiclePickerLoading}>
                  <ActivityIndicator color={colors.brandBlue} />
                  <Text style={styles.vehiclePickerLoadingText}>Garajın devamı yükleniyor</Text>
                </View>
              ) : canLoadMore ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Garajın devamını yükle" onPress={() => loadMore(40)} style={styles.vehiclePickerLoading}>
                  <Text style={styles.vehiclePickerLoadingText}>DAHA FAZLA ARAÇ YÜKLE</Text>
                </Pressable>
              ) : null
            }
          />
        </SafeAreaView>
      </Modal>
      {visibleVehicles.length > 0 || selectedVehicle ? (
        <GuideTarget id="create.publish" style={styles.publishBar}>
          <View style={styles.publishCopy}>
            <Text style={styles.publishLabel}>
              {photos.length}/4 fotoğraf · {description.trim().length}/500
              karakter
            </Text>
            <Text style={styles.publishHint}>
              {hasDamage
                ? "Hasarlı aracı ilana koyamazsın, önce tamir ettir."
                : insufficientFee
                ? "Yetersiz bakiye — galeriye teklif verebilirsin"
                : valid
                  ? (readyPhotos === photos.length ? "İlanın yayınlanmaya hazır" : "Fotoğrafların hazırlanıyor")
                  : "Zorunlu alanları tamamla"}
            </Text>
          </View>
          <ActionButton
            label={publishing ? publishStage : "İlanı Yayınla"}
            accessibilityLabel="İlanı yayınla"
            icon="document"
            disabled={publishing || isOffline}
            busy={publishing}
            onPress={publish}
            style={styles.publishButton}
          />
        </GuideTarget>
      ) : null}
      {publishError ? <Text accessibilityRole="alert" style={styles.publishHint}>{publishError}</Text> : null}
      {publishing ? <View style={[StyleSheet.absoluteFill, { backgroundColor: '#ffffffdd', justifyContent: 'center', alignItems: 'center', zIndex: 100 }]} accessibilityViewIsModal><ActivityIndicator color={colors.brandBlue} /><Text accessibilityLiveRegion="polite">{publishStage}</Text></View> : null}
      {selectedVehicle && studioOpen && (
        <Suspense fallback={<View style={[StyleSheet.absoluteFill, { backgroundColor: '#ffffffee', justifyContent: 'center', alignItems: 'center' }]}><ActivityIndicator color={colors.brandBlue} /><Text>Fotoğraf stüdyosu açılıyor…</Text></View>}>
        <PhotoStudioModal
          key={selectedVehicle.id}
          visible={studioOpen}
          onClose={() => setStudioOpen(false)}
          color={selectedVehicle.color}
          category={selectedVehicle.category ?? "automobile"}
          brand={selectedVehicle.brand}
          model={selectedVehicle.model}
          model3d={selectedVehicle.model3d}
          vehicleId={selectedVehicle.id}
          initialPhotos={photos}
          onPhotosTaken={(uris) => { setPhotos(uris.slice(0, 4)); clearValidationError('photos'); }}
          onPhotosChanged={(uris) => { setPhotos(uris); clearValidationError('photos'); }}
          uploadMessage={photoUploadMessage}
          onRetryUpload={failedPhotos && !isOffline ? retryPhotos : undefined}
          maxPhotos={4}
          studioScene={isGallerySeller && withGallery ? "gallery-studio" : "white"}
          galleryName={player.gallery?.name}
          galleryMonogram={player.gallery?.logoText}
          galleryTier={player.gallery?.benefits?.tier}
          galleryBuildingState={player.gallery}
          galleryCustomizationIds={player.gallery?.equippedCustomizationIds}
        />
        </Suspense>
      )}
    </View>
  );
}

function SectionHeader({ index, title, required = false }: { index: string; title: string; required?: boolean }) {
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.step}>
        <Text style={styles.stepText}>{index}</Text>
      </View>
      <Text style={styles.sectionTitle}>{title}</Text>
      {required ? <Text accessibilityLabel="zorunlu bölüm" style={styles.sectionRequired}>* ZORUNLU</Text> : null}
    </View>
  );
}
function ValidationMessage({ message }: { message: string }) {
  return <View accessibilityRole="alert" style={styles.validationMessage}><AppIcon name="warning" size={14} color={colors.danger} /><Text selectable style={styles.validationMessageText}>{message}</Text></View>;
}
function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.info}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const VehiclePickerRow = memo(function VehiclePickerRow({
  vehicle,
  selected,
  busy,
  onPress,
  onDetails,
  onWithdraw,
}: {
  vehicle: Vehicle;
  selected: boolean;
  busy: boolean;
  onPress: () => void;
  onDetails: () => void;
  onWithdraw: () => void;
}) {
  const galleryDeal = vehicle.activeGalleryDeal;
  return (
    <View style={[styles.vehiclePickerRow, selected && styles.vehiclePickerRowSelected, galleryDeal && styles.vehiclePickerRowDeal]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={galleryDeal ? `${vehicle.brand} ${vehicle.model} galeri teklifini gör` : `${vehicle.brand} ${vehicle.model} ${vehicle.trim} aracını seç`}
        accessibilityState={{ selected, disabled: Boolean(galleryDeal) }}
        onPress={galleryDeal ? onDetails : onPress}
        style={({ pressed }) => [styles.vehiclePickerRowMain, pressed && styles.controlPressed]}
      >
        <VehiclePhoto
          photoUrls={vehicle.photoUrls}
          label={vehicle.categoryLabel ?? "Otomobil"}
          compact
          style={styles.pickerThumbnail}
        />
        <View style={styles.vehiclePickerRowCopy}>
          <View style={styles.vehiclePickerTitleRow}>
            <Text style={styles.vehiclePickerRowTitle} numberOfLines={1}>
              {vehicle.brand} {vehicle.model}
            </Text>
            <Text style={styles.vehiclePickerTrim} numberOfLines={1}>
              {vehicle.trim}
            </Text>
          </View>
          <Text style={styles.vehiclePickerRowMeta} numberOfLines={1}>
            {vehicle.categoryLabel ?? "Otomobil"} · {vehicle.year} ·{" "}
            {vehicle.mileage.toLocaleString(runtimeLocaleTag())} km
          </Text>
          <Text style={styles.vehiclePickerRowId} numberOfLines={1}>
            {galleryDeal ? `${galleryDeal.galleryName} · ${galleryDeal.status === 'countered' ? 'Karşı teklif var' : 'Yanıt bekleniyor'}` : `${vehicle.fuel ?? "Benzin"} · ${vehicle.transmission ?? "Otomatik"} · ${vehicle.id}`}
          </Text>
        </View>
        <View style={styles.vehiclePickerValue}>
          <Text style={styles.vehiclePickerValueText}>{galleryDeal ? formatPrice(galleryDeal.price) : formatPrice(vehicle.marketValue)}</Text>
          {galleryDeal ? <Text style={styles.vehiclePickerDealBadge}>GALERİ TEKLİFİNDE</Text> : selected ? (
            <View style={styles.vehiclePickerSelectedLabel}>
              <AppIcon name="verified" size={12} color={colors.surface} />
              <Text style={styles.vehiclePickerSelectedText}>SEÇİLİ</Text>
            </View>
          ) : (
            <View style={styles.vehiclePickerSelectPrompt}>
              <Text style={styles.vehiclePickerSelectPromptText}>Seç</Text>
              <AppIcon name="right" size={12} color={colors.brandBlue} />
            </View>
          )}
        </View>
      </Pressable>
      {galleryDeal ? (
        <View style={styles.vehiclePickerDealActions}>
          <Pressable accessibilityRole="button" accessibilityLabel="Galeri teklifinin detayını gör" onPress={onDetails} style={styles.vehiclePickerDealAction}>
            <Text style={styles.vehiclePickerDealDetailsText}>TEKLİFİ GÖR</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Galeri teklifini geri çek" disabled={busy} onPress={onWithdraw} style={[styles.vehiclePickerDealAction, styles.vehiclePickerWithdrawAction, busy && styles.vehiclePickerActionDisabled]}>
            <Text style={styles.vehiclePickerWithdrawText}>{busy ? 'GERİ ÇEKİLİYOR…' : 'GERİ ÇEK'}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  quickSellCallout: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    padding: spacing.md, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  quickSellCopy: { flex: 1, gap: 3 },
  quickSellTitle: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  quickSellHint: { color: colors.muted, fontSize: 10, lineHeight: 14 },
  quickSellButton: {
    minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, paddingHorizontal: spacing.md, backgroundColor: colors.brandBlue,
  },
  quickSellButtonDisabled: { opacity: 0.45 },
  quickSellButtonText: { color: colors.surface, fontSize: 11, fontWeight: '900' },
  typeIntro: {
    padding: spacing.lg,
    borderWidth: 1,
    borderTopWidth: 3,
    borderColor: colors.border,
    borderTopColor: colors.primary,
    backgroundColor: colors.surface,
  },
  typeIntroTitle: { color: colors.ink, fontSize: 14, fontWeight: "900" },
  typeIntroText: { color: colors.muted, fontSize: 8, marginTop: 4 },
  typeGrid: {
    marginTop: spacing.md,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  typeCard: {
    minHeight: 62,
    flexDirection: "row",
    alignItems: "center",
    padding: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  typeCardCurrent: { backgroundColor: "#FFF9E2" },
  typeMark: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
  },
  typeMarkText: { color: colors.brandBlue, fontSize: 7, fontWeight: "900" },
  typeCopy: { flex: 1, marginLeft: spacing.sm },
  typeTitle: { color: colors.ink, fontSize: 9, fontWeight: "900" },
  typeMeta: { color: colors.muted, fontSize: 7, marginTop: 3 },
  currentLabel: { color: colors.primaryDark, fontSize: 6, fontWeight: "900" },
  intro: {
    padding: spacing.lg,
    borderTopWidth: 3,
    borderTopColor: colors.primary,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  introTitle: { color: colors.ink, fontSize: 15, fontWeight: "900" },
  introText: { color: colors.muted, fontSize: 9, lineHeight: 15, marginTop: 5 },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: spacing.lg,
    marginBottom: spacing.md,
  },
  step: {
    width: 24,
    height: 24,
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F2F7F9",
    alignItems: "center",
    justifyContent: "center",
  },
  stepText: { color: colors.brandBlue, fontSize: 10, fontWeight: "700" },
  sectionTitle: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: "900",
    marginLeft: spacing.sm,
  },
  sectionRequired: { marginLeft: 'auto', color: colors.danger, fontSize: 8, fontWeight: '900', letterSpacing: 0.7 },
  requiredStar: { color: colors.danger, fontWeight: '900' },
  fieldErrorBorder: { borderColor: colors.danger, borderWidth: 2, backgroundColor: '#FFF8F8' },
  validationMessage: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, paddingHorizontal: 10, paddingVertical: 8, borderLeftWidth: 3, borderLeftColor: colors.danger, backgroundColor: '#FFF0F0' },
  validationMessageText: { flex: 1, color: colors.danger, fontSize: 10, lineHeight: 15, fontWeight: '800' },
  vehicleList: { gap: spacing.sm, paddingRight: spacing.lg },
  controlPressed: { opacity: 0.72 },
  vehicleSelector: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    padding: spacing.sm,
    overflow: "hidden",
  },
  vehicleSelectorCard: {
    flexDirection: "row",
    alignItems: "center",
  },
  vehicleSelectorEmpty: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  selectorThumbnail: {
    width: 84,
    height: 62,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  vehicleSelectorCopy: {
    flex: 1,
    marginLeft: spacing.md,
  },
  vehicleSelectorTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  vehicleSelectorMeta: {
    color: colors.muted,
    fontSize: 10,
    marginTop: 3,
  },
  vehicleSelectorValue: {
    color: colors.brandBlue,
    fontSize: 12,
    fontWeight: "900",
    marginTop: 3,
  },
  vehicleSelectorPlaceholder: {
    flex: 1,
    color: colors.brandBlue,
    fontSize: 12,
    fontWeight: "800",
    marginLeft: spacing.md,
  },
  vehicleSelectorAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginLeft: spacing.sm,
    backgroundColor: colors.brandBlue,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: radius.sm,
  },
  vehicleSelectorActionText: {
    color: colors.surface,
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  vehiclePickerScreen: { flex: 1, backgroundColor: colors.background },
  vehiclePickerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 66,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    borderBottomWidth: 3,
    borderBottomColor: colors.primary,
    backgroundColor: colors.surface,
  },
  vehiclePickerEyebrow: {
    color: colors.brandBlue,
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 0.8,
  },
  vehiclePickerTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: "900",
    marginTop: 2,
  },
  vehiclePickerClose: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: "#F5F7F8",
  },
  vehicleSearchBox: {
    flexDirection: "row",
    alignItems: "center",
    height: 44,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: "#BFC2C4",
    borderRadius: radius.sm,
    backgroundColor: "#FAFAFA",
  },
  vehicleSearchInput: {
    flex: 1,
    height: 42,
    paddingHorizontal: spacing.sm,
    color: colors.text,
    fontSize: 11,
  },
  vehicleSearchClear: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  filterSection: {
    marginTop: spacing.sm,
  },
  vehicleFilterLabel: {
    marginHorizontal: spacing.lg,
    marginBottom: 4,
    color: colors.muted,
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.7,
  },
  vehicleFilterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: spacing.lg,
    paddingVertical: 4,
  },
  vehicleFilterChip: {
    flexDirection: "row",
    alignItems: "center",
    height: 34,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: "#FAFAFA",
    gap: 5,
  },
  vehicleFilterChipActive: {
    borderColor: "#D9BD45",
    backgroundColor: "#FFF9E2",
  },
  vehicleFilterChipText: {
    color: colors.text,
    fontSize: 10,
    fontWeight: "700",
  },
  vehicleFilterChipTextActive: {
    color: colors.ink,
    fontWeight: "900",
  },
  vehicleFilterBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 2,
    backgroundColor: "#EBEBEB",
  },
  vehicleFilterBadgeActive: {
    backgroundColor: colors.primary,
  },
  vehicleFilterBadgeText: {
    color: colors.muted,
    fontSize: 8,
    fontWeight: "800",
  },
  vehicleFilterBadgeTextActive: {
    color: colors.ink,
    fontWeight: "900",
  },
  vehicleSortChip: {
    flexDirection: "row",
    alignItems: "center",
    height: 30,
    paddingHorizontal: 9,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: "#FAFAFA",
    gap: 4,
  },
  vehicleSortChipActive: {
    borderColor: colors.brandBlue,
    backgroundColor: "#EEF5F8",
  },
  vehicleSortChipText: {
    color: colors.muted,
    fontSize: 9,
    fontWeight: "700",
  },
  vehicleSortChipTextActive: {
    color: colors.brandBlue,
    fontWeight: "900",
  },
  vehicleResultBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: 36,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#EBEBEB",
  },
  vehicleResultCopy: { flex: 1 },
  vehicleResultCount: {
    color: colors.muted,
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  vehicleResultMeta: {
    color: colors.subtle,
    fontSize: 7,
    marginTop: 1,
  },
  vehicleClearFilters: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  vehicleClearFiltersText: {
    color: colors.danger,
    fontSize: 8,
    fontWeight: "800",
  },
  vehiclePickerList: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
    flexGrow: 1,
  },
  vehiclePickerRow: {
    minHeight: 82,
    marginBottom: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    overflow: "hidden",
  },
  vehiclePickerRowMain: { flexDirection: "row", alignItems: "center", minHeight: 82, padding: spacing.sm },
  vehiclePickerRowDeal: { borderColor: '#D9BD45', backgroundColor: '#FFFDF4' },
  vehiclePickerRowSelected: {
    borderColor: colors.brandBlue,
    backgroundColor: "#F4FAFD",
    borderWidth: 1.5,
  },
  pickerThumbnail: {
    width: 92,
    height: 68,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  vehiclePickerRowCopy: {
    flex: 1,
    minWidth: 0,
    marginLeft: spacing.md,
  },
  vehiclePickerTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  vehiclePickerRowTitle: {
    color: colors.text,
    fontSize: 12,
    fontWeight: "700",
  },
  vehiclePickerTrim: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: "400",
  },
  vehiclePickerRowMeta: {
    color: colors.muted,
    fontSize: 10,
    marginTop: 3,
  },
  vehiclePickerRowId: {
    color: colors.subtle,
    fontSize: 8,
    marginTop: 3,
  },
  vehiclePickerValue: {
    alignItems: "flex-end",
    marginLeft: spacing.sm,
    justifyContent: "center",
  },
  vehiclePickerValueText: {
    color: colors.brandBlue,
    fontSize: 13,
    fontWeight: "900",
  },
  vehiclePickerDealBadge: { marginTop: 5, color: colors.primaryDark, fontSize: 7, fontWeight: "900" },
  vehiclePickerDealActions: { height: 38, flexDirection: "row", borderTopWidth: 1, borderTopColor: '#E7D98F' },
  vehiclePickerDealAction: { flex: 1, alignItems: "center", justifyContent: "center" },
  vehiclePickerWithdrawAction: { borderLeftWidth: 1, borderLeftColor: '#E7D98F' },
  vehiclePickerDealDetailsText: { color: colors.brandBlue, fontSize: 8, fontWeight: "900" },
  vehiclePickerWithdrawText: { color: colors.danger, fontSize: 8, fontWeight: "900" },
  vehiclePickerActionDisabled: { opacity: 0.5 },
  vehiclePickerSelectedLabel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    marginTop: 5,
    backgroundColor: colors.brandBlue,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  vehiclePickerSelectedText: {
    color: colors.surface,
    fontSize: 8,
    fontWeight: "900",
  },
  vehiclePickerSelectPrompt: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    marginTop: 5,
  },
  vehiclePickerSelectPromptText: {
    color: colors.brandBlue,
    fontSize: 9,
    fontWeight: "700",
  },
  vehiclePickerEmpty: {
    flex: 1,
    minHeight: 220,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  vehiclePickerEmptyTitle: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: "800",
    marginTop: spacing.md,
  },
  vehiclePickerEmptyText: {
    maxWidth: 290,
    color: colors.muted,
    fontSize: 9,
    lineHeight: 15,
    textAlign: "center",
    marginTop: 5,
  },
  vehiclePickerLoading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    minHeight: 60,
  },
  vehiclePickerLoadingText: { color: colors.muted, fontSize: 9 },
  label: {
    color: colors.muted,
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.7,
    marginTop: spacing.md,
    marginBottom: 6,
  },
  input: {
    minHeight: 46,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 12,
  },
  textarea: { minHeight: 100, paddingTop: spacing.md, textAlignVertical: "top" },
  fieldCounter: { color: colors.subtle, fontSize: 8, marginTop: 4, textAlign: "right" },
  feeWarning: { color: colors.primaryDark, fontWeight: "800" },
  insufficientBox: { marginTop: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: "#E8BABA", backgroundColor: "#FFF5F5" },
  insufficientTitle: { color: colors.danger, fontSize: 11, fontWeight: "900" },
  insufficientText: { color: colors.muted, fontSize: 9, lineHeight: 14, marginTop: 4 },
  consignButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44, marginTop: spacing.sm, backgroundColor: colors.brandBlue },
  consignButtonText: { color: colors.surface, fontSize: 11, fontWeight: "900" },
  pricePreview: {
    minHeight: 14,
    color: colors.brandBlue,
    fontSize: 9,
    fontWeight: "600",
    marginTop: 4,
  },
  selectedInfo: {
    flexDirection: "row",
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  info: {
    flex: 1,
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  infoLabel: { color: colors.subtle, fontSize: 7, fontWeight: "800" },
  infoValue: {
    color: colors.ink,
    fontSize: 8,
    fontWeight: "800",
    marginTop: 4,
    textAlign: "center",
  },
  mediaGrid: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  mediaPrimary: {
    flex: 1,
    minHeight: 120,
    alignItems: "center",
    justifyContent: "center",
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  mediaTitle: {
    color: colors.brandBlue,
    fontSize: 9,
    fontWeight: "800",
    marginTop: 6,
  },
  mediaText: { color: colors.subtle, fontSize: 7, marginTop: 3 },
  mediaRules: { flex: 1, justifyContent: "center", padding: spacing.md },
  mediaRule: { color: colors.muted, fontSize: 8, lineHeight: 17 },
  guideFill: {
    width: "100%",
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  declarationNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: "#E8DFC0",
    backgroundColor: "#FFFCF1",
  },
  declarationNoticeText: {
    flex: 1,
    color: "#6E612A",
    fontSize: 9,
    lineHeight: 14,
  },
  conditionLoading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    minHeight: 44,
    borderWidth: 1,
    borderTopWidth: 0,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  conditionLoadingText: { color: colors.muted, fontSize: 9 },
  chips: { flexDirection: "row", gap: 6 },
  chip: {
    flex: 1,
    height: 38,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  chipActive: { borderColor: colors.brandBlue, backgroundColor: "#EEF5F8" },
  chipText: { color: colors.muted, fontSize: 10, fontWeight: "600" },
  chipTextActive: { color: colors.brandBlue, fontWeight: "700" },
  categoryDeclaration: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
  },
  categoryDeclarationText: {
    flex: 1,
    color: colors.muted,
    fontSize: 9,
    lineHeight: 14,
  },
  securityInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
  },
  securityText: { flex: 1, color: colors.muted, fontSize: 9, lineHeight: 14 },
  publishBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    paddingBottom: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  publishCopy: { flex: 1 },
  publishLabel: { color: colors.text, fontSize: 9, fontWeight: "800" },
  publishHint: { color: colors.muted, fontSize: 8, marginTop: 3 },
  publishButton: { minWidth: 154 },
  emptyState: {
    alignItems: "center",
    padding: spacing.xxxl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  emptyTitle: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: "700",
    marginTop: spacing.md,
  },
  emptyText: { color: colors.muted, fontSize: 9, marginTop: spacing.sm },
});
