import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { AuctionVehicleStage } from '@/components/auction/AuctionVehicleStage';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { errorMessage } from '@/lib/errors';
import { useSafeRouter } from '@/lib/navigation';
import { useScreenNow } from '@/hooks/useScreenNow';
import { colors, spacing } from '@/constants/theme';

const money = (value: number) => `${new Intl.NumberFormat('tr-TR').format(value)} ₺`;
const countdown = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

export default function AuctionSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useSafeRouter();
  const sessionId = id as Id<'auctionSessions'>;
  const session = useQuery(api.auctions.sessionDetail, id ? { sessionId } : 'skip');
  const remind = useMutation(api.auctions.toggleSessionReminder);
  const join = useMutation(api.auctions.joinSession);
  const now = useScreenNow(1000, true);
  const [busy, setBusy] = useState(false);
  const [rulesAccepted, setRulesAccepted] = useState(false);
  if (!session) return <ScreenSafeArea style={styles.screen}><MarketHeader title="Açık Artırma Oturumu" compact onBack={() => router.back()} /><Text style={styles.wait}>{session === undefined ? 'Yükleniyor…' : 'Oturum bulunamadı.'}</Text></ScreenSafeArea>;
  const lots = session.lots.filter(Boolean);
  const active = lots.find((lot: any) => lot.status === 'live') ?? lots.find((lot: any) => lot.status === 'scheduled');
  const live = active?.status === 'live';
  const action = (operation: () => Promise<unknown>, label: string) => {
    setBusy(true);
    void operation().catch(error => Alert.alert(label, errorMessage(error, 'Tekrar dene.'))).finally(() => setBusy(false));
  };
  return <ScreenSafeArea style={styles.screen}>
    <MarketHeader title="Açık Artırma Oturumu" compact onBack={() => router.back()} />
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <View style={styles.head}>
        <View style={styles.headTop}><Text style={styles.eyebrow}>{session.status === 'live' ? '● CANLI OTURUM' : session.status === 'finished' ? 'TAMAMLANDI' : session.status === 'cancelled' ? 'İPTAL EDİLDİ' : 'AKŞAM OTURUMU'}</Text><Text style={styles.headClock}>20:00</Text></View>
        <Text style={styles.heading}>3 araç sırayla satışta</Text>
        <Text style={styles.headTime}>{session.status === 'finished' ? 'Oturum sona erdi' : session.status === 'cancelled' ? 'Oturum iptal edildi' : now < session.revealAt ? `Araçlar 19.45’te açıklanır · ${countdown(session.revealAt - now)}` : now < session.startsAt ? `Başlamasına ${countdown(session.startsAt - now)}` : live ? `Turun bitmesine ${countdown(active.endsAt - now)}` : active && now < active.startsAt ? `Sıradaki tura ${countdown(active.startsAt - now)}` : 'Sıradaki araç hazırlanıyor'}</Text>
      </View>
      {lots.length === 0 ? <View style={styles.hidden}><View style={styles.hiddenNumbers}><Text style={styles.hiddenNumber}>01</Text><Text style={styles.hiddenNumber}>02</Text><Text style={styles.hiddenNumber}>03</Text></View><Text style={styles.hiddenTitle}>Araçlar henüz açıklanmadı</Text><Text style={styles.muted}>Üç model 19.45’te burada görünecek.</Text></View> : <>
        {active && <View style={styles.hero}>
          <View style={styles.heroLabel}><Text style={styles.heroKicker}>{live ? `● CANLI · ${(active.sessionSlot ?? 0) + 1}. ARAÇ` : `SIRADAKİ · ${(active.sessionSlot ?? 0) + 1}. ARAÇ`}</Text><Text style={styles.heroStageHint}>3D aracı döndür</Text></View>
          <AuctionVehicleStage model3d={active.model3d} photoUrl={active.photoUrl} title={active.vehicleTitle} brand={active.brand} model={active.model} />
          <View style={styles.heroBottom}><Text numberOfLines={2} style={styles.heroTitle}>{active.vehicleTitle}</Text><View style={styles.heroPriceBlock}><Text style={styles.heroPriceLabel}>{active.bidCount ? 'GÜNCEL TEKLİF' : 'AÇILIŞ FİYATI'}</Text><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={styles.heroPrice}>{money(active.currentPrice)}</Text></View></View>
        </View>}
        <View style={styles.lineup}><View style={styles.lineupHeader}><Text style={styles.section}>Araç sırası</Text><Text style={styles.lineupCount}>3 TUR</Text></View>{lots.map((lot: any, index: number) => <Pressable key={lot.id} accessibilityRole="button" onPress={() => router.push(`/auction/${lot.id}` as never)} style={[styles.lot, lot.id === active?.id && styles.selected]}>
          <Text style={styles.order}>0{index + 1}</Text>{lot.photoUrl ? <Image source={{ uri: lot.photoUrl }} style={styles.photo} contentFit="contain" /> : <View style={styles.photo} />}
          <View style={styles.lotText}><Text numberOfLines={1} style={styles.lotTitle}>{lot.vehicleTitle}</Text><Text style={styles.lotMeta}>{lot.status === 'live' ? 'Şu an canlı' : lot.status === 'scheduled' ? 'Sırada' : lot.status === 'settled' ? 'Satıldı' : lot.status === 'unsold' ? 'Alıcı yok' : 'İptal'} · {money(lot.currentPrice)}</Text></View><Text style={styles.lotArrow}>›</Text>
        </Pressable>)}</View>
      </>}
      {session.status === 'scheduled' && <Pressable disabled={busy} onPress={() => action(() => remind({ sessionId }), 'Hatırlatma')} style={styles.secondary}><Text style={styles.secondaryText}>{session.reminded ? 'Hatırlatmayı kaldır' : '20.00 için hatırlat'}</Text></Pressable>}
      {lots.length > 0 && !session.joined && ['scheduled', 'live'].includes(session.status) && <View style={styles.joinBox}>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: rulesAccepted }} onPress={() => setRulesAccepted(value => !value)} style={styles.rules}><Text style={styles.check}>{rulesAccepted ? '☑' : '□'}</Text><Text style={styles.ruleText}>Teklif bakiyenden bloke edilir; geçilirse iade edilir. Kazanırsan araç garajına geçer. Teklif geri çekilemez.</Text></Pressable>
        <Pressable disabled={busy || !rulesAccepted} onPress={() => action(() => join({ sessionId, rulesAccepted: true }), 'Katılım')} style={[styles.primary, (busy || !rulesAccepted) && styles.disabled]}><Text style={styles.primaryText}>Üç tura katıl</Text></Pressable>
      </View>}
    </ScrollView>
    {lots.length > 0 && session.joined && active && ['scheduled', 'live'].includes(active.status) && <View style={styles.bottom}><View><Text style={styles.bottomCaption}>{live ? 'GÜNCEL TEKLİF' : 'AÇILIŞ FİYATI'}</Text><Text style={styles.bottomPrice}>{money(active.currentPrice)}</Text></View><Pressable accessibilityRole="button" onPress={() => router.push(`/auction/${active.id}` as never)} style={styles.bottomButton}><Text style={styles.primaryText}>{live ? 'Teklif ver ›' : 'Aracı incele ›'}</Text></Pressable></View>}
  </ScreenSafeArea>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, content: { paddingBottom: 35, gap: 14 }, wait: { padding: spacing.lg, color: colors.muted },
  head: { backgroundColor: '#13242D', paddingHorizontal: 20, paddingTop: 19, paddingBottom: 20, gap: 7 }, headTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, eyebrow: { color: '#E7C16D', fontSize: 10, fontWeight: '900', letterSpacing: 1.1 }, headClock: { color: '#E7C16D', fontSize: 15, fontWeight: '900', fontVariant: ['tabular-nums'] }, heading: { color: '#FFF', fontSize: 22, fontWeight: '900' }, headTime: { color: '#B9C9CF', fontSize: 12, fontWeight: '700' },
  hidden: { marginHorizontal: spacing.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 22, gap: 7, alignItems: 'center' }, hiddenNumbers: { flexDirection: 'row', gap: 7, marginBottom: 10 }, hiddenNumber: { width: 46, height: 56, lineHeight: 56, textAlign: 'center', borderWidth: 1, borderColor: '#E8D6AA', backgroundColor: '#FBF7EA', borderRadius: 7, color: '#A37B2E', fontSize: 18, fontWeight: '900' }, hiddenTitle: { color: colors.ink, fontSize: 16, fontWeight: '900' }, muted: { color: colors.muted, fontSize: 12 },
  hero: { marginHorizontal: spacing.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, overflow: 'hidden' }, heroLabel: { paddingHorizontal: 15, minHeight: 42, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, heroKicker: { color: colors.brandBlue, fontSize: 10, fontWeight: '900', letterSpacing: .6 }, heroStageHint: { color: colors.muted, fontSize: 10 }, heroBottom: { paddingHorizontal: 16, paddingVertical: 14, gap: 10, borderTopWidth: 1, borderTopColor: '#ECECEC' }, heroTitle: { color: colors.ink, fontSize: 17, fontWeight: '900' }, heroPriceBlock: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }, heroPriceLabel: { color: colors.muted, fontSize: 10, fontWeight: '900', letterSpacing: .4 }, heroPrice: { color: colors.brandBlue, fontSize: 21, fontWeight: '900', flexShrink: 1, fontVariant: ['tabular-nums'] },
  lineup: { marginHorizontal: spacing.lg, gap: 7 }, lineupHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }, lineupCount: { color: '#A47D35', fontSize: 10, fontWeight: '900', letterSpacing: .6 }, section: { color: colors.ink, fontSize: 16, fontWeight: '900' }, lot: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 9, minHeight: 66, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 9, gap: 9 }, selected: { borderColor: colors.brandBlue, borderLeftWidth: 3 }, order: { color: '#B18D45', fontSize: 11, fontWeight: '900' }, photo: { width: 58, height: 47, backgroundColor: '#F4F6F6', borderRadius: 5 }, lotText: { flex: 1, minWidth: 0, gap: 4 }, lotTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' }, lotMeta: { color: colors.muted, fontSize: 10, fontWeight: '700' }, lotArrow: { color: colors.brandBlue, fontSize: 21, fontWeight: '700' },
  secondary: { marginHorizontal: spacing.lg, minHeight: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 9 }, secondaryText: { color: colors.brandBlue, fontWeight: '900' },
  joinBox: { marginHorizontal: spacing.lg, padding: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 10, gap: 12 }, rules: { flexDirection: 'row', gap: 9, alignItems: 'flex-start', paddingVertical: 5 }, check: { color: colors.brandBlue, fontSize: 22 }, ruleText: { color: colors.muted, fontSize: 11, lineHeight: 17, flex: 1 }, primary: { backgroundColor: colors.brandBlue, borderRadius: 8, minHeight: 50, alignItems: 'center', justifyContent: 'center' }, primaryText: { color: '#FFF', fontWeight: '900' }, disabled: { opacity: .45 },
  bottom: { backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border, paddingHorizontal: spacing.lg, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }, bottomCaption: { color: colors.muted, fontSize: 9, fontWeight: '900' }, bottomPrice: { color: colors.ink, fontSize: 15, fontWeight: '900' }, bottomButton: { flex: 1, backgroundColor: colors.brandBlue, minHeight: 50, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
