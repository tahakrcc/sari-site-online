import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Image, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { AssetCanvas } from '@/components/3d/AssetCanvas';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { ReportButton } from '@/components/ui/ReportDialog';
import { AmountDialog } from '@/components/ui/AmountDialog';
import { RentalDialog } from '@/components/ui/RentalDialog';
import { FollowButton } from '@/components/ui/FollowButton';
import { PhotoWatermark } from '@/components/ui/PhotoWatermark';
import { colors, spacing } from '@/constants/theme';
import { classifiedSections } from '@/data/classifieds';
import { formatPrice } from '@/data/mock';
import { useClassifiedListing } from '@/hooks/useClassifiedData';
import { usePlayerStore } from '@/store/player';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';

export default function ClassifiedDetailScreen() {
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  const { id } = useLocalSearchParams<{ id: string }>();
  const [activePhoto, setActivePhoto] = useState(0);
  const listing = useClassifiedListing(id);
  const favorites = useQuery(api.watchlist.myFavorites) ?? [];
  const toggleFavorite = useMutation(api.watchlist.toggleFavorite);
  const buyClassified = useMutation(api.classifieds.buy);
  const setPriceAlert = useMutation(api.watchlist.setPriceAlert);
  const favorite = favorites.some((item) => item.listingId === id);
  const [alertOpen, setAlertOpen] = useState(false);
  const [rentalOpen, setRentalOpen] = useState(false);

  if (!listing) {
    return <View style={styles.screen}><MarketHeader title="İlan Detayı" compact onBack={() => router.back()} /><View style={styles.notFound}><Text style={styles.notFoundTitle}>İlan bulunamadı</Text><Pressable onPress={() => router.back()}><Text style={styles.notFoundLink}>İlanlara geri dön</Text></Pressable></View></View>;
  }

  const meta = classifiedSections[listing.section];
  const category = meta.categories.find((item) => item.id === listing.category);
  const isDaily = listing.section === 'rental' || listing.category === 'daily-rent' || Boolean(listing.priceSuffix?.includes('gün'));
  const isMonthly = Boolean(listing.priceSuffix?.includes('ay'));
  const isOwn = listing.sellerId === player.id;
  const isSale = !listing.priceSuffix;
  const buy = () => Alert.alert('Satın al', `${listing.title} · ${formatPrice(listing.price)} bakiyenden düşülecek ve varlık Depo/Emlak envanterine geçecek.`, [
    { text: 'Vazgeç', style: 'cancel' },
    { text: 'Satın Al', onPress: () => buyClassified({ gameId: listing.id }).then(() => router.replace('/my-listings')).catch((e) => Alert.alert('Satın alınamadı', e instanceof Error ? e.message : 'Hata oluştu.')) },
  ]);
  const primaryLabel = listing.section === 'rental' ? 'Kiralama Talebi' : listing.section === 'second-hand' ? 'Satıcıyla Görüş' : 'İlan Sahibine Ulaş';
  const openMessages = () => {
    if (listing.sellerId === player.id) return router.push('/my-listings');
    if (!listing.sellerId) return Alert.alert('Mesajlaşma kullanılamıyor', 'Bu örnek ilanın gerçek bir oyuncu hesabı bulunmuyor.');
    router.push(`/conversation/${listing.id}`);
  };
  const share = () => Share.share({ message: `${listing.title} - ${formatPrice(listing.price)}${listing.priceSuffix ?? ''}` });

  return <View style={styles.screen}>
    <MarketHeader title="İlan Detayı" compact onBack={() => router.back()} />
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        {listing.photoUrls?.length ? (
          <><Image accessibilityLabel={`${listing.title} ${activePhoto + 1}. fotoğraf`} source={{ uri: listing.photoUrls[activePhoto] }} resizeMode="cover" style={styles.heroImage} /><PhotoWatermark /></>
        ) : (
          <AssetCanvas section={listing.section} category={listing.category} brand={listing.title} style={{ width: '100%', height: '100%' }} />
        )}
        <View style={styles.photoCount}><AppIcon name="gallery" size={12} color={colors.surface} /><Text style={styles.photoCountText}>{listing.photoUrls?.length ? `${activePhoto + 1} / ${listing.photoUrls.length} FOTOĞRAF` : '3D MODEL'}</Text></View>
      </View>
      {listing.photoUrls && listing.photoUrls.length > 1 ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbnailTrack}>{listing.photoUrls.map((photo, index) => <Pressable accessibilityLabel={`${index + 1}. ilan fotoğrafını göster`} key={photo} onPress={() => setActivePhoto(index)} style={[styles.thumbnail, activePhoto === index && styles.thumbnailActive]}><Image source={{ uri: photo }} resizeMode="cover" style={styles.thumbnailImage} /></Pressable>)}</ScrollView> : null}

      <View style={styles.summary}>
        <View style={styles.summaryTop}><Text style={styles.listingNo}>SSO-{listing.id.toLocaleUpperCase('tr-TR').slice(0, 14)}</Text><Text style={styles.time}>{listing.postedAt}</Text></View>
        <Text style={styles.title}>{listing.title}</Text>
        <View style={styles.priceRow}><Text style={styles.price}>{formatPrice(listing.price)}</Text>{listing.priceSuffix ? <Text style={styles.priceSuffix}>{listing.priceSuffix}</Text> : null}</View>
        <Text style={styles.breadcrumb}>{meta.label} › {category?.label ?? 'İlan'}</Text>
        <View style={styles.locationRow}><AppIcon name="location" size={14} color={colors.brandBlue} /><Text style={styles.location}>{listing.location}</Text></View>
        <View style={styles.badges}><Text style={styles.badge}>DOĞRULANMIŞ İLAN</Text>{listing.featured ? <Text style={styles.badge}>ÖNE ÇIKAN</Text> : null}</View>
      </View>

      <View style={styles.actions}>
        <Pressable accessibilityLabel={favorite ? 'İlanı favorilerden çıkar' : 'İlanı favoriye ekle'} onPress={() => toggleFavorite({ listingGameId: listing.id }).catch((error) => Alert.alert('Favori işlemi yapılamadı', error instanceof Error ? error.message : 'Hata oluştu.'))} style={styles.action}><AppIcon name={favorite ? 'heartFill' : 'heart'} size={20} color={favorite ? colors.danger : colors.ink} /><Text style={styles.actionText}>{favorite ? 'Favoride' : 'Favori'}</Text></Pressable>
        <View style={styles.actionDivider} />
        {listing.sellerId !== player.id ? <><Pressable accessibilityLabel="Fiyat alarmı kur" onPress={() => setAlertOpen(true)} style={styles.action}><AppIcon name="bell" size={20} color={colors.ink} /><Text style={styles.actionText}>Alarm</Text></Pressable><View style={styles.actionDivider} /></> : null}
        <Pressable accessibilityLabel="İlanı paylaş" onPress={share} style={styles.action}><AppIcon name="share" size={20} color={colors.ink} /><Text style={styles.actionText}>Paylaş</Text></Pressable>
        {listing.sellerId !== player.id ? <><View style={styles.actionDivider} /><ReportButton listingGameId={listing.id} listingKind="classified" style={styles.action} textStyle={styles.actionText} /></> : null}
      </View>
      <AmountDialog visible={alertOpen} title="Fiyat Alarmı" hint={`İlan bu tutara veya altına düştüğünde bildirim al. Mevcut fiyat: ${formatPrice(listing.price)}`} initial={Math.round((listing.price * 0.9) / 1000) * 1000} cta="Alarmı Kur" onClose={() => setAlertOpen(false)} onSubmit={async (amount) => { await setPriceAlert({ listingGameId: listing.id, targetPrice: amount }); }} />

      <SectionTitle title="İlan Bilgileri" />
      <View style={styles.table}>
        <InfoRow label="Kategori" value={category?.label ?? meta.label} />
        <InfoRow label="Konum" value={listing.location} />
        {listing.attributes.map(({ label, value }) => <InfoRow key={label} label={label} value={value} />)}
      </View>

      <SectionTitle title="Açıklama" />
      <View style={styles.description}><Text style={styles.descriptionText}>{listing.description}</Text></View>

      <SectionTitle title="İlan Sahibi" />
      <Pressable accessibilityLabel="Satıcı profilini aç" onPress={() => listing.sellerId && listing.sellerId !== 'system-market' ? router.push(`/player/${listing.sellerId}`) : undefined} style={styles.seller}><View style={styles.sellerMark}><Text style={styles.sellerMonogram}>{listing.seller.slice(0, 2).toLocaleUpperCase('tr-TR')}</Text></View><View style={styles.sellerCopy}><Text style={styles.sellerName}>{listing.seller}</Text><Text style={styles.sellerMeta}>Doğrulanmış hesap · {listing.sellerRating.toFixed(1)} / 5</Text></View><FollowButton playerId={listing.sellerId} /><AppIcon name="right" size={14} color={colors.subtle} /></Pressable>

      <View style={styles.notice}><AppIcon name="shield" size={18} color={colors.brandBlue} /><Text style={styles.noticeText}>Ödeme veya kapora göndermeden önce ilanı ve ilan sahibini doğrulayın.</Text></View>
    </ScrollView>

    <View style={styles.bottomBar}><Pressable accessibilityLabel="İlan sahibine mesaj gönder" onPress={openMessages} style={styles.messageButton}><AppIcon name="message" size={17} color={colors.ink} /><Text style={styles.messageText}>Mesaj</Text></Pressable><Pressable accessibilityLabel={isSale && !isOwn ? 'Satın al' : primaryLabel} disabled={isOwn} onPress={isOwn ? () => router.push('/my-listings') : isDaily ? () => setRentalOpen(true) : isMonthly ? openMessages : isSale ? buy : openMessages} style={[styles.primaryButton, isOwn && { opacity: 0.5 }]}><Text style={styles.primaryText}>{isOwn ? 'Kendi İlanın' : isDaily ? 'Tarih Seç & Kirala' : isMonthly ? 'Kiralama Talebi Gönder' : isSale ? `Satın Al · ${formatPrice(listing.price)}` : primaryLabel}</Text></Pressable></View>
    {isDaily ? <RentalDialog visible={rentalOpen} listingGameId={listing.id} unitPrice={listing.price} unitLabel="gün" onClose={() => setRentalOpen(false)} /> : null}
  </View>;
}

function SectionTitle({ title }: { title: string }) { return <View style={styles.sectionTitle}><Text style={styles.sectionTitleText}>{title}</Text></View>; }
function InfoRow({ label, value }: { label: string; value: string }) { return <View style={styles.infoRow}><Text style={styles.infoLabel}>{label}</Text><Text style={styles.infoValue}>{value}</Text></View>; }

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, content: { paddingBottom: 96 },
  hero: { height: 260, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: '#E6E8EB', borderBottomWidth: 1, borderBottomColor: colors.border }, heroImage: { width: '100%', height: '100%' },
  heroSection: { position: 'absolute', left: spacing.lg, top: spacing.lg, color: colors.muted, fontSize: 7, fontWeight: '900', letterSpacing: 1 }, heroMonogram: { color: '#343B42', fontSize: 54, fontWeight: '200' },
  photoCount: { position: 'absolute', left: spacing.lg, bottom: spacing.lg, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: spacing.sm, paddingVertical: 7, backgroundColor: '#353535' }, photoCountText: { color: colors.surface, fontSize: 6, fontWeight: '900' },
  thumbnailTrack: { gap: 6, padding: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }, thumbnail: { width: 68, height: 52, borderWidth: 2, borderColor: 'transparent' }, thumbnailActive: { borderColor: colors.brandBlue }, thumbnailImage: { width: '100%', height: '100%' },
  summary: { padding: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }, summaryTop: { flexDirection: 'row', justifyContent: 'space-between' }, listingNo: { color: colors.danger, fontSize: 7, fontWeight: '900', letterSpacing: 0.5 }, time: { color: colors.subtle, fontSize: 7 }, title: { color: colors.ink, fontSize: 19, lineHeight: 24, fontWeight: '900', marginTop: spacing.md },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: spacing.sm }, price: { color: colors.brandBlue, fontSize: 22, fontWeight: '900' }, priceSuffix: { color: colors.muted, fontSize: 9, fontWeight: '700', marginLeft: 5 }, breadcrumb: { color: colors.brandBlue, fontSize: 8, fontWeight: '800', marginTop: spacing.md }, locationRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: spacing.md }, location: { color: colors.muted, fontSize: 9 }, badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: spacing.md }, badge: { paddingHorizontal: 8, paddingVertical: 5, borderWidth: 1, borderColor: '#BFD3DE', color: colors.brandBlue, backgroundColor: '#F5F9FB', fontSize: 6, fontWeight: '900' },
  actions: { minHeight: 66, flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }, action: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 5 }, actionText: { color: colors.text, fontSize: 7, fontWeight: '800' }, actionDivider: { width: 1, marginVertical: 13, backgroundColor: colors.border },
  sectionTitle: { minHeight: 46, justifyContent: 'center', marginTop: spacing.md, paddingHorizontal: spacing.lg, borderTopWidth: 1, borderBottomWidth: 2, borderColor: colors.border, borderBottomColor: colors.primary, backgroundColor: colors.surface }, sectionTitleText: { color: colors.ink, fontSize: 11, fontWeight: '900' },
  table: { backgroundColor: colors.surface }, infoRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border }, infoLabel: { width: '42%', color: colors.muted, fontSize: 8 }, infoValue: { flex: 1, color: colors.text, fontSize: 9, fontWeight: '800', textAlign: 'right' },
  description: { padding: spacing.lg, backgroundColor: colors.surface }, descriptionText: { color: colors.text, fontSize: 10, lineHeight: 18 },
  seller: { minHeight: 76, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, backgroundColor: colors.surface }, sellerMark: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' }, sellerMonogram: { color: colors.brandBlue, fontSize: 9, fontWeight: '900' }, sellerCopy: { flex: 1, marginLeft: spacing.md }, sellerName: { color: colors.ink, fontSize: 11, fontWeight: '900' }, sellerMeta: { color: colors.muted, fontSize: 7, marginTop: 4 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, margin: spacing.lg, padding: spacing.md, borderWidth: 1, borderColor: '#C5D7E0', backgroundColor: '#F3F8FA' }, noticeText: { flex: 1, color: colors.muted, fontSize: 8, lineHeight: 13 },
  bottomBar: { minHeight: 72, flexDirection: 'row', gap: spacing.sm, padding: spacing.md, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface }, messageButton: { width: 105, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: colors.ink }, messageText: { color: colors.ink, fontSize: 9, fontWeight: '900' }, primaryButton: { flex: 1, height: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue }, primaryText: { color: colors.surface, fontSize: 9, fontWeight: '900' },
  notFound: { flex: 1, alignItems: 'center', justifyContent: 'center' }, notFoundTitle: { color: colors.ink, fontSize: 17, fontWeight: '900' }, notFoundLink: { color: colors.brandBlue, fontSize: 10, fontWeight: '800', marginTop: spacing.md },
});
