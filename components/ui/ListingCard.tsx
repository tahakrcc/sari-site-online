import { Pressable, StyleSheet, Text, View, Image } from 'react-native';
import { memo } from 'react';

import { colors, radius, shadow, spacing } from '@/constants/theme';
import { formatMileage, formatPrice } from '@/data/mock';
import { Listing } from '@/types/market';
import { AppIcon } from './AppIcon';
import { VehicleArtwork } from './VehicleArtwork';
import { useMyFavorites, useWatchlistMutations } from '@/hooks/api';

type Props = { listing: Listing; onPress: () => void; horizontal?: boolean };

export const ListingCard = memo(function ListingCard({ listing, onPress, horizontal = false }: Props) {
  const favorites = useMyFavorites();
  const isFavorite = favorites.some((item) => item.listingId === listing.id);
  const { toggleFavorite } = useWatchlistMutations();
  const favorite = () => { toggleFavorite({ listingGameId: listing.id }).catch(() => {}); };

  if (horizontal) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [styles.horizontal, pressed && styles.pressed]}>
        {listing.photoUrls && listing.photoUrls.length > 0 ? (
          <Image source={{ uri: listing.photoUrls[0] }} style={styles.thumbnail} />
        ) : (
          <View style={styles.artworkThumbnail}>
            <VehicleArtwork color={listing.color} category={listing.category} compact />
          </View>
        )}
        <View style={styles.horizontalContent}>
          <View style={styles.titleRow}>
            <Text style={styles.title} numberOfLines={1}>{listing.brand} {listing.model}{listing.specialName ? ` ${listing.specialName}` : ''}</Text>
            <Pressable accessibilityLabel={`${listing.brand} ${listing.model} ${isFavorite ? 'favoriden çıkar' : 'favoriye ekle'}`} hitSlop={10} onPress={(event) => { event.stopPropagation(); favorite(); }}><AppIcon name="heart" size={17} color={isFavorite ? colors.danger : colors.muted} /></Pressable>
          </View>
          <Text style={styles.trim}>{listing.categoryLabel ?? 'Otomobil'} · {listing.year} · {listing.usageLabel ?? formatMileage(listing.mileage)}</Text>
          {listing.promotionExpiresAt ? <Text style={styles.promoted}>ÖNE ÇIKAN · 6 SAAT</Text> : null}
          <Text style={styles.price}>{formatPrice(listing.price)}</Text>
          <Text style={styles.meta}>{listing.usageLabel ?? formatMileage(listing.mileage)} · {listing.postedAt}</Text>
        </View>
      </Pressable>
    );
  }

  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View>
        {listing.photoUrls && listing.photoUrls.length > 0 ? (
          <Image source={{ uri: listing.photoUrls[0] }} style={styles.coverImage} />
        ) : (
          <VehicleArtwork color={listing.color} category={listing.category} />
        )}
        {listing.rarity && listing.rarity !== 'standard' ? <Text style={[styles.featured, listing.rarity === 'unique' && styles.uniqueBadge]}>{rarityLabel(listing.rarity)}{listing.serialNumber ? ` ${listing.serialNumber}` : ''}</Text> : listing.featured && <Text style={styles.featured}>ÖNE ÇIKAN</Text>}
        <Pressable accessibilityLabel={`${listing.brand} ${listing.model} ${isFavorite ? 'favoriden çıkar' : 'favoriye ekle'}`} onPress={(event) => { event.stopPropagation(); favorite(); }} style={styles.favorite}><AppIcon name="heart" size={19} color={isFavorite ? colors.danger : colors.ink} /></Pressable>
      </View>
      <View style={styles.content}>
        <Text style={styles.title}>{listing.brand} {listing.model}{listing.specialName ? ` ${listing.specialName}` : ''} {listing.trim}</Text>
        <Text style={styles.price}>{formatPrice(listing.price)}</Text>
        <View style={styles.facts}>
          <Text style={styles.fact}>{listing.year}</Text>
          <Text style={styles.dot}>•</Text>
          <Text style={styles.fact}>{formatMileage(listing.mileage)}</Text>
          <Text style={styles.dot}>•</Text>
          <Text style={styles.fact}>{listing.transmission}</Text>
        </View>
        <View style={styles.footer}>
          <Text style={styles.location} numberOfLines={1}>{listing.location}</Text>
          <Text style={styles.time}>{listing.postedAt}</Text>
        </View>
      </View>
    </Pressable>
  );
}, (previous, next) => previous.listing === next.listing && previous.horizontal === next.horizontal);

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, ...shadow },
  pressed: { opacity: 0.8 },
  coverImage: { width: '100%', height: 160, resizeMode: 'cover' },
  content: { padding: spacing.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flex: 1, color: colors.text, fontSize: 13, fontWeight: '600' },
  trim: { color: colors.muted, fontSize: 10, marginTop: 3 },
  price: { color: colors.brandBlue, fontSize: 16, fontWeight: '700', marginTop: 6, letterSpacing: -0.2 },
  facts: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm },
  fact: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  dot: { color: colors.subtle, paddingHorizontal: 6 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.md, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
  location: { flex: 1, color: colors.muted, fontSize: 11 },
  time: { color: colors.subtle, fontSize: 11, marginLeft: spacing.sm },
  featured: { position: 'absolute', left: spacing.sm, top: spacing.sm, paddingHorizontal: 8, paddingVertical: 5, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.primary, color: colors.ink, fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  uniqueBadge: { backgroundColor: '#25202B', color: '#F4D66A' },
  favorite: { position: 'absolute', right: spacing.sm, top: spacing.sm, width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.88)', alignItems: 'center', justifyContent: 'center' },
  horizontal: { minHeight: 112, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, padding: spacing.sm },
  thumbnail: { width: 140, height: 90, borderRadius: radius.md, resizeMode: 'cover' },
  artworkThumbnail: { width: 140, height: 90, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderRadius: radius.md, backgroundColor: '#E9EBEE' },
  horizontalContent: { flex: 1, paddingVertical: 1, paddingLeft: spacing.md },
  meta: { color: colors.muted, fontSize: 10, marginTop: 4 },
  promoted: { color: colors.primaryDark, fontSize: 8, fontWeight: '900', letterSpacing: 0.5, marginTop: 4 },
});

const rarityLabel = (rarity: NonNullable<Listing['rarity']>) => ({ standard: 'STANDART', special: 'ÖZEL', rare: 'NADİR', unique: 'TEKİL' })[rarity];
