import { AppModal as Modal } from '@/components/ui/AppModal';
import { ModalScrollArea } from '@/components/ui/ModalScrollArea';
import { useSafeRouter } from '@/lib/navigation';
import { runtimeLocaleTag } from '@/lib/runtimeLocale';

import { useLocalSearchParams } from 'expo-router';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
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
import { TradeOffer } from '@/types/trade';
import { MessageThread } from '@/types/messaging';
import { useMessagingMutations, useMyOffersState, useMyThreadsState, useMyTradeOffersState, useSupportThreads, useOfferMutations, useTradeOfferMutations } from '@/hooks/api';
import { GuideTarget } from '@/components/tutorial/GuideTargets';
import { countAwaitingOffers, countAwaitingTrades, countUnreadThreads } from '@/lib/message-center';
import { useMinuteNow } from '@/hooks/useClockRefresh';
import { offerRemainingLabel } from '@/shared/offerConfig';
import { errorMessage } from '@/lib/errors';
import { offerDetailRoute, tradeDetailRoute } from '@/lib/transactionDetail';

type SystemOffer = NonNullable<ReturnType<typeof useQuery<typeof api.systemBuyer.offersForMe>>>[number];
type CenterRow = { kind: 'offer'; item: VehicleOffer } | { kind: 'systemOffer'; item: SystemOffer }
  | { kind: 'trade'; item: TradeOffer } | { kind: 'thread'; item: MessageThread } | { kind: 'support'; item: any };

export default function MessagesScreen() {
  const router = useSafeRouter();
  const player = usePlayerStore((state) => state.player);
  const now = useMinuteNow();
  const offersState = useMyOffersState();
  const systemOffers = useQuery(api.systemBuyer.offersForMe, player?.id ? {} : 'skip');
  const tradesState = useMyTradeOffersState();
  const threadsState = useMyThreadsState();
  const supportThreadsState = useSupportThreads(player?.role !== 'player');

  const offers = offersState.items;
  const trades = tradesState.items;
  const threads = threadsState.items as unknown as MessageThread[];
  const supportThreads = supportThreadsState.items;
  const { deleteThread } = useMessagingMutations();
  const { hideResolvedOffer } = useOfferMutations();
  const { hideResolvedTrade } = useTradeOfferMutations();
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'thread' | 'offer' | 'trade'; id: string; label: string } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const removeTarget = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      if (deleteTarget.kind === 'thread') await deleteThread({ threadId: deleteTarget.id as any });
      else if (deleteTarget.kind === 'offer') await hideResolvedOffer({ offerId: deleteTarget.id as any });
      else await hideResolvedTrade({ tradeOfferId: deleteTarget.id as any });
      setDeleteTarget(null);
    } catch (error) {
      setDeleteError(errorMessage(error, 'İşlem listeden kaldırılamadı. Lütfen tekrar dene.'));
    } finally {
      setDeleteBusy(false);
    }
  };
  const confirmDelete = (kind: 'thread' | 'offer' | 'trade', id: string, label: string) => {
    setDeleteError('');
    setDeleteTarget({ kind, id, label });
  };
  const vehicles = useVehiclesByIdsBatch(offers.map((offer) => offer.vehicleId).filter((id): id is string => Boolean(id)));
  const [section, setSection] = useState<'messages' | 'offers' | 'trades' | 'support'>('messages');
  // Bildirimden ?tab=support ile gelindiğinde doğrudan Destek sekmesini aç.
  const params = useLocalSearchParams<{ tab?: string }>();
  useEffect(() => {
    if (params.tab === 'support' || params.tab === 'offers' || params.tab === 'trades' || params.tab === 'messages') setSection(params.tab);
  }, [params.tab]);
  const visibleOffers = offers;
  const visibleSystemOffers = systemOffers ?? [];
  const activeSystemOffers = visibleSystemOffers.filter(offer => offer.status === 'offered' && (offer.expiresAt ?? 0) > now);
  const visibleTrades = [...trades].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const visibleThreads = [...threads].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const visibleSupport = [...supportThreads].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const unreadMessageCount = countUnreadThreads(threads);
  const awaitingOfferCount = countAwaitingOffers(offers, player.id) + activeSystemOffers.length;
  const awaitingTradeCount = countAwaitingTrades(trades, player.id);
  const unreadSupportCount = supportThreads.filter((thread) => thread.unreadCount > 0).length;

  const rows: CenterRow[] = section === 'offers'
    ? [...activeSystemOffers.map((item) => ({ kind: 'systemOffer' as const, item })),
      ...visibleOffers.map((item) => ({ kind: 'offer' as const, item })),
      ...visibleSystemOffers.filter(item => item.status !== 'offered' || (item.expiresAt ?? 0) <= now)
        .map((item) => ({ kind: 'systemOffer' as const, item }))]
    : section === 'trades'
      ? visibleTrades.map((item) => ({ kind: 'trade' as const, item }))
    : section === 'support'
      ? visibleSupport.map((item) => ({ kind: 'support' as const, item: item as any }))
      : visibleThreads.map((item) => ({ kind: 'thread' as const, item }));

  const sectionLoading = section === 'offers' ? offersState.isLoading || Boolean(player?.id && systemOffers === undefined) : section === 'trades' ? tradesState.isLoading : section === 'support' ? supportThreadsState.isLoading : threadsState.isLoading;
  const sectionLoadingMore = section === 'offers' ? offersState.isLoadingMore : section === 'trades' ? tradesState.isLoadingMore : section === 'messages' ? threadsState.isLoadingMore : supportThreadsState.isLoadingMore;
  const sectionCanLoadMore = section === 'offers' ? offersState.canLoadMore : section === 'trades' ? tradesState.canLoadMore : section === 'messages' ? threadsState.canLoadMore : supportThreadsState.canLoadMore;
  const loadMoreSection = () => {
    if (section === 'offers' && offersState.canLoadMore && !offersState.isLoadingMore) offersState.loadMore();
    if (section === 'trades' && tradesState.canLoadMore && !tradesState.isLoadingMore) tradesState.loadMore();
    if (section === 'messages' && threadsState.canLoadMore && !threadsState.isLoadingMore) threadsState.loadMore();
    if (section === 'support' && supportThreadsState.canLoadMore && !supportThreadsState.isLoadingMore) supportThreadsState.loadMore();
  };

  return <View style={styles.screen}>
    <MarketHeader title="İşlem Merkezi" compact />
    <GuideTarget id="messages.sections" style={styles.segments}>
      <MessageSectionButton label="Mesajlar" count={unreadMessageCount} active={section === 'messages'} onPress={() => setSection('messages')} />
      <MessageSectionButton label="Teklifler" count={awaitingOfferCount} active={section === 'offers'} onPress={() => setSection('offers')} />
      <MessageSectionButton label="Takaslar" count={awaitingTradeCount} active={section === 'trades'} onPress={() => setSection('trades')} />
      <MessageSectionButton label="Destek" count={unreadSupportCount} active={section === 'support'} onPress={() => setSection('support')} />
    </GuideTarget>
    <View style={styles.notice}><AppIcon name="lock" size={17} color={colors.info} /><Text style={styles.noticeText}>{section === 'messages' ? 'Serbest yazı kapalıdır. Konuşmalarda yalnızca sistemin onayladığı hazır cümleler kullanılır.' : section === 'offers' ? 'Oyuncu ve Sistem Alıcısı teklifleri burada görünür. Sistem teklifini açıp kabul, ret veya karşı teklif işlemi yapabilirsin.' : section === 'trades' ? 'Aldığın ve gönderdiğin takaslar birlikte görünür. Karşı teklif, sadece teklif verenin ödeyeceği nakit farkını değiştirir.' : 'Destek sistemi üzerinden serbest metin yazabilirsiniz. Yönetici mesajlarınızı buradan yanıtlar.'}</Text></View>
    {(section === 'offers' || section === 'trades') && <View style={styles.summary}>
      <View style={styles.summaryItem}><Text style={styles.summaryValue}>{section === 'offers' ? `${visibleOffers.filter((offer) => offer.sellerId === player.id).length + visibleSystemOffers.length}${offersState.canLoadMore ? '+' : ''}` : visibleTrades.filter((trade) => trade.recipientId === player.id).length}</Text><Text style={styles.summaryLabel}>Gelen</Text></View>
      <View style={styles.summaryItem}><Text style={styles.summaryValue}>{section === 'offers' ? `${visibleOffers.filter((offer) => offer.buyerId === player.id).length}${offersState.canLoadMore ? '+' : ''}` : visibleTrades.filter((trade) => trade.proposerId === player.id).length}</Text><Text style={styles.summaryLabel}>Gönderdiğim</Text></View>
      <View style={styles.summaryItem}><Text style={styles.summaryValue}>{section === 'offers' ? `${visibleOffers.filter((offer) => ['pending', 'countered'].includes(offer.status)).length + activeSystemOffers.length}${offersState.activeCanLoadMore ? '+' : ''}` : visibleTrades.filter((trade) => ['pending', 'countered'].includes(trade.status)).length}</Text><Text style={styles.summaryLabel}>Aktif</Text></View>
    </View>}
    <FlatList<CenterRow>
      data={rows}
      keyExtractor={(row) => `${row.kind}-${row.item.id}`}
      contentContainerStyle={styles.list}
      showsVerticalScrollIndicator={false}
      onEndReached={loadMoreSection}
      onEndReachedThreshold={0.4}
      ListFooterComponent={sectionLoadingMore ? <View style={styles.historyLoader}><ActivityIndicator color={colors.brandBlue} /></View> : sectionCanLoadMore ? <Pressable accessibilityLabel="Daha eski işlemleri yükle" onPress={loadMoreSection} style={styles.historyMore}><Text style={styles.historyMoreText}>DAHA ESKİLERİ YÜKLE</Text></Pressable> : null}
      ListEmptyComponent={sectionLoading ? <ScreenState kind="loading" compact title="İşlemler yükleniyor" description="Mesaj ve tekliflerin hazırlanıyor." /> : <ScreenState kind="empty" compact icon={section === 'messages' ? 'message' : 'document'} title={section === 'messages' ? 'Henüz mesaj yok' : section === 'offers' ? 'Henüz teklif yok' : section === 'trades' ? 'Henüz takas yok' : 'Destek talebi yok'} description={section === 'messages' ? 'Bir ilan sahibine hazır mesaj gönderdiğinde konuşman burada görünür.' : section === 'offers' ? 'Gönderdiğin ve aldığın teklifler burada görünür.' : section === 'trades' ? 'Gönderdiğin ve aldığın takas teklifleri burada görünür.' : 'Herhangi bir destek talebi bulunmuyor.'} />}
      renderItem={({ item: row }) => {
      if (row.kind === 'systemOffer') {
        const offer = row.item;
        const active = offer.status === 'offered' && (offer.expiresAt ?? 0) > now;
        const status = active ? 'Yanıtını bekliyor' : offer.status === 'bought' ? 'Satıldı'
          : offer.counterPrice !== undefined ? 'Karşı teklif reddedildi'
          : offer.status === 'declined' ? 'Reddedildi' : 'Süresi doldu';
        return <View style={styles.offer}><Pressable accessibilityLabel={`Sistem Alıcısı teklifi ${offer.vehicleTitle}`}
          onPress={() => router.push(`/listing/${offer.listingGameId}`)} style={styles.threadMain}>
          <View style={styles.avatar}><AppIcon name="car" size={23} color={colors.brandBlue} /></View>
          <View style={styles.copy}><View style={styles.topRow}><Text style={styles.name}>Sistem Alıcısı</Text>
            <Text style={styles.direction}>GELEN</Text></View>
            <Text style={styles.vehicle}>{offer.vehicleTitle}</Text>
            <View style={styles.bottomRow}><Text style={styles.amount}>{formatPrice(offer.amount)}{offer.counterPrice !== undefined ? ` → ${formatPrice(offer.counterPrice)}` : ''}</Text>
              <View style={styles.offerState}><Text style={styles.status}>{status}</Text>
                {active ? <Text style={styles.offerRemaining}>{offerRemainingLabel(offer.expiresAt, now)}</Text> : null}
              </View></View>
          </View>{active ? <View style={styles.unread}><Text style={styles.unreadText}>1</Text></View> : null}
        </Pressable></View>;
      }
      if (row.kind === 'trade') {
        const trade = row.item;
        const incoming = trade.recipientId === player.id;
        const cashAmount = trade.counterCashAmount ?? trade.cashAmount;
        const status = { pending: 'Yanıt bekliyor', countered: 'Karşı teklif', accepted: 'Tamamlandı', rejected: 'Reddedildi', cancelled: 'İptal edildi', expired: 'Süresi doldu' }[trade.status];
        const resolved = !['pending', 'countered'].includes(trade.status);
        return <View style={styles.offer}><Pressable accessibilityLabel={`${incoming ? 'Gelen' : 'Giden'} takas teklifi ${trade.id}`} onPress={() => router.push(tradeDetailRoute(trade))} style={styles.threadMain}>
          <View style={styles.avatar}><AppIcon name="refresh" size={23} color={colors.primaryDark} /></View>
          <View style={styles.copy}><View style={styles.topRow}><Text style={styles.name}>{incoming ? trade.proposerName : trade.recipientName}</Text><Text style={styles.direction}>{incoming ? 'GELEN TAKAS' : 'GİDEN TAKAS'}</Text></View><Text style={styles.vehicle}>{trade.offeredVehicleTitle}{trade.offeredVehicleScrapHistory ? ' · Hurdalık geçmişli' : ''}</Text><View style={styles.bottomRow}><Text style={styles.amount}>{cashAmount ? `+ ${formatPrice(cashAmount)}` : 'Nakit farksız'}</Text><Text style={styles.status}>{status}</Text></View></View>
          {((incoming && trade.status === 'pending') || (!incoming && trade.status === 'countered')) ? <View style={styles.unread}><Text style={styles.unreadText}>1</Text></View> : null}
        </Pressable>{resolved ? <Pressable accessibilityLabel="Sonuçlanan takası listeden kaldır" onPress={() => confirmDelete('trade', trade.id, trade.offeredVehicleTitle)} hitSlop={8} style={styles.deleteBtn}><Text style={styles.deleteText}>Sil</Text></Pressable> : null}</View>;
      }
      if (row.kind === 'support') {
        const thread = row.item as any;
        const subject = thread.status === 'closed' ? 'Destek Talebi · KAPATILDI' : 'Destek / Şikayet Talebi';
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
        const resolved = !['pending', 'countered'].includes(offer.status);
        return <View style={styles.offer}><Pressable accessibilityLabel={`${incoming ? 'Gelen' : 'Gönderdiğim'} teklif ${offer.id}`} onPress={() => router.push(offerDetailRoute(offer))} style={styles.threadMain}>
          {offer.otherAvatar ? (
            <PlayerAvatar style={offer.otherAvatar as any} frame={offer.otherFrame as any} size={44} />
          ) : (
            <View style={styles.avatar}><Text style={styles.avatarText}>{(incoming ? offer.buyerName : offer.sellerName).slice(0, 2).toLocaleUpperCase(runtimeLocaleTag())}</Text></View>
          )}
          <View style={styles.copy}>
            <View style={styles.topRow}>
                <View style={styles.nameRow}>
                  <Text style={styles.name} numberOfLines={1}>{incoming ? offer.buyerName : offer.sellerName}</Text>
                  {offer.otherBadge && <BadgeChip badgeId={offer.otherBadge} size={14} />}
                </View>
              <Text style={styles.direction}>{incoming ? 'GELEN' : 'GÖNDERDİĞİM'}</Text>
            </View>
            <Text style={styles.vehicle}>{subject}</Text>
            <View style={styles.bottomRow}>
              <Text style={styles.amount}>{formatPrice(displayAmount)}</Text>
              <View style={styles.offerState}><StatusText offer={offer} /><Text style={styles.offerRemaining}>{offerRemainingLabel(offer.expiresAt, now)}</Text></View>
            </View>
          </View>
          {((incoming && offer.status === 'pending' && (!offer.paymentState || offer.paymentState === 'buyer_ready')) || (!incoming && (offer.status === 'countered' || offer.paymentState === 'awaiting_buyer_funds'))) && <View style={styles.unread}><Text style={styles.unreadText}>1</Text></View>}
        </Pressable>{resolved ? <Pressable accessibilityLabel="Sonuçlanan teklifi listeden kaldır" onPress={() => confirmDelete('offer', offer.id, subject)} hitSlop={8} style={styles.deleteBtn}><Text style={styles.deleteText}>Sil</Text></Pressable> : null}</View>;
      }
        const thread = row.item;
        const lastMessage = thread.messages[thread.messages.length - 1];
        const subject = lastMessage?.listingTitle ?? 'Sohbet';
        const otherName = thread.otherName || 'Kullanıcı';
        const unread = thread.unreadCount ?? thread.messages.filter((message) => message.senderId !== player.id && !message.readByIds.includes(player.id)).length;
        return <View style={styles.offer}>
          <Pressable accessibilityLabel={`${otherName} ${subject} konuşması`} onPress={() => router.push({ pathname: '/conversation/[id]', params: { id: thread.otherId, listingId: thread.activeListingGameId ?? thread.messages.at(-1)?.listingGameId } })} onLongPress={() => confirmDelete('thread', thread.id, otherName)} style={styles.threadMain}>
            {thread.otherAvatar ? (
              <PlayerAvatar style={thread.otherAvatar as any} frame={thread.otherFrame as any} size={44} />
            ) : (
              <View style={styles.avatar}><Text style={styles.avatarText}>{otherName.slice(0, 2).toLocaleUpperCase(runtimeLocaleTag())}</Text></View>
            )}
            <View style={styles.copy}>
              <View style={styles.topRow}>
                <View style={styles.nameRow}>
                  <Text style={styles.name} numberOfLines={1}>{otherName}</Text>
                  {thread.otherBadge && <BadgeChip badgeId={thread.otherBadge} size={14} />}
                </View>
                <Text style={styles.direction}>{formatThreadTime(thread.updatedAt)}</Text>
              </View>
              <Text style={styles.vehicle}>{subject}</Text>
              <Text style={styles.lastMessage} numberOfLines={1}>{lastMessage?.text ?? 'Henüz mesaj yok'}</Text>
            </View>
            {unread > 0 && <View style={styles.unread}><Text style={styles.unreadText}>{unread}</Text></View>}
          </Pressable>
          <Pressable accessibilityLabel={`${otherName} sohbetini sil`} onPress={() => confirmDelete('thread', thread.id, otherName)} hitSlop={8} style={styles.deleteBtn}><Text style={styles.deleteText}>Sil</Text></Pressable>
        </View>;
      }}
    />
    <Modal
      visible={deleteTarget !== null}
      transparent
      animationType="fade"
      onRequestClose={() => !deleteBusy && setDeleteTarget(null)}
    >
      <ModalScrollArea style={styles.deleteOverlay}>
        <View style={styles.deleteDialog}>
          <View style={styles.deleteDialogIcon}>
            <AppIcon name="warning" size={25} color={colors.danger} />
          </View>
          <Text style={styles.deleteDialogEyebrow}>LİSTE İŞLEMİ</Text>
          <Text style={styles.deleteDialogTitle}>{deleteTarget?.kind === 'thread' ? 'Sohbeti' : deleteTarget?.kind === 'offer' ? 'Teklifi' : 'Takası'} listeden kaldır</Text>
          <Text style={styles.deleteDialogMessage}>
            {deleteTarget?.label} {deleteTarget?.kind === 'thread' ? 'ile konuşman mesaj listesinden kaldırılacak. Yeni mesaj gelirse yeniden görünür.' : 'kaydı yalnızca senin İşlem Merkezi listenden kaldırılacak.'}
          </Text>
          <View style={styles.deleteDialogNotice}>
            <AppIcon name="info" size={15} color={colors.brandBlue} />
            <Text style={styles.deleteDialogNoticeText}>{deleteTarget?.kind === 'thread' ? 'Mesaj geçmişi karşı taraftan silinmez.' : 'Karşı tarafın kaydı ve tamamlanan işlem geçmişi korunur.'}</Text>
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
              onPress={() => { void removeTarget(); }}
              style={[styles.deleteDialogConfirm, deleteBusy && styles.deleteDialogDisabled]}
            >
              <Text style={styles.deleteDialogConfirmText}>{deleteBusy ? 'KALDIRILIYOR…' : 'LİSTEDEN KALDIR'}</Text>
            </Pressable>
          </View>
        </View>
      </ModalScrollArea>
    </Modal>
  </View>;
}

function MessageSectionButton({ label, count, active, onPress }: { label: string; count: number; active: boolean; onPress: () => void }) {
  const accessibilityLabel = count > 0 ? `${label} bölümü, ${count} işlem bekliyor` : `${label} bölümü`;
  return <Pressable accessibilityLabel={accessibilityLabel} onPress={onPress} style={[styles.segment, active && styles.segmentActive]}>
    <View style={styles.segmentContent}>
      <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{label}</Text>
      {count > 0 ? <View style={styles.segmentBadge}><Text style={styles.segmentBadgeText}>{count > 99 ? '99+' : count}</Text></View> : null}
    </View>
  </Pressable>;
}

const formatThreadTime = (value: string) => new Intl.DateTimeFormat(runtimeLocaleTag(), { hour: '2-digit', minute: '2-digit' }).format(new Date(value));

function StatusText({ offer }: { offer: VehicleOffer }) {
  const meta: [string, string] = offer.paymentState === 'awaiting_buyer_funds'
    ? ['Bakiye bekleniyor', colors.danger]
    : offer.paymentState === 'buyer_ready'
      ? ['Alıcı hazır', colors.success]
      : ({ pending: ['Yanıt bekliyor', '#8A6B00'], countered: ['Karşı teklif', colors.brandBlue], accepted: ['Kabul edildi', colors.success], rejected: ['Reddedildi', colors.danger], cancelled: ['Geri çekildi', colors.muted], expired: ['Süresi doldu', colors.muted] } satisfies Record<VehicleOffer['status'], [string, string]>)[offer.status];
  return <Text style={[styles.status, { color: meta[1] }]}>{meta[0]}</Text>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  historyLoader: { paddingVertical: spacing.lg, alignItems: 'center' },
  historyMore: { marginVertical: spacing.md, paddingVertical: spacing.md, alignItems: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  historyMoreText: { color: colors.brandBlue, fontSize: 12, fontWeight: '900', letterSpacing: 0.7 },
  segments: { minHeight: 48, flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }, segment: { flex: 1, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' }, segmentActive: { borderBottomColor: colors.brandBlue }, segmentContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 }, segmentText: { color: colors.muted, fontSize: 12, fontWeight: '600' }, segmentTextActive: { color: colors.brandBlue, fontWeight: '700' }, segmentBadge: { minWidth: 20, minHeight: 20, paddingHorizontal: 4, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.danger }, segmentBadgeText: { color: colors.surface, fontSize: 8, fontWeight: '900', fontVariant: ['tabular-nums'] },
  notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, margin: spacing.lg, marginBottom: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: '#D1E0E9', backgroundColor: '#F3F8FA' }, noticeText: { flex: 1, color: colors.info, fontSize: 11, lineHeight: 17, fontWeight: '600' },
  summary: { flexDirection: 'row', marginHorizontal: spacing.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, summaryValue: { color: colors.ink, fontSize: 15, fontWeight: '700', textAlign: 'center' }, summaryLabel: { color: colors.muted, fontSize: 11, marginTop: 2, textAlign: 'center' },
  summaryItem: { flex: 1, paddingVertical: spacing.sm, borderRightWidth: 1, borderRightColor: colors.border },
  list: { padding: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm },
  offer: { minHeight: 88, flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  threadMain: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  avatarWrap: { position: 'relative', width: 44, height: 44 },
  badgeWrap: { position: 'absolute', right: -6, bottom: -4 },
  avatar: { width: 44, height: 44, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F2F7F9', alignItems: 'center', justifyContent: 'center' }, avatarText: { color: colors.brandBlue, fontSize: 12, fontWeight: '700' },
  copy: { flex: 1, minWidth: 0, marginLeft: spacing.md }, topRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }, nameRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 }, name: { flexShrink: 1, color: colors.text, fontSize: 14, fontWeight: '700' }, direction: { flexShrink: 0, color: colors.muted, fontSize: 11, fontWeight: '700', letterSpacing: 0.3 }, vehicle: { color: colors.info, fontSize: 11, fontWeight: '600', marginTop: 4 }, bottomRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm, marginTop: 5 }, amount: { flexShrink: 1, color: colors.ink, fontSize: 12, fontWeight: '700' }, status: { flexShrink: 0, fontSize: 11, fontWeight: '700', textAlign: 'right' }, offerState: { alignItems: 'flex-end' }, offerRemaining: { color: colors.subtle, fontSize: 8, marginTop: 2 },
  lastMessage: { color: colors.muted, fontSize: 11, marginTop: 5 },
  unread: { minWidth: 22, minHeight: 22, marginLeft: spacing.sm, borderRadius: 11, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }, unreadText: { color: colors.ink, fontSize: 8, fontWeight: '800' },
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
