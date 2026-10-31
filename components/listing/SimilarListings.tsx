import { memo } from 'react';
import { useSafeRouter } from '@/lib/navigation';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { AppIcon } from '@/components/ui/AppIcon';
import { colors } from '@/constants/theme';
import { formatPrice } from '@/data/mock';

type Props = { listingId: string };

export const SimilarListings = memo(function SimilarListings({ listingId }: Props) {
  const router = useSafeRouter();
  const rotation = Math.floor(Date.now() / 86_400_000);
  const listings = useQuery(api.listingSimilar.forListing, { gameId: listingId, rotation });
  if (!listings?.length) return null;

  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <View>
          <Text style={styles.title}>Benzer ilanlar</Text>
          <Text style={styles.subtitle}>İlginizi çekebilecek diğer araçlar</Text>
        </View>
        <AppIcon name="right" size={17} color={colors.subtle} />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.strip}
        accessibilityLabel="Benzer ilanlar, yatay kaydırın"
      >
        {listings.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={`${item.brand} ${item.model}, ${formatPrice(item.price)} ilanını aç`}
            onPress={() => router.replace(`/listing/${item.id}`)}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}
          >
            <VehiclePhoto
              photoUrls={item.photoUrl ? [item.photoUrl] : undefined}
              model3d={item.model3d}
              label={item.categoryLabel}
              style={styles.photo}
            />
            <View style={styles.copy}>
              <Text numberOfLines={1} style={styles.vehicle}>{item.brand} {item.model}</Text>
              <Text numberOfLines={1} style={styles.price}>{formatPrice(item.price)}</Text>
              <Text style={styles.seller}>{item.sellerType === 'system' ? 'Sistem Pazarı' : 'Oyuncu ilanı'}</Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
});

const styles = StyleSheet.create({
  section: { backgroundColor: colors.surface, paddingVertical: 18, borderTopWidth: 1, borderTopColor: colors.border },
  heading: { paddingHorizontal: 16, marginBottom: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: colors.text, fontSize: 17, fontWeight: '900' },
  subtitle: { color: colors.subtle, fontSize: 11, marginTop: 3 },
  strip: { paddingHorizontal: 16, gap: 10 },
  card: { width: 145, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  pressed: { opacity: 0.75 },
  photo: { width: 145, height: 100 },
  copy: { paddingHorizontal: 10, paddingVertical: 9, gap: 4 },
  vehicle: { color: colors.text, fontWeight: '800', fontSize: 12 },
  price: { color: colors.brandBlue, fontWeight: '900', fontSize: 13 },
  seller: { color: colors.subtle, fontSize: 10 },
});
