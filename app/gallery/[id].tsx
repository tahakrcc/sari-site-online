import { useLocalSearchParams, useRouter } from "expo-router";
import { Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { LocalizedText as Text } from "@/components/ui/LocalizedText";

import { AppIcon } from "@/components/ui/AppIcon";
import { VehiclePhoto } from "@/components/ui/VehiclePhoto";
import { ListingCard } from "@/components/ui/ListingCard";
import { MarketHeader } from "@/components/ui/MarketHeader";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { StudioEnvironment } from "@/components/3d/StudioEnvironment";
import {
  GalleryBuilding,
  getGalleryTier,
} from "@/components/3d/GalleryBuilding";
import { GalleryTiersPreview } from "@/components/gallery/GalleryTiersPreview";
import { VehicleModel } from "@/components/3d/VehicleModel";
import { vehicleModelSlug, vehicleModelYaw, GALLERY_CAR_HEADING } from "@/data/catalog";
import { useVehicleModelSources } from "@/hooks/useVehicleModel";
import { useState, Suspense } from "react";
import { Modal, SafeAreaView } from "react-native";
import { useIsFocused } from "@/hooks/useIsFocused";
import { colors, spacing } from "@/constants/theme";
import { usePublicProfile, useToggleFollowMutation } from "@/hooks/api";
import { useAllListings, useAllVehicles } from "@/hooks/useMarketData";
import { ContentReportButton } from "@/components/ui/ReportDialog";
import { LocalizedAlert as Alert } from "@/lib/localizedAlert";

// Vitrin araçlarının sergileme açısı (galeri cephesine dönük, hafif çapraz) — ortak sabit.
const SHOWCASE_HEADING = GALLERY_CAR_HEADING;

export default function GalleryProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const profile = usePublicProfile(id);
  const toggleFollowPlayer = useToggleFollowMutation();
  const listings = useAllListings().filter(
    (listing) => listing.sellerId === id,
  );
  const vehicles = useAllVehicles();
  const isOwn = profile?.isSelf ?? false;
  const gallery = profile?.gallery;
  const isFollowing = profile?.isFollowing ?? false;
  const [showTiersModal, setShowTiersModal] = useState(false);
  const [collection, setCollection] = useState<
    "all" | "new" | "rare" | "consignment"
  >("all");
  const isFocused = useIsFocused();

  // Vitrin araçlarının 3D kaynakları (erken return'lerden önce — rules-of-hooks).
  // Galeri cephesinde 3D sergilenen araçlar. Vitrindeki tüm araçlar (en fazla 6)
  // gösterilir; 3D sahne çok kalabalıklaşmasın diye üst sınır 6'dır.
  const showcaseForModels = (profile?.showcaseVehicleIds ?? [])
    .map((vehicleId) => vehicles.find((vehicle) => vehicle.id === vehicleId))
    .filter((vehicle) => vehicle?.currentOwner.id === id)
    .slice(0, 6);
  const showcaseSources = useVehicleModelSources(
    showcaseForModels.map((vehicle) => vehicle?.model3d ?? vehicleModelSlug(vehicle?.brand, vehicle?.model)),
  );

  if (
    profile &&
    !profile.isSelf &&
    (profile.isBlocked || profile.blockedByProfile)
  )
    return (
      <View style={styles.screen}>
        <MarketHeader
          title="Galeri Profili"
          compact
          onBack={() => router.back()}
        />
        <View style={styles.missing}>
          <AppIcon name="shield" size={34} color={colors.subtle} />
          <Text style={styles.missingTitle}>
            Bu galeri engelleme nedeniyle gizlendi.
          </Text>
          {profile.isBlocked ? (
            <Pressable
              onPress={() => router.push(`/player/${id}`)}
              style={styles.secondaryAction}
            >
              <Text style={styles.secondaryActionText}>
                Engeli oyuncu profilinden kaldır
              </Text>
              <AppIcon name="right" size={13} color={colors.subtle} />
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  if (!profile || !gallery)
    return (
      <View style={styles.screen}>
        <MarketHeader
          title="Galeri Profili"
          compact
          onBack={() => router.back()}
        />
        <View style={styles.missing}>
          <Text style={styles.missingTitle}>Galeri bulunamadı.</Text>
        </View>
      </View>
    );
  const owner = profile;
  const showcase = owner.showcaseVehicleIds
    .map((vehicleId) => vehicles.find((vehicle) => vehicle.id === vehicleId))
    .filter((vehicle) => vehicle?.currentOwner.id === id);
  const rating = owner.rating;
  const displayListings =
    collection === "rare"
      ? listings.filter(
          (listing) => listing.rarity && listing.rarity !== "standard",
        )
      : collection === "consignment"
        ? listings.filter((listing) => listing.isConsignment)
        : collection === "new"
          ? [...listings]
              .sort(
                (a, b) =>
                  Date.parse(b.publishedAt ?? "") -
                  Date.parse(a.publishedAt ?? ""),
              )
              .slice(0, 6)
          : listings;

  return (
    <View style={styles.screen}>
      <MarketHeader title={gallery.name} compact onBack={() => router.back()} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            styles.hero,
            gallery.theme === "midnight" && styles.heroMidnight,
            gallery.theme === "heritage" && styles.heroHeritage,
          ]}
        >
          <View style={StyleSheet.absoluteFill}>
            <Canvas
              frameloop={isFocused ? "always" : "never"}
              camera={{ position: [-8, 6, 14], fov: 45 }}
            >
              <ambientLight intensity={0.5} />
              <directionalLight position={[5, 10, 5]} intensity={1.5} />
              <Suspense fallback={null}>
                <GalleryBuilding
                  tier={getGalleryTier(owner.level)}
                  name={gallery.name}
                  monogram={gallery.logoText}
                  customizationIds={gallery.equippedCustomizationIds ?? []}
                />

                {/* Vitrin Araçları — 3D modeller Convex'ten */}
                {showcaseForModels.map((v, i) => {
                  const source = showcaseSources[i];
                  if (!v || !source) return null;
                  // Araçları cephe boyunca ortala (adet ne olursa olsun simetrik dizilir).
                  const xPos = (i - (showcaseForModels.length - 1) / 2) * 4.5;
                  return (
                    <group
                      key={v.id}
                      position={[xPos, 0, 2]}
                      rotation={[0, SHOWCASE_HEADING, 0]}
                    >
                      <VehicleModel source={source} category={v.category} headingOffset={vehicleModelYaw(v.model3d ?? vehicleModelSlug(v.brand, v.model))} />
                    </group>
                  );
                })}

                <StudioEnvironment />
              </Suspense>
              <OrbitControls
                enableZoom={false}
                enablePan={false}
                autoRotate
                autoRotateSpeed={1.5}
                maxPolarAngle={Math.PI / 2 - 0.05}
              />
            </Canvas>
            <View style={styles.heroOverlay} pointerEvents="none" />
          </View>
        </View>

        {/* Profil Bilgileri (Hero'dan taşındı) */}
        <View style={styles.profileInfo}>
          <View style={styles.profileHeader}>
            <View style={styles.logo}>
              <Text style={styles.logoText}>{gallery.logoText ?? "SS"}</Text>
            </View>
            <View style={styles.profileTexts}>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
              >
                <Text style={styles.galleryNameBlack}>{gallery.name}</Text>
                <Pressable
                  accessibilityLabel="Galeri Bilgisi"
                  onPress={() => setShowTiersModal(true)}
                >
                  <AppIcon name="info" size={16} color={colors.brandBlue} />
                </Pressable>
              </View>
              <Pressable
                accessibilityLabel={`${owner.displayName} oyuncu profilini aç`}
                onPress={() => router.push(`/player/${owner.id}`)}
                style={styles.ownerRowBlack}
              >
                {gallery.verified ? (
                  <AppIcon name="verified" size={14} color={colors.success} />
                ) : null}
                <Text style={styles.ownerTextBlack}>
                  {owner.displayName} · @{owner.username}
                  {gallery.trustScore !== undefined
                    ? ` · Güven ${gallery.trustScore}`
                    : ""}
                </Text>
                <AppIcon name="right" size={13} color={colors.subtle} />
              </Pressable>
            </View>
          </View>
          <Text style={styles.descriptionBlack}>{gallery.description}</Text>
          {gallery.announcement ? (
            <View style={styles.announcement}>
              <AppIcon name="bell" size={14} color={colors.brandBlue} />
              <Text style={styles.announcementText}>
                {gallery.announcement}
              </Text>
            </View>
          ) : null}

          {isOwn ? (
            <>
              <Pressable
                accessibilityLabel="Galeriyi düzenle"
                onPress={() => router.push("/gallery/manage")}
                style={styles.heroButtonDark}
              >
                <Text style={styles.heroButtonTextDark}>Galeriyi Düzenle</Text>
              </Pressable>
              <Pressable
                accessibilityLabel="Galeri kontrol merkezini aç"
                onPress={() => router.push("/gallery/dashboard")}
                style={styles.secondaryAction}
              >
                <AppIcon name="document" size={15} color={colors.brandBlue} />
                <Text style={styles.secondaryActionText}>
                  Kontrol Merkezi · analiz, ilan ve fırsatlar
                </Text>
                <AppIcon name="right" size={13} color={colors.subtle} />
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.buttonRow}>
                <Pressable
                  accessibilityLabel={isFollowing ? "Galeriyi takipten çık" : "Galeriyi takip et"}
                  onPress={() => {
                    toggleFollowPlayer({ targetPlayerId: id as any }).catch((error) =>
                      Alert.alert(
                        "Takip işlemi başarısız",
                        error instanceof Error ? error.message : "İşlem tamamlanamadı.",
                      ),
                    );
                  }}
                  style={[styles.rowButton, styles.followButton, isFollowing && styles.heroButtonFollowing]}
                >
                  <Text style={[styles.heroButtonTextDark, isFollowing && styles.heroButtonTextFollowing]}>
                    {isFollowing ? "Takipte" : "Takip Et"}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityLabel="Bu galeriye araç sat veya konsinye ver"
                  onPress={() => router.push({ pathname: "/gallery/sell", params: { galleryId: id } })}
                  style={[styles.rowButton, styles.sellButton]}
                >
                  <AppIcon name="rare" size={14} color={colors.brandBlue} />
                  <Text style={styles.sellButtonText}>Araç Sat</Text>
                </Pressable>
              </View>
              <ContentReportButton
                targetType="gallery"
                targetPlayerId={id}
                style={styles.reportButton}
                textStyle={styles.reportButtonText}
              />
            </>
          )}
        </View>

        <View style={styles.stats}>
          <Stat value={rating.toFixed(1)} label="yıldız" />
          <Stat value={`${owner.saleCount}`} label="toplam satış" />
          <Stat
            value={`${owner.followerCount + (!isOwn && isFollowing ? 1 : 0)}`}
            label="takipçi"
          />
          <Stat value={`${listings.length}`} label="aktif ilan" />
        </View>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Vitrin Araçları</Text>
          <Text style={styles.sectionCount}>
            {showcase.length}/{gallery.benefits?.showcaseSlots ?? 3}
          </Text>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.showcase}
        >
          {showcase.map(
            (vehicle) =>
              vehicle && (
                <Pressable
                  key={vehicle.id}
                  onPress={() => router.push(`/vehicle/${vehicle.id}`)}
                  style={styles.showcaseCard}
                >
                  <View pointerEvents="none" style={styles.showcaseCanvas}>
                    <VehiclePhoto photoUrls={vehicle.photoUrls} label={vehicle.categoryLabel} />
                  </View>
                  <View style={styles.showcaseCopy}>
                    <Text style={styles.vehicleName}>
                      {vehicle.brand} {vehicle.model}
                    </Text>
                    <Text style={styles.vehicleMeta}>
                      {vehicle.specialName ?? vehicle.trim}
                    </Text>
                  </View>
                </Pressable>
              ),
          )}
          {showcase.length === 0 && (
            <View style={styles.emptyShowcase}>
              <Text style={styles.emptyText}>Vitrinde araç bulunmuyor.</Text>
            </View>
          )}
        </ScrollView>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Galeri Koleksiyonları</Text>
          <Text style={styles.sectionCount}>{displayListings.length}</Text>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.collections}
        >
          {(
            [
              { id: "all", label: "Tüm ilanlar" },
              { id: "new", label: "Yeni gelenler" },
              { id: "rare", label: "Nadir araçlar" },
              { id: "consignment", label: "Konsinye" },
            ] as const
          ).map((item) => (
            <Pressable
              key={item.id}
              onPress={() => setCollection(item.id)}
              style={[
                styles.collectionChip,
                collection === item.id && styles.collectionChipActive,
              ]}
            >
              <Text
                style={[
                  styles.collectionText,
                  collection === item.id && styles.collectionTextActive,
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        <View style={styles.listings}>
          {displayListings.map((listing) => (
            <ListingCard
              key={listing.id}
              listing={listing}
              horizontal
              onPress={() => router.push(`/listing/${listing.id}`)}
            />
          ))}
          {displayListings.length === 0 && (
            <View style={styles.emptyListings}>
              <Text style={styles.emptyText}>
                Bu koleksiyonda aktif ilan bulunmuyor.
              </Text>
            </View>
          )}
        </View>
      </ScrollView>

      <Modal
        visible={showTiersModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowTiersModal(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.surface }}>
          <MarketHeader
            title="Galeri Gelişimi"
            compact
            onBack={() => setShowTiersModal(false)}
          />
          <GalleryTiersPreview currentTier={getGalleryTier(owner.level)} />
        </SafeAreaView>
      </Modal>
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: spacing.xxxl },
  hero: { height: 260, overflow: "hidden", backgroundColor: colors.brandBlue },
  heroMidnight: { backgroundColor: "#25202B" },
  heroHeritage: { backgroundColor: "#5B4931" },
  heroOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.1)",
  },
  infoButton: {
    position: "absolute",
    bottom: spacing.md,
    right: spacing.md,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.9)",
    alignItems: "center",
    justifyContent: "center",
    ...Platform.select({
      web: { boxShadow: "0 2px 3px rgba(0,0,0,0.2)" },
      default: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.2,
        shadowRadius: 3,
        elevation: 4,
      },
    }),
  },
  profileInfo: {
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  profileHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  logo: {
    width: 52,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: colors.ink,
  },
  logoText: { color: colors.primary, fontSize: 13, fontWeight: "900" },
  profileTexts: { flex: 1 },
  galleryNameBlack: { color: colors.ink, fontSize: 18, fontWeight: "900" },
  ownerRowBlack: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 2,
  },
  ownerTextBlack: { color: colors.muted, fontSize: 10, fontWeight: "600" },
  descriptionBlack: {
    color: colors.ink,
    fontSize: 11,
    lineHeight: 16,
    marginTop: spacing.md,
  },
  announcement: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    marginTop: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
  },
  announcementText: {
    flex: 1,
    color: colors.info,
    fontSize: 9,
    lineHeight: 14,
  },
  heroButtonDark: {
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing.lg,
    backgroundColor: colors.brandBlue,
    borderRadius: 4,
  },
  heroButtonTextDark: {
    color: colors.surface,
    fontSize: 11,
    fontWeight: "800",
  },
  heroButtonFollowing: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  heroButtonTextFollowing: { color: colors.ink },
  buttonRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.lg },
  rowButton: {
    flex: 1,
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 4,
  },
  followButton: { backgroundColor: colors.brandBlue },
  sellButton: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  sellButtonText: { color: colors.brandBlue, fontSize: 11, fontWeight: "800" },
  secondaryAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    height: 44,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  secondaryActionText: {
    flex: 1,
    color: colors.ink,
    fontSize: 10,
    fontWeight: "800",
  },
  reportButton: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  reportButtonText: { color: colors.danger, fontSize: 9, fontWeight: "800" },
  stats: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  stat: {
    flex: 1,
    minHeight: 66,
    alignItems: "center",
    justifyContent: "center",
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  statValue: { color: colors.ink, fontSize: 14, fontWeight: "900" },
  statLabel: { color: colors.muted, fontSize: 7, marginTop: 4 },
  sectionHeader: {
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    marginTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  sectionTitle: { flex: 1, color: colors.ink, fontSize: 12, fontWeight: "800" },
  sectionCount: { color: colors.brandBlue, fontSize: 8, fontWeight: "800" },
  showcase: { gap: spacing.sm, padding: spacing.lg },
  showcaseCard: {
    width: 132,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  showcaseCanvas: { height: 112, width: "100%", backgroundColor: "#E9EBEE" },
  showcaseCopy: { padding: spacing.sm },
  vehicleName: { color: colors.ink, fontSize: 10, fontWeight: "800" },
  vehicleMeta: { color: colors.muted, fontSize: 8, marginTop: 3 },
  emptyShowcase: {
    width: 358,
    height: 94,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  collections: {
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  collectionChip: {
    paddingHorizontal: spacing.md,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  collectionChipActive: {
    borderColor: colors.brandBlue,
    backgroundColor: "#EEF5F8",
  },
  collectionText: { color: colors.muted, fontSize: 8, fontWeight: "800" },
  collectionTextActive: { color: colors.brandBlue },
  listings: { gap: spacing.sm, padding: spacing.lg },
  emptyListings: {
    minHeight: 68,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  emptyText: { color: colors.muted, fontSize: 9 },
  missing: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
  },
  missingTitle: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: "700",
    marginTop: spacing.md,
    textAlign: "center",
  },
});
