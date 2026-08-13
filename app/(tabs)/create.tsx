import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, Image } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehicleArtwork } from '@/components/ui/VehicleArtwork';
import { BodyConditionSelector } from '@/components/vehicle/BodyConditionSelector';
import { colors, radius, spacing } from '@/constants/theme';
import { LocationPicker } from '@/components/ui/LocationPicker';
import { formatPrice } from '@/data/mock';
import { useAllListings, useAllVehicles } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';
import { createOriginalBodyCondition } from '@/types/market';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { AmountDialog } from '@/components/ui/AmountDialog';
import { PhotoStudioModal } from '@/components/vehicle/PhotoStudioModal';
import { getGalleryTier } from '@/components/3d/GalleryBuilding';
import { Id } from '@/convex/_generated/dataModel';

const otherListingTypes = [
  { id: 'rental', label: 'Araç Kiralama', description: 'Günlük, haftalık, aylık kiralık araçlar', monogram: 'AK' },
] as const;

export default function CreateScreen() {
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  const createPlayerListing = useMutation(api.listings.create);
  const createRentalListing = useMutation(api.listings.rentVehicle);
  const listings = useAllListings();
  const vehicles = useAllVehicles();
  const availableVehicles = useMemo(() => vehicles.filter((vehicle) => player.ownedVehicleIds.includes(vehicle.id) && !listings.some((listing) => listing.vehicleId === vehicle.id)), [listings, player.ownedVehicleIds, vehicles]);
  const [selectedVehicleId, setSelectedVehicleId] = useState(availableVehicles[0]?.id ?? '');
  const [listingType, setListingType] = useState<'sale' | 'rental'>('sale');
  const [price, setPrice] = useState(availableVehicles[0]?.marketValue.toString() ?? '');
  const [description, setDescription] = useState('Aracım düzenli kullanılmıştır. Detaylı bilgi için ekspertiz yaptırabilirsiniz.');
  const [damageRecordClaim, setDamageRecordClaim] = useState('0');
  const [airbagClaim, setAirbagClaim] = useState<'original' | 'deployed' | 'unknown'>('original');
  const [bodyParts, setBodyParts] = useState(createOriginalBodyCondition());
  const [location, setLocation] = useState(player.city);
  const [photos, setPhotos] = useState<string[]>([]);
  const [studioOpen, setStudioOpen] = useState(false);
  const selectedVehicle = availableVehicles.find((vehicle) => vehicle.id === selectedVehicleId);
  const usesBodyMap = ['automobile', 'suv', 'electric', 'classic', 'commercial'].includes(selectedVehicle?.category ?? 'automobile');
  const numericPrice = Number(price);
  const valid = Boolean(selectedVehicle && numericPrice > 0 && description.trim().length >= 10 && photos.length > 0);
  const generateUploadUrl = useMutation(api.classifieds.generateUploadUrl);

  const selectVehicle = (vehicleId: string) => {
    const vehicle = availableVehicles.find((item) => item.id === vehicleId);
    if (!vehicle) return;
    setSelectedVehicleId(vehicleId);
    setPrice(vehicle.marketValue.toString());
    setDescription(vehicle.description ?? `${vehicle.brand} ${vehicle.model} düzenli kullanılmıştır. Detaylı bilgi için durum raporunu inceleyebilirsiniz.`);
    setBodyParts(createOriginalBodyCondition());
  };

  const publish = async () => {
    if (!selectedVehicle || !valid) return;
    try {
      // 1. Upload photos first
      const mediaStorageIds: Id<'_storage'>[] = [];
      if (photos.length > 0) {
        for (const uri of photos) {
          const uploadUrl = await generateUploadUrl({});
          let blob: Blob;
          if (uri.startsWith('data:')) {
            const res = await fetch(uri);
            blob = await res.blob();
          } else {
            blob = await fetch(uri).then(r => r.blob());
          }
          const response = await fetch(uploadUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'image/jpeg' },
            body: blob,
          });
          const { storageId } = await response.json();
          mediaStorageIds.push(storageId);
        }
      }

      // 2. Create listing
      if (listingType === 'rental') {
        const listingId = await createRentalListing({
          vehicleGameId: selectedVehicle.id,
          price: numericPrice,
          location: location || player.city,
          mediaStorageIds: mediaStorageIds.length > 0 ? mediaStorageIds : undefined,
          description: description.trim(),
        });
        Alert.alert('İlan yayınlandı', 'Aracınız başarıyla kiralık olarak piyasaya eklendi.');
        router.push(`/classified/${listingId}`);
      } else {
        const listingId = await createPlayerListing({
          vehicleGameId: selectedVehicle.id,
          price: numericPrice,
          location: location || player.city,
          mediaStorageIds: mediaStorageIds.length > 0 ? mediaStorageIds : undefined,
          declaration: {
            bodyParts,
            damageRecordClaim: Number(damageRecordClaim) || 0,
            airbagClaim,
            description: description.trim(),
          },
        });
        Alert.alert('İlan yayınlandı', 'Aracın piyasaya eklendi. Diğer oyuncular artık teklif verebilir.');
        router.push(`/listing/${listingId}`);
      }
    } catch (error) {
      Alert.alert('İlan yayınlanamadı', error instanceof Error ? error.message : 'Beklenmeyen bir hata oluştu.');
    }
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <MarketHeader title="İlan Ver" compact />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {availableVehicles.length === 0 ? (
          <View style={styles.emptyState}><AppIcon name="car" size={30} color={colors.muted} /><Text style={styles.emptyTitle}>İlana uygun araç bulunamadı</Text><Text style={styles.emptyText}>Garajındaki araçların tamamı şu anda ilanda.</Text></View>
        ) : (
          <>
            <View style={styles.intro}><Text style={styles.introTitle}>Vasıta ilanı oluştur</Text><Text style={styles.introText}>Kategori ve teknik bilgiler sahiplik kaydından otomatik gelir. Beyan alanlarını eksiksiz doldurun.</Text></View>
            <SectionHeader index="1" title="Garajından vasıta seç" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.vehicleList}>
              {availableVehicles.map((vehicle) => {
                const selected = vehicle.id === selectedVehicleId;
                return (
                  <Pressable key={vehicle.id} onPress={() => selectVehicle(vehicle.id)} style={[styles.vehicleCard, selected && styles.vehicleCardSelected]}>
                    <VehicleArtwork color={vehicle.color} category={vehicle.category} compact />
                    <View style={styles.vehicleCopy}><Text style={styles.vehicleCategory}>{vehicle.categoryLabel ?? 'Otomobil'}</Text><Text style={styles.vehicleTitle}>{vehicle.brand} {vehicle.model}</Text><Text style={styles.vehicleMeta}>{vehicle.year} · {vehicle.trim}</Text><Text style={styles.vehicleId}>{vehicle.id}</Text></View>
                  </Pressable>
                );
              })}
            </ScrollView>

            {selectedVehicle ? <View style={styles.selectedInfo}><Info label="Kategori" value={selectedVehicle.categoryLabel ?? 'Otomobil'} /><Info label="Tip" value={selectedVehicle.bodyType ?? 'Otomobil'} /><Info label="Kullanım" value={selectedVehicle.usageLabel ?? `${selectedVehicle.mileage.toLocaleString('tr-TR')} km`} /></View> : null}

            <SectionHeader index="2" title="İlan tipi" />
            <View style={styles.typeSwitcher}>
              <Pressable onPress={() => setListingType('sale')} style={[styles.typeOption, listingType === 'sale' && styles.typeOptionActive]}>
                <Text style={[styles.typeOptionText, listingType === 'sale' && styles.typeOptionTextActive]}>Satışa Çıkar</Text>
              </Pressable>
              <Pressable onPress={() => setListingType('rental')} style={[styles.typeOption, listingType === 'rental' && styles.typeOptionActive]}>
                <Text style={[styles.typeOptionText, listingType === 'rental' && styles.typeOptionTextActive]}>Kiraya Ver</Text>
              </Pressable>
            </View>

            <SectionHeader index="3" title="İlan bilgileri" />
            <LocationPicker label="KONUM (İL, İLÇE)" accessibilityLabel="İlan konumu seç" value={location} onChange={setLocation} />
            <Text style={styles.label}>{listingType === 'sale' ? 'SATIŞ FİYATI' : 'GÜNLÜK KİRA BEDELİ'}</Text>
            <TextInput accessibilityLabel="Fiyat" value={price} onChangeText={(text) => setPrice(text.replace(/[^0-9]/g, ''))} keyboardType="number-pad" style={styles.input} />
            <Text style={styles.pricePreview}>{numericPrice ? formatPrice(numericPrice) + (listingType === 'rental' ? ' / gün' : '') : 'Geçerli fiyat gir'}</Text>
            <Text style={styles.label}>İLAN AÇIKLAMASI</Text>
            <TextInput accessibilityLabel="İlan açıklaması" value={description} onChangeText={setDescription} multiline maxLength={500} style={[styles.input, styles.textarea]} />

            <SectionHeader index="3" title="Fotoğraf ve sunum" />
            <View style={styles.mediaGrid}>
              <Pressable onPress={() => setStudioOpen(true)} style={styles.mediaPrimary}>
                <AppIcon name="add" size={22} color={colors.brandBlue} />
                <Text style={styles.mediaTitle}>Kapak fotoğrafı ekle</Text>
                <Text style={styles.mediaText}>En fazla 4 fotoğraf (Şu an: {photos.length})</Text>
              </Pressable>
              <View style={styles.mediaRules}>
                <Text style={styles.mediaRule}>• 3D stüdyoda aracı döndürerek uygun açıyı bul.</Text>
                <Text style={styles.mediaRule}>• Araç rengi ve tipi gerçeğe uygundur.</Text>
                <Text style={styles.mediaRule}>• Kapak fotoğrafı, ilan listesinde ilk görünecek olandır.</Text>
              </View>
            </View>
            {photos.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: spacing.md, paddingHorizontal: spacing.lg }}>
                {photos.map((uri, idx) => (
                  <View key={idx} style={{ marginRight: spacing.sm }}>
                    <Image source={{ uri }} style={{ width: 100, height: 75, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border }} />
                    <Pressable style={{ position: 'absolute', top: -5, right: -5, backgroundColor: colors.danger, borderRadius: 10, width: 20, height: 20, alignItems: 'center', justifyContent: 'center' }} onPress={() => setPhotos(photos.filter((_, i) => i !== idx))}>
                      <Text style={{ color: 'white', fontSize: 10, fontWeight: 'bold' }}>X</Text>
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            )}

            {listingType === 'sale' && usesBodyMap ? <><SectionHeader index="5" title="Boyalı veya değişen parçalar" /><View style={styles.declarationNotice}><AppIcon name="warning" size={19} color={colors.primaryDark} /><Text style={styles.declarationNoticeText}>Bu harita satıcının beyanı olarak yayınlanır. Her parçaya dokunarak durumunu seç.</Text></View><BodyConditionSelector value={bodyParts} onChange={setBodyParts} /></> : null}

            {listingType === 'sale' ? (
              <>
                <SectionHeader index={usesBodyMap ? '6' : '5'} title="Durum ve güvenlik beyanı" />
                <Text style={styles.label}>BEYAN EDİLEN HASAR / KAZA KAYDI</Text>
                <TextInput accessibilityLabel="Hasar kaydı" value={damageRecordClaim} onChangeText={(text) => setDamageRecordClaim(text.replace(/[^0-9]/g, ''))} keyboardType="number-pad" style={styles.input} />
                <Text style={styles.pricePreview}>{Number(damageRecordClaim) ? formatPrice(Number(damageRecordClaim)) : 'Hasar kaydı yok'}</Text>
                {usesBodyMap ? <><Text style={styles.label}>AIRBAG BEYANI</Text><View style={styles.chips}>
                  {[{ value: 'original', label: 'Orijinal' }, { value: 'deployed', label: 'Açılmış' }, { value: 'unknown', label: 'Bilinmiyor' }].map((item) => (
                    <Pressable key={item.value} onPress={() => setAirbagClaim(item.value as typeof airbagClaim)} style={[styles.chip, airbagClaim === item.value && styles.chipActive]}><Text style={[styles.chipText, airbagClaim === item.value && styles.chipTextActive]}>{item.label}</Text></Pressable>
                  ))}
                </View></> : <View style={styles.categoryDeclaration}><AppIcon name="verified" size={18} color={colors.brandBlue} /><Text style={styles.categoryDeclarationText}>{selectedVehicle?.categoryLabel ?? 'Vasıta'} için kategoriye özel teknik bilgiler ilan detayında otomatik gösterilecektir.</Text></View>}

                <View style={styles.securityInfo}><AppIcon name="lock" size={20} color={colors.brandBlue} /><Text style={styles.securityText}>Satıcının beyanı ile aracın gerçek kondisyonu ayrı tutulur. Gerçek durum yalnızca ekspertizle görünür.</Text></View>
              </>
            ) : null}
            <Pressable accessibilityLabel="İlanı yayınla" disabled={!valid} onPress={publish} style={[styles.publish, !valid && styles.publishDisabled]}><Text style={styles.publishText}>İlanı Önizle ve Yayınla</Text></Pressable>

          </>
        )}

        {player.role === 'admin' && (
          <Pressable accessibilityLabel="Rastgele ilan üret" style={styles.adminCard} onPress={() => router.push('/admin/generate' as any)}>
            <View style={styles.adminIcon}><AppIcon name="shield" size={21} color={colors.brandBlue} /></View>
            <View style={styles.adminCopy}><Text style={styles.adminTitle}>Admin · Rastgele ilan üret</Text><Text style={styles.adminText}>Araç, emlak, eşya, kiralık ev/araç — sistem tarafından oluştur.</Text></View>
            <AppIcon name="right" size={16} color={colors.subtle} />
          </Pressable>
        )}
        {player.role === 'admin' && (
          <Pressable accessibilityLabel="Tekil admin araç üretimi" style={styles.adminCard} onPress={() => router.push('/admin/vehicles/new')}>
            <View style={styles.adminIcon}><AppIcon name="shield" size={21} color={colors.brandBlue} /></View>
            <View style={styles.adminCopy}><Text style={styles.adminTitle}>Admin · Tekil özel araç</Text><Text style={styles.adminText}>Nadir/koleksiyon aracı elle üret.</Text></View>
            <AppIcon name="right" size={16} color={colors.subtle} />
          </Pressable>
        )}
      </ScrollView>
      {selectedVehicle && (
        <PhotoStudioModal
          visible={studioOpen}
          onClose={() => setStudioOpen(false)}
          color={selectedVehicle.color}
          category={selectedVehicle.category ?? 'automobile'}
          initialPhotos={photos}
          onPhotosTaken={setPhotos}
          maxPhotos={4}
          galleryName={player.gallery?.name}
          plateText={player.gallery?.plateText}
          galleryTier={getGalleryTier(player.level)}
        />
      )}
    </KeyboardAvoidingView>
  );
}

function SectionHeader({ index, title }: { index: string; title: string }) {
  return <View style={styles.sectionHeader}><View style={styles.step}><Text style={styles.stepText}>{index}</Text></View><Text style={styles.sectionTitle}>{title}</Text></View>;
}
function Info({ label, value }: { label: string; value: string }) { return <View style={styles.info}><Text style={styles.infoLabel}>{label}</Text><Text style={styles.infoValue}>{value}</Text></View>; }

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  typeIntro: { padding: spacing.lg, borderWidth: 1, borderTopWidth: 3, borderColor: colors.border, borderTopColor: colors.primary, backgroundColor: colors.surface }, typeIntroTitle: { color: colors.ink, fontSize: 14, fontWeight: '900' }, typeIntroText: { color: colors.muted, fontSize: 8, marginTop: 4 }, typeGrid: { marginTop: spacing.md, borderTopWidth: 1, borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, typeCard: { minHeight: 62, flexDirection: 'row', alignItems: 'center', padding: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border }, typeCardCurrent: { backgroundColor: '#FFF9E2' }, typeMark: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' }, typeMarkText: { color: colors.brandBlue, fontSize: 7, fontWeight: '900' }, typeCopy: { flex: 1, marginLeft: spacing.sm }, typeTitle: { color: colors.ink, fontSize: 9, fontWeight: '900' }, typeMeta: { color: colors.muted, fontSize: 7, marginTop: 3 }, currentLabel: { color: colors.primaryDark, fontSize: 6, fontWeight: '900' },
  intro: { padding: spacing.lg, borderTopWidth: 3, borderTopColor: colors.primary, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, introTitle: { color: colors.ink, fontSize: 15, fontWeight: '900' }, introText: { color: colors.muted, fontSize: 9, lineHeight: 15, marginTop: 5 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.lg, marginBottom: spacing.md },
  step: { width: 24, height: 24, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F2F7F9', alignItems: 'center', justifyContent: 'center' },
  stepText: { color: colors.brandBlue, fontSize: 10, fontWeight: '700' },
  sectionTitle: { color: colors.ink, fontSize: 14, fontWeight: '700', marginLeft: spacing.sm },
  vehicleList: { gap: spacing.sm, paddingRight: spacing.lg },
  vehicleCard: { width: 132, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  vehicleCardSelected: { borderWidth: 2, borderColor: colors.brandBlue },
  vehicleCopy: { padding: spacing.sm },
  vehicleTitle: { color: colors.text, fontSize: 11, fontWeight: '700' },
  vehicleCategory: { color: colors.primaryDark, fontSize: 7, fontWeight: '900', marginBottom: 3, letterSpacing: 0.5 },
  vehicleMeta: { color: colors.muted, fontSize: 9, marginTop: 3 },
  vehicleId: { color: colors.brandBlue, fontSize: 7, fontWeight: '600', marginTop: 5 },
  label: { color: colors.muted, fontSize: 9, fontWeight: '700', letterSpacing: 0.7, marginTop: spacing.md, marginBottom: 6 },
  input: { minHeight: 46, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, fontSize: 12 },
  textarea: { height: 100, paddingTop: spacing.md, textAlignVertical: 'top' },
  pricePreview: { minHeight: 14, color: colors.brandBlue, fontSize: 9, fontWeight: '600', marginTop: 4 },
  selectedInfo: { flexDirection: 'row', marginTop: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, info: { flex: 1, minHeight: 54, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, borderRightWidth: 1, borderRightColor: colors.border }, infoLabel: { color: colors.subtle, fontSize: 7, fontWeight: '800' }, infoValue: { color: colors.ink, fontSize: 8, fontWeight: '800', marginTop: 4, textAlign: 'center' },
  mediaGrid: { flexDirection: 'row', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, mediaPrimary: { flex: 1, minHeight: 120, alignItems: 'center', justifyContent: 'center', borderRightWidth: 1, borderRightColor: colors.border }, mediaTitle: { color: colors.brandBlue, fontSize: 9, fontWeight: '800', marginTop: 6 }, mediaText: { color: colors.subtle, fontSize: 7, marginTop: 3 }, mediaRules: { flex: 1, justifyContent: 'center', padding: spacing.md }, mediaRule: { color: colors.muted, fontSize: 8, lineHeight: 17 },
  declarationNotice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderBottomWidth: 0, borderColor: '#E8DFC0', backgroundColor: '#FFFCF1' },
  declarationNoticeText: { flex: 1, color: '#6E612A', fontSize: 9, lineHeight: 14 },
  chips: { flexDirection: 'row', gap: 6 },
  chip: { flex: 1, height: 38, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  chipActive: { borderColor: colors.brandBlue, backgroundColor: '#EEF5F8' },
  chipText: { color: colors.muted, fontSize: 10, fontWeight: '600' },
  chipTextActive: { color: colors.brandBlue, fontWeight: '700' },
  categoryDeclaration: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' }, categoryDeclarationText: { flex: 1, color: colors.muted, fontSize: 9, lineHeight: 14 },
  securityInfo: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.xl, padding: spacing.md, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' },
  securityText: { flex: 1, color: colors.muted, fontSize: 9, lineHeight: 14 },
  publish: { height: 50, marginTop: spacing.xl, backgroundColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center' },
  publishDisabled: { backgroundColor: colors.border },
  publishText: { color: colors.surface, fontSize: 13, fontWeight: '700' },
  typeSwitcher: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md, marginBottom: spacing.md },
  typeOption: { flex: 1, paddingVertical: spacing.md, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  typeOptionActive: { borderColor: colors.brandBlue, backgroundColor: '#EEF5F8' },
  typeOptionText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  typeOptionTextActive: { color: colors.brandBlue, fontWeight: '800' },
  assetRow: { flexDirection: 'row', alignItems: 'center', padding: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginBottom: spacing.sm },
  assetMark: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' },
  assetMarkText: { color: colors.brandBlue, fontSize: 11, fontWeight: '900' },
  assetCopy: { flex: 1, marginLeft: spacing.md },
  assetTitle: { color: colors.ink, fontSize: 11, fontWeight: '800' },
  assetMeta: { color: colors.muted, fontSize: 8, marginTop: 3 },
  assetButton: { paddingHorizontal: 10, height: 34, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue, marginLeft: 5 },
  assetButtonText: { color: colors.surface, fontSize: 9, fontWeight: '900' },
  assetButtonAlt: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.brandBlue },
  assetButtonAltText: { color: colors.brandBlue, fontSize: 9, fontWeight: '900' },
  assetEmpty: { padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginBottom: spacing.sm },
  assetEmptyText: { color: colors.muted, fontSize: 9, lineHeight: 14 },
  adminCard: { minHeight: 68, flexDirection: 'row', alignItems: 'center', marginTop: spacing.xxl, padding: spacing.md, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: colors.surface },
  adminIcon: { width: 38, height: 38, borderWidth: 1, borderColor: '#D5E2E9', backgroundColor: '#F5F9FB', alignItems: 'center', justifyContent: 'center' },
  adminCopy: { flex: 1, marginLeft: spacing.md },
  adminTitle: { color: colors.ink, fontSize: 11, fontWeight: '700' },
  adminText: { color: colors.muted, fontSize: 9, marginTop: 3 },
  emptyState: { alignItems: 'center', padding: spacing.xxxl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  emptyTitle: { color: colors.ink, fontSize: 13, fontWeight: '700', marginTop: spacing.md },
  emptyText: { color: colors.muted, fontSize: 9, marginTop: spacing.sm },
});
