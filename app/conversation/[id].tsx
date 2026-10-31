import { useAnimationFrameCallback } from '@/hooks/useAnimationFrameCallback';
import { AppModal as Modal } from '@/components/ui/AppModal';
import { useSafeRouter } from '@/lib/navigation';
import { runtimeLocaleTag } from '@/lib/runtimeLocale';

import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { KeyboardAvoidingView, KeyboardToolbar } from 'react-native-keyboard-controller';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, controlSize, radius, spacing } from '@/constants/theme';
import { presetsForAudience } from '@/data/messagePresets';
import { useListingById, useVehicleById } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';
import { ChatMessage, PresetMessage, PresetMessageId } from '@/types/messaging';
import { OfferEvent, VehicleOffer } from '@/types/offer';
import { formatPrice } from '@/data/mock';
import { useAnyListing, useInspectionPermission, useMessagingMutations, useMyInspectionForListing, useOfferMutations, useOffersForListingState, usePendingInspectionRequests, useSharedReport, useThread, useThreadMessages } from '@/hooks/api';
import type { Id } from '@/convex/_generated/dataModel';
import { OFFER_RULES, QUICK_OFFER_RATES, minimumOfferAmount, quickOfferAmount } from '@/shared/offerConfig';
import { errorMessage } from '@/lib/errors';
import { useMinuteNow } from '@/hooks/useClockRefresh';
import { isActionableConversationOffer } from '@/lib/conversationOffer';

function errText(reason: unknown, fallback: string): string {
  return errorMessage(reason, fallback);
}

export default function ConversationScreen() {
  const { id, listingId } = useLocalSearchParams<{ id: string; listingId?: string }>();
  const router = useSafeRouter();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList>(null);
  const positionedThreadId = useRef<string | null>(null);
  const scrollToLatest = useAnimationFrameCallback(() => listRef.current?.scrollToOffset({ offset: 0, animated: true }));
  const now = useMinuteNow();
  const player = usePlayerStore((state) => state.player);
  const thread = useThread(id);
  const messageHistory = useThreadMessages(thread?.id);
  const effectiveListingId = listingId ?? thread?.activeListingGameId ?? messageHistory.items.at(-1)?.listingGameId ?? thread?.messages.at(-1)?.listingGameId;
  const { ensureThread, sendPreset, markRead } = useMessagingMutations();
  const { items: offers, isLoading: offersLoading } = useOffersForListingState(effectiveListingId);
  const { submitOffer, respondToOffer } = useOfferMutations();
  const [error, setError] = useState('');
  const [offerAmount, setOfferAmount] = useState('');
  const [counterAmount, setCounterAmount] = useState('');
  const [ensureTried, setEnsureTried] = useState(false);
  const [presetOpen, setPresetOpen] = useState(false);
  const [offerOpen, setOfferOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const activeListing = useListingById(effectiveListingId);
  const anyListing = useAnyListing(effectiveListingId);
  const listing = activeListing ?? (anyListing as unknown as typeof activeListing);
  const isScrapListing = listing?.category === 'scrap' || listing?.sellerId === 'system-scrap';
  const vehicle = useVehicleById(listing?.vehicleId);
  const audience: 'buyer' | 'seller' | undefined = listing
    ? listing.sellerId === player.id || (listing.sellerType === 'system' && (player.role === 'admin' || player.role === 'owner')) ? 'seller' : 'buyer'
    : effectiveListingId ? undefined : 'buyer';
  const inspectionListingId = audience === 'buyer' && !isScrapListing ? effectiveListingId : undefined;
  const inspectionReport = useMyInspectionForListing(inspectionListingId);
  const sharedInspection = useSharedReport(inspectionListingId);
  const inspectionPermission = useInspectionPermission(
    effectiveListingId,
    audience === 'seller' && thread?.otherId && !thread.otherId.startsWith('system-') ? thread.otherId as Id<'players'> : undefined,
  );
  const pendingInspectionRequests = usePendingInspectionRequests(
    thread?.otherId && !thread.otherId.startsWith('system-') ? thread.otherId as Id<'players'> : undefined,
  );
  const hasInspection = Boolean(effectiveListingId && audience === 'buyer' && (
    Boolean(inspectionReport) || Boolean(sharedInspection?.shared)
  ));
  const presets = useMemo(() => audience && !isScrapListing
    ? presetsForAudience(audience, hasInspection).filter(preset => {
      if (preset.id === 'inspection_allowed' || preset.id === 'inspection_denied') return false;
      return true;
    }) : [], [audience, hasInspection, isScrapListing, inspectionPermission]);
  const presetGroups = useMemo(() => groupPresets(presets), [presets]);
  const threadOffers = offers.filter((offer) =>
    (offer.buyerId === player.id && offer.sellerId === thread?.otherId)
    || (offer.sellerId === player.id && offer.buyerId === thread?.otherId));
  const threadOffer = [...threadOffers].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  const activeThreadOffer = [...threadOffers].filter((offer) => isActionableConversationOffer(offer, now)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  const canSendOffer = Boolean(effectiveListingId && thread && audience === 'buyer' && activeListing?.sellerId && activeListing.kind !== 'emergency' && !isScrapListing && (!threadOffer || ['rejected', 'cancelled', 'expired'].includes(threadOffer.status)));
  const canOpenOffer = Boolean(activeThreadOffer || canSendOffer);
  const visibleMessages = useMemo(() => {
    // Sayfa yüklenirken konuşmanın son mesajları thread özetinde zaten vardır.
    // İki kaynağı ID ile birleştirerek geçiş sırasında geçmişi boş göstermeyelim.
    const byId = new Map<string, ChatMessage>();
    for (const message of thread?.messages ?? []) byId.set(message.id, message as ChatMessage);
    for (const message of messageHistory.items) byId.set(message.id, message);
    return [...byId.values()].filter((message) => (message.presetId as string) !== 'system_reply');
  }, [messageHistory.items, thread?.messages]);
  const timeline = useMemo(() => [
    ...visibleMessages.map((message) => ({ kind: 'message' as const, id: message.id, at: message.sentAt, message })),
    ...threadOffers.flatMap((offer) => offer.events.map((event) => ({
      kind: 'offer' as const, id: `${offer.id}:${event.id}`, at: event.createdAt, offer, event,
    }))),
  ].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)), [visibleMessages, offers, player.id, thread?.otherId]);
  const reversedTimeline = useMemo(() => [...timeline].reverse(), [timeline]);

  useEffect(() => {
    if (!thread?.id || messageHistory.isLoading || positionedThreadId.current === thread.id) return;
    positionedThreadId.current = thread.id;
    requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset: 0, animated: false }));
  }, [thread?.id, messageHistory.isLoading]);

  useEffect(() => {
    // Konuşma yoksa (null = yüklendi ama yok) bir kez oluşturmayı dene.
    if (thread !== null || ensureTried || !id) return;
    setEnsureTried(true);
    ensureThread({ otherPlayerId: id as any, listingGameId: listingId }).catch((reason) => setError(errText(reason, 'Konuşma açılamadı.')));
  }, [thread, ensureTried, ensureThread, id, listingId]);

  useEffect(() => {
    if (thread?.id) markRead({ threadId: thread.id as any });
  }, [markRead, thread?.id]);

  const openOfferPanel = () => {
    setError('');
    if (canSendOffer && listing?.price) {
      setOfferAmount(String(quickOfferAmount(listing.price, 0.95)));
    } else if (activeThreadOffer && audience === 'seller' && activeThreadOffer.status === 'pending') {
      setCounterAmount(String(Math.round(((activeThreadOffer.amount + activeThreadOffer.askingPrice) / 2) / 1000) * 1000));
    }
    setOfferOpen(true);
  };

  const send = async (presetId: PresetMessageId, targetListingId = effectiveListingId) => {
    if (!thread || busy) return;
    setBusy(true);
    setError('');
    try {
      await sendPreset({ threadId: thread.id as any, presetId, listingGameId: targetListingId });
      setPresetOpen(false);
      scrollToLatest();
    } catch (reason) {
      setError(errText(reason, 'Mesaj gönderilemedi.'));
    } finally {
      setBusy(false);
    }
  };

  const sendOffer = async () => {
    if (busy) return;
    const amount = Number(offerAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Geçerli bir teklif tutarı gir.');
      return;
    }
    if (listing && amount < minimumOfferAmount(listing.price)) {
      setError(`En az ${formatPrice(minimumOfferAmount(listing.price))} (%${OFFER_RULES.minimumAskPercent}) teklif verebilirsin.`);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await submitOffer({ listingGameId: effectiveListingId!, amount });
      setOfferOpen(false);
      scrollToLatest();
    } catch (reason) {
      setError(errText(reason, 'Teklif gönderilemedi.'));
    } finally {
      setBusy(false);
    }
  };

  const respond = async (offer: VehicleOffer, action: 'accept' | 'reject' | 'counter' | 'accept_counter') => {
    if (busy) return;
    if (action === 'counter' && !counterAmount.trim()) {
      setError('Karşı teklif göndermek için önce yeni tutarı yazmalısın.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await respondToOffer({ offerId: offer.id as any, action, counterAmount: action === 'counter' ? Number(counterAmount) : undefined });
      if (result?.outcome === 'awaiting_funds') {
        setError('Teklif kabul edildi ancak alıcının bakiyesi yetersiz olduğu için satış gerçekleşmedi. Alıcıya bildirim gönderildi.');
      } else if (result?.outcome === 'expired') {
        setError('Teklifin 24 saatlik süresi doldu.');
      } else {
        setOfferOpen(false);
      }
    } catch (reason) {
      setError(errText(reason, 'Teklif işlemi tamamlanamadı.'));
    } finally {
      setBusy(false);
    }
  };

  if (!thread) {
    return <View style={styles.screen}><MarketHeader title="Güvenli Mesajlaşma" compact onBack={() => router.back()} /><View style={styles.missing}>{error ? <Text style={styles.errorText}>{error}</Text> : <Text style={styles.missingText}>Konuşma hazırlanıyor…</Text>}</View></View>;
  }

  const otherName = thread.otherName;
  const otherPlayerId = thread.otherId && !thread.otherId.startsWith('system-') ? thread.otherId : undefined;
  const subjectTitle = vehicle ? `${vehicle.brand} ${vehicle.model} ${vehicle.trim}` : null;
  const subjectMeta = vehicle?.id;
  const offerButtonLabel = getOfferButtonLabel(activeThreadOffer, audience);

  return <View style={styles.screen}>
    <MarketHeader title={otherName} compact onBack={() => router.back()} profilePlayerId={otherPlayerId} profileLabel={otherName} />
    {subjectTitle ? <Pressable disabled={!effectiveListingId} onPress={() => effectiveListingId && router.push(`/listing/${effectiveListingId}`)} style={styles.vehicleBar}><View style={styles.vehicleIcon}><AppIcon name="car" size={20} color={colors.brandBlue} /></View><View style={styles.subjectCopy}><Text style={styles.vehicleTitle} numberOfLines={1}>{subjectTitle}</Text><Text style={styles.vehicleId}>{subjectMeta}</Text></View><View style={styles.secureBadge}><AppIcon name="lock" size={13} color={colors.success} /><Text style={styles.secureText}>GÜVENLİ</Text></View></Pressable> : null}
    <View style={styles.lockNotice}><AppIcon name="lock" size={13} color={colors.info} /><Text style={styles.lockNoticeText}>{isScrapListing ? 'Hurdalık ilanları sabit fiyatlıdır; mesaj, teklif ve takas kapalıdır.' : 'Yalnızca onaylı hazır cümleler gönderilebilir.'}</Text></View>
    {pendingInspectionRequests?.map(request => <View key={request.listingGameId} style={styles.permissionCard}>
      <Text style={styles.permissionTitle}>Ekspertiz izni istendi</Text>
      <Text style={styles.permissionText}>{request.title} için ekspertiz isteği</Text>
      <View style={styles.permissionActions}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${request.title} ekspertiz isteğini reddet`} disabled={busy} onPress={() => send('inspection_denied', request.listingGameId)} style={[styles.permissionAction, styles.permissionDeny, busy && styles.disabled]}><Text style={styles.permissionDenyText}>Reddet</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`${request.title} ekspertiz isteğini kabul et`} disabled={busy} onPress={() => send('inspection_allowed', request.listingGameId)} style={[styles.permissionAction, styles.permissionAllow, busy && styles.disabled]}><Text style={styles.permissionAllowText}>İzin ver</Text></Pressable>
      </View>
    </View>)}
    {inspectionPermission === 'pending' && audience === 'buyer' ? <View style={styles.lockNotice}><AppIcon name="shield" size={13} color={colors.info} /><Text style={styles.lockNoticeText}>Ekspertiz isteğin için satıcının yanıtı bekleniyor.</Text></View> : null}
    {inspectionPermission === 'approved' && audience === 'buyer' ? <Pressable onPress={() => effectiveListingId && router.push(`/inspection/${effectiveListingId}`)} style={styles.lockNotice}><AppIcon name="verified" size={13} color={colors.success} /><Text style={styles.lockNoticeText}>Satıcı izin verdi. Ekspertiz yaptırmak için dokun.</Text></Pressable> : null}
    <FlatList
      ref={listRef}
      inverted
      style={styles.messages}
      contentContainerStyle={styles.messageContent}
      data={reversedTimeline}
      keyExtractor={(entry) => entry.id}
      initialNumToRender={16}
      maxToRenderPerBatch={12}
      windowSize={9}
      keyboardShouldPersistTaps="handled"
      maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
      renderItem={({ item: entry }) => {
        if (entry.kind === 'offer') return <OfferTimelineCard offer={entry.offer} event={entry.event} mine={entry.event.actorName === (player.gallery?.name ?? player.displayName)} />;
        const message = entry.message;
        const mine = message.senderId === player.id;
        const attachmentContent = message.listingTitle ? <>
          <AppIcon name="car" size={10} color={mine ? colors.surface : colors.brandBlue} />
          <Text style={[styles.attachmentText, mine && styles.attachmentTextMine]} numberOfLines={1}>{message.listingTitle}</Text>
          {message.listingGameId ? <AppIcon name="right" size={11} color={mine ? colors.surface : colors.brandBlue} /> : null}
        </> : null;

        return <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
          <Text style={[styles.sender, mine && styles.mineSender]}>{mine ? 'Sen' : message.senderName}</Text>
          {message.listingTitle ? message.listingGameId ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={`${message.listingTitle} ilanına git`}
              onPress={() => router.push(`/listing/${message.listingGameId}`)}
              style={({ pressed }) => [styles.messageAttachment, mine && styles.messageAttachmentMine, pressed && styles.messageAttachmentPressed]}
            >
              {attachmentContent}
            </Pressable>
          ) : <View style={[styles.messageAttachment, mine && styles.messageAttachmentMine]}>{attachmentContent}</View> : null}
          <Text style={[styles.messageText, mine && styles.mineText]}>{message.text}</Text>
          <Text style={[styles.time, mine && styles.mineTime]}>{formatMessageTime(message.sentAt)}</Text>
        </View>;
      }}
      ListFooterComponent={messageHistory.isLoadingMore ? <View style={styles.olderMessages}><ActivityIndicator color={colors.brandBlue} /></View> : messageHistory.canLoadMore ? <Pressable accessibilityLabel="Daha eski mesajları yükle" onPress={messageHistory.loadMore} style={styles.olderMessages}><Text style={styles.olderMessagesText}>DAHA ESKİ MESAJLARI YÜKLE</Text></Pressable> : null}
      ListEmptyComponent={messageHistory.isLoading ? <View style={styles.emptyMessages}><ActivityIndicator color={colors.brandBlue} /></View> : <View style={styles.emptyMessages}><AppIcon name="message" size={27} color={colors.subtle} /><Text style={styles.emptyTitle}>Henüz mesaj yok</Text><Text style={styles.emptyText}>Hazır Mesaj’a dokunarak konuşmayı başlat.</Text></View>}
    />

    {error && !presetOpen && !offerOpen ? <View style={styles.dockError}><AppIcon name="warning" size={14} color={colors.danger} /><Text style={styles.inlineError}>{error}</Text></View> : null}
    {!isScrapListing ? <View style={[styles.actionDock, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Hazır mesajları aç" onPress={() => { setError(''); setPresetOpen(true); }} style={({ pressed }) => [styles.dockButton, styles.presetButton, pressed && styles.pressed]}><AppIcon name="message" size={20} color={colors.brandBlue} /><Text style={styles.presetButtonText}>Hazır Mesaj</Text></Pressable>
      {canOpenOffer ? <Pressable accessibilityRole="button" accessibilityLabel={offerButtonLabel} onPress={openOfferPanel} style={({ pressed }) => [styles.dockButton, styles.offerDockButton, pressed && styles.pressed]}><AppIcon name="cart" size={20} color={colors.surface} /><View style={styles.offerDockCopy}><Text style={styles.offerDockText} numberOfLines={1}>{offerButtonLabel}</Text>{activeThreadOffer ? <Text style={styles.offerDockMeta}>{formatPrice(activeThreadOffer.counterAmount ?? activeThreadOffer.amount)}</Text> : null}</View></Pressable> : null}
    </View> : null}

    <PresetSheet visible={presetOpen} groups={presetGroups} busy={busy} error={error} inspectionPermission={inspectionPermission} onClose={() => setPresetOpen(false)} onSend={send} onOpenInspection={() => { setPresetOpen(false); if (effectiveListingId) router.push(`/inspection/${effectiveListingId}`); }} />
    <OfferSheet visible={offerOpen} offer={activeThreadOffer} audience={audience} askingPrice={listing?.price} offerAmount={offerAmount} counterAmount={counterAmount} canSendOffer={canSendOffer} canTrade={Boolean(effectiveListingId && audience === 'buyer' && activeListing && activeListing.kind !== 'emergency' && !activeListing.isConsignment && !isScrapListing)} busy={busy} error={error} onAmount={setOfferAmount} onCounterAmount={setCounterAmount} onClose={() => setOfferOpen(false)} onSend={sendOffer} onRespond={(action) => activeThreadOffer && respond(activeThreadOffer, action)} onOpenOffer={() => { setOfferOpen(false); if (effectiveListingId) router.push({ pathname: '/offer/[id]', params: { id: effectiveListingId } } as any); }} onTrade={() => { setOfferOpen(false); if (effectiveListingId) router.push({ pathname: '/trade/[id]', params: { id: effectiveListingId } } as any); }} />
  </View>;
}

const formatMessageTime = (value: string) => new Intl.DateTimeFormat(runtimeLocaleTag(), { hour: '2-digit', minute: '2-digit' }).format(new Date(value));

function getOfferButtonLabel(offer?: VehicleOffer, audience?: 'buyer' | 'seller') {
  if (!offer || ['rejected', 'cancelled', 'expired'].includes(offer.status)) return offer ? 'Yeni Teklif Ver' : 'Teklif Ver';
  if (offer.paymentState === 'awaiting_buyer_funds') return audience === 'buyer' ? 'Bakiyeni Tamamla' : 'Bakiye Bekleniyor';
  if (offer.paymentState === 'buyer_ready') return audience === 'seller' ? 'Satışı Tamamla' : 'Satıcıya Bildirildi';
  if (audience === 'seller' && offer.status === 'pending') return 'Teklife Yanıt Ver';
  if (audience === 'buyer' && offer.status === 'countered') return 'Karşı Teklifi Gör';
  return 'Teklifi Gör';
}

function groupPresets(presets: PresetMessage[]) {
  const labels = ['Genel', 'İlan hakkında', 'Ekspertiz', 'Fiyat ve pazarlık'] as const;
  const groups = new Map<string, PresetMessage[]>(labels.map((label) => [label, []]));
  for (const preset of presets) {
    const label = preset.requiresInspection || preset.id.includes('inspection') || preset.id === 'engine_worse'
      ? 'Ekspertiz'
      : ['last_price', 'negotiable', 'review_offer', 'some_negotiation', 'final_price', 'send_offer', 'discount_after_inspection'].includes(preset.id)
        ? 'Fiyat ve pazarlık'
        : ['still_available', 'available_yes', 'sold'].includes(preset.id)
          ? 'İlan hakkında'
          : 'Genel';
    groups.get(label)?.push(preset);
  }
  return labels.map((title) => ({ title, items: groups.get(title) ?? [] })).filter((group) => group.items.length > 0);
}

function SheetFrame({ visible, title, subtitle, keyboardToolbar = false, expanded = false, onClose, children }: { visible: boolean; title: string; subtitle?: string; keyboardToolbar?: boolean; expanded?: boolean; onClose: () => void; children: React.ReactNode }) {
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
    <KeyboardAvoidingView style={styles.sheetOverlay} behavior="padding" automaticOffset>
      <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={{ flex: 1, justifyContent: 'flex-end' }}><Pressable accessibilityLabel="Paneli kapat" onPress={onClose} style={StyleSheet.absoluteFill} />
      <View style={[styles.sheet, expanded && styles.expandedSheet, { paddingBottom: spacing.lg }]}>
        <View style={styles.sheetHandle} />
        <View style={styles.sheetHeader}>
          <View style={styles.sheetHeading}><Text style={styles.sheetTitle}>{title}</Text>{subtitle ? <Text style={styles.sheetSubtitle}>{subtitle}</Text> : null}</View>
          <Pressable accessibilityRole="button" accessibilityLabel="Kapat" hitSlop={10} onPress={onClose} style={styles.sheetClose}><AppIcon name="close" size={22} color={colors.ink} /></Pressable>
        </View>
        {children}
      </View>
      {keyboardToolbar ? <KeyboardToolbar doneText="Tamam" /> : null}
</SafeAreaView>
    </KeyboardAvoidingView>
  </Modal>;
}

function PresetSheet({ visible, groups, busy, error, inspectionPermission, onClose, onSend, onOpenInspection }: { visible: boolean; groups: { title: string; items: PresetMessage[] }[]; busy: boolean; error: string; inspectionPermission: ReturnType<typeof useInspectionPermission>; onClose: () => void; onSend: (id: PresetMessageId) => void; onOpenInspection: () => void }) {
  return <SheetFrame visible={visible} title="Hazır Mesajlar" subtitle="Göndermek istediğin cümleyi seç" expanded onClose={onClose}>
    <ScrollView style={styles.presetScroll} contentContainerStyle={styles.presetList} showsVerticalScrollIndicator keyboardShouldPersistTaps="handled">
      {groups.map((group) => <View key={group.title} style={styles.presetGroup}>
        <Text style={styles.groupTitle}>{group.title.toLocaleUpperCase(runtimeLocaleTag())}</Text>
        {group.items.map((preset) => {
          const isInspectionRequest = preset.id === 'inspection_request';
          const status = isInspectionRequest ? inspectionPermission : null;
          const statusText = status === 'pending' ? 'İstek gönderildi · Satıcının yanıtı bekleniyor'
            : status === 'approved' ? 'İzin verildi · Ekspertize git'
              : status === 'denied' ? 'Önceki istek reddedildi · Yeniden iste'
                : status === undefined ? 'İstek durumu kontrol ediliyor' : null;
          const unavailable = busy || status === 'pending' || status === undefined;
          return <Pressable key={preset.id} accessibilityRole="button" accessibilityLabel={`Hazır mesaj: ${preset.text}${statusText ? `. ${statusText}` : ''}`} accessibilityState={{ disabled: unavailable }} disabled={unavailable} onPress={() => status === 'approved' ? onOpenInspection() : onSend(preset.id)} style={({ pressed }) => [styles.presetRow, (preset.requiresInspection || isInspectionRequest) && styles.expertPreset, (pressed || busy) && styles.pressed]}><View style={[styles.presetIcon, (preset.requiresInspection || isInspectionRequest) && styles.expertPresetIcon]}><AppIcon name={preset.requiresInspection || isInspectionRequest ? 'verified' : 'message'} size={17} color={preset.requiresInspection || isInspectionRequest ? colors.primaryDark : colors.brandBlue} /></View><View style={styles.presetCopy}><Text style={styles.presetText}>{preset.text}</Text>{statusText ? <Text style={[styles.presetStatus, status === 'approved' && styles.presetStatusApproved]}>{statusText}</Text> : null}</View>{!unavailable ? <AppIcon name="right" size={17} color={colors.subtle} /> : null}</Pressable>;
        })}
      </View>)}
    </ScrollView>
    {error ? <SheetError text={error} /> : null}
  </SheetFrame>;
}

function OfferSheet({ visible, offer, audience, askingPrice, offerAmount, counterAmount, canSendOffer, canTrade, busy, error, onAmount, onCounterAmount, onClose, onSend, onRespond, onOpenOffer, onTrade }: { visible: boolean; offer?: VehicleOffer; audience?: 'buyer' | 'seller'; askingPrice?: number; offerAmount: string; counterAmount: string; canSendOffer: boolean; canTrade: boolean; busy: boolean; error: string; onAmount: (value: string) => void; onCounterAmount: (value: string) => void; onClose: () => void; onSend: () => void; onRespond: (action: 'accept' | 'reject' | 'counter' | 'accept_counter') => void; onOpenOffer: () => void; onTrade: () => void }) {
  const title = offer && !canSendOffer ? getOfferButtonLabel(offer, audience) : offer ? 'Yeni Teklif Ver' : 'Teklif Ver';
  const offerBelowMinimum = offerAmount.length > 0 && Boolean(askingPrice) && Number(offerAmount) < minimumOfferAmount(askingPrice!);
  return <SheetFrame visible={visible} title={title} subtitle={askingPrice ? `İlan fiyatı ${formatPrice(askingPrice)}` : undefined} keyboardToolbar onClose={onClose}>
    <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.offerSheetContent} keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      {offer && !canSendOffer && audience ? <ConversationOfferCard offer={offer} audience={audience} counterAmount={counterAmount} busy={busy} onCounterAmount={onCounterAmount} onRespond={onRespond} /> : null}
      {canSendOffer ? <>
        {askingPrice ? <View style={styles.quickRates}>{QUICK_OFFER_RATES.map((rate) => { const value = quickOfferAmount(askingPrice, rate); const active = Number(offerAmount) === value; return <Pressable key={rate} onPress={() => onAmount(String(value))} style={[styles.rateChip, active && styles.rateChipActive]}><Text style={[styles.rateChipLabel, active && styles.rateChipLabelActive]}>%{Math.round(rate * 100)}</Text><Text style={[styles.rateChipValue, active && styles.rateChipLabelActive]}>{formatPrice(value)}</Text></Pressable>; })}</View> : null}
        <Text style={styles.inputLabel}>TEKLİF TUTARI</Text>
        <TextInput accessibilityLabel="Teklif tutarı" value={offerAmount} onChangeText={(value) => onAmount(value.replace(/[^0-9]/g, ''))} keyboardType="number-pad" returnKeyType="done" onSubmitEditing={onSend} placeholder="0" placeholderTextColor={colors.subtle} style={styles.offerInput} />
        <Text style={styles.amountPreview}>{offerAmount ? formatPrice(Number(offerAmount)) : 'Tutar gir'}</Text>
        {askingPrice ? <Text accessibilityLiveRegion="polite" style={[styles.offerMinimumHint, offerBelowMinimum && styles.offerMinimumWarning]}>{offerBelowMinimum ? `Bu tutar düşük. Minimum ${formatPrice(minimumOfferAmount(askingPrice))} (%${OFFER_RULES.minimumAskPercent}) teklif verebilirsin.` : `En düşük teklif: ${formatPrice(minimumOfferAmount(askingPrice))} (%${OFFER_RULES.minimumAskPercent})`}</Text> : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Teklifi gönder" disabled={busy} onPress={onSend} style={[styles.primarySheetButton, busy && styles.disabled]}><Text style={styles.primarySheetButtonText}>{busy ? 'GÖNDERİLİYOR…' : 'TEKLİFİ GÖNDER'}</Text></Pressable>
      </> : null}
      {offer && !canSendOffer ? <Pressable accessibilityRole="button" accessibilityLabel="Teklif ayrıntılarını aç" onPress={onOpenOffer} style={styles.primarySheetButton}><Text style={styles.primarySheetButtonText}>TEKLİF AYRINTILARINI AÇ</Text></Pressable> : null}
      {canTrade ? <Pressable accessibilityRole="button" accessibilityLabel="Takas öner" disabled={busy} onPress={onTrade} style={styles.tradeButton}><AppIcon name="refresh" size={18} color={colors.brandBlue} /><Text style={styles.tradeButtonText}>Araçla takas öner</Text></Pressable> : null}
      {error ? <SheetError text={error} /> : null}
    </ScrollView>
  </SheetFrame>;
}

function SheetError({ text }: { text: string }) {
  return <View style={styles.sheetError}><AppIcon name="warning" size={15} color={colors.danger} /><Text style={styles.sheetErrorText}>{text}</Text></View>;
}

function OfferTimelineCard({ offer, event, mine }: { offer: VehicleOffer; event: OfferEvent; mine: boolean }) {
  const label = { offer: 'FİYAT TEKLİFİ', counter: 'KARŞI TEKLİF', buyer_counter: 'ALICININ YENİ TEKLİFİ', counter_withdrawn: 'KARŞI TEKLİF GERİ ÇEKİLDİ', accepted: 'TEKLİF KABUL EDİLDİ', rejected: 'TEKLİF REDDEDİLDİ', funds_required: 'BAKİYE BEKLENİYOR', buyer_ready: 'ALICI HAZIR', cancelled: 'TEKLİF GERİ ÇEKİLDİ', expired: 'TEKLİFİN SÜRESİ DOLDU' }[event.type];
  const amount = event.amount ?? (event.type === 'counter' ? offer.counterAmount : event.type === 'offer' ? offer.amount : undefined);
  return <View style={[styles.timelineOffer, mine ? styles.timelineOfferMine : styles.timelineOfferTheirs, event.type === 'accepted' && styles.offerAccepted]}><Text style={styles.offerCardTitle}>{event.actorName} · {label}</Text>{amount ? <Text style={styles.timelineOfferValue}>{formatPrice(amount)}</Text> : null}<Text style={styles.timelineRemaining}>{formatMessageTime(event.createdAt)}</Text></View>;
}

function ConversationOfferCard({ offer, audience, counterAmount, busy, onCounterAmount, onRespond }: { offer: VehicleOffer; audience: 'buyer' | 'seller'; counterAmount: string; busy: boolean; onCounterAmount: (value: string) => void; onRespond: (action: 'accept' | 'reject' | 'counter' | 'accept_counter') => void }) {
  const status = offer.paymentState === 'awaiting_buyer_funds' ? 'BAKİYE BEKLENİYOR' : offer.paymentState === 'buyer_ready' ? 'ALICI HAZIR' : { pending: 'YANIT BEKLİYOR', countered: 'KARŞI TEKLİF', accepted: 'ANLAŞMA SAĞLANDI', rejected: 'REDDEDİLDİ', cancelled: 'GERİ ÇEKİLDİ', expired: 'SÜRESİ DOLDU' }[offer.status];
  return <View style={[styles.offerCard, offer.status === 'accepted' && styles.offerAccepted]}><View style={styles.offerCardTop}><Text style={styles.offerCardTitle}>FİYAT TEKLİFİ</Text><Text style={styles.offerStatus}>{status}</Text></View><Text style={styles.offerValue}>{formatPrice(offer.amount)}</Text>{offer.counterAmount ? <View style={styles.counterResult}><Text style={styles.counterResultLabel}>Satıcının karşı teklifi</Text><Text style={styles.counterResultValue}>{formatPrice(offer.counterAmount)}</Text></View> : null}{offer.paymentState ? <View style={styles.paymentStateNotice}><AppIcon name={offer.paymentState === 'buyer_ready' ? 'verified' : 'warning'} size={15} color={offer.paymentState === 'buyer_ready' ? colors.success : colors.danger} /><Text style={styles.paymentStateText}>{offer.paymentState === 'buyer_ready' ? 'Alıcı bakiyesinin hazır olduğunu bildirdi. İşlemi teklif ayrıntılarından tamamlayabilirsin.' : 'Satış bakiye yetersizliği nedeniyle gerçekleşmedi. Ayrıntılı işlem için teklif ekranını aç.'}</Text></View> : null}{audience === 'seller' && offer.status === 'pending' && !offer.paymentState ? <><Text style={styles.inputLabel}>KARŞI TEKLİFİN</Text><TextInput accessibilityLabel="Sohbet karşı teklif tutarı" value={counterAmount} onChangeText={(value) => onCounterAmount(value.replace(/[^0-9]/g, ''))} keyboardType="number-pad" returnKeyType="done" onSubmitEditing={() => onRespond('counter')} placeholder="Tutar gir" placeholderTextColor={colors.subtle} style={styles.counterInput} /><View style={styles.offerActions}><OfferAction label="Reddet" onPress={() => onRespond('reject')} outline disabled={busy} /><OfferAction label="Karşı Teklif" onPress={() => onRespond('counter')} outline disabled={busy || !counterAmount.trim()} /><OfferAction label="Kabul Et" onPress={() => onRespond('accept')} disabled={busy} /></View></> : null}{audience === 'buyer' && offer.status === 'countered' && !offer.paymentState ? <View style={styles.offerActions}><OfferAction label="Reddet" onPress={() => onRespond('reject')} outline disabled={busy} /><OfferAction label="Kabul Et" onPress={() => onRespond('accept_counter')} disabled={busy} /></View> : null}</View>;
}

function OfferAction({ label, onPress, outline = false, disabled = false }: { label: string; onPress: () => void; outline?: boolean; disabled?: boolean }) { return <Pressable accessibilityLabel={label} disabled={disabled} onPress={onPress} style={[styles.offerAction, outline && styles.offerActionOutline, disabled && styles.disabled]}><Text style={[styles.offerActionText, outline && styles.offerActionTextOutline]}>{label}</Text></Pressable>; }

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  vehicleBar: { minHeight: 62, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  vehicleIcon: { width: 36, height: 36, marginRight: spacing.md, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA', alignItems: 'center', justifyContent: 'center' },
  subjectCopy: { flex: 1, paddingRight: spacing.sm },
  vehicleTitle: { color: colors.text, fontSize: 12, fontWeight: '800' }, vehicleId: { color: colors.muted, fontSize: 9, marginTop: 3 },
  secureBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, marginLeft: 'auto', paddingHorizontal: 6, paddingVertical: 4, borderWidth: 1, borderColor: '#B8DCCC', backgroundColor: colors.successSoft }, secureText: { color: colors.success, fontSize: 6, fontWeight: '700' },
  lockNotice: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: '#D8E4EA', backgroundColor: '#F3F8FA' }, lockNoticeText: { color: colors.info, fontSize: 10, lineHeight: 14, textAlign: 'center' },
  permissionCard: { padding: spacing.md, gap: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: '#FFF9E2' },
  permissionTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  permissionText: { color: colors.text, fontSize: 10, lineHeight: 15 },
  permissionActions: { flexDirection: 'row', gap: spacing.sm },
  permissionAction: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md },
  permissionDeny: { borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.surface },
  permissionAllow: { backgroundColor: colors.brandBlue },
  permissionDenyText: { color: colors.brandBlue, fontSize: 11, fontWeight: '800' },
  permissionAllowText: { color: colors.surface, fontSize: 11, fontWeight: '800' },
  messages: { flex: 1 }, messageContent: { flexGrow: 1, padding: spacing.lg, gap: spacing.sm },
  olderMessages: { minHeight: 42, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm }, olderMessagesText: { color: colors.brandBlue, fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  bubble: { maxWidth: '84%', padding: spacing.md, borderWidth: 1, borderRadius: radius.md }, mine: { alignSelf: 'flex-end', borderColor: colors.brandBlue, backgroundColor: colors.brandBlue }, theirs: { alignSelf: 'flex-start', borderColor: colors.border, backgroundColor: colors.surface },
  sender: { color: colors.brandBlue, fontSize: 9, fontWeight: '800', marginBottom: 4 }, mineSender: { color: '#C9DEE9' }, messageText: { color: colors.text, fontSize: 13, lineHeight: 18 }, mineText: { color: colors.surface }, time: { color: colors.subtle, fontSize: 9, textAlign: 'right', marginTop: 5 }, mineTime: { color: '#C9DEE9' },
  messageAttachment: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 4, marginBottom: 4, borderRadius: 4, backgroundColor: '#F4F8FA' }, messageAttachmentMine: { backgroundColor: 'rgba(255,255,255,0.2)' }, attachmentText: { color: colors.brandBlue, fontSize: 8, fontWeight: '700', flex: 1 }, attachmentTextMine: { color: colors.surface },
  messageAttachmentPressed: { opacity: 0.68 },
  emptyMessages: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxxl }, emptyTitle: { color: colors.ink, fontSize: 15, fontWeight: '800', marginTop: spacing.sm }, emptyText: { color: colors.muted, fontSize: 11, lineHeight: 16, textAlign: 'center', marginTop: 4 },
  actionDock: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
  dockButton: { flex: 1, minHeight: controlSize.button, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.md },
  presetButton: { borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.surface }, presetButtonText: { color: colors.brandBlue, fontSize: 13, fontWeight: '900' },
  offerDockButton: { backgroundColor: colors.brandBlue }, offerDockCopy: { flexShrink: 1 }, offerDockText: { color: colors.surface, fontSize: 12, fontWeight: '900', textAlign: 'center' }, offerDockMeta: { color: '#D7E8F0', fontSize: 9, fontWeight: '700', textAlign: 'center', marginTop: 1 },
  dockError: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderTopWidth: 1, borderTopColor: '#E8BABA', backgroundColor: '#FFF5F5' }, inlineError: { flex: 1, color: colors.danger, fontSize: 10, lineHeight: 14 },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg }, missingText: { color: colors.muted, fontSize: 12 }, errorText: { color: colors.danger, fontSize: 12, textAlign: 'center' },
  sheetOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.48)' }, sheet: { maxHeight: '82%', paddingHorizontal: spacing.lg, paddingTop: spacing.sm, borderTopLeftRadius: 18, borderTopRightRadius: 18, backgroundColor: colors.surface }, expandedSheet: { height: '90%', maxHeight: '90%' }, sheetHandle: { alignSelf: 'center', width: 42, height: 4, marginBottom: spacing.md, borderRadius: radius.pill, backgroundColor: '#C8C8C8' },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingBottom: spacing.lg }, sheetHeading: { flex: 1 }, sheetTitle: { color: colors.ink, fontSize: 21, fontWeight: '900' }, sheetSubtitle: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 3 }, sheetClose: { width: controlSize.touch, height: controlSize.touch, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.background },
  sheetScroll: { flexGrow: 0 }, presetScroll: { flex: 1 }, presetList: { gap: spacing.lg, paddingBottom: spacing.sm }, presetGroup: { gap: spacing.sm }, groupTitle: { color: colors.muted, fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
  presetRow: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: '#FAFAFA' }, expertPreset: { borderColor: '#D4B84F', backgroundColor: '#FFF9E2' }, presetIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.infoSoft }, expertPresetIcon: { backgroundColor: '#FFF1B7' }, presetCopy: { flex: 1 }, presetText: { color: colors.text, fontSize: 13, lineHeight: 18, fontWeight: '700' }, presetStatus: { marginTop: 3, color: colors.muted, fontSize: 10, lineHeight: 14, fontWeight: '700' }, presetStatusApproved: { color: colors.success },
  offerSheetContent: { paddingBottom: spacing.sm }, quickRates: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.lg }, rateChip: { flex: 1, minHeight: 58, alignItems: 'center', justifyContent: 'center', padding: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface }, rateChipActive: { borderColor: colors.brandBlue, backgroundColor: colors.infoSoft }, rateChipLabel: { color: colors.muted, fontSize: 10, fontWeight: '900' }, rateChipValue: { color: colors.ink, fontSize: 10, fontWeight: '800', marginTop: 3 }, rateChipLabelActive: { color: colors.brandBlue },
  inputLabel: { color: colors.muted, fontSize: 10, fontWeight: '900', letterSpacing: 0.7, marginTop: spacing.md }, offerInput: { height: 54, marginTop: spacing.sm, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.brandBlue, borderRadius: radius.md, color: colors.ink, fontSize: 19, fontWeight: '900' }, amountPreview: { minHeight: 18, color: colors.brandBlue, fontSize: 12, fontWeight: '800', marginTop: 5 },
  offerMinimumHint: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: spacing.sm }, offerMinimumWarning: { color: colors.danger, fontWeight: '800' },
  primarySheetButton: { minHeight: 52, alignItems: 'center', justifyContent: 'center', marginTop: spacing.md, borderRadius: radius.md, backgroundColor: colors.brandBlue }, primarySheetButtonText: { color: colors.surface, fontSize: 12, fontWeight: '900' }, tradeButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, marginTop: spacing.sm, borderWidth: 1, borderColor: colors.brandBlue, borderRadius: radius.md }, tradeButtonText: { color: colors.brandBlue, fontSize: 12, fontWeight: '800' },
  sheetError: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, marginTop: spacing.md, borderWidth: 1, borderColor: '#E8BABA', borderRadius: radius.md, backgroundColor: '#FFF5F5' }, sheetErrorText: { flex: 1, color: colors.danger, fontSize: 11, lineHeight: 16 },
  timelineOffer: { maxWidth: '84%', padding: spacing.md, borderWidth: 1, borderLeftWidth: 4, borderColor: '#D9BD45', borderRadius: radius.md, backgroundColor: '#FFF9E2' }, timelineOfferMine: { alignSelf: 'flex-end' }, timelineOfferTheirs: { alignSelf: 'flex-start' }, timelineRemaining: { color: colors.muted, fontSize: 9, textAlign: 'right', marginTop: 5 }, timelineOfferValue: { color: colors.ink, fontSize: 17, fontWeight: '900', marginTop: spacing.sm },
  offerCard: { alignSelf: 'stretch', marginBottom: spacing.sm, padding: spacing.lg, borderWidth: 1, borderTopWidth: 4, borderColor: '#D9BD45', borderRadius: radius.md, backgroundColor: '#FFF9E2' }, offerAccepted: { borderColor: colors.success, backgroundColor: colors.successSoft }, offerCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm }, offerCardTitle: { color: colors.muted, fontSize: 9, fontWeight: '900', letterSpacing: 0.6 }, offerStatus: { color: colors.brandBlue, fontSize: 9, fontWeight: '900' }, offerValue: { color: colors.ink, fontSize: 24, fontWeight: '900', marginTop: spacing.sm }, counterResult: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.md, padding: spacing.md, backgroundColor: colors.surface }, counterResultLabel: { color: colors.muted, fontSize: 10 }, counterResultValue: { color: colors.brandBlue, fontSize: 13, fontWeight: '900' }, counterInput: { height: 50, marginTop: spacing.sm, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, color: colors.ink, fontSize: 15, fontWeight: '900' }, offerActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }, offerAction: { flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5, borderRadius: radius.md, backgroundColor: colors.brandBlue }, offerActionOutline: { borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.surface }, offerActionText: { color: colors.surface, fontSize: 10, fontWeight: '900', textAlign: 'center' }, offerActionTextOutline: { color: colors.brandBlue },
  paymentStateNotice: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginTop: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, paymentStateText: { flex: 1, color: colors.muted, fontSize: 10, lineHeight: 15 },
  pressed: { opacity: 0.7 }, disabled: { opacity: 0.5 },
});
