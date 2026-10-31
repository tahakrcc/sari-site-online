import { useScreenNow } from '@/hooks/useScreenNow';
import { useSafeRouter } from '@/lib/navigation';
import { EmergencyNotice } from "@/components/ui/EmergencyNotice";
import { runtimeLocaleTag } from "@/lib/runtimeLocale";
import { localAsset } from "@/lib/localAsset";
import { vehicleModelSlug } from "@/data/catalog";
import { useModelUrl } from "@/hooks/useVehicleModel";

import { useLocalSearchParams } from "expo-router";
import { useGo } from "@/lib/useGo";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
  NativeSyntheticEvent,
  NativeScrollEvent,
  LayoutChangeEvent,
  useWindowDimensions,
} from "react-native";
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import * as Clipboard from 'expo-clipboard';
import { LocalizedText as Text } from "@/components/ui/LocalizedText";
import { lazy, Suspense, useEffect, useState, useRef } from "react";
import { Image } from 'expo-image';
import { getListingPreview } from '@/lib/listingPreview';
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppIcon } from "@/components/ui/AppIcon";
import { BrandIdentityMark } from "@/components/ui/BrandIdentityMark";
import { MarketHeader } from "@/components/ui/MarketHeader";
import { ReportButton } from "@/components/ui/ReportDialog";
import { FollowButton } from "@/components/ui/FollowButton";
import { PhotoWatermark } from "@/components/ui/PhotoWatermark";
import { VehiclePhoto } from "@/components/ui/VehiclePhoto";
import { SimilarListings } from "@/components/listing/SimilarListings";
const Vehicle3DModal = lazy(() => import('@/components/3d/Vehicle3DModal').then((module) => ({ default: module.Vehicle3DModal })));
import { BodyConditionSelector } from "@/components/vehicle/BodyConditionSelector";
import { SystemBuyerOfferCard, SystemBuyoutCard } from "@/components/vehicle/SystemBuyoutCard";
import { InspectionComparison } from "@/components/vehicle/InspectionComparison";
import { useInspectionTimers, inspectionRemainingMs } from "@/store/inspection";
import { createOriginalBodyCondition } from "@/types/market";
import { colors, radius, spacing } from "@/constants/theme";
import { formatMileage, formatPrice } from "@/data/mock";
import {
  useAnyListing,
  useListingMutations,
  useMyPriceAlertForListing,
  useIsFavoriteListing,
  useInspectionPermission,
  useMyInspectionForListing,
  usePreviousGarageContestWinner,
  usePublicProfile,
  useRecordListingViewMutation,
  useSharedReport,
  useWatchlistMutations,
} from "@/hooks/api";
import { PlayerAvatar } from "@/components/ui/PlayerAvatar";
import { BadgeChip } from "@/components/ui/BadgeChip";
import { useListingById, useListingByIdRaw } from "@/hooks/useMarketData";
import { usePlayerStore } from "@/store/player";
import { VehicleRarity } from "@/types/vehicle";
import { categoryMeta } from "@/data/categories";
import { GuideTarget } from "@/components/tutorial/GuideTargets";
import { logBackgroundError, notifyActionError } from "@/lib/errors";

export default function ListingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const router = useSafeRouter();
  const go = useGo();
  const activeListingRaw = useListingByIdRaw(id);
  const activeListing = activeListingRaw ?? undefined;
  const activeResolved = activeListingRaw !== undefined; // aktif ilan sorgusu kesinleşti mi
  const weeklyWinner = usePreviousGarageContestWinner();
  const isChampion = Boolean(activeListing && weeklyWinner && (activeListing.listedByGalleryId ?? activeListing.sellerId) === weeklyWinner.winnerPlayerId);
  // getAny yalnız aktif ilan kesin biçimde YOK olduğunda çalışır; aksi halde
  // yavaş bağlantıda gereksiz ikinci sorgu ve yanlış "kapalı" durumu oluşmaz.
  const anyListing = useAnyListing(activeResolved && !activeListing ? id : undefined);
  const listing =
    activeListing ??
    (anyListing as unknown as typeof activeListing) ??
    undefined;
  // Resolve the small model metadata while the listing details are on screen.
  // The large 3D file itself is still fetched only when the viewer opens.
  const modelSlug = listing?.model3d ?? (listing ? vehicleModelSlug(listing.brand, listing.model) : undefined);
  useModelUrl(modelSlug);
  // Yükleniyor: aktif sorgu beklemede ya da (aktif yok ama) getAny beklemede.
  const detailLoading = activeListingRaw === undefined
    || (activeResolved && !activeListing && anyListing === undefined);
  const closedStatus = !activeListing && anyListing?.status === "closed"
    ? (anyListing.availabilityStatus === "sold" ? "sold" : "removed")
    : undefined;
  const isClosed = Boolean(closedStatus);
  const playerId = usePlayerStore((state) => state.player.id);
  const myReport = useMyInspectionForListing(id);
  const inspectionDone = Boolean(myReport && !myReport.isExpired);
  const inspectionPermission = useInspectionPermission(id);
  const inspectionActionLabel = inspectionDone ? 'Raporu Gör'
    : listing?.sellerType === 'player' && listing.sellerId !== playerId
      ? inspectionPermission === 'pending' ? 'Yanıt Bekleniyor'
        : inspectionPermission === 'denied' ? 'İzin Reddedildi'
          : inspectionPermission === 'approved' ? 'Ekspertiz' : 'İzin İste'
      : 'Ekspertiz';
  // Ekspertiz sürüyorsa butonda kalan süreyi akıt (süre arka planda store'da işler).
  const inspectionActive = useInspectionTimers((s) => s.active)[id ?? ""];
  const inspNow = useScreenNow(500, Boolean(inspectionActive));
  const inspRemainingSec = Math.ceil(inspectionRemainingMs(inspectionActive, inspNow) / 1000);
  const isFavorite = useIsFavoriteListing(id);
  const priceAlertForListing = useMyPriceAlertForListing(id);
  const priceAlert = priceAlertForListing && priceAlertForListing.active ? priceAlertForListing : undefined;
  const { toggleFavorite } = useWatchlistMutations();
  const sharedReport = useSharedReport(id);
  const { setInspectionShared: setShared } = useListingMutations();
  const recordListingView = useRecordListingViewMutation();
  const declaration = listing?.sellerDeclaration;
  const showsBodyCondition = Boolean(
    listing &&
      ["automobile", "suv", "electric", "classic", "commercial", "caravan", "scrap"].includes(
        listing.category ?? "automobile",
      ),
  );
  // Satıcı kartında gerçek avatar + çerçeve göstermek için profilini çek (sistem hariç).
  const sellerProfileId = listing?.listedByGalleryId ?? listing?.sellerId;
  const sellerProfile = usePublicProfile(
    sellerProfileId && !sellerProfileId.startsWith("system-") ? sellerProfileId : undefined,
  );
  const category = listing
    ? categoryMeta(listing.category)
    : categoryMeta("automobile");
  const [activeTab, setActiveTab] = useState<"info" | "description">("info");
  const [show3D, setShow3D] = useState(false);
  useEffect(() => {
    if (!modelSlug) return;
    const timer = setTimeout(() => { void import('@/components/3d/Vehicle3DModal'); }, 1_000);
    return () => clearTimeout(timer);
  }, [modelSlug]);
  // Görüntülenme yalnız ilan başına bir kez gönderilir; Convex sorgu referansı
  // her güncellemede değişse de tekrar tetiklenmez (sunucu ayrıca dedup eder).
  const viewedListingRef = useRef<string | null>(null);
  useEffect(() => {
    if (!id || !activeListing || activeListing.sellerId === playerId) return;
    if (viewedListingRef.current === id) return;
    viewedListingRef.current = id;
    recordListingView({ listingGameId: id }).catch((error) =>
      logBackgroundError("listing-view", error),
    );
  }, [activeListing, id, playerId, recordListingView]);

  // Yavaş bağlantıda sorgu kesinleşmeden "İlan bulunamadı" gösterme; önce yükleniyor.
  if (detailLoading) {
    return (
      <View style={styles.screen}>
        <MarketHeader
          title="İlan Detayı"
          compact
          onBack={() => router.back()}
        />
        <View style={styles.missing}>
          {(() => {
            const preview = getListingPreview(playerId, id);
            return preview ? <View style={{ width: '100%', padding: spacing.lg }}>
              <VehiclePhoto photoUrls={preview.photoUrls} model3d={preview.model3d} />
              <Text style={styles.missingTitle}>{preview.title}</Text>
              <Text>{formatPrice(preview.price)}</Text>
              <Text>Güncel ilan bilgileri yükleniyor…</Text>
            </View> : null;
          })()}
          <ActivityIndicator color={colors.primary} />
        </View>
      </View>
    );
  }

  if (!listing) {
    return (
      <View style={styles.screen}>
        <MarketHeader
          title="İlan Detayı"
          compact
          onBack={() => router.back()}
        />
        <View style={styles.missing}>
          <Text style={styles.missingTitle}>İlan bulunamadı.</Text>
        </View>
      </View>
    );
  }

  const shareListing = async () => {
    await Share.share({
      title: `${listing.title ?? `${listing.brand} ${listing.model}`} ilanı`,
      message: `${listing.title ?? `${listing.brand} ${listing.model} ${listing.trim}`} · ${formatPrice(listing.price)}\nSarı Araba ilan no: ${listing.vehicleId}`,
    });
  };
  const openMap = () =>
    Linking.openURL(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(listing.location)}`,
    );
  const isOwner = listing.sellerId === playerId;
  const isScrapListing = listing.category === 'scrap' || listing.sellerId === 'system-scrap';

  return (
    <View style={styles.screen}>
      <MarketHeader title="İlan Detayı" compact onBack={() => router.back()} />
      {isClosed ? (
        <View style={styles.soldBanner}>
          <Text style={styles.soldBannerText}>{closedStatus === "sold" ? "SATILDI" : "KALDIRILDI"}</Text>
        </View>
      ) : null}
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: 110 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
      >
        {listing.kind === "emergency" && !isClosed && <EmergencyNotice endsAt={listing.emergencyEndsAt ?? 0} />}
        <View style={styles.media}>
          {listing.photoUrls && listing.photoUrls.length > 0 ? (
            <ImageSlider urls={listing.photoUrls} />
          ) : (
            <View style={styles.media}>
              <VehiclePhoto model3d={listing.model3d} label={listing.categoryLabel} />
            </View>
          )}
          <Pressable
            accessibilityLabel="Aracı 3D görüntüle"
            onPress={() => setShow3D(true)}
            style={styles.view3dButton}
          >
            <AppIcon name="car" size={14} color={colors.surface} />
            <Text style={styles.view3dText}>3D GÖR</Text>
          </Pressable>
        </View>

        <View style={styles.main}>
          <View style={styles.idRow}>
            <Pressable hitSlop={10} onPress={async () => { await Clipboard.setStringAsync(listing.vehicleId); Alert.alert('Kopyalandı', 'Araç kodu panoya kopyalandı.'); }}>
              <Text style={styles.vehicleId}>{listing.vehicleId}</Text>
            </Pressable>
            <Text style={styles.time}>{listing.postedAt}</Text>
          </View>
          <View style={styles.listingTitleRow}>
            <BrandIdentityMark brand={listing.brand} model={listing.model} size={36} />
            <Text style={styles.title}>
              {isChampion ? <Text style={{ color: '#FFD700' }}>♛ </Text> : null}
              {listing.title ?? `${listing.brand} ${listing.model}${listing.specialName ? ` ${listing.specialName}` : ""} ${listing.trim}`}
            </Text>
          </View>
          {listing.rarity && listing.rarity !== "standard" && (
            <View style={styles.collectionBadge}>
              <AppIcon
                name="rare"
                size={14}
                color={
                  listing.rarity === "unique" ? "#F4D66A" : colors.primaryDark
                }
              />
              <Text
                style={[
                  styles.collectionBadgeText,
                  listing.rarity === "unique" && styles.uniqueBadgeText,
                ]}
              >
                {rarityLabel(listing.rarity)} KOLEKSİYON{" "}
                {listing.serialNumber ?? ""}
              </Text>
            </View>
          )}
          <Text style={styles.price}>{formatPrice(listing.price)}</Text>
          <View style={styles.breadcrumbRow}>
            {[
              { label: 'Vasıta', params: { category: 'all', brand: '', model: '' } },
              { label: category.label, params: { category: listing.category ?? 'automobile', brand: '', model: '' } },
              { label: listing.brand, params: { category: listing.category ?? 'automobile', brand: listing.brand, model: '' } },
              { label: listing.model, params: { category: listing.category ?? 'automobile', brand: listing.brand, model: listing.model } },
            ].map((item, index) => (
              <View key={index} style={styles.breadcrumbItem}>
                {index > 0 ? <Text style={styles.breadcrumbSeparator}>›</Text> : null}
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={`${item.label} ilanlarını göster`}
                  onPress={() => router.push({ pathname: '/(tabs)/listings', params: {
                    ...item.params, q: '', location: '', minPrice: '', maxPrice: '', sort: 'recommended',
                  } })}
                  style={({ pressed }) => [styles.breadcrumbLink, pressed && { opacity: 0.6 }]}
                >
                  <Text style={styles.breadcrumb}>{item.label}</Text>
                </Pressable>
              </View>
            ))}
          </View>
          <View style={styles.locationRow}>
            <AppIcon name="location" size={14} color={colors.brandBlue} />
            <Text style={styles.location}>{listing.location}</Text>
            <Pressable
              accessibilityLabel="Konumu haritada aç"
              onPress={openMap}
            >
              <Text style={styles.mapLink}>Haritada Gör</Text>
            </Pressable>
          </View>
          <View style={styles.listingFlags}>
            <Text style={styles.flag}>İKİNCİ EL</Text>
            <Text style={styles.flag}>DOĞRULANMIŞ İLAN</Text>
          </View>
        </View>

        {isOwner && !isClosed ? <SystemBuyoutCard listingGameId={listing.id} onSold={() => router.back()} /> : null}
        {isOwner && !isClosed ? <SystemBuyerOfferCard listingGameId={listing.id} onSold={() => router.back()} /> : null}
        <View style={styles.quickActions}>
          {isOwner ? (
            <>
              {!isScrapListing && <QuickAction
                icon="shield"
                label={inspectionActionLabel}
                onPress={() => router.push(`/inspection/${listing.id}`)}
              />}
              <QuickAction
                icon="document"
                label="İlanı Yönet"
                onPress={() => router.push(listing.isConsignment ? `/listing/edit/${listing.id}` : `/price-alert/${listing.id}`)}
              />
              <QuickAction
                icon="bell"
                label="Alıcı Mesajları"
                onPress={() => router.push("/messages")}
              />
            </>
          ) : (
            <>
              <QuickAction
                icon={isFavorite ? "heartFill" : "heart"}
                label={isFavorite ? "Favoride" : "Favori"}
                active={isFavorite}
                activeColor={colors.danger}
                onPress={() => {
                  toggleFavorite({ listingGameId: listing.id }).catch((error) =>
                    notifyActionError("Favori işlemi başarısız", error),
                  );
                }}
              />
              <QuickAction
                icon="bell"
                label={priceAlert ? "Alarm Kurulu" : "Fiyat Alarmı"}
                active={Boolean(priceAlert)}
                onPress={() => router.push(`/price-alert/${listing.id}`)}
              />
            </>
          )}
          <QuickAction icon="share" label="Paylaş" onPress={shareListing} />
        </View>

        <View style={styles.tabs}>
          <Pressable
            accessibilityLabel="İlan bilgileri sekmesi"
            onPress={() => setActiveTab("info")}
            style={[styles.tab, activeTab === "info" && styles.activeTab]}
          >
            <Text
              style={
                activeTab === "info" ? styles.activeTabText : styles.tabText
              }
            >
              İlan Bilgileri
            </Text>
          </Pressable>
          <Pressable
            accessibilityLabel="Açıklama sekmesi"
            onPress={() => setActiveTab("description")}
            style={[
              styles.tab,
              activeTab === "description" && styles.activeTab,
            ]}
          >
            <Text
              style={
                activeTab === "description"
                  ? styles.activeTabText
                  : styles.tabText
              }
            >
              Açıklama
            </Text>
          </Pressable>
        </View>

        {activeTab === "info" ? (
          <>
            <View style={styles.infoTable}>
              <InfoRow
                label="Fiyat"
                value={formatPrice(listing.price)}
                accent
              />
              <InfoRow
                label="İlan tarihi"
                value={formatListingDate(listing.publishedAt)}
              />
              <InfoRow label="İlan no" value={listing.vehicleId} />
              <InfoRow
                label="Marka / Model"
                value={`${listing.brand} ${listing.model}`}
              />
              <InfoRow label="Paket" value={listing.trim} />
              <InfoRow label="Kategori" value={category.label} />
              <InfoRow
                label="Tip"
                value={
                  listing.bodyType ??
                  (listing.category === "suv" ? "SUV" : "Sedan")
                }
              />
              <InfoRow label="Model yılı" value={`${listing.year}`} />
              <InfoRow
                label={
                  listing.category === "marine" ? "Motor saati" : "Kullanım"
                }
                value={listing.usageLabel ?? formatMileage(listing.mileage)}
              />
              <InfoRow label="Yakıt" value={listing.fuel} />
              <InfoRow label="Vites" value={listing.transmission} />
              <InfoRow label="Renk" value={colorLabel(listing.color)} />
            </View>

            <Section title="Teknik özellikler">
              <View style={styles.specSummary}>
                <Summary label="YIL" value={String(listing.year)} />
                <Summary
                  label={listing.category === "marine" ? "SAAT" : "KM"}
                  value={
                    listing.usageLabel ??
                    new Intl.NumberFormat(runtimeLocaleTag()).format(
                      listing.mileage,
                    )
                  }
                />
                <Summary label="YAKIT" value={listing.fuel} />
                <Summary label="VİTES" value={listing.transmission} />
              </View>
              {specificationGroups(listing).map((group) => (
                <View key={group.title} style={styles.specGroup}>
                  <Text style={styles.specGroupTitle}>
                    {group.title.toLocaleUpperCase(runtimeLocaleTag())}
                  </Text>
                  {group.items.map((item) => (
                    <InfoRow
                      key={`${group.title}-${item.label}`}
                      label={item.label}
                      value={item.value}
                    />
                  ))}
                </View>
              ))}
            </Section>

            {declaration && showsBodyCondition ? (
              <Section
                title={
                  listing.conditionSource === "system"
                    ? "Sistem kondisyon kaydı"
                    : "Satıcının beyanı ve kondisyon"
                }
              >
                <View style={styles.declarationTable}>
                  <InfoRow
                    label="Beyan edilen hasar kaydı"
                    value={
                      declaration.damageRecordKnown === false ? 'Bilinmiyor' : declaration.damageRecordClaim > 0
                        ? formatPrice(declaration.damageRecordClaim)
                        : "Hasar kaydı yok"
                    }
                  />
                  <InfoRow
                    label="Airbag beyanı"
                    value={formatAirbagClaim(declaration.airbagClaim)}
                  />
                </View>
                <Text style={styles.bodyConditionTitle}>
                  Boyalı, lokal boyalı, değişen ve hasarlı parçalar
                </Text>
                <BodyConditionSelector value={declaration.bodyParts} category={listing.conditionCategory ?? listing.category} readonly />
                <View style={styles.warning}>
                  <AppIcon name="warning" size={20} color={colors.primaryDark} />
                  <Text style={styles.warningText}>
                    {listing.kind === "emergency" ? "Bu bilgiler satıcı beyanıdır. Kısa ekspertizle gerçek durumu öğrenebilirsin; süre işlerken araç başka oyuncuya satılabilir. Rezervasyon yoktur." : isScrapListing
                      ? "Hurdalık kondisyonu sistem kaydından alınır ve kesin bilgidir. Bu ilanda ekspertiz, mesaj, teklif ve takas kullanılmaz."
                      : listing.conditionSource === "system"
                      ? "Bu kondisyon şeması aracın sistem kaydından oluşturulmuştur."
                      : "Bu bilgiler satıcının beyanıdır. Gerçek vasıta durumu bağımsız durum raporu sonrasında görünür."}
                  </Text>
                </View>
                <View style={{ marginTop: spacing.md }}>
                  {myReport && !myReport.isExpired ? (
                    <InspectionComparison
                      declaration={declaration}
                      condition={myReport.condition}
                      listingMileage={listing.mileage}
                      category={listing.conditionCategory ?? listing.category}
                    />
                  ) : myReport && myReport.isExpired ? (
                    <View style={styles.emptyState}>
                      <Text style={styles.emptyIcon}>⌛</Text>
                      <Text style={styles.emptyTitle}>Rapor Süresi Doldu</Text>
                      <Text style={styles.emptyDesc}>
                        Daha önce aldığınız ekspertiz raporunun 24 saatlik geçerlilik süresi dolmuş. Güncel durumu görmek için tekrar rapor almalısınız.
                      </Text>
                    </View>
                  ) : sharedReport ? (
                    <InspectionComparison
                      declaration={declaration}
                      condition={sharedReport.condition}
                      listingMileage={listing.mileage}
                      category={listing.conditionCategory ?? listing.category}
                    />
                  ) : null}
                </View>
              </Section>
            ) : null}
          </>
        ) : null}

        {activeTab === "description" ? (
          <>
            <Section title="İlan açıklaması">
              <Text style={styles.description}>
                {listing.description ??
                  declaration?.description ??
                  defaultDescription(listing.brand, listing.model)}
              </Text>
              <View style={styles.descriptionNotice}>
                <Text style={styles.descriptionNoticeTitle}>
                  İlan sahibinden önemli not
                </Text>
                <Text style={styles.descriptionNoticeText}>
                  Pazarlık yalnızca ilan sahibiyle yapılır. Kapora veya devir
                  işlemlerinde uygulama dışına çıkmayın.
                </Text>
              </View>
            </Section>

          </>
        ) : null}

        {listing.isConsignment ||
        sharedReport?.shared ||
        listing.sellerId === playerId ? (
          <Section title="Ekspertiz raporu">
            {listing.isConsignment && listing.galleryName ? (
              <View style={styles.declarationTable}>
                <InfoRow
                  label="Aracılık"
                  value={`${listing.galleryName} · konsinye`}
                />
                {typeof listing.commissionRate === "number" ? (
                  <InfoRow
                    label="Galeri komisyonu"
                    value={`%${Math.round(listing.commissionRate * 100)}`}
                  />
                ) : null}
              </View>
            ) : null}
            {sharedReport?.shared ? (
              <>
                <View style={styles.safety}>
                  <AppIcon name="verified" size={18} color={colors.success} />
                  <View style={styles.safetyCopy}>
                    <Text style={styles.safetyTitle}>
                      Galeri ekspertiz raporunu paylaştı
                    </Text>
                    <Text style={styles.safetyText}>
                      Bu aracı ekspertiz ücreti ödemeden görüntülüyorsunuz.
                    </Text>
                  </View>
                </View>
                <Text style={styles.bodyConditionTitle}>
                  Kaporta durumu · boyalı ve değişen parçalar
                </Text>
                <BodyConditionSelector
                  readonly
                  category={listing.conditionCategory ?? listing.category}
                  value={(() => {
                    const map = createOriginalBodyCondition(listing.conditionCategory ?? listing.category);
                    const mutable = map as Record<string, string>;
                    sharedReport.condition.localPaintedParts?.forEach((partId) => {
                      mutable[partId] = "local_paint";
                    });
                    sharedReport.condition.paintedParts.forEach((partId) => {
                      mutable[partId] = "painted";
                    });
                    sharedReport.condition.replacedParts.forEach((partId) => {
                      mutable[partId] = "replaced";
                    });
                    return map;
                  })()}
                />
                <View style={styles.declarationTable}>
                  <InfoRow
                    label="Genel durum"
                    value={`%${sharedReport.condition.overallPercent}`}
                    accent
                  />
                  <InfoRow
                    label="Motor"
                    value={`%${sharedReport.condition.enginePercent}`}
                  />
                  <InfoRow
                    label="Şanzıman"
                    value={`%${sharedReport.condition.transmissionPercent}`}
                  />
                  <InfoRow
                    label="Kaporta / boya"
                    value={`%${sharedReport.condition.bodyPercent}`}
                  />
                  <InfoRow
                    label="Lokal boyalı parça"
                    value={`${sharedReport.condition.localPaintedParts?.length ?? 0}`}
                  />
                  <InfoRow
                    label="Boyalı parça"
                    value={`${sharedReport.condition.paintedParts.length}`}
                  />
                  <InfoRow
                    label="Değişen parça"
                    value={`${sharedReport.condition.replacedParts.length}`}
                  />
                  <InfoRow
                    label="Hasar kaydı"
                    value={
                      sharedReport.condition.damageRecordKnown === false ? 'Bilinmiyor' : sharedReport.condition.damageRecord > 0
                        ? formatPrice(sharedReport.condition.damageRecord)
                        : "Yok"
                    }
                  />
                  <InfoRow
                    label="Airbag"
                    value={
                      sharedReport.condition.airbagStatus === "original"
                        ? "Orijinal"
                        : sharedReport.condition.airbagStatus === "repaired"
                          ? "Onarılmış"
                          : "Açılmış"
                    }
                  />
                  {sharedReport.condition.permanentHistory && <InfoRow label="Kalıcı geçmiş" value={permanentHistoryText(sharedReport.condition.permanentHistory)} />}
                </View>
                {(sharedReport.condition as any).scrapNote && (
                  <View style={[styles.securityNote, { borderColor: '#E8BABA', backgroundColor: '#FFF5F5', marginTop: spacing.lg }]}>
                    <AppIcon name="warning" size={18} color={colors.danger} />
                    <Text style={[styles.securityText, { color: colors.danger, fontWeight: '700' }]}>{(sharedReport.condition as any).scrapNote}</Text>
                  </View>
                )}
              </>
            ) : listing.isConsignment ? (
              <Text style={[styles.description, { marginTop: spacing.sm }]}>
                Galeri ekspertiz raporunu henüz paylaşmadı. Dilerseniz kendi
                durum raporunuzu alabilirsiniz.
              </Text>
            ) : null}
            {listing.sellerId === playerId ? (
              <Pressable
                accessibilityLabel="Ekspertiz raporu paylaşımını değiştir"
                onPress={() => {
                  if (!listing.inspectionShared && !inspectionDone) {
                    router.push(`/inspection/${listing.id}`);
                    return;
                  }
                  setShared({
                    gameId: listing.id,
                    shared: !listing.inspectionShared,
                  }).catch((error) =>
                    notifyActionError("Rapor paylaşımı değiştirilemedi", error),
                  );
                }}
                style={styles.messageSeller}
              >
                <AppIcon name="shield" size={16} color={colors.brandBlue} />
                <Text style={styles.messageSellerText}>
                  {listing.inspectionShared
                    ? "Ekspertiz raporunu gizle"
                    : inspectionDone ? "Ekspertiz raporunu alıcılara paylaş" : "Paylaşmak için ekspertiz yaptır"}
                </Text>
                <AppIcon name="right" size={14} color={colors.subtle} />
              </Pressable>
            ) : null}
          </Section>
        ) : null}

        <Section title="Satıcı">
          <View style={styles.seller}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={listing.galleryName ? `${listing.galleryName} galerisini aç` : `${listing.seller} satıcı profilini aç`}
              disabled={listing.sellerType === "system" || !listing.sellerId || listing.sellerId.startsWith("system-")}
              onPress={() => go(listing.galleryName ? `/gallery/${listing.listedByGalleryId ?? listing.sellerId}` : `/player/${listing.sellerId}`)}
              style={({ pressed }) => [
                styles.sellerProfile,
                pressed && styles.sellerPressed,
              ]}
            >
              {listing.sellerType === "system" || !listing.sellerId || listing.sellerId.startsWith("system-") ? (
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {listing.seller.slice(0, 2).toUpperCase()}
                  </Text>
                </View>
              ) : (
                <PlayerAvatar
                  style={sellerProfile?.avatarStyle}
                  size={48}
                />
              )}
              <View style={styles.sellerCopy}>
                <View style={styles.sellerNameRow}>
                  <Text style={styles.sellerName}>{listing.seller}</Text>
                  <BadgeChip badgeId={sellerProfile?.equippedBadgeId} />
                </View>

                {listing.galleryTier === 2 && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#F0F8FF', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, alignSelf: 'flex-start', marginBottom: 4, borderWidth: 1, borderColor: '#B0E0E6' }}>
                    <Text style={{ color: '#4682B4', fontSize: 8, fontWeight: '900' }}>PRO GALERİ</Text>
                  </View>
                )}
                <Text style={styles.sellerRating}>
                  ★ {listing.sellerRating} ·{" "}
                  {listing.sellerType === "system" || !listing.sellerId || listing.sellerId.startsWith("system-") ? "Resmi sistem satıcısı" : listing.galleryName ? `Galeri: ${listing.galleryName}` : "Oyuncu satıcı"}
                </Text>
                <Text style={styles.sellerMeta}>
                  {sellerProfile?.memberSince ? `Üyelik: ${sellerProfile.memberSince} · ` : ""}
                  {sellerProfile?.city ?? listing.location.split(",")[0]}
                </Text>
              </View>
              {listing.sellerType !== "system" && listing.sellerId && !listing.sellerId.startsWith("system-") && (
                <AppIcon name="right" size={17} color={colors.subtle} />
              )}
            </Pressable>
            {listing.sellerType !== "system" && listing.sellerId && !listing.sellerId.startsWith("system-") && sellerProfile?.role === "player" && (
              <FollowButton playerId={listing.sellerId} />
            )}
          </View>
          <View style={styles.safety}>
            <AppIcon name="shield" size={18} color={colors.success} />
            <View style={styles.safetyCopy}>
              <Text style={styles.safetyTitle}>Güvenli işlem önerileri</Text>
              <Text style={styles.safetyText}>
                Vasıtayı görmeden ödeme yapmayın. Kimlik, ruhsat ve sahiplik
                kaydını doğrulayın.
              </Text>
            </View>
          </View>
          {listing.sellerType !== "system" && listing.sellerId && !listing.sellerId.startsWith("system-") && listing.sellerId !== playerId && sellerProfile?.role === "player" ? (
            <ReportButton
              listingGameId={listing.id}
              style={styles.reportRow}
              textStyle={styles.reportText}
            />
          ) : null}
        </Section>
        <SimilarListings listingId={listing.id} />
      </ScrollView>

      {isClosed ? (
        <View style={[styles.soldBar, { paddingBottom: Math.max(spacing.xl, insets.bottom + spacing.sm) }]}>
          <AppIcon name={closedStatus === "sold" ? "verified" : "info"} size={18} color={colors.surface} />
          <Text style={styles.soldBarText}>
            {closedStatus === "sold" ? "BU İLAN SATILDI · İşlem tamamlandı" : "BU İLAN KALDIRILDI · Artık satışta değil"}
          </Text>
        </View>
      ) : !isOwner ? (
        <GuideTarget id="listing.actions" style={[styles.bottomBar, { paddingBottom: Math.max(spacing.xl, insets.bottom + spacing.sm) }]}>
          {!isScrapListing && <Pressable
            accessibilityLabel="Durum raporu"
            onPress={() => router.push(`/inspection/${listing.id}`)}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryText}>
              {inspectionActive
                ? `Ekspertiz · ${inspRemainingSec}s`
                : inspectionActionLabel}
            </Text>
          </Pressable>
          }
          {listing.kind !== "emergency" && !isScrapListing && <Pressable
            accessibilityLabel="İlan için mesaj veya fiyat teklifi gönder"
            onPress={() =>
              listing.sellerId === playerId
                ? router.push("/messages")
                : router.push({ pathname: '/conversation/[id]', params: { id: listing.sellerId, listingId: listing.id } })
            }
            style={styles.offerButton}
          >
            <Text style={styles.offerText}>Mesaj/Teklif</Text>
          </Pressable>
          }
          <Pressable
            accessibilityLabel="Satın al"
            disabled={listing.sellerId === playerId}
            onPress={() => router.push(`/purchase/${listing.id}`)}
            style={[
              styles.primaryButton,
              listing.sellerId === playerId && styles.disabledButton,
            ]}
          >
            <Text style={styles.primaryText}>
              {listing.sellerId === playerId ? "Kendi İlanın" : "Satın Al"}
            </Text>
          </Pressable>
        </GuideTarget>
      ) : null}
      {show3D ? <Suspense fallback={<View style={[StyleSheet.absoluteFill, { backgroundColor: '#ffffffee', alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator /><Text>3D görünüm hazırlanıyor…</Text></View>}><Vehicle3DModal
        visible={show3D}
        onClose={() => setShow3D(false)}
        brand={listing.brand}
        model={listing.model}
        model3dSlug={listing.model3d}
      /></Suspense> : null}
    </View>
  );
}

function QuickAction({
  icon,
  label,
  active,
  activeColor = colors.brandBlue,
  onPress,
}: {
  icon: any;
  label: string;
  active?: boolean;
  activeColor?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.quickAction}
    >
      <AppIcon
        name={icon}
        size={20}
        color={active ? activeColor : colors.text}
      />
      <Text style={[styles.quickLabel, active && { color: activeColor }]}>
        {label}
      </Text>
    </Pressable>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function InfoRow({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={[styles.infoValue, accent && styles.infoAccent]}>
        {value}
      </Text>
    </View>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summary}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function specificationGroups(
  listing: NonNullable<ReturnType<typeof useListingById>>,
) {
  const base = listing.specifications ?? [
    {
      group: "Temel Bilgiler" as const,
      label: "Kasa tipi",
      value: listing.bodyType ?? (listing.category === "suv" ? "SUV" : "Sedan"),
    },
    {
      group: "Temel Bilgiler" as const,
      label: "Kapı / Koltuk",
      value: "5 / 5",
    },
    {
      group: "Motor ve Performans" as const,
      label: "Motor hacmi",
      value: listing.fuel === "Elektrik" ? "Elektrikli" : "1.598 cc",
    },
    {
      group: "Motor ve Performans" as const,
      label: "Motor gücü",
      value: listing.fuel === "Elektrik" ? "204 hp" : "150 hp",
    },
    {
      group: "Motor ve Performans" as const,
      label: "Tork",
      value: listing.fuel === "Dizel" ? "360 Nm" : "250 Nm",
    },
    {
      group: "Motor ve Performans" as const,
      label: "Çekiş",
      value: listing.category === "suv" ? "4x4" : "Önden çekiş",
    },
    {
      group: "Motor ve Performans" as const,
      label: "Ortalama tüketim",
      value: listing.fuel === "Elektrik" ? "16,8 kWh/100 km" : "6,4 lt/100 km",
    },
    {
      group: "Teknik Bilgiler" as const,
      label: "Muayene geçerlilik",
      value: "Mayıs 2027",
    },
    {
      group: "Teknik Bilgiler" as const,
      label: "Plaka / Menşei",
      value: "Türkiye / Türkiye",
    },
    {
      group: "Donanım" as const,
      label: "Klima",
      value: "Çift bölgeli otomatik",
    },
    {
      group: "Donanım" as const,
      label: "Güvenlik",
      value: "ABS · ESP · 6 Airbag",
    },
    {
      group: "Donanım" as const,
      label: "Multimedya",
      value: "CarPlay · Bluetooth",
    },
    { group: "Donanım" as const, label: "Garanti", value: "Yok" },
  ];
  return ["Temel Bilgiler", "Motor ve Performans", "Teknik Bilgiler", "Donanım"]
    .map((title) => ({
      title,
      items: base.filter((item) => item.group === title),
    }))
    .filter((group) => group.items.length);
}

function colorLabel(color: string) {
  return (
    (
      {
        graphite: "Grafit / Füme",
        blue: "Mavi",
        red: "Kırmızı",
        white: "Beyaz",
        green: "Yeşil",
      } as Record<string, string>
    )[color] ?? color
  );
}
function defaultDescription(brand: string, model: string) {
  return `${brand} ${model} temiz kullanılmış ve düzenli bakımları yapılmıştır. Vasıta başında görülerek incelenebilir. Ciddi alıcılarla makul ölçüde görüşülür.`;
}
function formatListingDate(value?: string) {
  if (!value || Number.isNaN(Date.parse(value))) return "Tarih bilgisi yok";
  return new Intl.DateTimeFormat(runtimeLocaleTag(), {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatAirbagClaim(
  claim: "original" | "deployed" | "repaired" | "unknown",
) {
  if (claim === "original") return "Orijinal";
  if (claim === "deployed") return "Açılmış";
  if (claim === "repaired") return "Onarılmış";
  return "Bilinmiyor";
}

function ImageSlider({ urls }: { urls: string[] }) {
  const [index, setIndex] = useState(0);
  const scrollRef = useRef<ScrollView>(null);
  const { width: windowWidth } = useWindowDimensions();
  const [viewportWidth, setViewportWidth] = useState(windowWidth);

  const onLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth <= 0 || nextWidth === viewportWidth) return;
    setViewportWidth(nextWidth);
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ x: index * nextWidth, animated: false });
    });
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    const newIndex = Math.round(x / viewportWidth);
    if (newIndex !== index && newIndex >= 0 && newIndex < urls.length) {
      setIndex(newIndex);
    }
  };

  const goNext = () => {
    if (index < urls.length - 1) {
      const nextIndex = index + 1;
      scrollRef.current?.scrollTo({
        x: nextIndex * viewportWidth,
        animated: true,
      });
      setIndex(nextIndex);
    }
  };

  const goPrev = () => {
    if (index > 0) {
      const prevIndex = index - 1;
      scrollRef.current?.scrollTo({
        x: prevIndex * viewportWidth,
        animated: true,
      });
      setIndex(prevIndex);
    }
  };

  return (
    <View onLayout={onLayout} style={{ flex: 1, position: "relative" }}>
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScroll}
        style={{ flex: 1 }}
      >
        {urls.map((url, i) => (
          <Image
            key={i}
            source={{ uri: localAsset(url) }}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={url}
            priority={i === index ? 'high' : 'low'}
            style={{ width: viewportWidth, height: "100%" }}
          />
        ))}
      </ScrollView>

      <PhotoWatermark />

      {urls.length > 1 && index > 0 && (
        <Pressable
          accessibilityLabel="Önceki fotoğraf"
          onPress={goPrev}
          style={[styles.navButton, styles.navLeft]}
        >
          <AppIcon name="back" size={24} color={colors.surface} />
        </Pressable>
      )}
      {urls.length > 1 && index < urls.length - 1 && (
        <Pressable
          accessibilityLabel="Sonraki fotoğraf"
          onPress={goNext}
          style={[styles.navButton, styles.navRight]}
        >
          <AppIcon name="right" size={24} color={colors.surface} />
        </Pressable>
      )}

      {urls.length > 1 ? (
        <View style={styles.thumbStrip} pointerEvents="box-none">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbStripContent}>
            {urls.map((url, i) => (
              <Pressable
                key={i}
                accessibilityLabel={`${i + 1}. fotoğrafa git`}
                onPress={() => { scrollRef.current?.scrollTo({ x: i * viewportWidth, animated: true }); setIndex(i); }}
                style={[styles.thumb, i === index && styles.thumbActive]}
              >
                <Image source={{ uri: localAsset(url) }} contentFit="cover" cachePolicy="memory-disk" recyclingKey={url} priority="low" style={styles.thumbImg} />
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
      <View style={styles.photoIndex}>
        <Text style={styles.photoIndexText}>
          {index + 1} / {urls.length}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: 110 },
  media: { position: "relative", height: 260, backgroundColor: colors.border },
  view3dButton: { position: "absolute", left: 12, top: 12, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, height: 34, backgroundColor: "rgba(0,0,0,0.72)", borderRadius: 4 },
  view3dText: { color: colors.surface, fontSize: 9, fontWeight: "900", letterSpacing: 0.5 },
  mediaCount: {
    position: "absolute",
    left: spacing.md,
    bottom: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: "rgba(20,20,20,0.78)",
  },
  mediaCountText: {
    color: colors.surface,
    fontSize: 7,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  photoIndex: {
    position: "absolute",
    right: spacing.md,
    top: spacing.md,
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: "rgba(20,20,20,0.78)",
  },
  photoIndexText: { color: colors.surface, fontSize: 8, fontWeight: "800" },
  thumbStrip: { position: "absolute", left: 0, right: 0, bottom: 8 },
  thumbStripContent: { paddingHorizontal: 8, gap: 6 },
  thumb: { width: 50, height: 38, borderRadius: 4, overflow: "hidden", borderWidth: 2, borderColor: "rgba(255,255,255,0.55)", opacity: 0.7 },
  thumbActive: { borderColor: colors.primary, opacity: 1 },
  thumbImg: { width: "100%", height: "100%" },
  navButton: {
    position: "absolute",
    top: "50%",
    marginTop: -20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(20,20,20,0.5)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 10,
  },
  navLeft: { left: spacing.sm },
  navRight: { right: spacing.sm },
  main: {
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  idRow: { flexDirection: "row", justifyContent: "space-between" },
  vehicleId: {
    color: colors.danger,
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  time: { color: colors.subtle, fontSize: 9 },
  listingTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  title: {
    flex: 1,
    color: colors.text,
    fontSize: 20,
    fontWeight: "900",
    letterSpacing: -0.5,
  },
  price: {
    color: colors.brandBlue,
    fontSize: 25,
    fontWeight: "900",
    letterSpacing: -0.7,
    marginTop: spacing.md,
  },
  collectionBadge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: spacing.sm,
    paddingHorizontal: 7,
    paddingVertical: 5,
    backgroundColor: "#FFF7D6",
    borderWidth: 1,
    borderColor: "#E2CB6E",
  },
  collectionBadgeText: {
    color: "#67591B",
    fontSize: 7,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  uniqueBadgeText: { color: "#67591B" },
  breadcrumb: {
    color: colors.brandBlue,
    fontSize: 10,
    fontWeight: "600",
  },
  breadcrumbRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: spacing.sm },
  breadcrumbItem: { flexDirection: 'row', alignItems: 'center' },
  breadcrumbSeparator: { color: colors.subtle, marginHorizontal: 4 },
  breadcrumbLink: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 3 },
  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: spacing.sm,
  },
  location: { flex: 1, color: colors.muted, fontSize: 11, marginLeft: 5 },
  mapLink: { color: colors.brandBlue, fontSize: 9, fontWeight: "700" },
  listingFlags: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 5,
    marginTop: spacing.md,
  },
  flag: {
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: "#C9D6DC",
    backgroundColor: "#F4F8FA",
    color: colors.brandBlue,
    fontSize: 6,
    fontWeight: "900",
    letterSpacing: 0.4,
  },
  quickActions: {
    flexDirection: "row",
    marginTop: spacing.sm,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
  },
  quickAction: {
    flex: 1,
    alignItems: "center",
    gap: 5,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  quickLabel: { color: colors.text, fontSize: 9, fontWeight: "700" },
  quickLabelActive: { color: colors.brandBlue },
  tabs: {
    height: 48,
    flexDirection: "row",
    marginTop: spacing.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: 2,
    borderBottomColor: colors.primary,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  activeTab: { backgroundColor: colors.primary },
  tabText: { color: colors.text, fontSize: 10, fontWeight: "600" },
  activeTabText: { color: colors.ink, fontSize: 10, fontWeight: "800" },
  emptyState: { alignItems: 'center', justifyContent: 'center', padding: spacing.xl, backgroundColor: '#F8FAFC', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  emptyIcon: { fontSize: 32, marginBottom: spacing.md },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: colors.ink, marginBottom: spacing.xs },
  emptyDesc: { fontSize: 12, color: colors.muted, textAlign: 'center', lineHeight: 18 },
  infoTable: { backgroundColor: colors.surface, paddingHorizontal: spacing.lg },
  infoRow: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "#EBEBEB",
  },
  infoLabel: { color: colors.muted, fontSize: 11 },
  infoValue: {
    maxWidth: "58%",
    color: colors.text,
    fontSize: 11,
    fontWeight: "600",
    textAlign: "right",
  },
  infoAccent: { color: colors.brandBlue, fontSize: 13, fontWeight: "800" },
  section: {
    backgroundColor: colors.surface,
    marginTop: spacing.sm,
    padding: spacing.lg,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: "900",
    marginBottom: spacing.md,
  },
  description: { color: colors.text, fontSize: 12, lineHeight: 19 },
  specSummary: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: colors.border,
  },
  summary: {
    flex: 1,
    minHeight: 58,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  summaryLabel: { color: colors.subtle, fontSize: 7, fontWeight: "900" },
  summaryValue: {
    color: colors.ink,
    fontSize: 9,
    fontWeight: "800",
    marginTop: 5,
  },
  specGroup: {
    marginTop: spacing.lg,
    borderTopWidth: 2,
    borderTopColor: colors.primary,
  },
  specGroupTitle: {
    color: colors.ink,
    fontSize: 9,
    fontWeight: "900",
    paddingVertical: spacing.sm,
    backgroundColor: "#F5F5F5",
  },
  descriptionNotice: {
    marginTop: spacing.lg,
    padding: spacing.md,
    borderLeftWidth: 3,
    borderLeftColor: colors.primary,
    backgroundColor: "#FFFCF1",
  },
  descriptionNoticeTitle: { color: colors.ink, fontSize: 9, fontWeight: "900" },
  descriptionNoticeText: {
    color: colors.muted,
    fontSize: 8,
    lineHeight: 13,
    marginTop: 4,
  },
  declarationTable: {
    marginTop: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  bodyConditionTitle: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: "700",
    marginTop: spacing.xl,
    marginBottom: spacing.md,
  },
  warning: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: "#FFF7D6",
  },
  warningText: {
    flex: 1,
    color: "#67591B",
    fontSize: 10,
    lineHeight: 15,
    fontWeight: "600",
  },
  seller: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  sellerProfile: { flex: 1, flexDirection: "row", alignItems: "center" },
  sellerPressed: { opacity: 0.65 },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F2F7F9",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: colors.brandBlue, fontSize: 11, fontWeight: "700" },
  sellerCopy: { flex: 1, marginLeft: spacing.md },
  sellerName: { color: colors.text, fontSize: 13, fontWeight: "900" },
  sellerNameRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  sellerBadge: { color: "#9A6E00", fontSize: 8, fontWeight: "900", backgroundColor: "#FFF4D6", borderWidth: 1, borderColor: "#E4C766", borderRadius: 5, paddingHorizontal: 5, paddingVertical: 2, overflow: "hidden" },
  sellerRating: {
    color: colors.success,
    fontSize: 10,
    marginTop: 4,
    fontWeight: "700",
  },
  sellerMeta: { color: colors.muted, fontSize: 8, marginTop: 4 },
  messageSeller: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
  },
  messageSellerText: {
    flex: 1,
    color: colors.brandBlue,
    fontSize: 9,
    fontWeight: "700",
  },
  safety: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginTop: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#BFDCCE",
    backgroundColor: colors.successSoft,
  },
  safetyCopy: { flex: 1, marginLeft: spacing.sm },
  safetyTitle: { color: colors.success, fontSize: 9, fontWeight: "900" },
  safetyText: {
    color: colors.muted,
    fontSize: 8,
    lineHeight: 13,
    marginTop: 3,
  },
  reportRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.sm,
    paddingVertical: spacing.sm,
  },
  reportText: { color: colors.danger, fontSize: 9, fontWeight: "800" },
  securityNote: { flexDirection: 'row', alignItems: 'flex-start', padding: spacing.md, backgroundColor: '#EAF1F8', borderWidth: 1, borderColor: '#C7D5DC', borderRadius: radius.md, gap: spacing.sm },
  securityText: { flex: 1, color: '#194F70', fontSize: 11, lineHeight: 16 },
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    gap: spacing.sm,
    padding: spacing.md,
    paddingBottom: spacing.xl,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  soldBanner: {
    width: "100%",
    paddingVertical: spacing.sm,
    alignItems: "center",
    backgroundColor: colors.danger,
  },
  soldBannerText: {
    color: colors.surface,
    fontSize: 15,
    fontWeight: "900",
    letterSpacing: 3,
  },
  soldBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    padding: spacing.md,
    paddingBottom: spacing.xl,
    backgroundColor: colors.danger,
  },
  soldBarText: {
    color: colors.surface,
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  secondaryButton: {
    flex: 0.85,
    height: 50,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  offerButton: {
    flex: 1,
    height: 50,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.brandBlue,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButton: {
    flex: 1.1,
    height: 50,
    borderRadius: radius.md,
    backgroundColor: colors.brandBlue,
    alignItems: "center",
    justifyContent: "center",
  },
  disabledButton: { opacity: 0.4 },
  secondaryText: { color: colors.ink, fontSize: 10, fontWeight: "800" },
  offerText: { color: colors.brandBlue, fontSize: 10, fontWeight: "800" },
  primaryText: { color: colors.surface, fontSize: 10, fontWeight: "800" },
  missing: { flex: 1, alignItems: "center", justifyContent: "center" },
  missingTitle: { color: colors.ink, fontSize: 15, fontWeight: "700" },
});

const rarityLabel = (rarity: VehicleRarity) =>
  ({ special: "ÖZEL", rare: "NADİR", unique: "TEKİL", standard: "STANDART" })[
    rarity
  ];
import { permanentHistoryText } from '@/shared/vehicleHistory';
