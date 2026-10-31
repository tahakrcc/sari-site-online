import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useSafeRouter } from "@/lib/navigation";
import { useState } from "react";
import { Pressable, SectionList, StyleSheet, View } from "react-native";
import { LocalizedAlert as Alert } from "@/lib/localizedAlert";
import { LocalizedText as Text } from "@/components/ui/LocalizedText";

import { MarketHeader } from "@/components/ui/MarketHeader";
import { AmountDialog } from "@/components/ui/AmountDialog";
import { colors, spacing } from "@/constants/theme";
import { formatPrice } from "@/data/mock";
import {
  useBuyRequestMutations,
  useGalleryDealMutations,
  useIncomingGalleryDeals,
  useMyBuyRequests,
  useMyGalleryDeals,
} from "@/hooks/api";
import { notifyActionError } from "@/lib/errors";
import { assertGalleryDealNotExpired } from '@/lib/galleryDealOutcome';

const statusLabel: Record<string, string> = {
  pending: "Bekliyor",
  countered: "Karşı teklif",
  accepted: "Kabul edildi",
  rejected: "Reddedildi",
  cancelled: "İptal",
  expired: "Süresi doldu",
};

export default function GalleryDealsScreen() {
  const router = useSafeRouter();
  const incomingState = useIncomingGalleryDeals();
  const mineState = useMyGalleryDeals();
  const requestState = useMyBuyRequests();
  const incoming = incomingState.items;
  const mine = mineState.items;
  const myRequests = requestState.items;
  const { respondToGalleryDeal: respond, resendExpiredConsignment } = useGalleryDealMutations();
  const { closeBuyRequest: closeRequest } = useBuyRequestMutations();

  const [counterFor, setCounterFor] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const act = async (
    dealId: string,
    action: "accept" | "reject" | "cancel",
  ) => {
    if (busyKey) return;
    setBusyKey(`deal-${dealId}`);
    try {
      const outcome = await respond({ dealId: dealId as any, action });
      if (outcome === 'expired') Alert.alert('Teklifin süresi doldu', 'Araç serbest bırakıldı ve ücret kesilmedi. İstersen teklifi yeniden gönderebilirsin.');
    } catch (error) {
      notifyActionError("Anlaşma işlemi başarısız", error);
    } finally {
      setBusyKey(null);
    }
  };

  const confirmPlayerCancellation = (deal: any) => {
    const fee = deal.cancellationFee ?? 0;
    const message = fee > 0
      ? `${formatPrice(fee)} iptal komisyonu bakiyenden galeriye aktarılacak. Kullanılabilir bakiyen yetersizse iptal gerçekleşmez.`
      : "Bu anlaşma ücret kesilmeden iptal edilecek.";
    Alert.alert("Anlaşmayı iptal et", message, [
      { text: "Vazgeç", style: "cancel" },
      {
        text: "İptal Et",
        style: "destructive",
        onPress: () => void act(deal.id, "cancel"),
      },
    ]);
  };

  const close = async (requestId: string) => {
    if (busyKey) return;
    setBusyKey(`request-${requestId}`);
    try {
      await closeRequest({ requestId: requestId as any });
    } catch (error) {
      notifyActionError("Talep kapatılamadı", error);
    } finally {
      setBusyKey(null);
    }
  };

  const resend = async (dealId: (typeof mine)[number]['id']) => {
    if (busyKey) return;
    setBusyKey(`deal-${dealId}`);
    try {
      const newId = await resendExpiredConsignment({ dealId });
      router.push(`/gallery/deal/${newId}`);
    } catch (error) {
      notifyActionError('Teklif yeniden gönderilemedi', error);
    } finally {
      setBusyKey(null);
    }
  };

  const pendingIncoming = incoming.filter(
    (d: any) => d.status === "pending" || d.status === "countered",
  );

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader
        title="Galeri Paneli"
        compact
        onBack={() => router.back()}
      />
      <SectionList<(typeof pendingIncoming)[number] | (typeof myRequests)[number] | (typeof mine)[number], { key: string }>
        sections={[
          { key: 'incoming', data: pendingIncoming },
          { key: 'requests', data: myRequests },
          { key: 'mine', data: mine },
        ]}
        keyExtractor={item => item.id}
        initialNumToRender={8} maxToRenderPerBatch={8} windowSize={5}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.content}
        renderSectionHeader={({ section }) => section.key === 'incoming' ? <Text style={styles.h}>Gelen Teklifler · {pendingIncoming.length}</Text> : section.key === 'requests' ? (
        <View style={styles.hRow}>
          <Text style={styles.h}>Alım Taleplerim</Text>
          <Pressable
            accessibilityLabel="Yeni alım talebi oluştur"
            onPress={() => router.push("/buy-request/new")}
          >
            <Text style={styles.action}>+ Yeni</Text>
          </Pressable>
        </View>
) : <Text style={styles.h}>Gönderdiğim Teklifler</Text>}
        renderSectionFooter={({ section }) => section.data.length ? null : <Empty text={section.key === 'incoming' ? 'Bekleyen teklif yok.' : section.key === 'requests' ? 'Aktif alım talebiniz yok. + Yeni ile araç ara.' : 'Gönderdiğiniz teklif yok.'} />}
        renderItem={({ item, section }) => {
          if (section.key === 'requests') { const r = item as (typeof myRequests)[number]; return (

            <View key={r.id} style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.cardTitle}>
                  {[r.brand, r.model].filter(Boolean).join(" ") || "Her araç"}
                </Text>
                <Text
                  style={[
                    styles.badge,
                    r.status !== "active" && styles.badgeMuted,
                  ]}
                >
                  {r.status === "active" ? "Aktif" : "Kapalı"}
                </Text>
              </View>
              <Text style={styles.price}>Bütçe: {formatPrice(r.maxPrice)}</Text>
              {r.note ? <Text style={styles.note}>{r.note}</Text> : null}
              {r.status === "active" ? (
                <Pressable
                  disabled={Boolean(busyKey)}
                  accessibilityLabel="Talebi kapat"
                  onPress={() => close(r.id)}
                  style={[
                    styles.btn,
                    styles.reject,
                    { alignSelf: "flex-start", marginTop: spacing.sm },
                    busyKey && styles.actionsBusy,
                  ]}
                >
                  <Text style={styles.rejectText}>
                    {busyKey === `request-${r.id}` ? "Kapatılıyor…" : "Kapat"}
                  </Text>
                </Pressable>
              ) : null}
            </View>); }
          const d = item as (typeof mine)[number];
          if (section.key === 'incoming') return (

            <View key={d.id} style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.cardTitle}>
                  {d.mode === "outright" ? "Doğrudan satış" : "Konsinye"} ·{" "}
                  {d.sellerName}
                </Text>
                <Text style={styles.badge}>{statusLabel[d.status]}</Text>
              </View>
              <Pressable
                onPress={() => router.push(`/vehicle/${d.vehicleGameId}`)}
              >
                <Text style={styles.link}>{d.vehicleGameId}</Text>
              </Pressable>
              <Text style={styles.price}>
                {formatPrice(
                  d.status === "countered" ? (d.counterPrice ?? d.price) : d.price,
                )}
                {d.mode === "consignment" && d.commissionRate
                  ? ` · %${Math.round((d.counterCommissionRate ?? d.commissionRate) * 100)} komisyon`
                  : ""}
              </Text>
              {d.status === "pending" ? (
                <View style={[styles.actions, busyKey && styles.actionsBusy]}>
                  <Pressable
                    disabled={Boolean(busyKey)}
                    accessibilityLabel="Kabul et"
                    onPress={() => act(d.id, "accept")}
                    style={[styles.btn, styles.accept]}
                  >
                    <Text style={styles.acceptText}>Kabul</Text>
                  </Pressable>
                  <Pressable
                    disabled={Boolean(busyKey)}
                    accessibilityLabel="Karşı teklif"
                    onPress={() => setCounterFor(d.id)}
                    style={[styles.btn, styles.counter]}
                  >
                    <Text style={styles.counterText}>Karşı</Text>
                  </Pressable>
                  <Pressable
                    disabled={Boolean(busyKey)}
                    accessibilityLabel="Reddet"
                    onPress={() => act(d.id, "reject")}
                    style={[styles.btn, styles.reject]}
                  >
                    <Text style={styles.rejectText}>Reddet</Text>
                  </Pressable>
                </View>
              ) : (
                <Text style={styles.waiting}>
                  Karşı teklif gönderildi · satıcı yanıtı bekleniyor
                </Text>
              )}
            </View>);
          return (

            <View key={d.id} style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.cardTitle}>
                  {d.galleryName} ·{" "}
                  {d.mode === "outright" ? "Satış" : "Konsinye"}
                </Text>
                <Text
                  style={[
                    styles.badge,
                    (d.status === "rejected" || d.status === "cancelled") &&
                      styles.badgeMuted,
                  ]}
                >
                  {statusLabel[d.status]}
                </Text>
              </View>
              <Text style={styles.price}>
                {formatPrice(
                  d.status === "countered" ? (d.counterPrice ?? d.price) : d.price,
                )}
              </Text>
              {(d.status === "pending" || d.status === "countered") &&
              d.initiatedBy === "seller" &&
              d.mode === "consignment" ? (
                <Text style={styles.cancelFee}>
                  İptal komisyonu: {formatPrice(d.cancellationFee)}
                </Text>
              ) : null}
              {d.status === "countered" ? (
                <View style={[styles.actions, busyKey && styles.actionsBusy]}>
                  <Pressable
                    disabled={Boolean(busyKey)}
                    accessibilityLabel="Karşı teklifi kabul et"
                    onPress={() => act(d.id, "accept")}
                    style={[styles.btn, styles.accept]}
                  >
                    <Text style={styles.acceptText}>Kabul</Text>
                  </Pressable>
                  <Pressable
                    disabled={Boolean(busyKey)}
                    accessibilityLabel={d.initiatedBy === "seller" ? "Anlaşmayı iptal et" : "Reddet"}
                    onPress={() =>
                      d.initiatedBy === "seller"
                        ? confirmPlayerCancellation(d)
                        : act(d.id, "reject")
                    }
                    style={[styles.btn, styles.reject]}
                  >
                    <Text style={styles.rejectText}>
                      {d.initiatedBy === "seller" ? "İptal Et" : "Reddet"}
                    </Text>
                  </Pressable>
                </View>
              ) : d.status === "pending" ? (
                <Pressable
                  disabled={Boolean(busyKey)}
                  accessibilityLabel="İptal et"
                  onPress={() => confirmPlayerCancellation(d)}
                  style={[
                    styles.btn,
                    styles.reject,
                    { alignSelf: "flex-start", marginTop: spacing.sm },
                    busyKey && styles.actionsBusy,
                  ]}
                >
                  <Text style={styles.rejectText}>İptal</Text>
                </Pressable>
              ) : d.status === 'expired' && d.mode === 'consignment' && d.initiatedBy === 'seller' ? (
                <Pressable
                  disabled={Boolean(busyKey)}
                  accessibilityRole="button"
                  accessibilityLabel="Ben hazırım, tekrar gönder"
                  onPress={() => void resend(d.id)}
                  style={[styles.btn, styles.resend, busyKey && styles.actionsBusy]}
                >
                  <Text style={styles.acceptText}>{busyKey === `deal-${d.id}` ? 'Gönderiliyor…' : 'Ben hazırım, tekrar gönder'}</Text>
                </Pressable>
              ) : null}
            </View>);
        }}
        ListFooterComponent={incomingState.canLoadMore || mineState.canLoadMore || requestState.canLoadMore ? (
          <Pressable
            accessibilityLabel="Daha fazla galeri işlemi yükle"
            onPress={() => {
              if (incomingState.canLoadMore) incomingState.loadMore();
              if (mineState.canLoadMore) mineState.loadMore();
              if (requestState.canLoadMore) requestState.loadMore();
            }}
            style={[styles.btn, styles.counter, { alignSelf: 'center', marginTop: spacing.md }]}
          >
            <Text style={styles.counterText}>Daha Fazla Yükle</Text>
          </Pressable>
        ) : null}
      />

      <AmountDialog
        visible={counterFor !== null}
        title="Karşı teklif"
        hint="Aracın alım/liste fiyatı için karşı teklifinizi girin."
        cta="Karşı Teklif Ver"
        onClose={() => setCounterFor(null)}
        onSubmit={async (amount) => {
          if (counterFor) {
            const outcome = await respond({
              dealId: counterFor as any,
              action: "counter",
              counterPrice: amount,
            });
            assertGalleryDealNotExpired(outcome);
          }
        }}
      />
    </ScreenSafeArea>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  h: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: "900",
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  hRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  action: { color: colors.brandBlue, fontSize: 10, fontWeight: "800" },
  card: {
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  cardTitle: { flex: 1, color: colors.ink, fontSize: 11, fontWeight: "800" },
  badge: {
    color: colors.brandBlue,
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.4,
  },
  badgeMuted: { color: colors.subtle },
  link: {
    color: colors.brandBlue,
    fontSize: 9,
    fontWeight: "700",
    marginTop: 4,
  },
  price: { color: colors.ink, fontSize: 13, fontWeight: "900", marginTop: 6 },
  cancelFee: { color: colors.danger, fontSize: 9, fontWeight: "700", marginTop: 5 },
  note: { color: colors.muted, fontSize: 9, marginTop: 4, lineHeight: 13 },
  actions: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
  actionsBusy: { opacity: 0.5 },
  btn: {
    paddingHorizontal: spacing.md,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  accept: { flex: 1, backgroundColor: colors.success },
  resend: { alignSelf: 'flex-start', marginTop: spacing.sm, backgroundColor: colors.brandBlue },
  acceptText: { color: colors.surface, fontSize: 10, fontWeight: "900" },
  counter: { flex: 1, borderWidth: 1, borderColor: colors.brandBlue },
  counterText: { color: colors.brandBlue, fontSize: 10, fontWeight: "900" },
  reject: { flex: 1, borderWidth: 1, borderColor: colors.danger },
  rejectText: { color: colors.danger, fontSize: 10, fontWeight: "900" },
  waiting: { color: colors.muted, fontSize: 8, marginTop: spacing.sm },
  empty: {
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  emptyText: { color: colors.muted, fontSize: 9 },
  formLabel: {
    color: colors.subtle,
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 0.5,
    marginTop: spacing.sm,
    marginBottom: 4,
  },
  input: {
    height: 44,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.ink,
    fontSize: 13,
    fontWeight: "700",
  },
  error: { color: colors.danger, fontSize: 10, marginTop: spacing.sm },
  submit: {
    height: 46,
    marginTop: spacing.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brandBlue,
  },
  submitText: { color: colors.surface, fontSize: 11, fontWeight: "900" },
});
