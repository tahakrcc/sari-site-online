import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { runtimeLocaleTag } from '@/lib/runtimeLocale';
import { localAsset } from '@/lib/localAsset';

import { useSafeRouter } from '@/lib/navigation';
import { type Href } from 'expo-router';
import { FlatList, Image, Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, radius, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { usePublicProfile } from '@/hooks/api';
import { useCollectibleVehicles } from '@/hooks/useMarketData';
import { Listing } from '@/types/market';
import { Vehicle, VehicleRarity } from '@/types/vehicle';

type GallerySummary = { ownerId: string; name: string };

export default function CollectionsScreen() {
  const router = useSafeRouter();
  const vehicles = useCollectibleVehicles();

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Nadir Araçlar" compact onBack={() => router.back()} />
      <View style={styles.intro}>
        <AppIcon name="rare" size={22} color={colors.primaryDark} />
        <View style={styles.introCopy}>
          <Text style={styles.introTitle}>SS Koleksiyon Pazarı</Text>
          <Text style={styles.introText}>Nadir araçların sahibi, satış ve galeri durumu canlı olarak gösterilir.</Text>
        </View>
        <Text style={styles.count}>{vehicles.length}</Text>
      </View>
      <Pressable onPress={() => router.push('/tk-shop' as Href)} style={{ marginHorizontal: 16, marginTop: 12, padding: 12, borderRadius: 8, backgroundColor: '#173A32' }}>
        <Text style={{ color: '#FFE2A0', fontWeight: '900', textAlign: 'center' }}>TK Jetonu Koleksiyon Mağazası ›</Text>
      </Pressable>
      <FlatList
        contentContainerStyle={styles.content}
        data={vehicles}
        initialNumToRender={4}
        keyExtractor={(vehicle) => vehicle.id}
        renderItem={({ item }) => <CollectionRow vehicle={item} />}
        showsVerticalScrollIndicator={false}
        windowSize={5}
        ListEmptyComponent={<View style={styles.empty}><AppIcon name="rare" size={30} color={colors.subtle} /><Text style={styles.emptyTitle}>Koleksiyon aracı bulunmuyor</Text><Text style={styles.emptyText}>Admin tarafından oluşturulan nadir ve tekil araçlar burada görünür.</Text></View>}
      />
    </ScreenSafeArea>
  );
}

function CollectionRow({ vehicle }: { vehicle: Vehicle }) {
  const router = useSafeRouter();
  const ownerProfile = usePublicProfile(vehicle.currentOwner.type === 'player' ? vehicle.currentOwner.id : undefined);
  const openOwner = (vehicle: Vehicle, gallery?: GallerySummary) => {
    if (gallery) return router.push(`/gallery/${gallery.ownerId}`);
    if (vehicle.currentOwner.type === 'player') return router.push(`/player/${vehicle.currentOwner.id}`);
    router.push(`/vehicle/${vehicle.id}`);
  };

  const listings = useQuery(api.listings.activeByVehicleIds, { gameIds: [vehicle.id] });
  const listing = (listings?.[0] ?? undefined) as Listing | undefined;
  const ownerGallery = ownerProfile?.gallery ? { ownerId: ownerProfile.id, name: ownerProfile.gallery.name } : undefined;
  const sellerGallery = listing?.galleryName
    ? { ownerId: listing.listedByGalleryId ?? listing.sellerId, name: listing.galleryName }
    : undefined;
  const displayGallery = sellerGallery ?? ownerGallery;

  return (
    <CollectionCard
      gallery={displayGallery}
      listing={listing}
      onOpen={() => {
        if (listing) return router.push(`/listing/${listing.id}`);
        if (displayGallery) return router.push(`/gallery/${displayGallery.ownerId}`);
        if (vehicle.currentOwner.type === 'player') return router.push(`/player/${vehicle.currentOwner.id}`);
        router.push(`/vehicle/${vehicle.id}`);
      }}
      onOpenOwner={() => openOwner(vehicle, ownerGallery)}
      vehicle={vehicle}
    />
  );
}

function CollectionCard({ vehicle, listing, gallery, onOpen, onOpenOwner }: {
  vehicle: Vehicle;
  listing?: Listing;
  gallery?: GallerySummary;
  onOpen: () => void;
  onOpenOwner: () => void;
}) {
  const status = listing ? 'SATILIK' : gallery ? 'GALERİ KOLEKSİYONUNDA' : 'ÖZEL KOLEKSİYONDA';
  const action = listing ? 'SATILIK İLANA GİT' : gallery ? 'GALERİYİ AÇ' : vehicle.currentOwner.type === 'player' ? 'PROFİLİ AÇ' : 'ARAÇ DETAYI';
  const ownerDestination = vehicle.currentOwner.type === 'system' ? 'Araç detayını aç' : gallery?.ownerId === vehicle.currentOwner.id ? 'Sahibin galerisini aç' : 'Sahibin profilini aç';
  const primaryLabel = `${vehicle.brand} ${vehicle.model}; ${status}; ${action}`;

  return (
    <View style={styles.card}>
      <Pressable accessibilityLabel={`${vehicle.brand} ${vehicle.model} görselinden ${action}`} onPress={onOpen} style={({ pressed }) => [styles.media, pressed && styles.cardPressed]}>
        {listing?.photoUrls?.[0] ? (
          <Image accessibilityLabel={`${vehicle.brand} ${vehicle.model} ilan fotoğrafı`} source={{ uri: localAsset(listing.photoUrls[0]) }} resizeMode="cover" style={styles.photo} />
        ) : (
          <View style={styles.canvas}>
            <VehiclePhoto photoUrls={vehicle.photoUrls} label={vehicle.categoryLabel} style={{ height: "100%" }} />
          </View>
        )}
        <Text style={[styles.rarity, vehicle.rarity === 'unique' && styles.unique]}>{rarityLabel(vehicle.rarity)}</Text>
        <Text style={[styles.status, listing && styles.statusSale]}>{status}</Text>
      </Pressable>

      <View style={styles.copy}>
        <Pressable accessibilityLabel={`${vehicle.brand} ${vehicle.model} bilgisinden ${action}`} onPress={onOpen}>
          <Text numberOfLines={1} style={styles.title}>{vehicle.brand} {vehicle.model}{vehicle.specialName ? ` ${vehicle.specialName}` : ''}</Text>
          <Text style={styles.trim}>{vehicle.collectibleOnly ? 'Numaralı koleksiyon aracı' : `${vehicle.year} · ${vehicle.trim}`}</Text>
          <Text style={styles.serial}>{vehicle.serialNumber ?? 'ÖZEL SERİ'}</Text>
        </Pressable>

        <Pressable accessibilityLabel={ownerDestination} hitSlop={6} onPress={(event) => { event.stopPropagation(); onOpenOwner(); }} style={styles.ownerButton}>
          <View style={styles.ownerAvatar}><Text style={styles.ownerInitial}>{vehicle.currentOwner.displayName.slice(0, 2).toLocaleUpperCase(runtimeLocaleTag())}</Text></View>
          <View style={styles.ownerCopy}>
            <Text style={styles.ownerLabel}>SAHİBİ</Text>
            <Text numberOfLines={1} style={styles.owner}>{vehicle.currentOwner.displayName}</Text>
          </View>
          {gallery?.ownerId === vehicle.currentOwner.id ? <Text style={styles.galleryBadge}>GALERİ</Text> : null}
          <AppIcon name="right" size={12} color={colors.subtle} />
        </Pressable>

        {sellerGalleryLabel(listing, gallery) ? <Text numberOfLines={1} style={styles.sellerGallery}>{sellerGalleryLabel(listing, gallery)}</Text> : null}
        {!vehicle.collectibleOnly ? <Text style={styles.price}>{formatPrice(listing?.price ?? vehicle.marketValue)}</Text> : null}
        <Pressable accessibilityLabel={primaryLabel} onPress={onOpen} style={({ pressed }) => [styles.actionRow, pressed && styles.actionPressed]}><Text style={styles.actionText}>{action}</Text><AppIcon name="right" size={13} color={colors.brandBlue} /></Pressable>
      </View>
    </View>
  );
}

function sellerGalleryLabel(listing?: Listing, gallery?: GallerySummary) {
  if (!listing || !gallery) return undefined;
  return listing.isConsignment ? `Konsinye satış · ${gallery.name}` : `Satış galerisi · ${gallery.name}`;
}

const rarityLabel = (rarity: VehicleRarity) => ({ standard: 'STANDART', special: 'ÖZEL', rare: 'NADİR', unique: 'TEKİL' })[rarity];

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  intro: { minHeight: 76, flexDirection: 'row', alignItems: 'center', padding: spacing.lg, borderBottomWidth: 1, borderBottomColor: '#E2CB6E', backgroundColor: '#FFF9E2' },
  introCopy: { flex: 1, marginLeft: spacing.md }, introTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' }, introText: { color: colors.muted, fontSize: 8, lineHeight: 12, marginTop: 4 }, count: { color: colors.primaryDark, fontSize: 18, fontWeight: '900' },
  content: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xxxl },
  card: { minHeight: 152, flexDirection: 'row', overflow: 'hidden', borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface }, cardPressed: { opacity: 0.82 },
  media: { position: 'relative', width: 138, minHeight: 152, overflow: 'hidden', backgroundColor: '#E9EBEE' }, photo: { width: '100%', height: '100%' }, canvas: { width: '100%', height: '100%' },
  rarity: { position: 'absolute', left: 6, top: 6, paddingHorizontal: 6, paddingVertical: 4, overflow: 'hidden', color: colors.ink, fontSize: 7, fontWeight: '900', backgroundColor: colors.primary }, unique: { color: '#F4D66A', backgroundColor: '#25202B' },
  status: { position: 'absolute', right: 6, bottom: 6, maxWidth: 124, paddingHorizontal: 6, paddingVertical: 4, overflow: 'hidden', color: colors.surface, fontSize: 6, fontWeight: '900', textAlign: 'center', backgroundColor: colors.muted }, statusSale: { backgroundColor: colors.success },
  copy: { flex: 1, minWidth: 0, padding: spacing.md }, title: { color: colors.ink, fontSize: 12, fontWeight: '900' }, trim: { color: colors.muted, fontSize: 8, marginTop: 3 }, serial: { color: colors.primaryDark, fontSize: 8, fontWeight: '900', letterSpacing: 0.5, marginTop: 5 },
  ownerButton: { minHeight: 38, flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm, paddingHorizontal: 6, borderWidth: 1, borderColor: colors.border, backgroundColor: '#F7F9FA' }, ownerAvatar: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: colors.ink }, ownerInitial: { color: colors.primary, fontSize: 7, fontWeight: '900' }, ownerCopy: { flex: 1, minWidth: 0, marginLeft: 7 }, ownerLabel: { color: colors.subtle, fontSize: 6, fontWeight: '800' }, owner: { color: colors.ink, fontSize: 8, fontWeight: '800', marginTop: 1 }, galleryBadge: { marginRight: 5, paddingHorizontal: 5, paddingVertical: 3, overflow: 'hidden', color: colors.primaryDark, fontSize: 6, fontWeight: '900', backgroundColor: '#FFF2A8' },
  sellerGallery: { color: colors.brandBlue, fontSize: 7, fontWeight: '700', marginTop: 6 }, price: { color: colors.brandBlue, fontSize: 14, fontWeight: '900', marginTop: 6 }, actionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }, actionText: { color: colors.brandBlue, fontSize: 7, fontWeight: '900', letterSpacing: 0.4 },
  actionPressed: { opacity: 0.55 },
  empty: { alignItems: 'center', padding: spacing.xxxl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, emptyTitle: { color: colors.ink, fontSize: 12, fontWeight: '700', marginTop: spacing.md }, emptyText: { color: colors.muted, fontSize: 9, textAlign: 'center', marginTop: 4 },
});
