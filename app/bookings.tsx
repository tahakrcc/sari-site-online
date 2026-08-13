import { useRouter } from 'expo-router';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { api } from '@/convex/_generated/api';
import { formatPrice } from '@/data/mock';

const MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const fmt = (ms: number) => { const d = new Date(ms); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
const STATUS: Record<string, [string, string]> = {
  pending: ['BEKLİYOR', '#8A6B00'], confirmed: ['KİRADA', colors.success], rejected: ['REDDEDİLDİ', colors.danger], cancelled: ['İPTAL', colors.muted], completed: ['İADE EDİLDİ', colors.brandBlue],
};

export default function BookingsScreen() {
  const router = useRouter();
  const data = useQuery(api.rentals.mine) ?? { asRenter: [], asOwner: [] };
  const respond = useMutation(api.rentals.respond);
  const repair = useMutation(api.rentals.repairRental);
  const clean = useMutation(api.rentals.cleanRental);
  const [tab, setTab] = useState<'incoming' | 'sent'>('incoming');

  const act = (bookingId: string, action: 'confirm' | 'reject' | 'cancel') =>
    respond({ bookingId: bookingId as any, action }).catch((e) => Alert.alert('İşlem yapılamadı', e instanceof Error ? e.message : 'Hata oluştu.'));
  const doRepair = (id: string) =>
    repair({ bookingId: id as any }).then((r) => Alert.alert('Onarıldı', `Boya/onarım: ${formatPrice(r.paintCost)}. Araç artık boyalı görünür (ekspertizde çıkar).`)).catch((e) => Alert.alert('Yapılamadı', e instanceof Error ? e.message : 'Hata.'));
  const doClean = (id: string) =>
    clean({ bookingId: id as any }).then((r) => Alert.alert('Temizlendi', r.foundValue > 0 ? `Temizlik ${formatPrice(r.cleanFee)} ₺. Unutulmuş eşya bulundu: +${formatPrice(r.foundValue)} ₺!` : `Temizlik ${formatPrice(r.cleanFee)} ₺. Eşya çıkmadı.`)).catch((e) => Alert.alert('Yapılamadı', e instanceof Error ? e.message : 'Hata.'));

  const rows = tab === 'incoming' ? data.asOwner : data.asRenter;

  return (
    <View style={styles.screen}>
      <MarketHeader title="Kiralama Talepleri" compact onBack={() => router.back()} />
      <View style={styles.tabs}>
        <Pressable accessibilityLabel="Gelen talepler" onPress={() => setTab('incoming')} style={[styles.tab, tab === 'incoming' && styles.tabActive]}><Text style={[styles.tabText, tab === 'incoming' && styles.tabTextActive]}>Gelen ({data.asOwner.length})</Text></Pressable>
        <Pressable accessibilityLabel="Gönderdiğim talepler" onPress={() => setTab('sent')} style={[styles.tab, tab === 'sent' && styles.tabActive]}><Text style={[styles.tabText, tab === 'sent' && styles.tabTextActive]}>Gönderdiğim ({data.asRenter.length})</Text></Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {rows.map((b) => {
          const meta = STATUS[b.status] ?? STATUS.pending;
          return (
            <View key={b.id} style={styles.card}>
              <Pressable accessibilityLabel={`${b.title} ilanını aç`} onPress={() => router.push(`/classified/${b.listingId}`)} style={styles.cardTop}>
                <View style={styles.copy}>
                  <Text style={styles.title} numberOfLines={1}>{b.title}</Text>
                  <Text style={styles.dates}>{fmt(b.startDate)} → {fmt(b.endDate)} · {b.days} gün</Text>
                  {b.deposit ? <Text style={styles.deposit}>Depozito {formatPrice(b.deposit)}</Text> : null}
                  {tab === 'incoming' ? <Text style={styles.renter}>{b.renterName}</Text> : null}
                </View>
                <View style={styles.right}><Text style={styles.total}>{formatPrice(b.total)}</Text><Text style={[styles.status, { color: meta[1] }]}>{meta[0]}</Text></View>
              </Pressable>
              {b.status === 'pending' && tab === 'incoming' ? (
                <View style={styles.actions}>
                  <Pressable accessibilityLabel="Talebi reddet" onPress={() => act(b.id, 'reject')} style={[styles.action, styles.reject]}><Text style={styles.rejectText}>Reddet</Text></Pressable>
                  <Pressable accessibilityLabel="Talebi onayla" onPress={() => act(b.id, 'confirm')} style={[styles.action, styles.confirm]}><Text style={styles.confirmText}>Onayla & Tahsil Et</Text></Pressable>
                </View>
              ) : null}
              {b.status === 'pending' && tab === 'sent' ? (
                <View style={styles.actions}><Pressable accessibilityLabel="Talebi iptal et" onPress={() => act(b.id, 'cancel')} style={[styles.action, styles.reject]}><Text style={styles.rejectText}>Talebi İptal Et</Text></Pressable></View>
              ) : null}
              {b.status === 'completed' ? (
                <View style={styles.returnBox}>
                  <Text style={[styles.returnLine, { color: b.damaged ? colors.danger : colors.success }]}>
                    {b.damaged ? `⚠ Hasar: ${b.damagedPart} · depozitodan ${formatPrice(b.depositKept)} kesildi` : '✓ Temiz döndü · depozito iade edildi'}
                  </Text>
                  {b.repaired ? <Text style={styles.returnMuted}>Boyandı/onarıldı — artık boyalı araç.</Text> : null}
                  {b.cleaned ? <Text style={styles.returnMuted}>{b.foundValue > 0 ? `Temizlendi · eşya bulundu +${formatPrice(b.foundValue)}` : 'Temizlendi · eşya çıkmadı'}</Text> : null}
                  {tab === 'incoming' && ((b.damaged && !b.repaired) || !b.cleaned) ? (
                    <View style={styles.returnActions}>
                      {b.damaged && !b.repaired ? <Pressable accessibilityLabel="Boyat veya onar" onPress={() => doRepair(b.id)} style={[styles.rAction, styles.repair]}><Text style={styles.repairText}>Boyat / Onar</Text></Pressable> : null}
                      {!b.cleaned ? <Pressable accessibilityLabel="Aracı temizle" onPress={() => doClean(b.id)} style={[styles.rAction, styles.clean]}><Text style={styles.cleanText}>Temizle</Text></Pressable> : null}
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}
        {rows.length === 0 && <View style={styles.empty}><AppIcon name="bell" size={30} color={colors.subtle} /><Text style={styles.emptyTitle}>{tab === 'incoming' ? 'Gelen talep yok' : 'Gönderdiğin talep yok'}</Text><Text style={styles.emptyText}>Kiralık ilanlarda "Tarih Seç & Kirala" ile talep oluşturulur.</Text></View>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  tabs: { flexDirection: 'row', backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  tab: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: colors.brandBlue },
  tabText: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  tabTextActive: { color: colors.brandBlue, fontWeight: '900' },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxxl },
  card: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  cardTop: { flexDirection: 'row', alignItems: 'center', padding: spacing.md },
  copy: { flex: 1 },
  title: { color: colors.ink, fontSize: 11, fontWeight: '800' },
  dates: { color: colors.muted, fontSize: 9, marginTop: 4 },
  deposit: { color: colors.subtle, fontSize: 8, marginTop: 3 },
  returnBox: { borderTopWidth: 1, borderTopColor: colors.border, padding: spacing.md, gap: 4 },
  returnLine: { fontSize: 9, fontWeight: '800' },
  returnMuted: { color: colors.muted, fontSize: 8 },
  returnActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  rAction: { flex: 1, height: 38, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  repair: { borderColor: colors.brandBlue, backgroundColor: '#EEF5F8' },
  repairText: { color: colors.brandBlue, fontSize: 9, fontWeight: '900' },
  clean: { borderColor: colors.success, backgroundColor: colors.successSoft },
  cleanText: { color: colors.success, fontSize: 9, fontWeight: '900' },
  renter: { color: colors.brandBlue, fontSize: 8, fontWeight: '700', marginTop: 4 },
  right: { alignItems: 'flex-end', marginLeft: spacing.sm },
  total: { color: colors.brandBlue, fontSize: 13, fontWeight: '900' },
  status: { fontSize: 7, fontWeight: '900', marginTop: 4 },
  actions: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.border },
  action: { flex: 1, height: 42, alignItems: 'center', justifyContent: 'center' },
  reject: { borderRightWidth: 1, borderRightColor: colors.border },
  rejectText: { color: colors.danger, fontSize: 9, fontWeight: '800' },
  confirm: { backgroundColor: colors.brandBlue },
  confirmText: { color: colors.surface, fontSize: 9, fontWeight: '900' },
  empty: { alignItems: 'center', padding: spacing.xxxl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  emptyTitle: { color: colors.ink, fontSize: 13, fontWeight: '700', marginTop: spacing.md },
  emptyText: { color: colors.muted, fontSize: 9, lineHeight: 14, textAlign: 'center', marginTop: 4 },
});
