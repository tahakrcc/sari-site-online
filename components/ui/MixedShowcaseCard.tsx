import { runtimeLocaleTag } from '@/lib/runtimeLocale';

import { Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { colors, spacing } from '@/constants/theme';
import { formatMileage, formatPrice } from '@/data/mock';
import { Listing } from '@/types/market';
import { isListingPromoted } from '@/lib/promotion';
import { VehiclePhoto } from './VehiclePhoto';
import { BrandIdentityMark } from './BrandIdentityMark';

export type MixedShowcaseItem = { kind: 'vehicle'; id: string; listing: Listing };

export function MixedShowcaseCard({ item, onPress, now = Date.now() }: { item: MixedShowcaseItem; onPress: () => void; now?: number }) {
  const listing = item.listing;
  const title = listing.title ?? `${listing.brand} ${listing.model} ${listing.trim}`;
  const category = listing.categoryLabel ?? 'Vasıta';
  const facts = `${listing.year} · ${formatMileage(listing.mileage)} · ${listing.transmission}`;
  const visual = <VehiclePhoto photoUrls={listing.photoUrls} model3d={listing.model3d} label={listing.categoryLabel} compact style={styles.coverImage} />;

  return <Pressable accessibilityLabel={`${title} karma vitrin ilanını aç`} onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
    <View style={styles.visual}>
      {visual}
      <Text style={styles.category}>{category.toLocaleUpperCase(runtimeLocaleTag())}</Text>
      {isListingPromoted(listing, now) ? <Text style={styles.featured}>ÖNE ÇIKAN</Text> : null}
    </View>
    <View style={styles.content}>
      <View style={styles.brandMark}><BrandIdentityMark brand={listing.brand} model={listing.model} size={22} /></View>
      <View style={styles.copy}>
        <Text style={styles.title} numberOfLines={2}>{title}</Text>
        <View style={styles.priceRow}><Text style={styles.price}>{formatPrice(listing.price)}</Text></View>
        <Text style={styles.facts} numberOfLines={1}>{facts}</Text>
        <View style={styles.footer}><Text style={styles.location} numberOfLines={1}>{listing.location}</Text><Text style={styles.time}>{listing.postedAt}</Text></View>
      </View>
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, pressed: { opacity: 0.72 },
  visual: { height: 105, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: '#E8EAED' }, coverImage: { width: '100%', height: '100%' },
  category: { position: 'absolute', right: 6, top: 6, paddingHorizontal: 6, paddingVertical: 4, color: colors.brandBlue, backgroundColor: 'rgba(255,255,255,0.9)', fontSize: 5, fontWeight: '900' }, featured: { position: 'absolute', left: 0, bottom: 0, paddingHorizontal: 7, paddingVertical: 5, color: colors.ink, backgroundColor: colors.primary, fontSize: 5, fontWeight: '900' },
  content: { flexDirection: 'row', alignItems: 'flex-start', gap: 5, padding: spacing.sm }, brandMark: { width: 22, height: 22 }, copy: { flex: 1, minWidth: 0 }, title: { minHeight: 27, color: colors.text, fontSize: 9, lineHeight: 13, fontWeight: '900' }, priceRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 5 }, price: { color: colors.brandBlue, fontSize: 11, fontWeight: '900' }, facts: { color: colors.muted, fontSize: 6, marginTop: 6 }, footer: { flexDirection: 'row', justifyContent: 'space-between', gap: 4, marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border }, location: { flex: 1, color: colors.muted, fontSize: 6 }, time: { color: colors.subtle, fontSize: 6 },
});
