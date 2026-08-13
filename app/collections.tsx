import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehicleArtwork } from '@/components/ui/VehicleArtwork';
import { colors, spacing } from '@/constants/theme';
import { highestAuctionBid } from '@/data/auctions';
import { formatPrice } from '@/data/mock';
import { useAllListings, useAllVehicles } from '@/hooks/useMarketData';
import { VehicleRarity } from '@/types/vehicle';
import { VehicleAuction } from '@/types/auction';
import { useAuctions } from '@/hooks/api';
import { api } from '@/convex/_generated/api';

export default function CollectionsScreen() {
  const router = useRouter();
  const vehicles = useAllVehicles().filter((vehicle) => vehicle.rarity !== 'standard');
  const listings = useAllListings();
  const auctions = useAuctions();

  return <View style={styles.screen}><MarketHeader title="Nadir Araçlar" compact onBack={() => router.back()} /><View style={styles.intro}><AppIcon name="rare" size={22} color={colors.primaryDark} /><View style={styles.introCopy}><Text style={styles.introTitle}>SS Koleksiyon Pazarı</Text><Text style={styles.introText}>Özel, limitli ve tekil araçların doğrulanmış seri kayıtları.</Text></View><Text style={styles.count}>{vehicles.length}</Text></View><ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
    {vehicles.map((vehicle) => { const listing = listings.find((item) => item.vehicleId === vehicle.id); const auction = auctions.find((item) => item.vehicleId === vehicle.id && item.status !== 'ended' && Date.now() < Date.parse(item.endsAt)); const auctionBid = auction ? highestAuctionBid(auction) : undefined; return <Pressable accessibilityLabel={`${vehicle.brand} ${vehicle.model} koleksiyon aracını aç`} key={vehicle.id} onPress={() => auction ? router.push(`/auction/${auction.id}`) : router.push(`/vehicle/${vehicle.id}`)} style={styles.card}><View><VehicleArtwork color={vehicle.color} compact /><Text style={[styles.rarity, vehicle.rarity === 'unique' && styles.unique]}>{rarityLabel(vehicle.rarity)}</Text></View><View style={styles.copy}><Text style={styles.title}>{vehicle.brand} {vehicle.model}{vehicle.specialName ? ` ${vehicle.specialName}` : ''}</Text><Text style={styles.trim}>{vehicle.year} · {vehicle.trim}</Text><Text style={styles.serial}>{vehicle.serialNumber ?? 'ÖZEL SERİ'}</Text><Text style={styles.owner}>{vehicle.currentOwner.displayName}</Text><Text style={styles.price}>{formatPrice(auctionBid?.amount ?? auction?.startingPrice ?? listing?.price ?? vehicle.lastSalePrice)}</Text><Text style={styles.saleState}>{auction ? 'CANLI AÇIK ARTIRMA' : listing ? 'AKTİF İLAN' : 'KOLEKSİYONDA'}</Text></View><AppIcon name="right" size={15} color={colors.subtle} /></Pressable>; })}
    {vehicles.length === 0 && <View style={styles.empty}><AppIcon name="rare" size={30} color={colors.subtle} /><Text style={styles.emptyTitle}>Koleksiyon aracı bulunmuyor</Text><Text style={styles.emptyText}>Admin tarafından oluşturulan nadir ve tekil araçlar burada görünür.</Text></View>}
  </ScrollView></View>;
}

const rarityLabel = (rarity: VehicleRarity) => ({ standard: 'STANDART', special: 'ÖZEL', rare: 'NADİR', unique: 'TEKİL' })[rarity];
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.background }, intro: { minHeight: 70, flexDirection: 'row', alignItems: 'center', padding: spacing.lg, borderBottomWidth: 1, borderBottomColor: '#E2CB6E', backgroundColor: '#FFF9E2' }, introCopy: { flex: 1, marginLeft: spacing.md }, introTitle: { color: colors.ink, fontSize: 12, fontWeight: '800' }, introText: { color: colors.muted, fontSize: 8, marginTop: 4 }, count: { color: colors.primaryDark, fontSize: 18, fontWeight: '900' }, content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxxl }, card: { flexDirection: 'row', alignItems: 'center', padding: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, rarity: { position: 'absolute', left: 5, top: 5, paddingHorizontal: 6, paddingVertical: 4, overflow: 'hidden', color: colors.ink, fontSize: 7, fontWeight: '900', backgroundColor: colors.primary }, unique: { color: '#F4D66A', backgroundColor: '#25202B' }, copy: { flex: 1, marginLeft: spacing.md }, title: { color: colors.ink, fontSize: 11, fontWeight: '800' }, trim: { color: colors.muted, fontSize: 8, marginTop: 3 }, serial: { color: colors.primaryDark, fontSize: 8, fontWeight: '900', letterSpacing: 0.5, marginTop: 5 }, owner: { color: colors.muted, fontSize: 8, marginTop: 4 }, price: { color: colors.brandBlue, fontSize: 13, fontWeight: '900', marginTop: 5 }, saleState: { color: colors.success, fontSize: 7, fontWeight: '800', marginTop: 3 }, empty: { alignItems: 'center', padding: spacing.xxxl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, emptyTitle: { color: colors.ink, fontSize: 12, fontWeight: '700', marginTop: spacing.md }, emptyText: { color: colors.muted, fontSize: 9, textAlign: 'center', marginTop: 4 } });
