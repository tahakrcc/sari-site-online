import { Pressable, StyleSheet, View } from "react-native";
import { LocalizedText as Text } from "@/components/ui/LocalizedText";
import { memo, useState } from "react";
import { useIsFocused } from 'expo-router';

import { colors, radius, shadow, spacing } from "@/constants/theme";
import { formatMileage, formatPrice } from "@/data/mock";
import { Listing } from "@/types/market";
import { AppIcon } from "./AppIcon";
import { VehiclePhoto } from "./VehiclePhoto";
import { BrandIdentityMark } from './BrandIdentityMark';
import { useIsFavoriteListing, useWatchlistMutations, usePreviousGarageContestWinner } from "@/hooks/api";
import { notifyActionError } from "@/lib/errors";
import { isListingPromoted, PROMOTION_BADGE_LABEL } from '@/lib/promotion';
import { usePlayerStore } from '@/store/player';
import { rememberListingPreview } from '@/lib/listingPreview';
import { formatListingPublishedAt } from '@/lib/dateTime';

type Props = { listing: Listing; onPress: () => void; onEdit?: () => void; horizontal?: boolean; now?: number; championId?: string | null };

export const ListingCard = memo(
  function ListingCard({ listing, onPress, onEdit, horizontal = false, now = Date.now(), championId }: Props) {
    const isFocused = useIsFocused();
    const openListing = () => {
      rememberListingPreview(usePlayerStore.getState().player.id, {
        id: listing.id, title: listing.title ?? `${listing.brand} ${listing.model}`,
        photoUrls: listing.photoUrls, model3d: listing.model3d, price: listing.price,
      });
      onPress();
    };
    // Ana liste bu bilgiyi kendi tek sunucu cevabında getirir. Kart diğer
    // ekranlarda kullanıldığında eski tek-ilan sorgusu güvenli fallback'tir.
    const isFavorite = useIsFavoriteListing(listing.id, listing.isFavorite, isFocused);
    // Haftalık galeri 1.'si: championId prop olarak geldiyse (liste ekranı bir kez
    // okur) sorgu hiç açılmaz; aksi halde tekil kart için güvenli fallback sorgu.
    const winnerFromQuery = usePreviousGarageContestWinner(isFocused && championId === undefined);
    const isChampion = championId !== undefined
      ? listing.sellerId === championId
      : Boolean(winnerFromQuery && listing.sellerId === winnerFromQuery.winnerPlayerId);
    const { toggleFavorite } = useWatchlistMutations();
    const [favoriteBusy, setFavoriteBusy] = useState(false);
    const promoted = isListingPromoted(listing, now);
    const favorite = async () => {
      if (favoriteBusy) return;
      setFavoriteBusy(true);
      try {
        await toggleFavorite({ listingGameId: listing.id });
      } catch (error) {
        notifyActionError("Favori işlemi başarısız", error);
      } finally {
        setFavoriteBusy(false);
      }
    };

    if (horizontal) {
      return (
        <View style={styles.horizontal}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${listing.title ?? `${listing.brand} ${listing.model}`} ilanını aç`}
            onPress={openListing}
            style={({ pressed }) => [
              styles.horizontalMain,
              pressed && styles.pressed,
            ]}
          >
            <VehiclePhoto
              photoUrls={listing.photoUrls}
              model3d={listing.model3d}
              label={listing.categoryLabel}
              compact
              style={styles.thumbnail}
            />
            <View style={[styles.horizontalContent, onEdit && styles.horizontalContentWithEdit]}>
              <View style={styles.titleRow}>
                <BrandIdentityMark brand={listing.brand} model={listing.model} size={22} />
                {isChampion ? <Text style={styles.champion}>♛</Text> : null}
                <Text style={styles.title} numberOfLines={1}>
                  {listing.title ?? `${listing.brand} ${listing.model}${listing.specialName ? ` ${listing.specialName}` : ""}`}
                </Text>
              </View>

              {listing.galleryTier === 2 && (
                <View style={styles.proBadge}>
                  <Text style={styles.proBadgeText}>PRO GALERİ</Text>
                </View>
              )}
              <Text style={styles.trim}>
                {listing.categoryLabel ?? "Otomobil"} · {listing.year} ·{" "}
                {listing.usageLabel ?? formatMileage(listing.mileage)}
              </Text>
              {promoted ? (
                <Text style={styles.promoted}>{PROMOTION_BADGE_LABEL}</Text>
              ) : null}
              <Text style={styles.price}>{formatPrice(listing.price)}</Text>
              <Text style={styles.meta}>
                {listing.usageLabel ?? formatMileage(listing.mileage)} ·{" "}
                {formatListingPublishedAt(listing.publishedAt, listing.postedAt)}
              </Text>
            </View>
          </Pressable>
          {onEdit ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${listing.title ?? `${listing.brand} ${listing.model}`} ilanını düzenle`}
              onPress={onEdit}
              style={styles.inlineEdit}
            >
              <AppIcon name="settings" size={13} color={colors.brandBlue} />
              <Text style={styles.inlineEditText}>Düzenle</Text>
            </Pressable>
          ) : null}
          <Pressable
            disabled={favoriteBusy}
            accessibilityRole="button"
            accessibilityState={{ busy: favoriteBusy }}
            accessibilityLabel={`${listing.brand} ${listing.model} ${isFavorite ? "favoriden çıkar" : "favoriye ekle"}`}
            onPress={favorite}
            style={[styles.inlineFavorite, favoriteBusy && styles.favoriteBusy]}
          >
            <AppIcon
              name={isFavorite ? "heartFill" : "heart"}
              size={17}
              color={isFavorite ? colors.danger : colors.muted}
            />
          </Pressable>
        </View>
      );
    }

    return (
      <View style={styles.card}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${listing.title ?? `${listing.brand} ${listing.model}`} ilanını aç`}
          onPress={openListing}
          style={({ pressed }) => [styles.cardMain, pressed && styles.pressed]}
        >
          <View>
            <VehiclePhoto
              photoUrls={listing.photoUrls}
              model3d={listing.model3d}
              label={listing.categoryLabel}
              style={styles.coverImage}
            />
            {listing.rarity && listing.rarity !== "standard" ? (
              <Text
                style={[
                  styles.featured,
                  listing.rarity === "unique" && styles.uniqueBadge,
                ]}
              >
                {rarityLabel(listing.rarity)}
                {listing.serialNumber ? ` ${listing.serialNumber}` : ""}
              </Text>
            ) : (
              promoted && <Text style={styles.featured}>ÖNE ÇIKAN</Text>
            )}
          </View>
          <View style={styles.content}>
            <View style={styles.titleRow}><BrandIdentityMark brand={listing.brand} model={listing.model} size={24} /><Text style={styles.title}>
              {isChampion ? <Text style={styles.champion}>♛ </Text> : null}
              {listing.title ?? `${listing.brand} ${listing.model}${listing.specialName ? ` ${listing.specialName}` : ""} ${listing.trim}`}
            </Text></View>

            {listing.galleryTier === 2 && (
              <View style={styles.proBadgeVertical}>
                <Text style={styles.proBadgeTextVertical}>PRO GALERİ</Text>
              </View>
            )}
            <Text style={styles.price}>{formatPrice(listing.price)}</Text>
            <View style={styles.facts}>
              <Text style={styles.fact}>{listing.year}</Text>
              <Text style={styles.dot}>•</Text>
              <Text style={styles.fact}>{formatMileage(listing.mileage)}</Text>
              <Text style={styles.dot}>•</Text>
              <Text style={styles.fact}>{listing.transmission}</Text>
            </View>
            <View style={styles.footer}>
              <Text style={styles.location} numberOfLines={1}>
                {listing.location}
              </Text>
              <Text style={styles.time}>{formatListingPublishedAt(listing.publishedAt, listing.postedAt)}</Text>
            </View>
          </View>
        </Pressable>
        <Pressable
          disabled={favoriteBusy}
          accessibilityRole="button"
          accessibilityState={{ busy: favoriteBusy }}
          accessibilityLabel={`${listing.brand} ${listing.model} ${isFavorite ? "favoriden çıkar" : "favoriye ekle"}`}
          onPress={favorite}
          style={[styles.favorite, favoriteBusy && styles.favoriteBusy]}
        >
          <AppIcon
            name={isFavorite ? "heartFill" : "heart"}
            size={19}
            color={isFavorite ? colors.danger : colors.ink}
          />
        </Pressable>
      </View>
    );
  },
  (previous, next) =>
    previous.listing === next.listing &&
    previous.horizontal === next.horizontal &&
    previous.onEdit === next.onEdit,
);

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow,
  },
  cardMain: { flex: 1 },
  pressed: { opacity: 0.8 },
  coverImage: { width: "100%", height: 160, resizeMode: "cover" },
  content: { padding: spacing.md },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  champion: { color: "#C69A2E", fontSize: 13, fontWeight: "900" },
  title: { flex: 1, color: colors.text, fontSize: 13, fontWeight: "600" },
  trim: { color: colors.muted, fontSize: 11, marginTop: 3 },
  price: {
    color: colors.brandBlue,
    fontSize: 16,
    fontWeight: "700",
    marginTop: 6,
    letterSpacing: -0.2,
  },
  facts: { flexDirection: "row", alignItems: "center", marginTop: spacing.sm },
  fact: { color: colors.muted, fontSize: 12, fontWeight: "600" },
  dot: { color: colors.subtle, paddingHorizontal: 6 },
  footer: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  location: { flex: 1, color: colors.muted, fontSize: 11 },
  time: { color: colors.subtle, fontSize: 11, marginLeft: spacing.sm },
  featured: {
    position: "absolute",
    left: spacing.sm,
    top: spacing.sm,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: radius.sm,
    overflow: "hidden",
    backgroundColor: colors.primary,
    color: colors.ink,
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  uniqueBadge: { backgroundColor: "#25202B", color: "#F4D66A" },
  favorite: {
    position: "absolute",
    right: spacing.sm,
    top: spacing.sm,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.88)",
    alignItems: "center",
    justifyContent: "center",
  },
  inlineFavorite: {
    position: "absolute",
    right: 0,
    top: 0,
    zIndex: 2,
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  inlineEdit: {
    position: "absolute",
    right: spacing.sm,
    bottom: spacing.sm,
    zIndex: 2,
    minHeight: 32,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    borderColor: colors.brandBlue,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  inlineEditText: { color: colors.brandBlue, fontSize: 10, fontWeight: "800" },
  favoriteBusy: { opacity: 0.5 },
  horizontal: {
    minHeight: 112,
    position: "relative",
    backgroundColor: colors.surface,
  },
  horizontalMain: {
    minHeight: 112,
    flexDirection: "row",
    alignItems: "center",
    padding: spacing.sm,
  },
  thumbnail: {
    width: 140,
    height: 90,
    borderRadius: radius.md,
    resizeMode: "cover",
  },
  artworkThumbnail: {
    width: 140,
    height: 90,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: radius.md,
    backgroundColor: "#E9EBEE",
  },
  horizontalContent: {
    flex: 1,
    paddingVertical: 1,
    paddingLeft: spacing.md,
    paddingRight: 36,
  },
  horizontalContentWithEdit: { paddingRight: 76 },
  meta: { color: colors.muted, fontSize: 11, marginTop: 4 },
  promoted: {
    color: colors.primaryDark,
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.5,
    marginTop: 4,
  },
  vipBadge: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start', backgroundColor: '#FFF9E5', paddingHorizontal: 4, paddingVertical: 2, borderRadius: 4, marginTop: 2, marginBottom: 2, borderWidth: 1, borderColor: '#FFE4B5' },
  vipBadgeText: { color: '#B8860B', fontSize: 7, fontWeight: '900' },
  proBadge: { alignSelf: 'flex-start', backgroundColor: '#F0F8FF', paddingHorizontal: 4, paddingVertical: 2, borderRadius: 4, marginTop: 2, marginBottom: 2, borderWidth: 1, borderColor: '#B0E0E6' },
  proBadgeText: { color: '#4682B4', fontSize: 7, fontWeight: '900' },
  vipBadgeVertical: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', backgroundColor: '#FFF9E5', paddingHorizontal: 6, paddingVertical: 3, borderRadius: 4, marginTop: 4, marginBottom: 2, borderWidth: 1, borderColor: '#FFE4B5' },
  vipBadgeTextVertical: { color: '#B8860B', fontSize: 8, fontWeight: '900' },
  proBadgeVertical: { alignSelf: 'flex-start', backgroundColor: '#F0F8FF', paddingHorizontal: 6, paddingVertical: 3, borderRadius: 4, marginTop: 4, marginBottom: 2, borderWidth: 1, borderColor: '#B0E0E6' },
  proBadgeTextVertical: { color: '#4682B4', fontSize: 8, fontWeight: '900' },
});

const rarityLabel = (rarity: NonNullable<Listing["rarity"]>) =>
  ({ standard: "STANDART", special: "ÖZEL", rare: "NADİR", unique: "TEKİL" })[
    rarity
  ];
