import { runtimeLocaleTag } from "@/lib/runtimeLocale";

import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  Image,
} from "react-native";
import { LocalizedText as Text } from "@/components/ui/LocalizedText";
import { LocalizedTextInput as TextInput } from "@/components/ui/LocalizedTextInput";
import { LocalizedAlert as Alert } from "@/lib/localizedAlert";

import { AppIcon } from "@/components/ui/AppIcon";
import { ActionButton } from "@/components/ui/ActionButton";
import { MarketHeader } from "@/components/ui/MarketHeader";
import { BodyConditionSelector } from "@/components/vehicle/BodyConditionSelector";
import { colors, radius, spacing } from "@/constants/theme";
import { LocationPicker } from "@/components/ui/LocationPicker";
import { formatPrice } from "@/data/mock";
import {
  useAllListings,
  useAllVehicles,
  useMyVehicleDeclarationDefaults,
} from "@/hooks/useMarketData";
import { usePlayerStore } from "@/store/player";
import { createOriginalBodyCondition } from "@/types/market";
import { PhotoStudioModal } from "@/components/vehicle/PhotoStudioModal";
import { getGalleryTier } from "@/components/3d/GalleryBuilding";
import { Id } from "@/convex/_generated/dataModel";
import { useListingFeePreview, useListingMutations } from "@/hooks/api";
import { GuideTarget } from "@/components/tutorial/GuideTargets";

export default function CreateScreen() {
  const router = useRouter();
  const { vehicleId: requestedVehicleId } = useLocalSearchParams<{
    vehicleId?: string;
  }>();
  const player = usePlayerStore((state) => state.player);
  const { createListing: createPlayerListing, generateUploadUrl } =
    useListingMutations();
  const listings = useAllListings();
  const vehicles = useAllVehicles();
  const availableVehicles = useMemo(
    () =>
      vehicles.filter(
        (vehicle) =>
          player.ownedVehicleIds.includes(vehicle.id) &&
          !listings.some((listing) => listing.vehicleId === vehicle.id),
      ),
    [listings, player.ownedVehicleIds, vehicles],
  );
  const [selectedVehicleId, setSelectedVehicleId] = useState(
    availableVehicles[0]?.id ?? "",
  );
  const [price, setPrice] = useState(
    availableVehicles[0]?.marketValue.toString() ?? "",
  );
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
  const [studioOpen, setStudioOpen] = useState(false);
  const [vehicleListOpen, setVehicleListOpen] = useState(true);
  const [withGallery, setWithGallery] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const appliedDefaultsFor = useRef("");
  const declarationDefaults = useMyVehicleDeclarationDefaults(
    selectedVehicleId || undefined,
  );
  const selectedVehicle = availableVehicles.find(
    (vehicle) => vehicle.id === selectedVehicleId,
  );
  const usesBodyMap = [
    "automobile",
    "suv",
    "electric",
    "classic",
    "commercial",
  ].includes(selectedVehicle?.category ?? "automobile");
  const numericPrice = Number(price);
  const feePreview = useListingFeePreview(numericPrice);
  const valid = Boolean(
    selectedVehicle &&
    numericPrice > 0 &&
    description.trim().length >= 10 &&
    photos.length >= 1 && photos.length <= 4,
  );
  // Galeri olmayan oyuncuda yayın bedeli var ama bakiye yetmiyorsa: ilan verilemez,
  // galeriye konsinye yönlendirilir.
  const insufficientFee = Boolean(
    feePreview && !feePreview.isGallery && feePreview.fee > 0 && player.balance < feePreview.fee,
  );

  const selectVehicle = (vehicleId: string) => {
    const vehicle = availableVehicles.find((item) => item.id === vehicleId);
    if (!vehicle) return;
    if (vehicleId !== selectedVehicleId) {
      setPhotos([]);
      setStudioOpen(false);
    }
    setSelectedVehicleId(vehicleId);
    setPrice(vehicle.marketValue.toString());
    setDescription(
      vehicle.description ??
        `${vehicle.brand} ${vehicle.model} düzenli kullanılmıştır. Detaylı bilgi için durum raporunu inceleyebilirsiniz.`,
    );
    appliedDefaultsFor.current = "";
    setBodyParts(createOriginalBodyCondition());
    setDamageRecordClaim("0");
    setAirbagClaim("original");
  };

  useEffect(() => {
    if (
      !declarationDefaults ||
      declarationDefaults.vehicleGameId !== selectedVehicleId ||
      appliedDefaultsFor.current === selectedVehicleId
    ) {
      return;
    }
    setBodyParts(declarationDefaults.bodyParts);
    setDamageRecordClaim(String(declarationDefaults.damageRecordClaim));
    setAirbagClaim(declarationDefaults.airbagClaim);
    appliedDefaultsFor.current = selectedVehicleId;
  }, [declarationDefaults, selectedVehicleId]);

  useEffect(() => {
    if (!availableVehicles.length) return;
    if (availableVehicles.some((vehicle) => vehicle.id === selectedVehicleId))
      return;
    const requested = availableVehicles.find(
      (vehicle) => vehicle.id === requestedVehicleId,
    );
    selectVehicle((requested ?? availableVehicles[0]).id);
  }, [availableVehicles, requestedVehicleId, selectedVehicleId]);

  // Yayın bedeli > 0 ise önce "şu kadar düşülecek" onayı gösterir.
  const publish = () => {
    if (!selectedVehicle || !valid || publishing) return;
    if (feePreview?.isGallery && feePreview.atLimit) {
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
    const fee = feePreview?.fee ?? 0;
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
    if (!selectedVehicle || !valid || publishing) return;
    setPublishing(true);
    try {
      // 1. Upload photos first
      const mediaStorageIds: Id<"_storage">[] = [];
      if (photos.length > 0) {
        for (const uri of photos) {
          const uploadUrl = await generateUploadUrl({});
          let blob: Blob;
          if (uri.startsWith("data:")) {
            const res = await fetch(uri);
            blob = await res.blob();
          } else {
            blob = await fetch(uri).then((r) => r.blob());
          }
          const response = await fetch(uploadUrl, {
            method: "POST",
            headers: { "Content-Type": "image/jpeg" },
            body: blob,
          });
          const { storageId } = await response.json();
          mediaStorageIds.push(storageId);
        }
      }

      // 2. Create listing (yalnızca satış)
      const listingId = await createPlayerListing({
        vehicleGameId: selectedVehicle.id,
        price: numericPrice,
        location: location || player.city,
        withGallery: feePreview?.isGallery ? withGallery : undefined,
        mediaStorageIds:
          mediaStorageIds.length > 0 ? mediaStorageIds : undefined,
        declaration: {
          bodyParts,
          damageRecordClaim: Number(damageRecordClaim) || 0,
          airbagClaim,
          description: description.trim(),
        },
      });
      Alert.alert(
        "İlan yayınlandı",
        "Aracın piyasaya eklendi. Diğer oyuncular artık teklif verebilir.",
      );
      router.push(`/listing/${listingId}`);
    } catch (error) {
      Alert.alert(
        "İlan yayınlanamadı",
        error instanceof Error ? error.message : "Beklenmeyen bir hata oluştu.",
      );
    } finally {
      setPublishing(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <MarketHeader title="İlan Ver" compact />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {availableVehicles.length === 0 ? (
          <View style={styles.emptyState}>
            <AppIcon name="car" size={30} color={colors.muted} />
            <Text style={styles.emptyTitle}>İlana uygun araç bulunamadı</Text>
            <Text style={styles.emptyText}>
              Garajındaki araçların tamamı şu anda ilanda.
            </Text>
          </View>
        ) : (
          <>
            <View style={styles.intro}>
              <Text style={styles.introTitle}>Vasıta ilanı oluştur</Text>
              <Text style={styles.introText}>
                Kategori ve teknik bilgiler sahiplik kaydından otomatik gelir.
                Beyan alanlarını eksiksiz doldurun.
              </Text>
            </View>
            <SectionHeader index="1" title="Garajından vasıta seç" />
            <GuideTarget id="create.vehicle">
              <Pressable
                accessibilityLabel="Vasıta seçim listesini aç/kapat"
                onPress={() => setVehicleListOpen((open) => !open)}
                style={styles.vehicleSelector}
              >
                <View style={styles.vehicleSelectorCopy}>
                  {selectedVehicle ? (
                    <>
                      <Text style={styles.vehicleSelectorTitle}>
                        {selectedVehicle.brand} {selectedVehicle.model}
                      </Text>
                      <Text style={styles.vehicleSelectorMeta}>
                        {selectedVehicle.year} · {selectedVehicle.trim} · {selectedVehicle.id}
                      </Text>
                    </>
                  ) : (
                    <Text style={styles.vehicleSelectorPlaceholder}>
                      Vasıta seçmek için dokun ({availableVehicles.length})
                    </Text>
                  )}
                </View>
                <AppIcon name={vehicleListOpen ? "down" : "right"} size={16} color={colors.brandBlue} />
              </Pressable>
              {vehicleListOpen ? (
                <View style={styles.vehicleDropdown}>
                  {availableVehicles.length === 0 ? (
                    <Text style={styles.vehicleEmpty}>
                      Garajında satılık araç yok. Pazardan araç alarak garajını doldurabilirsin.
                    </Text>
                  ) : (
                    availableVehicles.map((vehicle) => {
                      const selected = vehicle.id === selectedVehicleId;
                      return (
                        <Pressable
                          key={vehicle.id}
                          accessibilityLabel={`${vehicle.brand} ${vehicle.model} seç`}
                          onPress={() => { selectVehicle(vehicle.id); setVehicleListOpen(false); }}
                          style={[styles.vehicleRow, selected && styles.vehicleRowSelected]}
                        >
                          <View style={styles.vehicleRowCopy}>
                            <Text style={styles.vehicleRowTitle}>
                              {vehicle.brand} {vehicle.model} <Text style={styles.vehicleRowTrim}>{vehicle.trim}</Text>
                            </Text>
                            <Text style={styles.vehicleRowMeta}>
                              {vehicle.categoryLabel ?? "Otomobil"} · {vehicle.year} · {vehicle.id}
                            </Text>
                          </View>
                          {selected ? <AppIcon name="verified" size={15} color={colors.brandBlue} /> : null}
                        </Pressable>
                      );
                    })
                  )}
                </View>
              ) : null}
            </GuideTarget>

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

            <SectionHeader index="2" title="İlan bilgileri" />
            <LocationPicker
              label="KONUM (İL, İLÇE)"
              accessibilityLabel="İlan konumu seç"
              value={location}
              onChange={setLocation}
            />
            <Text style={styles.label}>SATIŞ FİYATI</Text>
            <TextInput
              accessibilityLabel="Fiyat"
              value={price}
              onChangeText={(text) => setPrice(text.replace(/[^0-9]/g, ""))}
              keyboardType="number-pad"
              style={styles.input}
            />
            <Text style={styles.pricePreview}>
              {numericPrice
                ? `${formatPrice(numericPrice)} · %2 piyasa komisyonu sonrası eline geçecek: ${formatPrice(numericPrice - Math.round(numericPrice * 0.02))}`
                : "Geçerli fiyat gir"}
            </Text>
            {feePreview ? (
              feePreview.isGallery ? (
                <>
                  <Text style={[styles.pricePreview, feePreview.atLimit && styles.feeWarning]}>
                    {feePreview.atLimit
                      ? `Galeri ilan kapasiten dolu: ${feePreview.activeCount}/${feePreview.galleryLimit}. Kontrol merkezinden kapasiteyi yükselt.`
                      : `Galeri kapasitesi: ${feePreview.activeCount}/${feePreview.galleryLimit} · ${feePreview.freeRemaining} slot boş`}
                  </Text>
                  <View style={styles.galleryToggleRow}>
                    <Pressable accessibilityLabel="Galeriyle yayınla" onPress={() => setWithGallery(true)} style={[styles.galleryToggle, withGallery && styles.galleryToggleActive]}>
                      <Text style={[styles.galleryToggleText, withGallery && styles.galleryToggleTextActive]}>Galeriyle</Text>
                    </Pressable>
                    <Pressable accessibilityLabel="Galerisiz yayınla" onPress={() => setWithGallery(false)} style={[styles.galleryToggle, !withGallery && styles.galleryToggleActive]}>
                      <Text style={[styles.galleryToggleText, !withGallery && styles.galleryToggleTextActive]}>Galerisiz</Text>
                    </Pressable>
                  </View>
                  <Text style={styles.pricePreview}>
                    {withGallery
                      ? "İlan galeri markanla (isim, rozet) yayınlanır."
                      : "İlan galeri markası taşımadan, kişisel görünür. Yine de galeri kapasitene sayılır."}
                  </Text>
                </>
              ) : (
                <>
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
            <Text style={styles.label}>İLAN AÇIKLAMASI</Text>
            <TextInput
              accessibilityLabel="İlan açıklaması"
              value={description}
              onChangeText={setDescription}
              multiline
              maxLength={500}
              style={[styles.input, styles.textarea]}
            />

            <SectionHeader index="3" title="Fotoğraf ve sunum" />
            <View style={styles.mediaGrid}>
              <GuideTarget id="create.photos" style={styles.mediaPrimary}>
                <Pressable
                  onPress={() => setStudioOpen(true)}
                  style={styles.guideFill}
                >
                  <AppIcon name="add" size={22} color={colors.brandBlue} />
                  <Text style={styles.mediaTitle}>Kapak fotoğrafı ekle</Text>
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
            {photos.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginTop: spacing.md, paddingHorizontal: spacing.lg }}
              >
                {photos.map((uri, idx) => (
                  <View key={idx} style={{ marginRight: spacing.sm }}>
                    <Image
                      source={{ uri }}
                      style={{
                        width: 100,
                        height: 75,
                        borderRadius: radius.sm,
                        borderWidth: 1,
                        borderColor: colors.border,
                      }}
                    />
                    <Pressable
                      style={{
                        position: "absolute",
                        top: -5,
                        right: -5,
                        backgroundColor: colors.danger,
                        borderRadius: 10,
                        width: 20,
                        height: 20,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                      onPress={() =>
                        setPhotos(photos.filter((_, i) => i !== idx))
                      }
                    >
                      <Text
                        style={{
                          color: "white",
                          fontSize: 10,
                          fontWeight: "bold",
                        }}
                      >
                        X
                      </Text>
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            )}

            {usesBodyMap ? (
              <>
                <SectionHeader index="5" title="Boyalı veya değişen parçalar" />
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
                  value={bodyParts}
                  onChange={setBodyParts}
                />
              </>
            ) : null}

            <>
              <SectionHeader
                index={usesBodyMap ? "6" : "5"}
                title="Durum ve güvenlik beyanı"
              />
              <Text style={styles.label}>BEYAN EDİLEN HASAR / KAZA KAYDI</Text>
              <TextInput
                accessibilityLabel="Hasar kaydı"
                value={damageRecordClaim}
                onChangeText={(text) =>
                  setDamageRecordClaim(text.replace(/[^0-9]/g, ""))
                }
                keyboardType="number-pad"
                style={styles.input}
              />
              <Text style={styles.pricePreview}>
                {Number(damageRecordClaim)
                  ? formatPrice(Number(damageRecordClaim))
                  : "Hasar kaydı yok"}
              </Text>
              {usesBodyMap ? (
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

      </ScrollView>
      {selectedVehicle ? (
        <GuideTarget id="create.publish" style={styles.publishBar}>
          <View style={styles.publishCopy}>
            <Text style={styles.publishLabel}>
              {photos.length}/4 fotoğraf · {description.trim().length}/500
              karakter
            </Text>
            <Text style={styles.publishHint}>
              {insufficientFee
                ? "Yetersiz bakiye — galeriye teklif verebilirsin"
                : valid
                  ? "İlanın yayınlanmaya hazır"
                  : "Zorunlu alanları tamamla"}
            </Text>
          </View>
          <ActionButton
            label="İlanı Yayınla"
            accessibilityLabel="İlanı yayınla"
            icon="document"
            disabled={!valid || insufficientFee}
            busy={publishing}
            onPress={publish}
            style={styles.publishButton}
          />
        </GuideTarget>
      ) : null}
      {selectedVehicle && (
        <PhotoStudioModal
          key={selectedVehicle.id}
          visible={studioOpen}
          onClose={() => setStudioOpen(false)}
          color={selectedVehicle.color}
          category={selectedVehicle.category ?? "automobile"}
          brand={selectedVehicle.brand}
          model={selectedVehicle.model}
          vehicleId={selectedVehicle.id}
          initialPhotos={photos}
          onPhotosTaken={(uris) => setPhotos(uris.slice(0, 4))}
          maxPhotos={4}
          galleryName={player.gallery?.name}
          galleryMonogram={player.gallery?.logoText}
          plateText={player.gallery?.plateText}
          galleryTier={getGalleryTier(player.level)}
          galleryCustomizationIds={player.gallery?.equippedCustomizationIds}
        />
      )}
    </KeyboardAvoidingView>
  );
}

function SectionHeader({ index, title }: { index: string; title: string }) {
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.step}>
        <Text style={styles.stepText}>{index}</Text>
      </View>
      <Text style={styles.sectionTitle}>{title}</Text>
    </View>
  );
}
function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.info}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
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
    fontSize: 14,
    fontWeight: "700",
    marginLeft: spacing.sm,
  },
  vehicleList: { gap: spacing.sm, paddingRight: spacing.lg },
  vehicleSelector: { flexDirection: "row", alignItems: "center", minHeight: 56, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.surface },
  vehicleSelectorCopy: { flex: 1 },
  vehicleSelectorTitle: { color: colors.ink, fontSize: 13, fontWeight: "900" },
  vehicleSelectorMeta: { color: colors.muted, fontSize: 9, marginTop: 2 },
  vehicleSelectorPlaceholder: { color: colors.brandBlue, fontSize: 11, fontWeight: "800" },
  vehicleDropdown: { borderWidth: 1, borderTopWidth: 0, borderColor: colors.border, backgroundColor: colors.surface },
  vehicleEmpty: { color: colors.muted, fontSize: 10, padding: spacing.lg, textAlign: "center" },
  vehicleRow: { flexDirection: "row", alignItems: "center", minHeight: 52, paddingHorizontal: spacing.md, borderBottomWidth: 1, borderBottomColor: "#EEEEEE" },
  vehicleRowSelected: { backgroundColor: "#EEF5F8" },
  vehicleRowCopy: { flex: 1 },
  vehicleRowTitle: { color: colors.text, fontSize: 11, fontWeight: "800" },
  vehicleRowTrim: { color: colors.muted, fontSize: 9, fontWeight: "600" },
  vehicleRowMeta: { color: colors.muted, fontSize: 8, marginTop: 3 },
  vehicleCard: {
    width: 132,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  vehicleCardSelected: { borderWidth: 2, borderColor: colors.brandBlue },
  vehicleThumb: { width: "100%", height: 84, backgroundColor: "#E9EBEE" },
  vehicleThumbCanvas: { width: "100%", height: "100%" },
  vehicleCopy: { padding: spacing.sm },
  vehicleTitle: { color: colors.text, fontSize: 11, fontWeight: "700" },
  vehicleCategory: {
    color: colors.primaryDark,
    fontSize: 7,
    fontWeight: "900",
    marginBottom: 3,
    letterSpacing: 0.5,
  },
  vehicleMeta: { color: colors.muted, fontSize: 9, marginTop: 3 },
  vehicleId: {
    color: colors.brandBlue,
    fontSize: 7,
    fontWeight: "600",
    marginTop: 5,
  },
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
  textarea: { height: 100, paddingTop: spacing.md, textAlignVertical: "top" },
  feeWarning: { color: colors.primaryDark, fontWeight: "800" },
  galleryToggleRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm },
  galleryToggle: { flex: 1, minHeight: 40, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  galleryToggleActive: { borderColor: colors.brandBlue, backgroundColor: "#EEF5F8" },
  galleryToggleText: { color: colors.muted, fontSize: 10, fontWeight: "800" },
  galleryToggleTextActive: { color: colors.brandBlue, fontWeight: "900" },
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
  typeSwitcher: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.md,
    marginBottom: spacing.md,
  },
  typeOption: {
    flex: 1,
    paddingVertical: spacing.md,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  typeOptionActive: {
    borderColor: colors.brandBlue,
    backgroundColor: "#EEF5F8",
  },
  typeOptionText: { color: colors.muted, fontSize: 11, fontWeight: "700" },
  typeOptionTextActive: { color: colors.brandBlue, fontWeight: "800" },
  assetRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginBottom: spacing.sm,
  },
  assetMark: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
  },
  assetMarkText: { color: colors.brandBlue, fontSize: 11, fontWeight: "900" },
  assetCopy: { flex: 1, marginLeft: spacing.md },
  assetTitle: { color: colors.ink, fontSize: 11, fontWeight: "800" },
  assetMeta: { color: colors.muted, fontSize: 8, marginTop: 3 },
  assetButton: {
    paddingHorizontal: 10,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brandBlue,
    marginLeft: 5,
  },
  assetButtonText: { color: colors.surface, fontSize: 9, fontWeight: "900" },
  assetButtonAlt: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.brandBlue,
  },
  assetButtonAltText: {
    color: colors.brandBlue,
    fontSize: 9,
    fontWeight: "900",
  },
  assetEmpty: {
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginBottom: spacing.sm,
  },
  assetEmptyText: { color: colors.muted, fontSize: 9, lineHeight: 14 },
  adminCard: {
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    marginTop: spacing.xxl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: colors.surface,
  },
  adminIcon: {
    width: 38,
    height: 38,
    borderWidth: 1,
    borderColor: "#D5E2E9",
    backgroundColor: "#F5F9FB",
    alignItems: "center",
    justifyContent: "center",
  },
  adminCopy: { flex: 1, marginLeft: spacing.md },
  adminTitle: { color: colors.ink, fontSize: 11, fontWeight: "700" },
  adminText: { color: colors.muted, fontSize: 9, marginTop: 3 },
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
