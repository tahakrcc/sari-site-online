import { KeyboardSafeForm } from '@/components/ui/keyboard-safe-layout';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery } from 'convex/react';
import { Pressable, StyleSheet, View } from 'react-native';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { useSafeRouter } from '@/lib/navigation';
import { useScreenNow } from '@/hooks/useScreenNow';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { AuctionVehicleStage } from '@/components/auction/AuctionVehicleStage';
import { AuctionPresence } from '@/components/auction/AuctionPresence';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { errorMessage } from '@/lib/errors';
import { colors, spacing } from '@/constants/theme';

const money = (value: number) => `${new Intl.NumberFormat('tr-TR').format(value)} ₺`;
const countdown = (value: number) => { const s = Math.max(0, Math.ceil(value / 1000)); return `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

export default function AuctionDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useSafeRouter();
  const auctionId = id as Id<'auctions'>;
  const row = useQuery(api.auctions.detail, id ? { auctionId } : 'skip');
  const online = useQuery(api.presence.onlineAuction, id ? { auctionId } : 'skip');
  const join = useMutation(api.auctions.join);
  const toggleReminder = useMutation(api.auctions.toggleReminder);
  const placeBid = useMutation(api.auctions.placeBid);
  const now = useScreenNow(1000, row?.status === 'scheduled' || row?.status === 'live');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [rulesAccepted, setRulesAccepted] = useState(false);
  if (!row) return <ScreenSafeArea style={styles.screen}><MarketHeader title="Açık Artırma" compact onBack={() => router.back()} /><Text style={styles.loading}>{row === undefined ? 'Araç yükleniyor…' : 'Açık artırma bulunamadı.'}</Text></ScreenSafeArea>;

  const upcoming = row.status === 'scheduled' && now < row.lobbyOpensAt;
  const lobby = row.status === 'scheduled' && now >= row.lobbyOpensAt && now < row.startsAt;
  const live = row.status === 'live' && now >= row.startsAt && now < row.endsAt;
  const canJoin = (lobby || live) && !!row.viewer && !row.viewer.joined;
  const minimum = row.bidCount ? row.currentPrice + row.minimumIncrement : row.openingPrice;
  const bid = Number(amount.replace(/\D/g, ''));
  const additionalHold = Math.max(0, bid - (row.isHighestBidder ? row.myBid ?? 0 : 0));

  function confirmJoin() {
    if (!rulesAccepted) { Alert.alert('Kurallar', 'Katılmadan önce kuralları okuyup onayla.'); return; }
    if (row?.viewer?.garageFull) { Alert.alert('Garajda yer yok', 'Katılmak için bir aracı ilana çıkararak garajında yer aç.', [
      { text: 'Vazgeç', style: 'cancel' }, { text: 'Yer aç', onPress: () => router.push({ pathname: '/inventory', params: { auctionId: id } } as never) },
    ]); return; }
    setBusy(true);
    void join({ auctionId, rulesAccepted: true }).catch(error => Alert.alert('Katılım başarısız', errorMessage(error, 'Tekrar dene.'))).finally(() => setBusy(false));
  }

  function confirmBid() {
    if (!Number.isSafeInteger(bid) || bid < minimum) { Alert.alert('Teklif tutarı', `En az ${money(minimum)} teklif verebilirsin.`); return; }
    if (!row?.viewer || additionalHold > row.viewer.balance) { Alert.alert('Bakiye yetersiz', `Bu teklif için ${money(additionalHold)} kullanılabilir bakiye gerekiyor. Şu an ${money(row?.viewer?.balance ?? 0)} bakiyen var.`); return; }
    Alert.alert('Teklifi onayla', `${money(bid)} teklif veriyorsun. Bakiyenden ${money(additionalHold)} daha bloke edilir; teklifin geçilirse toplam bloken iade edilir.`, [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Teklif Ver', onPress: () => { setBusy(true); void placeBid({ auctionId, amount: bid }).then(() => setAmount('')).catch(error => Alert.alert('Teklif verilemedi', errorMessage(error, 'Tekrar dene.'))).finally(() => setBusy(false)); } },
    ]);
  }

  const phase = upcoming ? 'YAKINDA' : lobby ? 'BEKLEME ODASI' : live ? 'CANLI' : row.status === 'scheduled' ? 'BAŞLIYOR' : row.status === 'cancelled' ? 'İPTAL EDİLDİ' : 'SONUÇLANDI';
  const remaining = upcoming ? row.lobbyOpensAt - now : lobby ? row.startsAt - now : live ? row.endsAt - now : 0;
  return <ScreenSafeArea style={styles.screen}>
    <MarketHeader title="Açık Artırma" compact onBack={() => router.back()} />
    {row.sessionId && <Pressable accessibilityRole="button" onPress={() => router.push(`/auction-session/${row.sessionId}` as never)} style={styles.sessionBack}><Text style={styles.sessionBackText}>‹ Oturuma dön</Text></Pressable>}
    {row.viewer?.joined && (lobby || live) && <AuctionPresence auctionId={String(auctionId)} playerId={String(row.viewer.id)} />}
    <KeyboardSafeForm safeAreaEdges={[]} contentPadding={false} contentContainerStyle={styles.content} showKeyboardToolbar={live && !!row.viewer?.joined}>
      <View style={styles.topline}><View style={[styles.phaseBadge, live && styles.liveBadge]}><Text style={[styles.phase, live && styles.livePhase]}>● {phase}</Text></View>{(lobby || live) && <Text style={styles.active}>{online?.count ?? 0} kişi izliyor</Text>}</View>
      <AuctionVehicleStage model3d={row.model3d} photoUrl={row.photoUrl} title={row.vehicleTitle} brand={row.brand} model={row.model} />
      <View style={styles.main}>
        <View style={styles.overview}>
          <View style={styles.titleBlock}><Text style={styles.title}>{row.vehicleTitle}</Text><Text style={styles.meta}>{row.year} · {new Intl.NumberFormat('tr-TR').format(row.mileage)} km{row.fuel ? ` · ${row.fuel}` : ''}{row.transmission ? ` · ${row.transmission}` : ''}</Text></View>
          <View style={styles.priceCard}><Text style={styles.caption}>{row.bidCount ? 'GÜNCEL TEKLİF' : 'AÇILIŞ FİYATI'}</Text><Text selectable numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72} style={styles.price}>{money(row.currentPrice)}</Text></View>
          <View style={styles.priceBottom}><View><Text style={styles.timerLabel}>{upcoming ? 'LOBİYE KALAN' : lobby ? 'BAŞLAMASINA' : live ? 'BİTİŞE KALAN' : 'DURUM'}</Text><Text style={styles.timerValue}>{remaining > 0 ? countdown(remaining) : row.status === 'settled' ? 'Satıldı' : row.status === 'unsold' ? 'Alıcı yok' : row.status === 'cancelled' ? 'İptal' : row.status === 'live' ? 'Sonuç işleniyor' : 'Başlıyor'}</Text></View><Text style={styles.priceCount}>{row.bidCount} teklif</Text></View>
        </View>
        {upcoming && !row.sessionId && <Pressable disabled={busy} onPress={() => { setBusy(true); void toggleReminder({ auctionId }).catch(error => Alert.alert('Hatırlatma', errorMessage(error, 'Tekrar dene.'))).finally(() => setBusy(false)); }} style={styles.outlineButton}><Text style={styles.outlineText}>{row.reminded ? 'Hatırlatmayı Kaldır' : 'Hatırlat'}</Text></Pressable>}
        {row.myBid !== null && <View style={[styles.myBidCard, row.isHighestBidder && styles.myBidWinning]}><Text style={styles.myBidLabel}>{row.isHighestBidder ? 'EN YÜKSEK TEKLİF SENDE' : 'SON TEKLİFİN'}</Text><Text style={styles.myBidValue}>{money(row.myBid)}</Text></View>}
        <View style={styles.infoCard}><View style={styles.balanceRow}><Text style={styles.infoLabel}>Kullanılabilir bakiye</Text><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.balanceValue}>{row.viewer ? money(row.viewer.balance) : '—'}</Text></View><View style={styles.infoBottom}><View style={styles.infoCell}><Text style={styles.infoLabel}>Garaj</Text><Text style={styles.infoValue}>{row.viewer ? `${row.viewer.garageUsed}/${row.viewer.garageLimit === Number.MAX_SAFE_INTEGER ? '∞' : row.viewer.garageLimit}` : '—'}</Text></View><View style={styles.infoCell}><Text style={styles.infoLabel}>Katılımcı</Text><Text style={styles.infoValue}>{row.participantCount}</Text></View></View></View>
        {row.participants.length > 0 && <Text style={styles.people}>Katılanlar: {row.participants.map((person: { name: string }) => person.name).join(' · ')}{row.participantCount > row.participants.length ? ' · …' : ''}</Text>}
        {canJoin && <View style={styles.joinBox}>
          <Pressable accessibilityRole="button" onPress={() => setRulesOpen(open => !open)} style={styles.rulesHead}><Text style={styles.sectionTitle}>Katılım kuralları</Text><Text style={styles.blue}>{rulesOpen ? 'Kapat' : 'Oku ›'}</Text></Pressable>
          {rulesOpen && <View style={styles.rulesBody}>
            <Text style={styles.rule}>• Teklif tutarı bakiyenden bloke edilir; teklifin geçilirse iade edilir.</Text>
            <Text style={styles.rule}>• Kazanırsan araç garajına geçer. Teklif geri çekilemez.</Text>
            <Text style={styles.rule}>• Son {row.sessionId ? '20' : '30'} saniyedeki teklif bitişi uzatabilir.</Text>
            <Text style={styles.rule}>• Katılmak ve aracı teslim almak için garajında en az 1 boş yer olmalı.</Text>
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: rulesAccepted }} onPress={() => setRulesAccepted(value => !value)} style={styles.checkRow}><Text style={styles.check}>{rulesAccepted ? '☑' : '□'}</Text><Text style={styles.rule}>Kuralları okudum, kabul ediyorum.</Text></Pressable>
          </View>}
          <Pressable disabled={busy || !rulesAccepted} onPress={confirmJoin} style={[styles.primaryButton, (busy || !rulesAccepted) && styles.disabled]}><Text style={styles.primaryText}>{row.viewer?.garageFull ? 'Yer Aç ve Katıl' : busy ? 'Katılım işleniyor…' : 'Açık Artırmaya Katıl'}</Text></Pressable>
        </View>}
        {lobby && row.viewer?.joined && <Text style={styles.lobbyHint}>Katıldın. Teklifler bekleme bitince açılacak; telefonuna bildirim gelecek.</Text>}
        {live && row.viewer?.joined && <View style={styles.bidBox}><Text style={styles.eyebrow}>TEKLİFİNİ HAZIRLA</Text><Text style={styles.sectionTitle}>En az {money(minimum)} teklif verebilirsin</Text><View style={styles.bidInputRow}><TextInput keyboardType="number-pad" placeholder={new Intl.NumberFormat('tr-TR').format(minimum)} value={amount} onChangeText={setAmount} style={styles.input} /><Pressable accessibilityRole="button" accessibilityLabel={`Minimum teklif ${money(minimum)} yaz`} onPress={() => setAmount(String(minimum))} style={styles.minimumButton}><Text style={styles.minimumText}>MİNİMUMU YAZ</Text></Pressable></View><Text style={styles.bidHint}>Teklif onaylanınca tutar blokenir. Geçilirse iade edilir; teklif geri çekilemez.</Text><Pressable disabled={busy} onPress={confirmBid} style={[styles.primaryButton, busy && styles.disabled]}><Text style={styles.primaryText}>{busy ? 'Teklif işleniyor…' : 'Teklifi İncele'}</Text></Pressable></View>}
        {row.lastFive.length > 0 && <View style={styles.history}><Text style={styles.sectionTitle}>Son 5 teklif</Text>{row.lastFive.map((item: { id: string; name: string; amount: number }) => <View key={item.id} style={styles.historyRow}><Text style={styles.initials}>{item.name}</Text><Text style={styles.historyPrice}>{money(item.amount)}</Text></View>)}</View>}
      </View>
    </KeyboardSafeForm>
  </ScreenSafeArea>;
}

const styles = StyleSheet.create({
  sessionBack: { backgroundColor: '#EAF2F6', paddingHorizontal: 16, minHeight: 38, justifyContent: 'center' }, sessionBackText: { color: colors.brandBlue, fontWeight: '900', fontSize: 12 },
  screen: { flex: 1, backgroundColor: colors.background }, content: { paddingBottom: 48 }, loading: { padding: spacing.lg, color: colors.muted },
  topline: { backgroundColor: '#13242D', minHeight: 45, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg }, 
  phaseBadge: { backgroundColor: '#F4DFAA', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 4 }, liveBadge: { backgroundColor: '#FCE2E2' }, phase: { color: '#76591E', fontSize: 10, fontWeight: '900', letterSpacing: .6 }, livePhase: { color: colors.danger }, active: { color: '#B9C9CF', fontSize: 11, fontWeight: '700' },
  main: { padding: spacing.lg, gap: spacing.md }, overview: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, overflow: 'hidden' }, titleBlock: { gap: 5, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 14 }, eyebrow: { color: '#9E752F', fontSize: 10, fontWeight: '900', letterSpacing: 1.2 }, title: { color: colors.ink, fontSize: 21, lineHeight: 26, fontWeight: '900' }, meta: { color: colors.muted, fontSize: 12 },
  priceCard: { borderTopWidth: 1, borderTopColor: '#EEEEEE', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 15, gap: 5 }, caption: { color: colors.muted, fontSize: 10, fontWeight: '900', letterSpacing: .7 }, price: { color: colors.brandBlue, fontSize: 29, fontWeight: '900', fontVariant: ['tabular-nums'] }, priceBottom: { backgroundColor: '#F8FAFA', borderTopWidth: 1, borderTopColor: '#E7ECEE', paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }, timerLabel: { color: colors.muted, fontSize: 10, fontWeight: '800', letterSpacing: .4 }, timerValue: { color: colors.ink, fontWeight: '900', fontSize: 19, marginTop: 3, fontVariant: ['tabular-nums'] }, priceCount: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  myBidCard: { borderWidth: 1, borderColor: '#B8D1DD', backgroundColor: '#EAF2F6', padding: 14, borderRadius: 12, gap: 4 }, myBidWinning: { borderColor: '#ABD8C5', backgroundColor: '#E8F5EF' }, myBidLabel: { color: colors.brandBlue, fontSize: 10, fontWeight: '900', letterSpacing: .7 }, myBidValue: { color: colors.ink, fontSize: 17, fontWeight: '900' },
  infoCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, overflow: 'hidden' }, balanceRow: { paddingHorizontal: 15, paddingVertical: 12, gap: 5 }, balanceValue: { color: colors.ink, fontSize: 17, fontWeight: '900', fontVariant: ['tabular-nums'] }, infoBottom: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#EDEDED' }, infoCell: { flex: 1, paddingHorizontal: 15, paddingVertical: 11, gap: 5 }, infoLabel: { color: colors.muted, fontSize: 11, fontWeight: '700' }, infoValue: { color: colors.ink, fontSize: 14, fontWeight: '900' },
  people: { color: colors.muted, fontSize: 11, lineHeight: 17 }, lobbyHint: { color: colors.brandBlue, fontSize: 12, lineHeight: 18 },
  outlineButton: { minHeight: 50, backgroundColor: colors.brandBlue, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }, outlineText: { color: '#FFFFFF', fontWeight: '900' },
  joinBox: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: spacing.md, gap: spacing.sm }, rulesHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 36 }, sectionTitle: { color: colors.ink, fontWeight: '900', fontSize: 15 }, blue: { color: colors.brandBlue, fontWeight: '800' }, rulesBody: { gap: 8 }, rule: { color: colors.ink, fontSize: 12, lineHeight: 18, flex: 1 }, checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5, minHeight: 44 }, check: { fontSize: 20, color: colors.brandBlue },
  primaryButton: { backgroundColor: colors.brandBlue, minHeight: 50, borderRadius: 9, alignItems: 'center', justifyContent: 'center' }, primaryText: { color: '#fff', fontWeight: '900' }, disabled: { opacity: .45 },
  bidBox: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: spacing.md, gap: spacing.sm }, bidInputRow: { flexDirection: 'row', gap: 8 }, input: { flex: 1, minWidth: 0, borderWidth: 1, borderColor: '#BCC9CD', borderRadius: 8, minHeight: 48, paddingHorizontal: spacing.md, color: colors.ink, fontSize: 17, fontWeight: '800' }, minimumButton: { borderRadius: 8, backgroundColor: '#E8F1F5', justifyContent: 'center', paddingHorizontal: 9 }, minimumText: { color: colors.brandBlue, fontSize: 10, fontWeight: '900' }, bidHint: { color: colors.muted, fontSize: 11, lineHeight: 17 },
  history: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: spacing.md, gap: 8 }, historyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, initials: { color: colors.ink, fontWeight: '900', backgroundColor: '#E8F3F8', padding: 7, minWidth: 34, textAlign: 'center' }, historyPrice: { color: colors.ink, fontWeight: '800' },
});
