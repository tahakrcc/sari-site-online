import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { ListingCard } from '@/components/ui/ListingCard';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehicleArtwork } from '@/components/ui/VehicleArtwork';
import { Canvas } from '@react-three/fiber';
import { Environment, OrbitControls } from '@react-three/drei';
import { GalleryBuilding, getGalleryTier } from '@/components/3d/GalleryBuilding';
import { GalleryTiersPreview } from '@/components/gallery/GalleryTiersPreview';
import { ProceduralCar } from '@/components/3d/ProceduralCar';
import { useState, Suspense } from 'react';
import { Modal, SafeAreaView } from 'react-native';
import { useIsFocused } from '@/hooks/useIsFocused';
import { colors, spacing } from '@/constants/theme';
import { usePublicProfile, useToggleFollowMutation } from '@/hooks/api';
import { useAllListings, useAllVehicles } from '@/hooks/useMarketData';

export default function GalleryProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const profile = usePublicProfile(id);
  const toggleFollowPlayer = useToggleFollowMutation();
  const listings = useAllListings().filter((listing) => listing.sellerId === id);
  const vehicles = useAllVehicles();
  const isOwn = profile?.isSelf ?? false;
  const gallery = profile?.gallery;
  const isFollowing = profile?.isFollowing ?? false;
  const [showTiersModal, setShowTiersModal] = useState(false);
  const [collection, setCollection] = useState<'all' | 'new' | 'rare' | 'consignment'>('all');
  const isFocused = useIsFocused();

  if (!profile || !gallery) return <View style={styles.screen}><MarketHeader title="Galeri Profili" compact onBack={() => router.back()} /><View style={styles.missing}><Text style={styles.missingTitle}>Galeri bulunamadı.</Text></View></View>;
  const owner = profile;
  const showcase = owner.showcaseVehicleIds.map((vehicleId) => vehicles.find((vehicle) => vehicle.id === vehicleId)).filter((vehicle) => vehicle?.currentOwner.id === id);
  const rating = owner.rating;
  const displayListings = collection === 'rare'
    ? listings.filter((listing) => listing.rarity && listing.rarity !== 'standard')
    : collection === 'consignment'
      ? listings.filter((listing) => listing.isConsignment)
      : collection === 'new'
        ? [...listings].sort((a, b) => Date.parse(b.publishedAt ?? '') - Date.parse(a.publishedAt ?? '')).slice(0, 6)
        : listings;

  return <View style={styles.screen}><MarketHeader title={gallery.name} compact onBack={() => router.back()} /><ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}><View style={[styles.hero, gallery.theme === 'midnight' && styles.heroMidnight, gallery.theme === 'heritage' && styles.heroHeritage]}>
    
    <View style={StyleSheet.absoluteFill}>
      <Canvas frameloop={isFocused ? 'always' : 'never'} camera={{ position: [-8, 6, 14], fov: 45 }}>
        <ambientLight intensity={0.5} />
        <directionalLight position={[5, 10, 5]} intensity={1.5} />
        <Suspense fallback={null}>
          <GalleryBuilding tier={getGalleryTier(owner.level)} name={gallery.name} />
          
          {/* Vitrin Araçları */}
          {showcase.slice(0, 3).map((v, i) => {
            if (!v) return null;
            // 3 aracı yan yana diz (-4, 0, 4)
            const xPos = (i - 1) * 4.5;
            return (
              <group key={v.id} position={[xPos, 0, 2]} rotation={[0, -Math.PI / 6, 0]}>
                <ProceduralCar color={v.color as any} category={v.category as any} brand={v.brand} plateText={gallery.plateText} />
              </group>
            );
          })}

          <Environment preset="city" />
        </Suspense>
        <OrbitControls enableZoom={false} enablePan={false} autoRotate autoRotateSpeed={1.5} maxPolarAngle={Math.PI / 2 - 0.05} />
      </Canvas>
      <View style={styles.heroOverlay} pointerEvents="none" />
    </View>
  </View>
  
  {/* Profil Bilgileri (Hero'dan taşındı) */}
  <View style={styles.profileInfo}>
    <View style={styles.profileHeader}>
      <View style={styles.logo}><Text style={styles.logoText}>{gallery.logoText ?? 'SS'}</Text></View>
      <View style={styles.profileTexts}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={styles.galleryNameBlack}>{gallery.name}</Text>
          <Pressable accessibilityLabel="Galeri Bilgisi" onPress={() => setShowTiersModal(true)}>
            <AppIcon name="info" size={16} color={colors.brandBlue} />
          </Pressable>
        </View>
        <View style={styles.ownerRowBlack}>{gallery.verified ? <AppIcon name="verified" size={14} color={colors.success} /> : null}<Text style={styles.ownerTextBlack}>{owner.displayName} · @{owner.username}{gallery.trustScore !== undefined ? ` · Güven ${gallery.trustScore}` : ''}</Text></View>
      </View>
    </View>
    <Text style={styles.descriptionBlack}>{gallery.description}</Text>
    {gallery.announcement ? <View style={styles.announcement}><AppIcon name="bell" size={14} color={colors.brandBlue} /><Text style={styles.announcementText}>{gallery.announcement}</Text></View> : null}
    
    {isOwn ? (
      <Pressable accessibilityLabel="Galeriyi düzenle" onPress={() => router.push('/gallery/manage')} style={styles.heroButtonDark}>
        <Text style={styles.heroButtonTextDark}>Galeriyi Düzenle</Text>
      </Pressable>
    ) : (
      <Pressable accessibilityLabel={isFollowing ? 'Galeriyi takipten çık' : 'Galeriyi takip et'} onPress={() => { toggleFollowPlayer({ targetPlayerId: id as any }).catch(() => {}); }} style={[styles.heroButtonDark, isFollowing && styles.heroButtonFollowing]}>
        <Text style={[styles.heroButtonTextDark, isFollowing && styles.heroButtonTextFollowing]}>{isFollowing ? 'Takipte' : 'Galeriyi Takip Et'}</Text>
      </Pressable>
    )}
    {isOwn ? (
      <Pressable accessibilityLabel="Galeri kontrol merkezini aç" onPress={() => router.push('/gallery/dashboard')} style={styles.secondaryAction}>
        <AppIcon name="document" size={15} color={colors.brandBlue} />
        <Text style={styles.secondaryActionText}>Kontrol Merkezi · analiz, ilan ve fırsatlar</Text>
        <AppIcon name="right" size={13} color={colors.subtle} />
      </Pressable>
    ) : (
      <Pressable accessibilityLabel="Bu galeriye araç sat veya konsinye ver" onPress={() => router.push({ pathname: '/gallery/sell', params: { galleryId: id } })} style={styles.secondaryAction}>
        <AppIcon name="rare" size={15} color={colors.brandBlue} />
        <Text style={styles.secondaryActionText}>Bu galeriye araç sat / konsinye ver</Text>
        <AppIcon name="right" size={13} color={colors.subtle} />
      </Pressable>
    )}
  </View>
  
  <View style={styles.stats}><Stat value={rating.toFixed(1)} label="yıldız" /><Stat value={`${owner.saleCount}`} label="toplam satış" /><Stat value={`${owner.followerCount + (!isOwn && isFollowing ? 1 : 0)}`} label="takipçi" /><Stat value={`${listings.length}`} label="aktif ilan" /></View><View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Vitrin Araçları</Text><Text style={styles.sectionCount}>{showcase.length}/{gallery.benefits?.showcaseSlots ?? 3}</Text></View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.showcase}>{showcase.map((vehicle) => vehicle && <Pressable key={vehicle.id} onPress={() => router.push(`/vehicle/${vehicle.id}`)} style={styles.showcaseCard}>
    <View style={{ height: 94, width: '100%', alignItems: 'center', backgroundColor: '#E9EBEE' }}>
      <VehicleArtwork color={vehicle.color} category={vehicle.category} compact />
    </View>
    <View style={styles.showcaseCopy}><Text style={styles.vehicleName}>{vehicle.brand} {vehicle.model}</Text><Text style={styles.vehicleMeta}>{vehicle.specialName ?? vehicle.trim}</Text></View></Pressable>)}{showcase.length === 0 && <View style={styles.emptyShowcase}><Text style={styles.emptyText}>Vitrinde araç bulunmuyor.</Text></View>}</ScrollView><View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Galeri Koleksiyonları</Text><Text style={styles.sectionCount}>{displayListings.length}</Text></View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.collections}>{([{ id: 'all', label: 'Tüm ilanlar' }, { id: 'new', label: 'Yeni gelenler' }, { id: 'rare', label: 'Nadir araçlar' }, { id: 'consignment', label: 'Konsinye' }] as const).map((item) => <Pressable key={item.id} onPress={() => setCollection(item.id)} style={[styles.collectionChip, collection === item.id && styles.collectionChipActive]}><Text style={[styles.collectionText, collection === item.id && styles.collectionTextActive]}>{item.label}</Text></Pressable>)}</ScrollView><View style={styles.listings}>{displayListings.map((listing) => <ListingCard key={listing.id} listing={listing} horizontal onPress={() => router.push(`/listing/${listing.id}`)} />)}{displayListings.length === 0 && <View style={styles.emptyListings}><Text style={styles.emptyText}>Bu koleksiyonda aktif ilan bulunmuyor.</Text></View>}</View></ScrollView>
    
    <Modal visible={showTiersModal} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowTiersModal(false)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.surface }}>
        <MarketHeader title="Galeri Gelişimi" compact onBack={() => setShowTiersModal(false)} />
        <GalleryTiersPreview currentTier={getGalleryTier(owner.level)} />
      </SafeAreaView>
    </Modal>
    </View>;
}

function Stat({ value, label }: { value: string; label: string }) { return <View style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>; }
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.background }, content: { paddingBottom: spacing.xxxl }, hero: { height: 260, overflow: 'hidden', backgroundColor: colors.brandBlue }, heroMidnight: { backgroundColor: '#25202B' }, heroHeritage: { backgroundColor: '#5B4931' }, heroOverlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.1)' }, infoButton: { position: 'absolute', bottom: spacing.md, right: spacing.md, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.9)', alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 3, elevation: 4 }, profileInfo: { padding: spacing.lg, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border }, profileHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md }, logo: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.ink }, logoText: { color: colors.primary, fontSize: 13, fontWeight: '900' }, profileTexts: { flex: 1 }, galleryNameBlack: { color: colors.ink, fontSize: 18, fontWeight: '900' }, ownerRowBlack: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }, ownerTextBlack: { color: colors.muted, fontSize: 10, fontWeight: '600' }, descriptionBlack: { color: colors.ink, fontSize: 11, lineHeight: 16, marginTop: spacing.md }, announcement: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginTop: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' }, announcementText: { flex: 1, color: colors.info, fontSize: 9, lineHeight: 14 }, heroButtonDark: { height: 40, alignItems: 'center', justifyContent: 'center', marginTop: spacing.lg, backgroundColor: colors.brandBlue, borderRadius: 4 }, heroButtonTextDark: { color: colors.surface, fontSize: 11, fontWeight: '800' }, heroButtonFollowing: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }, heroButtonTextFollowing: { color: colors.ink }, secondaryAction: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, height: 44, marginTop: spacing.sm, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, secondaryActionText: { flex: 1, color: colors.ink, fontSize: 10, fontWeight: '800' }, stats: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }, stat: { flex: 1, minHeight: 66, alignItems: 'center', justifyContent: 'center', borderRightWidth: 1, borderRightColor: colors.border }, statValue: { color: colors.ink, fontSize: 14, fontWeight: '900' }, statLabel: { color: colors.muted, fontSize: 7, marginTop: 4 }, sectionHeader: { height: 44, flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm, paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }, sectionTitle: { flex: 1, color: colors.ink, fontSize: 12, fontWeight: '800' }, sectionCount: { color: colors.brandBlue, fontSize: 8, fontWeight: '800' }, showcase: { gap: spacing.sm, padding: spacing.lg }, showcaseCard: { width: 132, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, showcaseCopy: { padding: spacing.sm }, vehicleName: { color: colors.ink, fontSize: 10, fontWeight: '800' }, vehicleMeta: { color: colors.muted, fontSize: 8, marginTop: 3 }, emptyShowcase: { width: 358, height: 94, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, collections: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.md }, collectionChip: { paddingHorizontal: spacing.md, height: 34, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, collectionChipActive: { borderColor: colors.brandBlue, backgroundColor: '#EEF5F8' }, collectionText: { color: colors.muted, fontSize: 8, fontWeight: '800' }, collectionTextActive: { color: colors.brandBlue }, listings: { gap: spacing.sm, padding: spacing.lg }, emptyListings: { minHeight: 68, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, emptyText: { color: colors.muted, fontSize: 9 }, missing: { flex: 1, alignItems: 'center', justifyContent: 'center' }, missingTitle: { color: colors.ink, fontSize: 13, fontWeight: '700' } });
