import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { RewardedPromotionButton } from '@/components/ads/RewardedPromotionButton';
import { AppIcon } from '@/components/ui/AppIcon';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useAdPromotionMutations, useAdPromotionStatus } from '@/hooks/api/useAds';
import { useMyListings } from '@/hooks/api';

export default function PromoteListingScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ listingId?: string }>();
  const ownListings = useMyListings();
  const status = useAdPromotionStatus();
  const { usePackageRight } = useAdPromotionMutations();
  const [selectedId, setSelectedId] = useState(params.listingId ?? '');
  const [usingRight, setUsingRight] = useState(false);
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState(false);
  const selected = ownListings.find((listing) => listing.id === (selectedId || ownListings[0]?.id));
  const active = selected?.promotionExpiresAt && Date.parse(selected.promotionExpiresAt) > Date.now();

  useEffect(() => { if (!selectedId && ownListings[0]) setSelectedId(ownListings[0].id); }, [ownListings, selectedId]);
  const onMessage = useCallback((next: string, ok = false) => { setMessage(next); setSuccess(ok); }, []);
  const useRight = async () => {
    if (!selected || usingRight || active) return;
    setUsingRight(true); onMessage('Paket hakkı kullanılıyor…');
    try { await usePackageRight({ listingGameId: selected.id }); onMessage('İlanınız 3 saatliğine öne çıkarıldı.', true); }
    catch (error) { onMessage(error instanceof Error ? error.message : 'Öne çıkarma başarısız.'); }
    finally { setUsingRight(false); }
  };

  return <View style={styles.screen}>
    <MarketHeader title="İlanı Öne Çıkar" compact onBack={() => router.back()} />
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.policy}><AppIcon name="shield" size={22} color={colors.success} /><View style={styles.policyCopy}><Text style={styles.policyTitle}>Yalnızca reklam veya paket hakkı</Text><Text style={styles.policyText}>Oyun parasıyla öne çıkarma yoktur. Tamamlanan reklam Google tarafından sunucuda doğrulandıktan sonra ilan 3 saat öne çıkar.</Text></View></View>
      <View style={styles.rightCard}><Text style={styles.eyebrow}>ÖDÜLLÜ REKLAM</Text><Text style={styles.rightTitle}>Bugün {status?.remainingToday ?? '—'} / 2 hakkın kaldı</Text><Text style={styles.rightText}>99,99 TL paketinden kalan hak: {status?.availablePackageRights ?? '—'}</Text></View>
      <Text style={styles.sectionTitle}>AKTİF İLANLARIM</Text>
      {ownListings.length ? ownListings.map((listing) => <Pressable key={listing.id} onPress={() => setSelectedId(listing.id)} style={[styles.listing, selected?.id === listing.id && styles.listingSelected]}><View style={styles.radio}>{selected?.id === listing.id ? <View style={styles.radioDot} /> : null}</View><View style={styles.listingCopy}><Text style={styles.listingTitle}>{listing.brand} {listing.model} {listing.trim}</Text><Text style={styles.listingMeta}>{formatPrice(listing.price)} · {listing.location}</Text>{listing.promotionExpiresAt && Date.parse(listing.promotionExpiresAt) > Date.now() ? <Text style={styles.activePromotion}>ŞU ANDA ÖNE ÇIKIYOR</Text> : null}</View></Pressable>) : <View style={styles.empty}><Text style={styles.emptyTitle}>Aktif ilanınız bulunmuyor</Text><Text style={styles.emptyText}>Garajınızdaki bir aracı ilana koyduğunuzda burada öne çıkarabilirsiniz.</Text></View>}
      {message ? <Text style={[styles.message, success && styles.success]}>{message}</Text> : null}
      <RewardedPromotionButton listingGameId={selected?.id} disabled={Boolean(active) || (status?.remainingToday ?? 0) <= 0} onMessage={onMessage} />
      {(status?.availablePackageRights ?? 0) > 0 ? <Pressable disabled={!selected || active || usingRight} onPress={useRight} style={[styles.packageButton, (!selected || active || usingRight) && styles.buttonDisabled]}><Text style={styles.packageButtonText}>{usingRight ? 'Kullanılıyor…' : 'Paket Hakkını Kullan · 3 Saat'}</Text></Pressable> : null}
      <Text style={styles.footnote}>Günde en fazla 2 ödüllü reklam · Oyun parası harcanmaz</Text>
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.background }, content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.md }, policy: { flexDirection: 'row', alignItems: 'flex-start', padding: spacing.lg, borderWidth: 1, borderColor: '#BFDCCE', backgroundColor: colors.successSoft }, policyCopy: { flex: 1, marginLeft: spacing.md }, policyTitle: { color: colors.success, fontSize: 12, fontWeight: '900' }, policyText: { color: colors.muted, fontSize: 9, lineHeight: 15, marginTop: 5 }, rightCard: { padding: spacing.xl, borderWidth: 1, borderColor: '#E2CB6E', backgroundColor: '#FFF9E2' }, eyebrow: { color: colors.primaryDark, fontSize: 8, fontWeight: '900', letterSpacing: 0.8 }, rightTitle: { color: colors.ink, fontSize: 18, fontWeight: '900', marginTop: 6 }, rightText: { color: colors.muted, fontSize: 9, lineHeight: 15, marginTop: 6 }, sectionTitle: { color: colors.muted, fontSize: 8, fontWeight: '900', letterSpacing: 0.7, marginTop: spacing.md }, listing: { minHeight: 72, flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, listingSelected: { borderColor: colors.brandBlue, backgroundColor: '#F2F8FA' }, radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 1, borderColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center' }, radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brandBlue }, listingCopy: { flex: 1, marginLeft: spacing.md }, listingTitle: { color: colors.ink, fontSize: 11, fontWeight: '800' }, listingMeta: { color: colors.muted, fontSize: 9, marginTop: 4 }, activePromotion: { color: colors.primaryDark, fontSize: 7, fontWeight: '900', marginTop: 5 }, empty: { padding: spacing.xl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, emptyTitle: { color: colors.ink, fontSize: 12, fontWeight: '800' }, emptyText: { color: colors.muted, fontSize: 9, lineHeight: 15, marginTop: 5 }, message: { color: colors.muted, fontSize: 9, fontWeight: '700', textAlign: 'center' }, success: { color: colors.success }, packageButton: { height: 52, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary }, packageButtonText: { color: colors.ink, fontSize: 10, fontWeight: '900' }, buttonDisabled: { backgroundColor: '#AEB9BE' }, footnote: { color: colors.subtle, fontSize: 8, lineHeight: 13, textAlign: 'center' } });
