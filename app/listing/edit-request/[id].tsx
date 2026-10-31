import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useSafeRouter } from '@/lib/navigation';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/ui/ActionButton';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { ScreenState } from '@/components/ui/ScreenState';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useListingEditMutations, useListingEditRequest } from '@/hooks/api';
import { useMinuteNow } from '@/hooks/useClockRefresh';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { errorMessage } from '@/lib/errors';

const statusCopy = {
  pending: 'Onay bekliyor',
  approved: 'Araç sahibi onayladı',
  auto_approved: 'Süre sonunda otomatik onaylandı',
  rejected: 'Araç sahibi reddetti',
  cancelled: 'İstek iptal edildi',
} as const;

export default function ListingEditRequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useSafeRouter();
  const request = useListingEditRequest(id);
  const { respondToListingEdit } = useListingEditMutations();
  const now = useMinuteNow();
  const [busy, setBusy] = useState(false);

  if (request === undefined) {
    return <ScreenSafeArea style={styles.screen}><MarketHeader title="Düzenleme Onayı" compact onBack={() => router.back()} /><ScreenState kind="loading" title="İstek hazırlanıyor" description="Önerilen değişiklikler getiriliyor." /></ScreenSafeArea>;
  }
  if (request === null) {
    return <ScreenSafeArea style={styles.screen}><MarketHeader title="Düzenleme Onayı" compact onBack={() => router.back()} /><ScreenState kind="empty" title="İstek bulunamadı" description="Bu istek kaldırılmış veya size ait olmayabilir." /></ScreenSafeArea>;
  }

  const pending = request.status === 'pending';
  const priceChanged = request.proposed.price !== request.listing.price;
  const remaining = Math.max(0, request.expiresAt - now);
  const decide = async (decision: 'approve' | 'reject') => {
    if (busy) return;
    setBusy(true);
    try {
      const status = await respondToListingEdit({ requestId: request.id, decision });
      Alert.alert(
        status === 'rejected' ? 'Değişiklik reddedildi' : 'Değişiklik onaylandı',
        status === 'rejected' ? 'İlan mevcut haliyle kalacak.' : 'Yeni bilgiler ilana uygulandı.',
      );
    } catch (error) {
      Alert.alert('İşlem tamamlanamadı', errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Düzenleme Onayı" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.status, !pending && styles.statusResolved]}>
          <Text style={styles.statusTitle}>{statusCopy[request.status]}</Text>
          {pending ? <Text style={styles.statusText}>{priceChanged
            ? `${formatRemaining(remaining)} içinde araç sahibi açıkça onaylamazsa düzenleme isteği iptal edilecek.`
            : `${formatRemaining(remaining)} içinde reddedilmezse otomatik onaylanacak.`}</Text> : null}
        </View>
        <Text style={styles.heading}>{request.listing.brand} {request.listing.model}</Text>
        <Text style={styles.subheading}>{request.requesterName}, aşağıdaki değişiklikleri önerdi.</Text>

        <Comparison label="Başlık" oldValue={request.listing.title} newValue={request.proposed.title} />
        <Comparison label="Fiyat" oldValue={formatPrice(request.listing.price)} newValue={formatPrice(request.proposed.price)} />
        <Comparison label="Konum" oldValue={request.listing.location} newValue={request.proposed.location} />
        <Comparison label="Açıklama" oldValue={request.listing.description || 'Açıklama yok'} newValue={request.proposed.description || 'Açıklama yok'} />
        <Comparison label="Ekspertiz paylaşımı" oldValue={request.listing.inspectionShared ? 'Açık' : 'Kapalı'} newValue={request.proposed.inspectionShared ? 'Açık' : 'Kapalı'} />

        {pending && request.role === 'owner' ? (
          <View style={styles.actions}>
            <ActionButton label="ONAYLA" onPress={() => decide('approve')} busy={busy} style={styles.action} />
            <ActionButton label="REDDET" tone="danger" onPress={() => decide('reject')} disabled={busy} style={styles.action} />
          </View>
        ) : pending ? (
          <Text style={styles.waiting}>Araç sahibinin yanıtı bekleniyor.</Text>
        ) : null}
        <ActionButton label="İLANA GİT" tone="secondary" onPress={() => router.replace(`/listing/${request.listingGameId}`)} />
      </ScrollView>
    </ScreenSafeArea>
  );
}

function Comparison({ label, oldValue, newValue }: { label: string; oldValue: string; newValue: string }) {
  const changed = oldValue !== newValue;
  return (
    <View style={styles.comparison}>
      <Text style={styles.comparisonLabel}>{label}</Text>
      {changed ? <Text style={styles.oldValue}>{oldValue}</Text> : null}
      <Text style={[styles.newValue, !changed && styles.sameValue]}>{newValue}</Text>
    </View>
  );
}

function formatRemaining(ms: number) {
  const totalMinutes = Math.ceil(ms / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours} saat ${minutes} dakika` : `${minutes} dakika`;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.md },
  status: { padding: spacing.md, borderWidth: 1, borderColor: '#E2C45A', backgroundColor: '#FFF9E2' },
  statusResolved: { borderColor: colors.border, backgroundColor: colors.surface },
  statusTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' },
  statusText: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 4 },
  heading: { color: colors.ink, fontSize: 20, fontWeight: '900', marginTop: spacing.sm },
  subheading: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  comparison: { padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  comparisonLabel: { color: colors.muted, fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  oldValue: { color: colors.danger, fontSize: 12, marginTop: spacing.sm, textDecorationLine: 'line-through' },
  newValue: { color: colors.success, fontSize: 13, fontWeight: '800', marginTop: 4 },
  sameValue: { color: colors.ink },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  action: { flex: 1 },
  waiting: { color: colors.info, fontSize: 12, fontWeight: '800', textAlign: 'center', padding: spacing.md },
});
