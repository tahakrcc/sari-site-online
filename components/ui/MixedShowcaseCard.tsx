import { ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, spacing } from '@/constants/theme';
import { ClassifiedListing, classifiedSections } from '@/data/classifieds';
import { formatMileage, formatPrice } from '@/data/mock';
import { Listing } from '@/types/market';
import { VehicleCanvas } from '../3d/VehicleCanvas';

export type MixedShowcaseItem =
  | { kind: 'vehicle'; id: string; listing: Listing }
  | { kind: 'classified'; id: string; listing: ClassifiedListing };

export function MixedShowcaseCard({ item, onPress }: { item: MixedShowcaseItem; onPress: () => void }) {
  let title: string;
  let category: string;
  let facts: string;
  let visual: ReactNode;
  let suffix: string | undefined;
  if (item.kind === 'vehicle') {
    const listing = item.listing;
    title = `${listing.brand} ${listing.model} ${listing.trim}`;
    category = listing.categoryLabel ?? 'Vasıta';
    facts = `${listing.year} · ${formatMileage(listing.mileage)} · ${listing.transmission}`;
    visual = <VehicleCanvas color={listing.color as any} category={listing.category as any} brand={listing.brand} autoRotate={true} />;
  } else {
    const listing = item.listing;
    const section = classifiedSections[listing.section];
    if (!section) return null;
    title = listing.title;
    category = section.shortLabel;
    facts = listing.attributes.slice(0, 3).map((a) => a.value).join(' · ');
    suffix = listing.priceSuffix;
    
    if (listing.section === 'rental') {
      const brand = listing.attributes.find((a) => a.label === 'Marka')?.value;
      const vehicleCategory = listing.category === 'motorcycle' ? 'motorcycle' : 'automobile';
      visual = <VehicleCanvas color="white" category={vehicleCategory as any} brand={brand} autoRotate={true} />;
    } else {
      visual = listing.photoUrls?.[0] ? <Image source={{ uri: listing.photoUrls[0] }} resizeMode="cover" style={styles.coverImage} /> : <><Text style={styles.visualSection}>{section.label.toLocaleUpperCase('tr-TR')}</Text><Text style={styles.monogram}>{listing.monogram}</Text></>;
    }
  }
  const listing = item.listing;

  return <Pressable accessibilityLabel={`${title} karma vitrin ilanını aç`} onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
    <View style={styles.visual}>
      {visual}
      <Text style={styles.category}>{category.toLocaleUpperCase('tr-TR')}</Text>
      {listing.featured ? <Text style={styles.featured}>ÖNE ÇIKAN</Text> : null}
    </View>
    <View style={styles.content}>
      <Text style={styles.title} numberOfLines={2}>{title}</Text>
      <View style={styles.priceRow}><Text style={styles.price}>{formatPrice(listing.price)}</Text>{suffix ? <Text style={styles.suffix}>{suffix}</Text> : null}</View>
      <Text style={styles.facts} numberOfLines={1}>{facts}</Text>
      <View style={styles.footer}><Text style={styles.location} numberOfLines={1}>{listing.location}</Text><Text style={styles.time}>{listing.postedAt}</Text></View>
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, pressed: { opacity: 0.72 },
  visual: { height: 105, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: '#E8EAED' }, coverImage: { width: '100%', height: '100%' }, visualSection: { position: 'absolute', left: 7, top: 7, color: colors.subtle, fontSize: 5, fontWeight: '900', letterSpacing: 0.4 }, monogram: { color: '#3B4249', fontSize: 30, fontWeight: '200' },
  category: { position: 'absolute', right: 6, top: 6, paddingHorizontal: 6, paddingVertical: 4, color: colors.brandBlue, backgroundColor: 'rgba(255,255,255,0.9)', fontSize: 5, fontWeight: '900' }, featured: { position: 'absolute', left: 0, bottom: 0, paddingHorizontal: 7, paddingVertical: 5, color: colors.ink, backgroundColor: colors.primary, fontSize: 5, fontWeight: '900' },
  content: { padding: spacing.sm }, title: { minHeight: 27, color: colors.text, fontSize: 9, lineHeight: 13, fontWeight: '900' }, priceRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 5 }, price: { color: colors.brandBlue, fontSize: 11, fontWeight: '900' }, suffix: { color: colors.muted, fontSize: 6, marginLeft: 3 }, facts: { color: colors.muted, fontSize: 6, marginTop: 6 }, footer: { flexDirection: 'row', justifyContent: 'space-between', gap: 4, marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border }, location: { flex: 1, color: colors.muted, fontSize: 6 }, time: { color: colors.subtle, fontSize: 6 },
});
