import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useSafeRouter } from '@/lib/navigation';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { AmountDialog } from '@/components/ui/AmountDialog';
import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { ScreenState } from '@/components/ui/ScreenState';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useGalleryDeal, useGalleryDealMutations } from '@/hooks/api';
import { notifyActionError } from '@/lib/errors';
import { assertGalleryDealNotExpired } from '@/lib/galleryDealOutcome';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { usePlayerStore } from '@/store/player';

const statusLabel: Record<string, string> = {
  pending: 'Yanıt bekliyor',
  countered: 'Karşı teklif verildi',
  accepted: 'Kabul edildi',
  rejected: 'Reddedildi',
  cancelled: 'İptal edildi',
  expired: 'Süresi doldu',
};

export default function GalleryDealDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useSafeRouter();
  const playerId = usePlayerStore((state) => state.player.id);
  const deal = useGalleryDeal(id);
  const { respondToGalleryDeal: respond, resendExpiredConsignment } = useGalleryDealMutations();
  const [busy, setBusy] = useState(false);
  const [counterOpen, setCounterOpen] = useState(false);

  const goBack = () =>
    router.canGoBack() ? router.back() : router.replace('/gallery/deals');

  if (deal === undefined) {
    return (
      <ScreenSafeArea style={styles.screen}>
        <MarketHeader title="Galeri Anlaşması" compact onBack={goBack} />
        <ScreenState kind="loading" title="Anlaşma yükleniyor" description="Güncel şartlar hazırlanıyor." />
      </ScreenSafeArea>
    );
  }

  if (deal === null) {
    return (
      <ScreenSafeArea style={styles.screen}>
        <MarketHeader title="Galeri Anlaşması" compact onBack={goBack} />
        <ScreenState kind="empty" icon="document" title="Anlaşma bulunamadı" description="Bu anlaşma kaldırılmış olabilir veya görüntüleme yetkin olmayabilir." actionLabel="Geri Dön" onAction={goBack} />
      </ScreenSafeArea>
    );
  }

  const isGallery = playerId === deal.galleryOwnerId;
  const isSeller = playerId === deal.sellerId;
  const active = deal.status === 'pending' || deal.status === 'countered';
  const finalPrice = deal.status === 'countered' ? (deal.counterPrice ?? deal.price) : deal.price;
  const finalRate = deal.status === 'countered'
    ? (deal.counterCommissionRate ?? deal.commissionRate)
    : deal.commissionRate;

  const act = async (action: 'accept' | 'reject' | 'cancel') => {
    if (busy) return;
    setBusy(true);
    try {
      const outcome = await respond({ dealId: deal.id, action });
      if (outcome === 'expired') Alert.alert('Teklifin süresi doldu', 'Araç serbest bırakıldı ve ücret kesilmedi. İstersen teklifi yeniden gönderebilirsin.');
    } catch (error) {
      notifyActionError('Anlaşma işlemi başarısız', error);
    } finally {
      setBusy(false);
    }
  };

  const confirmCancel = () => {
    const message = deal.cancellationFee > 0
      ? `${formatPrice(deal.cancellationFee)} iptal komisyonu bakiyenden galeriye aktarılacak. Kullanılabilir bakiyen yetersizse iptal gerçekleşmez.`
      : 'Bu anlaşma ücret kesilmeden iptal edilecek.';
    Alert.alert('Anlaşmayı iptal et', message, [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'İptal Et', style: 'destructive', onPress: () => void act('cancel') },
    ]);
  };

  const resend = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const newId = await resendExpiredConsignment({ dealId: deal.id });
      router.replace(`/gallery/deal/${newId}`);
    } catch (error) {
      notifyActionError('Teklif yeniden gönderilemedi', error);
    } finally {
      setBusy(false);
    }
  };

  const canResend = isSeller && deal.initiatedBy === 'seller' && deal.mode === 'consignment' && deal.status === 'expired';

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Galeri Anlaşması" compact onBack={goBack} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <View style={styles.heroIcon}><AppIcon name="car" size={24} color={colors.brandBlue} /></View>
          <View style={styles.heroCopy}>
            <Text style={styles.heroTitle}>{deal.mode === 'consignment' ? 'Konsinye anlaşması' : 'Doğrudan satış anlaşması'}</Text>
            <Text style={styles.heroMeta}>{isGallery ? deal.sellerName : deal.galleryName}</Text>
          </View>
          <View style={[styles.status, !active && styles.statusDone]}>
            <Text style={[styles.statusText, !active && styles.statusDoneText]}>{statusLabel[deal.status]}</Text>
          </View>
        </View>

        <Pressable accessibilityLabel="Anlaşmadaki aracı aç" onPress={() => router.push(`/vehicle/${deal.vehicleGameId}`)} style={styles.vehicleRow}>
          <View>
            <Text style={styles.label}>ARAÇ</Text>
            <Text style={styles.vehicleId}>{deal.vehicleGameId}</Text>
          </View>
          <AppIcon name="right" size={15} color={colors.subtle} />
        </Pressable>

        <View style={styles.terms}>
          <View style={styles.term}>
            <Text style={styles.label}>{deal.mode === 'consignment' ? 'GÜNCEL LİSTE FİYATI' : 'GÜNCEL TEKLİF'}</Text>
            <Text style={styles.value}>{formatPrice(finalPrice)}</Text>
          </View>
          {deal.mode === 'consignment' ? (
            <View style={styles.term}>
              <Text style={styles.label}>KOMİSYON</Text>
              <Text style={styles.value}>%{Math.round((finalRate ?? 0) * 100)}</Text>
            </View>
          ) : null}
        </View>

        {active && isSeller && deal.initiatedBy === 'seller' ? (
          <View style={styles.warning}>
            <AppIcon name="warning" size={16} color={colors.danger} />
            <View style={styles.warningCopy}>
              <Text style={styles.warningTitle}>İptal komisyonu: {formatPrice(deal.cancellationFee)}</Text>
              <Text style={styles.warningText}>İptal için komisyonun tamamı kullanılabilir bakiyende olmalı.</Text>
            </View>
          </View>
        ) : null}

        {active && deal.mode === 'consignment' && deal.expiresAt ? (
          <Text style={styles.expiry}>Yanıt süresi: {new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(deal.expiresAt))}</Text>
        ) : null}

        {active ? (
          <View style={[styles.actions, busy && styles.disabled]}>
            {isGallery && deal.status === 'pending' ? (
              <>
                <Action label="Kabul Et" tone="accept" disabled={busy} onPress={() => void act('accept')} />
                <Action label="Karşı Teklif" tone="counter" disabled={busy} onPress={() => setCounterOpen(true)} />
                <Action label="Reddet" tone="reject" disabled={busy} onPress={() => void act('reject')} />
              </>
            ) : null}
            {isSeller && deal.status === 'countered' ? (
              <>
                <Action label="Kabul Et" tone="accept" disabled={busy} onPress={() => void act('accept')} />
                <Action
                  label={deal.initiatedBy === 'seller' ? 'İptal Et' : 'Reddet'}
                  tone="reject"
                  disabled={busy}
                  onPress={deal.initiatedBy === 'seller' ? confirmCancel : () => void act('reject')}
                />
              </>
            ) : null}
            {isSeller && deal.status === 'pending' && deal.initiatedBy === 'seller' ? (
              <Action label="Talebi Geri Çek" tone="reject" disabled={busy} onPress={confirmCancel} />
            ) : null}
            {isGallery && deal.status === 'countered' ? <Text style={styles.waiting}>Satıcının karşı teklife yanıtı bekleniyor.</Text> : null}
          </View>
        ) : (
          <View style={styles.finished}>
            <Text style={styles.finishedText}>{canResend ? 'Galeri 24 saat içinde yanıt vermedi. Aracın serbest bırakıldı; ücret kesilmedi.' : 'Bu anlaşma sonuçlandı ve artık işlem yapılamaz.'}</Text>
            {canResend ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Ben hazırım, tekrar gönder" disabled={busy} onPress={() => void resend()} style={[styles.resendButton, busy && styles.disabled]}>
                <Text style={styles.resendText}>{busy ? 'Gönderiliyor…' : 'Ben hazırım, tekrar gönder'}</Text>
              </Pressable>
            ) : null}
          </View>
        )}

        <Text style={styles.sectionTitle}>İşlem Geçmişi</Text>
        {deal.events.slice().reverse().map((event) => (
          <View key={event.id} style={styles.event}>
            <View style={styles.eventDot} />
            <View style={styles.eventCopy}>
              <Text style={styles.eventTitle}>{event.actorName} · {eventLabel(event.type)}</Text>
              <Text style={styles.eventMeta}>{new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(event.createdAt))}</Text>
            </View>
            {event.price ? <Text style={styles.eventPrice}>{formatPrice(event.price)}</Text> : null}
          </View>
        ))}
      </ScrollView>

      <AmountDialog
        visible={counterOpen}
        title="Karşı teklif"
        hint="Araç için yeni alım veya liste fiyatını girin."
        initial={finalPrice}
        cta="Karşı Teklif Ver"
        onClose={() => setCounterOpen(false)}
        onSubmit={async (amount) => {
          const outcome = await respond({ dealId: deal.id, action: 'counter', counterPrice: amount });
          assertGalleryDealNotExpired(outcome);
        }}
      />
    </ScreenSafeArea>
  );
}

function Action({ label, tone, disabled, onPress }: { label: string; tone: 'accept' | 'counter' | 'reject'; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={[styles.actionButton, styles[`${tone}Button`]]}>
      <Text style={[styles.actionButtonText, tone === 'accept' ? styles.acceptText : tone === 'reject' ? styles.rejectText : styles.counterText]}>{label}</Text>
    </Pressable>
  );
}

function eventLabel(type: string) {
  if (type === 'offer') return 'Teklif gönderildi';
  if (type === 'counter') return 'Karşı teklif verildi';
  if (type === 'accepted') return 'Kabul edildi';
  if (type === 'rejected') return 'Reddedildi';
  if (type === 'cancelled') return 'İptal edildi';
  if (type === 'expired') return 'Yanıt süresi doldu';
  return 'Anlaşma güncellendi';
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  hero: { flexDirection: 'row', alignItems: 'center', padding: spacing.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  heroIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EEF7FB' },
  heroCopy: { flex: 1, marginLeft: spacing.md },
  heroTitle: { color: colors.ink, fontSize: 14, fontWeight: '900' },
  heroMeta: { color: colors.muted, fontSize: 10, marginTop: 4 },
  status: { paddingHorizontal: 8, paddingVertical: 5, backgroundColor: '#E8F4FA' },
  statusDone: { backgroundColor: '#F0F1F2' },
  statusText: { color: colors.brandBlue, fontSize: 8, fontWeight: '900' },
  statusDoneText: { color: colors.muted },
  vehicleRow: { minHeight: 64, marginTop: spacing.sm, paddingHorizontal: spacing.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  label: { color: colors.subtle, fontSize: 8, fontWeight: '900', letterSpacing: 0.5 },
  vehicleId: { color: colors.brandBlue, fontSize: 11, fontWeight: '800', marginTop: 4 },
  terms: { flexDirection: 'row', marginTop: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  term: { flex: 1, minHeight: 78, padding: spacing.md, justifyContent: 'center' },
  value: { color: colors.ink, fontSize: 17, fontWeight: '900', marginTop: 6 },
  warning: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: '#F0C8C8', backgroundColor: '#FFF6F6' },
  warningCopy: { flex: 1, marginLeft: spacing.sm },
  warningTitle: { color: colors.danger, fontSize: 10, fontWeight: '900' },
  warningText: { color: colors.muted, fontSize: 8, lineHeight: 13, marginTop: 3 },
  expiry: { color: colors.muted, fontSize: 10, marginTop: spacing.sm },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  disabled: { opacity: 0.55 },
  actionButton: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm },
  acceptButton: { backgroundColor: colors.success },
  counterButton: { borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.surface },
  rejectButton: { borderWidth: 1, borderColor: colors.danger, backgroundColor: colors.surface },
  actionButtonText: { fontSize: 9, fontWeight: '900' },
  acceptText: { color: colors.surface },
  counterText: { color: colors.brandBlue },
  rejectText: { color: colors.danger },
  waiting: { flex: 1, color: colors.muted, fontSize: 9, textAlign: 'center', padding: spacing.md },
  finished: { marginTop: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  finishedText: { color: colors.muted, fontSize: 9, textAlign: 'center' },
  resendButton: { minHeight: 44, marginTop: spacing.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue },
  resendText: { color: colors.surface, fontSize: 11, fontWeight: '900' },
  sectionTitle: { color: colors.ink, fontSize: 12, fontWeight: '900', marginTop: spacing.xl, marginBottom: spacing.sm },
  event: { flexDirection: 'row', alignItems: 'center', minHeight: 54, paddingHorizontal: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  eventDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.brandBlue },
  eventCopy: { flex: 1, marginLeft: spacing.sm },
  eventTitle: { color: colors.ink, fontSize: 9, fontWeight: '800' },
  eventMeta: { color: colors.subtle, fontSize: 7, marginTop: 3 },
  eventPrice: { color: colors.brandBlue, fontSize: 9, fontWeight: '900' },
});
