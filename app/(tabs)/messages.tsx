import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useAllVehicles } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';
import { VehicleOffer } from '@/types/offer';
import { MessageThread } from '@/types/messaging';
import { useClassifiedListings } from '@/hooks/useClassifiedData';
import { useMessagingMutations, useMyOffers, useMyThreads } from '@/hooks/api';

type CenterRow = { kind: 'offer'; item: VehicleOffer } | { kind: 'thread'; item: MessageThread };

export default function MessagesScreen() {
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  const offers = useMyOffers();
  const threads = useMyThreads() as unknown as MessageThread[];
  const { deleteThread } = useMessagingMutations();
  const confirmDelete = (threadId: string, otherName: string) =>
    Alert.alert('Sohbeti sil', `${otherName} ile konuşma listenden kaldırılsın mı? Yeni mesaj gelirse geri döner.`, [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Sil', style: 'destructive', onPress: () => deleteThread({ threadId: threadId as any }).catch(() => {}) },
    ]);
  const vehicles = useAllVehicles();
  const classifiedListings = useClassifiedListings();
  const [section, setSection] = useState<'messages' | 'offers'>('messages');
  const visibleOffers = [...offers].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const visibleThreads = [...threads].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const rows: CenterRow[] = section === 'offers'
    ? visibleOffers.map((item) => ({ kind: 'offer' as const, item }))
    : visibleThreads.map((item) => ({ kind: 'thread' as const, item }));

  return <View style={styles.screen}>
    <MarketHeader title="İşlem Merkezi" compact />
    <View style={styles.segments}><Pressable accessibilityLabel="Mesajlar bölümü" onPress={() => setSection('messages')} style={[styles.segment, section === 'messages' && styles.segmentActive]}><Text style={[styles.segmentText, section === 'messages' && styles.segmentTextActive]}>Mesajlar</Text></Pressable><Pressable accessibilityLabel="Teklifler bölümü" onPress={() => setSection('offers')} style={[styles.segment, section === 'offers' && styles.segmentActive]}><Text style={[styles.segmentText, section === 'offers' && styles.segmentTextActive]}>Teklifler</Text></Pressable></View>
    <View style={styles.notice}><AppIcon name="lock" size={17} color={colors.info} /><Text style={styles.noticeText}>{section === 'messages' ? 'Serbest yazı kapalıdır. Konuşmalarda yalnızca sistemin onayladığı hazır cümleler kullanılır.' : 'Teklifler kayıt altındadır. Kabul edilen fiyat doğrudan güvenli satış işlemini başlatır.'}</Text></View>
    {section === 'offers' && <View style={styles.summary}><View style={styles.summaryItem}><Text style={styles.summaryValue}>{visibleOffers.filter((offer) => ['pending', 'countered'].includes(offer.status)).length}</Text><Text style={styles.summaryLabel}>Aktif teklif</Text></View><View style={styles.summaryItem}><Text style={styles.summaryValue}>{visibleOffers.filter((offer) => offer.status === 'accepted').length}</Text><Text style={styles.summaryLabel}>Anlaşma</Text></View></View>}
    <FlatList<CenterRow>
      data={rows}
      keyExtractor={(row) => `${row.kind}-${row.item.id}`}
      contentContainerStyle={styles.list}
      showsVerticalScrollIndicator={false}
      renderItem={({ item: row }) => {
      if (row.kind === 'offer') {
        const offer = row.item;
        const incoming = offer.sellerId === player.id;
        const vehicle = vehicles.find((item) => item.id === offer.vehicleId);
        const classified = classifiedListings.find((item) => item.id === offer.listingId);
        const subject = vehicle ? `${vehicle.brand} ${vehicle.model} ${vehicle.trim}` : classified?.title ?? 'İlan';
        const displayAmount = offer.counterAmount ?? offer.amount;
        return <Pressable accessibilityLabel={`${incoming ? 'Gelen' : 'Giden'} teklif ${offer.id}`} onPress={() => router.push({ pathname: '/conversation/[id]', params: { id: offer.listingId, buyerId: offer.buyerId } })} style={styles.offer}>
          <View style={styles.avatar}><Text style={styles.avatarText}>{(incoming ? offer.buyerName : offer.sellerName).slice(0, 2).toLocaleUpperCase('tr-TR')}</Text></View>
          <View style={styles.copy}><View style={styles.topRow}><Text style={styles.name}>{incoming ? offer.buyerName : offer.sellerName}</Text><Text style={styles.direction}>{incoming ? 'GELEN' : 'GİDEN'}</Text></View><Text style={styles.vehicle}>{subject}</Text><View style={styles.bottomRow}><Text style={styles.amount}>{formatPrice(displayAmount)}</Text><StatusText status={offer.status} /></View></View>
          {((incoming && offer.status === 'pending') || (!incoming && offer.status === 'countered')) && <View style={styles.unread}><Text style={styles.unreadText}>1</Text></View>}
        </Pressable>;
      }
        const thread = row.item;
        const vehicle = vehicles.find((item) => item.id === thread.vehicleId);
        const subject = thread.listingKind === 'classified' ? thread.listingTitle ?? 'İlan' : vehicle ? `${vehicle.brand} ${vehicle.model} ${vehicle.trim}` : 'Vasıta ilanı';
        const otherName = thread.sellerId === player.id ? thread.buyerName : thread.sellerName;
        const lastMessage = thread.messages[thread.messages.length - 1];
        const unread = thread.unreadCount ?? thread.messages.filter((message) => message.senderId !== player.id && !message.readByIds.includes(player.id)).length;
        return <Pressable accessibilityLabel={`${otherName} ${subject} konuşması`} onPress={() => router.push({ pathname: '/conversation/[id]', params: { id: thread.listingId, buyerId: thread.buyerId } })} onLongPress={() => confirmDelete(thread.id, otherName)} style={styles.offer}>
          <View style={styles.avatar}><Text style={styles.avatarText}>{otherName.slice(0, 2).toLocaleUpperCase('tr-TR')}</Text></View>
          <View style={styles.copy}><View style={styles.topRow}><Text style={styles.name}>{otherName}</Text><Text style={styles.direction}>{formatThreadTime(thread.updatedAt)}</Text></View><Text style={styles.vehicle}>{subject}</Text><Text style={styles.lastMessage} numberOfLines={1}>{lastMessage?.text ?? 'Henüz mesaj yok'}</Text></View>
          {unread > 0 && <View style={styles.unread}><Text style={styles.unreadText}>{unread}</Text></View>}
          <Pressable accessibilityLabel={`${otherName} sohbetini sil`} onPress={() => confirmDelete(thread.id, otherName)} hitSlop={8} style={styles.deleteBtn}><Text style={styles.deleteText}>Sil</Text></Pressable>
        </Pressable>;
      }}
    />
  </View>;
}

const formatThreadTime = (value: string) => new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit' }).format(new Date(value));

function StatusText({ status }: { status: VehicleOffer['status'] }) {
  const meta = { pending: ['Yanıt bekliyor', '#8A6B00'], countered: ['Karşı teklif', colors.brandBlue], accepted: ['Kabul edildi', colors.success], rejected: ['Reddedildi', colors.danger] }[status];
  return <Text style={[styles.status, { color: meta[1] }]}>{meta[0]}</Text>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  segments: { height: 44, flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }, segment: { flex: 1, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' }, segmentActive: { borderBottomColor: colors.brandBlue }, segmentText: { color: colors.muted, fontSize: 10, fontWeight: '600' }, segmentTextActive: { color: colors.brandBlue, fontWeight: '700' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, margin: spacing.lg, marginBottom: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: '#D1E0E9', backgroundColor: '#F3F8FA' }, noticeText: { flex: 1, color: colors.info, fontSize: 9, lineHeight: 14, fontWeight: '600' },
  summary: { flexDirection: 'row', marginHorizontal: spacing.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, summaryValue: { color: colors.ink, fontSize: 15, fontWeight: '700', textAlign: 'center' }, summaryLabel: { color: colors.muted, fontSize: 8, marginTop: 2, textAlign: 'center' },
  summaryItem: { flex: 1, paddingVertical: spacing.sm, borderRightWidth: 1, borderRightColor: colors.border },
  list: { padding: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm },
  offer: { minHeight: 88, flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  avatar: { width: 44, height: 44, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F2F7F9', alignItems: 'center', justifyContent: 'center' }, avatarText: { color: colors.brandBlue, fontSize: 10, fontWeight: '700' },
  copy: { flex: 1, marginLeft: spacing.md }, topRow: { flexDirection: 'row', justifyContent: 'space-between' }, name: { color: colors.text, fontSize: 11, fontWeight: '700' }, direction: { color: colors.muted, fontSize: 7, fontWeight: '700', letterSpacing: 0.5 }, vehicle: { color: colors.info, fontSize: 9, fontWeight: '600', marginTop: 4 }, bottomRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 5 }, amount: { color: colors.ink, fontSize: 10, fontWeight: '700' }, status: { fontSize: 8, fontWeight: '700' },
  lastMessage: { color: colors.muted, fontSize: 9, marginTop: 5 },
  unread: { width: 20, height: 20, marginLeft: spacing.sm, borderRadius: 10, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }, unreadText: { color: colors.ink, fontSize: 8, fontWeight: '800' },
  deleteBtn: { marginLeft: spacing.sm, paddingHorizontal: 8, paddingVertical: 6, borderWidth: 1, borderColor: '#E8BABA', backgroundColor: '#FFF5F5' }, deleteText: { color: colors.danger, fontSize: 8, fontWeight: '900' },
});
