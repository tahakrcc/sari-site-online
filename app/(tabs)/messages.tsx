import { runtimeLocaleTag } from '@/lib/runtimeLocale';

import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { ScreenState } from '@/components/ui/ScreenState';
import { PlayerAvatar } from '@/components/ui/PlayerAvatar';
import { BadgeChip } from '@/components/ui/BadgeChip';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useVehiclesByIdsBatch } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';
import { VehicleOffer } from '@/types/offer';
import { MessageThread } from '@/types/messaging';
import { useMessagingMutations, useMyOffersState, useMyThreadsState, useSupportThreads } from '@/hooks/api';
import { GuideTarget } from '@/components/tutorial/GuideTargets';

type CenterRow = { kind: 'offer'; item: VehicleOffer } | { kind: 'thread'; item: MessageThread } | { kind: 'support'; item: any };

export default function MessagesScreen() {
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  const offersState = useMyOffersState();
  const threadsState = useMyThreadsState();
  const supportThreadsState = useSupportThreads(player?.role !== 'player');

  const offers = offersState.items;
  const threads = threadsState.items as unknown as MessageThread[];
  const supportThreads = supportThreadsState.items;
  const { deleteThread } = useMessagingMutations();
  const [deleteTarget, setDeleteTarget] = useState<{ threadId: string; otherName: string } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const removeThread = async (threadId: string) => {
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await deleteThread({ threadId: threadId as any });
      setDeleteTarget(null);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Sohbet silinemedi.');
    } finally {
      setDeleteBusy(false);
    }
  };
  const confirmDelete = (threadId: string, otherName: string) => {
    setDeleteError('');
    setDeleteTarget({ threadId, otherName });
  };
  const vehicles = useVehiclesByIdsBatch(offers.map((offer) => offer.vehicleId).filter((id): id is string => Boolean(id)));
  const [section, setSection] = useState<'messages' | 'offers' | 'support'>('messages');
  const visibleOffers = [...offers].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const visibleThreads = [...threads].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const visibleSupport = [...supportThreads].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const rows: CenterRow[] = section === 'offers'
    ? visibleOffers.map((item) => ({ kind: 'offer' as const, item }))
    : section === 'support'
      ? visibleSupport.map((item) => ({ kind: 'support' as const, item: item as any }))
      : visibleThreads.map((item) => ({ kind: 'thread' as const, item }));

  const sectionLoading = section === 'offers' ? offersState.isLoading : section === 'support' ? supportThreadsState.isLoading : threadsState.isLoading;

  return <View style={styles.screen}>
    <MarketHeader title="İşlem Merkezi" compact />
    <GuideTarget id="messages.sections" style={styles.segments}>
      <Pressable accessibilityLabel="Mesajlar bölümü" onPress={() => setSection('messages')} style={[styles.segment, section === 'messages' && styles.segmentActive]}><Text style={[styles.segmentText, section === 'messages' && styles.segmentTextActive]}>Mesajlar</Text></Pressable>
      <Pressable accessibilityLabel="Teklifler bölümü" onPress={() => setSection('offers')} style={[styles.segment, section === 'offers' && styles.segmentActive]}><Text style={[styles.segmentText, section === 'offers' && styles.segmentTextActive]}>Teklifler</Text></Pressable>
      <Pressable accessibilityLabel="Destek bölümü" onPress={() => setSection('support')} style={[styles.segment, section === 'support' && styles.segmentActive]}><Text style={[styles.segmentText, section === 'support' && styles.segmentTextActive]}>Destek</Text></Pressable>
    </GuideTarget>
    <View style={styles.notice}><AppIcon name="lock" size={17} color={colors.info} /><Text style={styles.noticeText}>{section === 'messages' ? 'Serbest yazı kapalıdır. Konuşmalarda yalnızca sistemin onayladığı hazır cümleler kullanılır.' : section === 'offers' ? 'Teklifler kayıt altındadır. Kabul edilen fiyat doğrudan güvenli satış işlemini başlatır.' : 'Destek sistemi üzerinden serbest metin yazabilirsiniz. Yönetici mesajlarınızı buradan yanıtlar.'}</Text></View>
    {section === 'offers' && <View style={styles.summary}><View style={styles.summaryItem}><Text style={styles.summaryValue}>{visibleOffers.filter((offer) => ['pending', 'countered'].includes(offer.status)).length}</Text><Text style={styles.summaryLabel}>Aktif teklif</Text></View><View style={styles.summaryItem}><Text style={styles.summaryValue}>{visibleOffers.filter((offer) => offer.status === 'accepted').length}</Text><Text style={styles.summaryLabel}>Anlaşma</Text></View></View>}
    <FlatList<CenterRow>
      data={rows}
      keyExtractor={(row) => `${row.kind}-${row.item.id}`}
      contentContainerStyle={styles.list}
      showsVerticalScrollIndicator={false}
      ListEmptyComponent={sectionLoading ? <ScreenState kind="loading" compact title="İşlemler yükleniyor" description="Mesaj ve tekliflerin hazırlanıyor." /> : <ScreenState kind="empty" compact icon={section === 'messages' ? 'message' : 'document'} title={section === 'messages' ? 'Henüz mesaj yok' : section === 'offers' ? 'Henüz teklif yok' : 'Destek talebi yok'} description={section === 'messages' ? 'Bir ilan sahibine hazır mesaj gönderdiğinde konuşman burada görünür.' : section === 'offers' ? 'Gönderdiğin ve aldığın teklifler burada görünür.' : 'Herhangi bir destek talebi bulunmuyor.'} />}
      renderItem={({ item: row }) => {
      if (row.kind === 'support') {
        const thread = row.item as any;
        const subject = 'Destek / Şikayet Talebi';
        const otherName = player.role !== 'player' ? thread.playerName : 'Yönetici';
        const lastMessage = thread.lastMessage;
        const unread = thread.unreadCount;
        return <View style={styles.offer}>
          <Pressable accessibilityLabel={`${otherName} ${subject} konuşması`} onPress={() => router.push(`/support/${thread.id}`)} style={styles.threadMain}>
            <View style={styles.avatar}><AppIcon name="shield" size={24} color={colors.brandBlue} /></View>
            <View style={styles.copy}><View style={styles.topRow}><Text style={styles.name}>{otherName}</Text><Text style={styles.direction}>{formatThreadTime(thread.updatedAt)}</Text></View><Text style={styles.vehicle}>{subject}</Text><Text style={styles.lastMessage} numberOfLines={1}>{lastMessage?.text ?? 'Henüz mesaj yok'}</Text></View>
            {unread > 0 && <View style={styles.unread}><Text style={styles.unreadText}>{unread}</Text></View>}
          </Pressable>
        </View>;
      }
      if (row.kind === 'offer') {
        const offer = row.item;
        const incoming = offer.sellerId === player.id;
        const vehicle = vehicles.find((item) => item.id === offer.vehicleId);
        const subject = vehicle ? `${vehicle.brand} ${vehicle.model} ${vehicle.trim}` : 'Vasıta ilanı';
        const displayAmount = offer.counterAmount ?? offer.amount;
        return <Pressable accessibilityLabel={`${incoming ? 'Gelen' : 'Giden'} teklif ${offer.id}`} onPress={() => router.push({ pathname: '/conversation/[id]', params: { id: incoming ? offer.buyerId : offer.sellerId, listingId: offer.listingId } })} style={styles.offer}>
          {offer.otherAvatar ? (
            <PlayerAvatar style={offer.otherAvatar as any} frame={offer.otherFrame as any} size={44} />
          ) : (
            <View style={styles.avatar}><Text style={styles.avatarText}>{(incoming ? offer.buyerName : offer.sellerName).slice(0, 2).toLocaleUpperCase(runtimeLocaleTag())}</Text></View>
          )}
          <View style={styles.copy}>
            <View style={styles.topRow}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={styles.name}>{incoming ? offer.buyerName : offer.sellerName}</Text>
                  {offer.otherBadge && <BadgeChip badgeId={offer.otherBadge} size={14} />}
                </View>
              <Text style={styles.direction}>{incoming ? 'GELEN' : 'GİDEN'}</Text>
            </View>
            <Text style={styles.vehicle}>{subject}</Text>
            <View style={styles.bottomRow}>
              <Text style={styles.amount}>{formatPrice(displayAmount)}</Text>
              <StatusText status={offer.status} />
            </View>
          </View>
          {((incoming && offer.status === 'pending') || (!incoming && offer.status === 'countered')) && <View style={styles.unread}><Text style={styles.unreadText}>1</Text></View>}
        </Pressable>;
      }
        const thread = row.item;
        const lastMessage = thread.messages[thread.messages.length - 1];
        const subject = lastMessage?.listingTitle ?? 'Sohbet';
        const otherName = thread.otherName || 'Kullanıcı';
        const unread = thread.unreadCount ?? thread.messages.filter((message) => message.senderId !== player.id && !message.readByIds.includes(player.id)).length;
        return <View style={styles.offer}>
          <Pressable accessibilityLabel={`${otherName} ${subject} konuşması`} onPress={() => router.push({ pathname: '/conversation/[id]', params: { id: thread.otherId } })} onLongPress={() => confirmDelete(thread.id, otherName)} style={styles.threadMain}>
            {thread.otherAvatar ? (
              <PlayerAvatar style={thread.otherAvatar as any} frame={thread.otherFrame as any} size={44} />
            ) : (
              <View style={styles.avatar}><Text style={styles.avatarText}>{otherName.slice(0, 2).toLocaleUpperCase(runtimeLocaleTag())}</Text></View>
            )}
            <View style={styles.copy}>
              <View style={styles.topRow}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={styles.name}>{otherName}</Text>
                  {thread.otherBadge && <BadgeChip badgeId={thread.otherBadge} size={14} />}
                </View>
                <Text style={styles.direction}>{formatThreadTime(thread.updatedAt)}</Text>
              </View>
              <Text style={styles.vehicle}>{subject}</Text>
              <Text style={styles.lastMessage} numberOfLines={1}>{lastMessage?.text ?? 'Henüz mesaj yok'}</Text>
            </View>
            {unread > 0 && <View style={styles.unread}><Text style={styles.unreadText}>{unread}</Text></View>}
          </Pressable>
          <Pressable accessibilityLabel={`${otherName} sohbetini sil`} onPress={() => confirmDelete(thread.id, otherName)} hitSlop={8} style={styles.deleteBtn}><Text style={styles.deleteText}>Sil</Text></Pressable>
        </View>;
      }}
    />
    <Modal
      visible={deleteTarget !== null}
      transparent
      animationType="fade"
      onRequestClose={() => !deleteBusy && setDeleteTarget(null)}
    >
      <View style={styles.deleteOverlay}>
        <View style={styles.deleteDialog}>
          <View style={styles.deleteDialogIcon}>
            <AppIcon name="warning" size={25} color={colors.danger} />
          </View>
          <Text style={styles.deleteDialogEyebrow}>SOHBET İŞLEMİ</Text>
          <Text style={styles.deleteDialogTitle}>Sohbeti listeden kaldır</Text>
          <Text style={styles.deleteDialogMessage}>
            {deleteTarget?.otherName} ile konuşman mesaj listesinden kaldırılacak. Bu kişi yeni mesaj gönderirse sohbet yeniden görünür.
          </Text>
          <View style={styles.deleteDialogNotice}>
            <AppIcon name="info" size={15} color={colors.brandBlue} />
            <Text style={styles.deleteDialogNoticeText}>Mesaj geçmişi karşı taraftan silinmez.</Text>
          </View>
          {deleteError ? <Text style={styles.deleteDialogError}>{deleteError}</Text> : null}
          <View style={styles.deleteDialogActions}>
            <Pressable
              accessibilityLabel="Sohbeti silmekten vazgeç"
              disabled={deleteBusy}
              onPress={() => setDeleteTarget(null)}
              style={styles.deleteDialogCancel}
            >
              <Text style={styles.deleteDialogCancelText}>VAZGEÇ</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="Sohbeti listeden kaldırmayı onayla"
              disabled={deleteBusy}
              onPress={() => deleteTarget && void removeThread(deleteTarget.threadId)}
              style={[styles.deleteDialogConfirm, deleteBusy && styles.deleteDialogDisabled]}
            >
              <Text style={styles.deleteDialogConfirmText}>{deleteBusy ? 'KALDIRILIYOR…' : 'LİSTEDEN KALDIR'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  </View>;
}

const formatThreadTime = (value: string) => new Intl.DateTimeFormat(runtimeLocaleTag(), { hour: '2-digit', minute: '2-digit' }).format(new Date(value));

function StatusText({ status }: { status: VehicleOffer['status'] }) {
  const meta = { pending: ['Yanıt bekliyor', '#8A6B00'], countered: ['Karşı teklif', colors.brandBlue], accepted: ['Kabul edildi', colors.success], rejected: ['Reddedildi', colors.danger] }[status];
  return <Text style={[styles.status, { color: meta[1] }]}>{meta[0]}</Text>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  segments: { height: 44, flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }, segment: { flex: 1, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' }, segmentActive: { borderBottomColor: colors.brandBlue }, segmentText: { color: colors.muted, fontSize: 12, fontWeight: '600' }, segmentTextActive: { color: colors.brandBlue, fontWeight: '700' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, margin: spacing.lg, marginBottom: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: '#D1E0E9', backgroundColor: '#F3F8FA' }, noticeText: { flex: 1, color: colors.info, fontSize: 11, lineHeight: 17, fontWeight: '600' },
  summary: { flexDirection: 'row', marginHorizontal: spacing.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, summaryValue: { color: colors.ink, fontSize: 15, fontWeight: '700', textAlign: 'center' }, summaryLabel: { color: colors.muted, fontSize: 11, marginTop: 2, textAlign: 'center' },
  summaryItem: { flex: 1, paddingVertical: spacing.sm, borderRightWidth: 1, borderRightColor: colors.border },
  list: { padding: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm },
  offer: { minHeight: 88, flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  threadMain: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  avatarWrap: { position: 'relative', width: 44, height: 44 },
  badgeWrap: { position: 'absolute', right: -6, bottom: -4 },
  avatar: { width: 44, height: 44, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F2F7F9', alignItems: 'center', justifyContent: 'center' }, avatarText: { color: colors.brandBlue, fontSize: 12, fontWeight: '700' },
  copy: { flex: 1, marginLeft: spacing.md }, topRow: { flexDirection: 'row', justifyContent: 'space-between' }, name: { color: colors.text, fontSize: 14, fontWeight: '700' }, direction: { color: colors.muted, fontSize: 11, fontWeight: '700', letterSpacing: 0.3 }, vehicle: { color: colors.info, fontSize: 11, fontWeight: '600', marginTop: 4 }, bottomRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 5 }, amount: { color: colors.ink, fontSize: 12, fontWeight: '700' }, status: { fontSize: 11, fontWeight: '700' },
  lastMessage: { color: colors.muted, fontSize: 11, marginTop: 5 },
  unread: { width: 20, height: 20, marginLeft: spacing.sm, borderRadius: 10, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }, unreadText: { color: colors.ink, fontSize: 8, fontWeight: '800' },
  deleteBtn: { minWidth: 44, minHeight: 44, marginLeft: spacing.sm, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E8BABA', backgroundColor: '#FFF5F5' }, deleteText: { color: colors.danger, fontSize: 11, fontWeight: '900' },
  deleteOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, backgroundColor: 'rgba(0,0,0,0.68)' },
  deleteDialog: { width: '100%', maxWidth: 420, padding: spacing.xl, borderTopWidth: 4, borderTopColor: colors.primary, backgroundColor: colors.surface },
  deleteDialogIcon: { width: 50, height: 50, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E8BABA', backgroundColor: '#FFF5F5' },
  deleteDialogEyebrow: { color: colors.danger, fontSize: 8, fontWeight: '900', letterSpacing: 0.8, marginTop: spacing.lg },
  deleteDialogTitle: { color: colors.ink, fontSize: 19, fontWeight: '900', marginTop: 4 },
  deleteDialogMessage: { color: colors.muted, fontSize: 11, lineHeight: 17, marginTop: spacing.sm },
  deleteDialogNotice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.lg, padding: spacing.md, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' },
  deleteDialogNoticeText: { flex: 1, color: colors.info, fontSize: 9, lineHeight: 14, fontWeight: '600' },
  deleteDialogError: { color: colors.danger, fontSize: 9, lineHeight: 14, marginTop: spacing.sm },
  deleteDialogActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  deleteDialogCancel: { flex: 1, height: 46, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  deleteDialogCancelText: { color: colors.ink, fontSize: 10, fontWeight: '900' },
  deleteDialogConfirm: { flex: 1.6, height: 46, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.danger },
  deleteDialogConfirmText: { color: colors.surface, fontSize: 9, fontWeight: '900' },
  deleteDialogDisabled: { opacity: 0.5 },
});
