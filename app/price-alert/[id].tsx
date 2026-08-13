import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useListingById } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';

export default function PriceAlertScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const listing = useListingById(id);
  const player = usePlayerStore((state) => state.player);
  const alerts = useQuery(api.watchlist.myAlerts) ?? [];
  const setPriceAlert = useMutation(api.watchlist.setPriceAlert);
  const updateListingPrice = useMutation(api.listings.updatePrice);
  const removeListing = useMutation(api.listings.remove);
  const previous = alerts.find((alert) => alert.listingId === id);
  const isSeller = listing?.sellerId === player.id;
  const [value, setValue] = useState(String(isSeller ? listing?.price ?? 0 : previous?.targetPrice ?? Math.round(((listing?.price ?? 0) * 0.95) / 1000) * 1000));
  const [message, setMessage] = useState('');
  const numericValue = Number(value);

  if (!listing) return <View style={styles.screen}><MarketHeader title="Fiyat İşlemleri" compact onBack={() => router.back()} /><View style={styles.missing}><Text style={styles.missingText}>İlan artık aktif değil.</Text></View></View>;

  const save = async () => {
    setMessage('');
    try {
      if (isSeller) { await updateListingPrice({ gameId: listing.id, newPrice: numericValue }); setMessage('İlan fiyatı güncellendi. Fiyat alarmları kontrol edildi.'); }
      else { await setPriceAlert({ listingGameId: listing.id, targetPrice: numericValue }); setMessage('Fiyat alarmı kuruldu ve ilan favorilere eklendi.'); }
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : 'İşlem tamamlanamadı.'); }
  };

  const confirmRemove = () => Alert.alert('İlanı kaldır', 'İlan piyasadan kaldırılacak ve favori sahiplerine bildirim gönderilecek.', [{ text: 'Vazgeç', style: 'cancel' }, { text: 'İlanı Kaldır', style: 'destructive', onPress: async () => { await removeListing({ gameId: listing.id }); router.replace('/listings'); } }]);

  return <View style={styles.screen}><MarketHeader title={isSeller ? 'İlan Fiyatını Yönet' : 'Fiyat Alarmı'} compact onBack={() => router.back()} /><ScrollView contentContainerStyle={styles.content}>
    <View style={styles.vehicle}><Text style={styles.vehicleId}>{listing.vehicleId}</Text><Text style={styles.vehicleTitle}>{listing.brand} {listing.model} {listing.trim}</Text><Text style={styles.currentLabel}>MEVCUT FİYAT</Text><Text style={styles.currentPrice}>{formatPrice(listing.price)}</Text></View>
    <View style={styles.form}><View style={styles.formIcon}><AppIcon name={isSeller ? 'document' : 'bell'} size={24} color={colors.brandBlue} /></View><Text style={styles.formTitle}>{isSeller ? 'Yeni satış fiyatı' : 'Hedef fiyatını belirle'}</Text><Text style={styles.formText}>{isSeller ? 'Fiyat düştüğünde hedefi karşılanan oyunculara otomatik bildirim gider.' : 'İlan bu tutara veya altına düştüğünde bildirim alırsın.'}</Text><Text style={styles.label}>{isSeller ? 'YENİ FİYAT' : 'HEDEF FİYAT'}</Text><TextInput accessibilityLabel={isSeller ? 'Yeni ilan fiyatı' : 'Hedef fiyat'} value={value} onChangeText={(text) => setValue(text.replace(/[^0-9]/g, ''))} keyboardType="number-pad" style={styles.input} /><Text style={styles.preview}>{formatPrice(numericValue || 0)}</Text></View>
    <View style={styles.security}><AppIcon name="lock" size={18} color={colors.brandBlue} /><Text style={styles.securityText}>{isSeller ? 'Fiyat değişikliği kayıt altına alınır.' : 'Alarm yalnızca senin hesabında görünür. Alarm kurmak ilanı otomatik olarak favoriye ekler.'}</Text></View>
    {message ? <Text style={styles.message}>{message}</Text> : null}
    <Pressable accessibilityLabel={isSeller ? 'İlan fiyatını güncelle' : 'Fiyat alarmını kur'} onPress={save} style={styles.primary}><Text style={styles.primaryText}>{isSeller ? 'Fiyatı Güncelle' : previous ? 'Alarmı Güncelle' : 'Alarmı Kur'}</Text></Pressable>
    {isSeller && <Pressable accessibilityLabel="İlanı kaldır" onPress={confirmRemove} style={styles.remove}><Text style={styles.removeText}>İlanı Kaldır</Text></Pressable>}
  </ScrollView></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  vehicle: { padding: spacing.lg, borderTopWidth: 3, borderTopColor: colors.primary, backgroundColor: colors.surface }, vehicleId: { color: colors.brandBlue, fontSize: 8, fontWeight: '700' }, vehicleTitle: { color: colors.ink, fontSize: 16, fontWeight: '700', marginTop: 5 }, currentLabel: { color: colors.muted, fontSize: 7, fontWeight: '700', marginTop: spacing.lg }, currentPrice: { color: colors.brandBlue, fontSize: 23, fontWeight: '800', marginTop: 3 },
  form: { alignItems: 'center', marginTop: spacing.sm, padding: spacing.xl, backgroundColor: colors.surface }, formIcon: { width: 50, height: 50, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA', alignItems: 'center', justifyContent: 'center' }, formTitle: { color: colors.ink, fontSize: 14, fontWeight: '700', marginTop: spacing.md }, formText: { color: colors.muted, fontSize: 9, lineHeight: 14, textAlign: 'center', marginTop: 5 }, label: { alignSelf: 'flex-start', color: colors.muted, fontSize: 8, fontWeight: '700', marginTop: spacing.lg }, input: { alignSelf: 'stretch', height: 48, marginTop: 6, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, color: colors.ink, fontSize: 15, fontWeight: '700' }, preview: { alignSelf: 'flex-start', color: colors.brandBlue, fontSize: 9, fontWeight: '700', marginTop: 5 },
  security: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' }, securityText: { flex: 1, color: colors.muted, fontSize: 9, lineHeight: 14 }, message: { color: colors.success, fontSize: 9, textAlign: 'center', marginTop: spacing.md },
  primary: { height: 50, marginTop: spacing.lg, backgroundColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center' }, primaryText: { color: colors.surface, fontSize: 12, fontWeight: '700' }, remove: { height: 46, marginTop: spacing.sm, borderWidth: 1, borderColor: colors.danger, alignItems: 'center', justifyContent: 'center' }, removeText: { color: colors.danger, fontSize: 10, fontWeight: '700' },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center' }, missingText: { color: colors.muted, fontSize: 11 },
});
