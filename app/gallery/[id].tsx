import { modularGalleryEnabled } from '@/shared/galleryBuildingRelease';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { AppModal as Modal } from '@/components/ui/AppModal';
import { reviewTagLabel } from '@/data/reputation';
import { useSafeRouter } from '@/lib/navigation';
import { useLocalSearchParams } from "expo-router";
import { useGo } from "@/lib/useGo";
import { Platform, Pressable, ScrollView, FlatList, StyleSheet, useWindowDimensions, View } from "react-native";
import { LocalizedText as Text } from "@/components/ui/LocalizedText";

import { AppIcon } from "@/components/ui/AppIcon";
import { PlayerAvatar } from "@/components/ui/PlayerAvatar";
import { BadgeChip } from "@/components/ui/BadgeChip";
import type { AvatarStyle, ProfileFrame } from '@/types/player';
import { VehiclePhoto } from "@/components/ui/VehiclePhoto";
import { ListingCard } from "@/components/ui/ListingCard";
import { MarketHeader } from "@/components/ui/MarketHeader";
import { ScreenState } from '@/components/ui/ScreenState';
import { GalleryScene } from "@/components/3d/GalleryScene";
import { GalleryTiersPreview } from "@/components/gallery/GalleryTiersPreview";
import { vehicleModelSlug } from "@/data/catalog";
import { useVehicleModelSources, useVehicleModelUrls } from "@/hooks/useVehicleModel";
import { WebViewGalleryViewer } from "@/components/3d/WebViewGalleryViewer";
import { useEffect, useState } from "react";
import { usePowerState } from "expo-battery";

import { SafeAreaView } from "react-native-safe-area-context";
import { useIsFocused } from "@/hooks/useIsFocused";
import { colors, spacing, radius } from "@/constants/theme";
import { usePublicProfile, usePreviousGarageContestWinner, useToggleFollowMutation, useToggleBlockMutation, usePlayerReviews } from "@/hooks/api";
import { useSellerActiveListingCount, useSellerListingsPaged, useSellerBrands, useVehiclesByIds } from "@/hooks/useMarketData";
import { ContentReportButton } from "@/components/ui/ReportDialog";
import { LocalizedAlert as Alert } from "@/lib/localizedAlert";
import { confirmFollowToggle } from "@/lib/followConfirm";
import { MAX_SHOWCASE_VEHICLES } from "@/shared/showcase";
import { useMinuteNow } from "@/hooks/useClockRefresh";
import { followerCountForDisplay } from "@/lib/profileStats";
import { errorMessage } from "@/lib/errors";

export default function GalleryProfileScreen() {
  const { width: screenWidth } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const champion = usePreviousGarageContestWinner();
  const isWeeklyChampion = Boolean(champion && champion.winnerPlayerId === id);
  const router = useSafeRouter();
  const go = useGo();
  const profile = usePublicProfile(id);
  const toggleFollowPlayer = useToggleFollowMutation();
  const toggleBlockPlayer = useToggleBlockMutation();
  const reviews = usePlayerReviews(id);
  const promotionNow = useMinuteNow();

  const showcaseIds = (profile?.showcaseVehicleIds ?? []).slice(0, MAX_SHOWCASE_VEHICLES);
  const vehicles = useVehiclesByIds(showcaseIds);
  const isOwn = profile?.isSelf ?? false;
  const gallery = profile?.gallery;
  const garageVehicles = useVehiclesByIds(modularGalleryEnabled && gallery?.garageVehicleId ? [gallery.garageVehicleId] : []);
  const garageVehicle = garageVehicles.find(vehicle => vehicle.currentOwner.id === id);
  const garageUrls = useVehicleModelUrls(modularGalleryEnabled && Platform.OS !== 'web' && garageVehicle ? [garageVehicle.model3d ?? vehicleModelSlug(garageVehicle.brand, garageVehicle.model)] : []);
  const isFollowing = profile?.isFollowing ?? false;
  const [showTiersModal, setShowTiersModal] = useState(false);
  const [collection, setCollection] = useState<
    "all" | "new" | "rare" | "consignment"
  >("all");
  const [filterBrand, setFilterBrand] = useState("Tümü");

  const uniqueBrands = useSellerBrands(id as string);

  const { items: displayListings, loadMore, canLoadMore } = useSellerListingsPaged(id, filterBrand, collection, 20);
  const activeListingCount = useSellerActiveListingCount(id, filterBrand, collection);

  const isFocused = useIsFocused();
  const powerState = usePowerState();
  const lowPower3D = powerState.lowPowerMode || (powerState.batteryLevel >= 0 && powerState.batteryLevel < 0.2);
  const [visibleModelCount, setVisibleModelCount] = useState(1);
  // 3D hero'ya dokunulurken sayfanın (FlatList) kaymasını engelle. (Erken return'lerden
  // ÖNCE tanımlı olmalı — rules-of-hooks; aksi halde release'de "hooks" hatası verir.)
  const [heroActive, setHeroActive] = useState(false);

  // Vitrin araçlarının 3D kaynakları (erken return'lerden önce — rules-of-hooks).
  // Profil ve galeri vitrini sunucuyla aynı sabit üst sınıra sahiptir.
  const showcaseForModels = showcaseIds
    .map((vehicleId) => vehicles.find((vehicle) => vehicle.id === vehicleId))
    .filter((vehicle) => vehicle?.currentOwner.id === id)
    .slice(0, MAX_SHOWCASE_VEHICLES);
  const stagedShowcase = showcaseForModels.slice(0, lowPower3D ? 1 : visibleModelCount);
  const showcaseSlugs = stagedShowcase.map((vehicle) => vehicle?.model3d ?? vehicleModelSlug(vehicle?.brand, vehicle?.model));
  const showcaseSources = useVehicleModelSources(Platform.OS === "web" ? showcaseSlugs : []); // web r3f (yerel dosya)
  const showcaseUrls = useVehicleModelUrls(Platform.OS === "web" ? [] : showcaseSlugs); // native WebView (Convex URL)

  useEffect(() => {
    if (!isFocused || lowPower3D) {
      setVisibleModelCount(1);
      return;
    }
    setVisibleModelCount(1);
    const second = setTimeout(() => setVisibleModelCount(2), 600);
    const third = setTimeout(() => setVisibleModelCount(3), 1_200);
    return () => { clearTimeout(second); clearTimeout(third); };
  }, [isFocused, lowPower3D, showcaseForModels.length]);

  if (
    profile &&
    !profile.isSelf &&
    (profile.isBlocked || profile.blockedByProfile)
  )
    return (
      <ScreenSafeArea style={styles.screen}>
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
              onPress={() => go(`/player/${id}`)}
              style={styles.secondaryAction}
            >
              <Text style={styles.secondaryActionText}>
                Engeli oyuncu profilinden kaldır
              </Text>
              <AppIcon name="right" size={13} color={colors.subtle} />
            </Pressable>
          ) : null}
        </View>
      </ScreenSafeArea>
    );
  if (id && profile === undefined)
    return (
      <ScreenSafeArea style={styles.screen}>
        <MarketHeader title="Galeri Profili" compact onBack={() => router.back()} />
        <ScreenState kind="loading" title="Galeri yükleniyor" />
      </ScreenSafeArea>
    );
  if (!profile || !gallery)
    return (
      <ScreenSafeArea style={styles.screen}>
        <MarketHeader
          title="Galeri Profili"
          compact
          onBack={() => router.back()}
        />
        <View style={styles.missing}>
          <Text style={styles.missingTitle}>Galeri bulunamadı.</Text>
        </View>
      </ScreenSafeArea>
    );
  const ownerProfile = profile;
  const showcase = showcaseIds
    .map((vehicleId) => vehicles.find((vehicle) => vehicle.id === vehicleId))
    .filter((vehicle) => vehicle?.currentOwner.id === id);
  const rating = (ownerProfile as any)?.rating ?? 5.0;

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title={gallery?.name ?? "Galeri"} compact onBack={() => router.back()} />
      <FlatList
        data={displayListings}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        scrollEnabled={!heroActive}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <>
            <View
              style={[
                styles.hero,
                gallery?.theme === "midnight" && styles.heroMidnight,
                gallery?.theme === "heritage" && styles.heroHeritage,
              ]}
            >
              <View
                style={StyleSheet.absoluteFill}
                onTouchStart={() => setHeroActive(true)}
                onTouchEnd={() => setHeroActive(false)}
                onTouchCancel={() => setHeroActive(false)}
              >
            {/* 3D (expo-gl) native release'de çöküyor; yalnızca web'de render edilir.
                Native'de galeri logosu ile sade bir hero gösterilir. */}
            {Platform.OS === "web" ? (
            <GalleryScene
              buildingState={gallery}
              isFocused={isFocused}
              lowPower3D={lowPower3D}
              tier={((ownerProfile as any).gallery?.benefits?.tier ?? 1)}
              name={gallery.name}
              monogram={gallery.logoText}
              customizationIds={gallery.equippedCustomizationIds ?? []}
              stagedShowcase={stagedShowcase}
              showcaseSources={showcaseSources}
              showcaseCount={showcaseForModels.length}
            />
            ) : (
              <WebViewGalleryViewer
                buildingState={gallery}
                garageUrl={garageUrls[0]}
                garageCategory={garageVehicle?.category}
                carUrls={showcaseUrls.filter((u): u is string => !!u)}
                carCategories={stagedShowcase.filter((_, index) => !!showcaseUrls[index]).map((vehicle) => vehicle?.category ?? 'automobile')}
                galleryName={gallery.name}
                monogram={gallery.logoText}
                tier={((ownerProfile as any).gallery?.benefits?.tier ?? 1)}
                customizationIds={gallery.equippedCustomizationIds ?? []}
              />
            )}
            <View style={styles.heroOverlay} pointerEvents="none" />
          </View>
        </View>

        {/* Profil Bilgileri (Hero'dan taşındı) */}
        <View style={styles.profileInfo}>
          <View style={styles.profileHeader}>
            <View style={styles.logo}>
              <Text style={styles.logoText}>{gallery.logoText ?? "SS"}</Text>
            </View>
            <PlayerAvatar style={profile.avatarStyle as AvatarStyle} frame={profile.profileFrame as ProfileFrame} size={46} />
            <View style={styles.profileTexts}>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
              >
                {isWeeklyChampion ? <Text style={styles.championCrown}>♛</Text> : null}
                <Text style={styles.galleryNameBlack}>{gallery.name}</Text>
                <Pressable
                  accessibilityLabel="Galeri Bilgisi"
                  onPress={() => setShowTiersModal(true)}
                >
                  <AppIcon name="info" size={16} color={colors.brandBlue} />
                </Pressable>
              </View>
              {isWeeklyChampion ? (
                <View style={styles.championBadge}>
                  <Text style={styles.championBadgeText}>♛ HAFTANIN GALERİSİ</Text>
                </View>
              ) : null}
              <View style={styles.ownerRowBlack}>
                {gallery.verified ? <AppIcon name="verified" size={14} color={colors.success} /> : null}
                <Text style={styles.ownerTextBlack}>
                  {profile.city}{gallery.trustScore !== undefined ? ` · Güven ${gallery.trustScore}` : ''}
                </Text>
              </View>
              <View style={styles.ownerRowBlack}>
                <Text style={styles.ownerTextBlack} numberOfLines={1}>{profile.displayName} · Sv {profile.level} {profile.levelTitle}</Text>
                <BadgeChip badgeId={profile.equippedBadgeId} showLabel={false} size={15} />
              </View>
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
                  onPress={() =>
                    confirmFollowToggle(isFollowing, gallery.name, () =>
                      toggleFollowPlayer({ targetPlayerId: id as any }).catch((error) =>
                        Alert.alert(
                          "Takip işlemi başarısız",
                          errorMessage(error),
                        ),
                      ),
                    )
                  }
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
              <Pressable accessibilityLabel="Galeriyi engelle" style={styles.secondaryAction} onPress={() => Alert.alert('Galeriyi engelle', 'Bu galerinin içerikleri gizlenecek ve takipleşme kaldırılacak.', [{ text: 'Vazgeç', style: 'cancel' }, { text: 'Engelle', style: 'destructive', onPress: () => { void toggleBlockPlayer({ targetPlayerId: id as any }).catch((error) => Alert.alert('Engellenemedi', errorMessage(error))); } }])}>
                <Text style={styles.secondaryActionText}>Galeriyi Engelle</Text>
              </Pressable>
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
          <Stat value={`${(ownerProfile as any).saleCount ?? 0}`} label="toplam satış" />
          <Stat
            value={`${followerCountForDisplay((ownerProfile as any).followerCount ?? 0)}`}
            label="takipçi"
          />
          <Stat value={`${activeListingCount ?? displayListings.length}`} label="aktif ilan" />
        </View>
        {reviews.length > 0 ? <View style={{ padding: spacing.lg, gap: spacing.sm }}>
          <Text style={styles.sectionTitle}>Müşteri Değerlendirmeleri</Text>
          {reviews.slice(0, 3).map((review) => <View key={review.id} style={{ padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
            <Text style={{ color: colors.ink, fontWeight: '700', fontSize: 12 }}>{review.reviewerName} · {'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</Text>
            <Text style={{ color: colors.muted, fontSize: 11, marginTop: 5 }}>{review.tagIds.map((tagId) => reviewTagLabel(tagId as any)).join(' · ')}</Text>
          </View>)}
        </View> : null}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Vitrin Araçları</Text>
          <Text style={styles.sectionCount}>
            {showcase.length}/{MAX_SHOWCASE_VEHICLES}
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
                  onPress={() => go(`/vehicle/${vehicle.id}`)}
                  style={styles.showcaseCard}
                >
                  <View pointerEvents="none" style={styles.showcaseCanvas}>
                    <VehiclePhoto photoUrls={vehicle.photoUrls} label={vehicle.categoryLabel} style={{ height: "100%" }} />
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
            <View style={[styles.emptyShowcase, { width: Math.max(0, screenWidth - spacing.lg * 2) }]}>
              <Text style={styles.emptyText}>Vitrinde araç bulunmuyor.</Text>
            </View>
          )}
        </ScrollView>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Galeri Koleksiyonları</Text>
          <Text style={styles.sectionCount}>{activeListingCount ?? displayListings.length}</Text>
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

        {/* Brand Filters - Stylized as chips */}
        <View style={styles.filterSection}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterScrollContent}
          >
            <Pressable
              onPress={() => setFilterBrand("Tümü")}
              style={[
                styles.filterChip,
                filterBrand === "Tümü" && styles.filterChipActive,
              ]}
            >
              <Text
                style={[
                  styles.filterChipText,
                  filterBrand === "Tümü" && styles.filterChipTextActive,
                ]}
              >
                Tümü
              </Text>
            </Pressable>

            {uniqueBrands.map((brand) => (
              <Pressable
                key={brand}
                onPress={() => setFilterBrand(brand)}
                style={[
                  styles.filterChip,
                  filterBrand === brand && styles.filterChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    filterBrand === brand && styles.filterChipTextActive,
                  ]}
                >
                  {brand}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
        </>
        }
        onEndReached={() => {
          if (canLoadMore) loadMore(20);
        }}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          <View style={styles.emptyListings}>
            <Text style={styles.emptyText}>
              Bu koleksiyonda/markada aktif ilan bulunmuyor.
            </Text>
          </View>
        }
        renderItem={({ item: listing }) => (
          <ListingCard
            key={listing.id}
            listing={listing}
            horizontal
            now={promotionNow}
            onPress={() => go(`/listing/${listing.id}`)}
            onEdit={isOwn ? () => router.push(`/listing/edit/${listing.id}`) : undefined}
          />
        )}
      />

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
          <GalleryTiersPreview currentTier={((ownerProfile as any).gallery?.benefits?.tier ?? 1)} />
        </SafeAreaView>
      </Modal>
    </ScreenSafeArea>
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
  heroStatic: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  heroStaticBadge: {
    width: 84,
    height: 84,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.5)",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.25)",
  },
  heroStaticMonogram: {
    color: "#FFFFFF",
    fontSize: 34,
    fontWeight: "900",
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
  championCrown: { color: "#C69A2E", fontSize: 18, fontWeight: "900" },
  championBadge: {
    alignSelf: "flex-start",
    marginTop: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    backgroundColor: "#FFF4D6",
    borderWidth: 1,
    borderColor: "#E4C766",
  },
  championBadgeText: { color: "#9A6E00", fontSize: 9, fontWeight: "900", letterSpacing: 0.5 },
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
  collectionText: { color: colors.muted, fontSize: 10, fontWeight: "800" },
  collectionTextActive: { color: colors.brandBlue },

  filterSection: {
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    marginBottom: spacing.sm,
  },
  filterScrollContent: {
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  filterChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: "#F4F8FA",
    borderWidth: 1,
    borderColor: "transparent",
  },
  filterChipActive: {
    backgroundColor: colors.brandBlue,
    borderColor: colors.brandBlue,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.muted,
  },
  filterChipTextActive: {
    color: "#fff",
  },
  pagination: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.md, marginVertical: spacing.lg, marginHorizontal: spacing.lg },
  pageButton: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border },
  pageButtonDisabled: { opacity: 0.5 },
  pageButtonText: { color: colors.brandBlue, fontSize: 14, fontWeight: '600' },
  pageText: { color: colors.ink, fontSize: 13, fontWeight: '600' },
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
