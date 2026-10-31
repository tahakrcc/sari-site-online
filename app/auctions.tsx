import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { api } from '@/convex/_generated/api';
import { useSafeRouter } from '@/lib/navigation';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { colors, spacing } from '@/constants/theme';

const money = (value: number) => `${new Intl.NumberFormat('tr-TR').format(value)} ₺`;
const clock = (value: number) => new Date(value).toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });
const day = (value: number) => new Date(value).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long' });

export default function AuctionsScreen() {
  const router = useSafeRouter();
  const data = useQuery(api.auctions.browse, {});
  const sessions = data?.sessions ?? [];
  const otherLots = [...(data?.live ?? []), ...(data?.upcoming ?? [])];
  return <ScreenSafeArea style={styles.screen}>
    <MarketHeader title="Açık Artırmalar" compact onBack={() => router.back()} />
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <View style={styles.intro}>
        <View style={styles.introMarker} />
        <View style={styles.introText}><Text style={styles.introTitle}>Oturum saati</Text><Text style={styles.introSub}>Üç araç · Üç tur</Text></View>
        <Text style={styles.introClock}>20:00</Text>
      </View>
      {data === undefined ? <Text style={styles.muted}>Oturumlar yükleniyor…</Text> : <>
        {sessions.map((session: any) => {
          const revealed = session.lots.filter(Boolean);
          const live = session.status === 'live';
          return <Pressable key={session.id} accessibilityRole="button" accessibilityLabel={`${day(session.startsAt)} saat 20.00 açık artırma oturumu`} onPress={() => router.push(`/auction-session/${session.id}` as never)} style={styles.session}>
            <View style={styles.sessionHead}>
              <View style={styles.headLeft}><View style={[styles.statusDot, live && styles.liveDot]} /><Text style={styles.headStatus}>{live ? 'CANLI OTURUM' : 'YAKLAŞAN OTURUM'}</Text></View>
              <Text style={styles.headDate}>{day(session.startsAt)}</Text>
            </View>
            {revealed.length ? <View style={styles.lots}>
              {revealed.map((lot: any, index: number) => <View key={lot.id} style={[styles.lotRow, index > 0 && styles.lotDivider]}>
                <View style={styles.lotNumber}><Text style={styles.lotNumberText}>{String(index + 1).padStart(2, '0')}</Text></View>
                <View style={styles.lotMedia}>{lot.photoUrl ? <Image source={{ uri: lot.photoUrl }} style={styles.lotImage} contentFit="contain" /> : null}</View>
                <View style={styles.lotInfo}><Text numberOfLines={1} style={styles.lotTitle}>{lot.vehicleTitle}</Text><Text style={styles.lotTime}>{clock(lot.startsAt)} · {lot.status === 'live' ? 'Şu an canlı' : lot.status === 'scheduled' ? 'Sırada' : 'Tamamlandı'}</Text></View>
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={styles.lotPrice}>{money(lot.currentPrice)}</Text>
              </View>)}
            </View> : <View style={styles.unrevealed}><View style={styles.unrevealedNumbers}><Text style={styles.unrevealedNumber}>01</Text><Text style={styles.unrevealedNumber}>02</Text><Text style={styles.unrevealedNumber}>03</Text></View><View><Text style={styles.unrevealedTitle}>Araçlar henüz gizli</Text><Text style={styles.muted}>19.45’te açıklanacak</Text></View></View>}
            <View style={styles.sessionFoot}><Text style={styles.footText}>{live ? 'Teklifler devam ediyor' : revealed.length ? 'Araçlar açıklandı' : `Açıklanma ${clock(session.revealAt)}`}</Text><Text style={styles.footLink}>Oturuma git  →</Text></View>
          </Pressable>;
        })}
        {otherLots.length > 0 && <><Text style={styles.section}>Diğer açık artırmalar</Text>{otherLots.map((lot: any) => <Pressable key={lot.id} accessibilityRole="button" onPress={() => router.push(`/auction/${lot.id}` as never)} style={styles.legacy}>
          <View style={styles.legacyMedia}>{lot.photoUrl ? <Image source={{ uri: lot.photoUrl }} style={styles.legacyImage} contentFit="contain" /> : null}</View>
          <View style={styles.legacyText}><Text numberOfLines={1} style={styles.legacyTitle}>{lot.vehicleTitle}</Text><Text style={styles.legacyMeta}>{lot.status === 'live' ? 'Canlı' : clock(lot.startsAt)}</Text><Text style={styles.legacyPrice}>{money(lot.currentPrice)}</Text></View><Text style={styles.arrow}>›</Text>
        </Pressable>)}</>}
        {sessions.length === 0 && otherLots.length === 0 && <View style={styles.empty}><Text style={styles.emptyTitle}>Şu an planlı oturum yok</Text><Text style={styles.muted}>Yeni oturumlar burada görünecek.</Text></View>}
      </>}
    </ScrollView>
  </ScreenSafeArea>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, content: { padding: spacing.lg, paddingBottom: 42, gap: 12 }, muted: { color: colors.muted, fontSize: 12 },
  intro: { backgroundColor: '#13242D', borderRadius: 12, minHeight: 82, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, overflow: 'hidden' }, introMarker: { width: 3, height: 40, backgroundColor: colors.primary, borderRadius: 3 }, introText: { flex: 1, gap: 4 }, introTitle: { color: colors.surface, fontSize: 17, fontWeight: '900' }, introSub: { color: '#B3C0C5', fontSize: 11 }, introClock: { color: '#F4D068', fontSize: 18, fontWeight: '900', fontVariant: ['tabular-nums'] },
  session: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, overflow: 'hidden' }, sessionHead: { minHeight: 50, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#ECECEC' }, headLeft: { flexDirection: 'row', alignItems: 'center', gap: 7 }, statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#E5AC36' }, liveDot: { backgroundColor: colors.danger }, headStatus: { color: colors.ink, fontSize: 11, fontWeight: '900', letterSpacing: .5 }, headDate: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  lots: { paddingHorizontal: 12 }, lotRow: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 8 }, lotDivider: { borderTopWidth: 1, borderTopColor: '#F0F0F0' }, lotNumber: { width: 20 }, lotNumberText: { color: '#B0914B', fontSize: 11, fontWeight: '900' }, lotMedia: { width: 68, height: 52, backgroundColor: '#F4F6F6', borderRadius: 6, overflow: 'hidden' }, lotImage: { width: '100%', height: '100%' }, lotInfo: { flex: 1, minWidth: 0, gap: 4 }, lotTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' }, lotTime: { color: colors.muted, fontSize: 10 }, lotPrice: { color: colors.brandBlue, fontSize: 11, fontWeight: '900', maxWidth: 90 },
  unrevealed: { minHeight: 122, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 16 }, unrevealedNumbers: { flexDirection: 'row', gap: 4 }, unrevealedNumber: { color: '#B48A38', fontSize: 12, fontWeight: '900', width: 28, height: 36, lineHeight: 36, textAlign: 'center', borderWidth: 1, borderColor: '#EAD9B4', borderRadius: 5, backgroundColor: '#FBF7EC' }, unrevealedTitle: { color: colors.ink, fontWeight: '800', fontSize: 13, marginBottom: 4 },
  sessionFoot: { minHeight: 45, borderTopWidth: 1, borderTopColor: colors.border, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, footText: { color: colors.muted, fontSize: 11 }, footLink: { color: colors.brandBlue, fontSize: 12, fontWeight: '900' },
  section: { color: colors.ink, fontWeight: '900', fontSize: 16, marginTop: 8 }, legacy: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 8, flexDirection: 'row', alignItems: 'center', gap: 10 }, legacyMedia: { width: 76, height: 64, backgroundColor: '#F4F6F6', borderRadius: 5 }, legacyImage: { width: '100%', height: '100%' }, legacyText: { flex: 1, gap: 3 }, legacyTitle: { color: colors.ink, fontWeight: '800', fontSize: 13 }, legacyMeta: { color: colors.muted, fontSize: 11 }, legacyPrice: { color: colors.brandBlue, fontWeight: '900', fontSize: 13 }, arrow: { color: colors.brandBlue, fontSize: 24 },
  empty: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 21, gap: 6 }, emptyTitle: { color: colors.ink, fontWeight: '900', fontSize: 15 },
});
