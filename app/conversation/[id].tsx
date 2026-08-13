import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { presetsForAudience } from '@/data/messagePresets';
import { useListingById, useVehicleById } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';
import { PresetMessageId } from '@/types/messaging';
import { VehicleOffer } from '@/types/offer';
import { formatPrice } from '@/data/mock';
import { classifiedSections } from '@/data/classifieds';
import { useClassifiedListing } from '@/hooks/useClassifiedData';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';

export default function ConversationScreen() {
  const { id, buyerId } = useLocalSearchParams<{ id: string; buyerId?: string }>();
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  const thread = useQuery(api.messaging.getThread, id ? { listingGameId: id, buyerId } : 'skip');
  const ensureThread = useMutation(api.messaging.ensureThread);
  const sendPreset = useMutation(api.messaging.sendPreset);
  const markRead = useMutation(api.messaging.markRead);
  const rawOffers = useQuery(api.offers.forListing, id ? { listingGameId: id } : 'skip') ?? [];
  const submitOffer = useMutation(api.offers.submit);
  const respondToOffer = useMutation(api.offers.respond);
  const [error, setError] = useState('');
  const [offerAmount, setOfferAmount] = useState('');
  const [counterAmount, setCounterAmount] = useState('');
  const [ensureTried, setEnsureTried] = useState(false);
  const vehicle = useVehicleById(thread?.vehicleId);
  const listing = useListingById(id);
  const classifiedListing = useClassifiedListing(id);
  const audience = thread?.sellerId === player.id ? 'seller' : 'buyer';
  const hasInspection = false; // ekspertiz sonraki aşamada sunucuya taşınacak
  const presets = useMemo(() => presetsForAudience(audience, hasInspection).filter((preset) => thread?.listingKind !== 'classified' || !['inspection_request', 'inspection_allowed'].includes(preset.id)), [audience, hasInspection, thread?.listingKind]);
  const offers = rawOffers.map((offer) => ({ ...offer, listingId: offer.listingGameId, vehicleId: offer.vehicleGameId, createdAt: new Date(offer.createdAt).toISOString(), updatedAt: new Date(offer.updatedAt).toISOString(), events: offer.events.map((event) => ({ ...event, createdAt: new Date(event.createdAt).toISOString() })) })) as unknown as VehicleOffer[];
  const threadOffer = offers.filter((offer) => offer.buyerId === thread?.buyerId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  const canSendOffer = thread?.listingKind === 'vehicle' && audience === 'buyer' && thread.sellerId !== 'system-market' && (!threadOffer || threadOffer.status === 'rejected');
  const visibleMessages = thread?.messages.filter((message) => message.presetId !== 'system_reply') ?? [];

  useEffect(() => {
    // Konuşma yoksa (null = yüklendi ama yok) bir kez oluşturmayı dene.
    if (thread !== null || ensureTried || !id) return;
    setEnsureTried(true);
    ensureThread({ listingGameId: id }).catch((reason) => setError(reason instanceof Error ? reason.message : 'Konuşma açılamadı.'));
  }, [thread, ensureTried, ensureThread, id]);

  useEffect(() => {
    if (thread?.id) markRead({ threadId: thread.id as any });
  }, [markRead, thread?.id]);

  useEffect(() => {
    const askingPrice = listing?.price ?? classifiedListing?.price;
    if (!offerAmount && askingPrice) setOfferAmount(String(Math.round((askingPrice * 0.94) / 1000) * 1000));
  }, [classifiedListing?.price, listing?.price, offerAmount]);

  const send = (presetId: PresetMessageId) => {
    if (!thread) return;
    setError('');
    sendPreset({ threadId: thread.id as any, presetId }).catch((reason) => setError(reason instanceof Error ? reason.message : 'Mesaj gönderilemedi.'));
  };

  const sendOffer = async () => {
    setError('');
    try { await submitOffer({ listingGameId: id, amount: Number(offerAmount) }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Teklif gönderilemedi.'); }
  };

  const respond = async (offer: VehicleOffer, action: 'accept' | 'reject' | 'counter' | 'accept_counter') => {
    setError('');
    const suggested = Math.round(((offer.amount + offer.askingPrice) / 2) / 1000) * 1000;
    try { await respondToOffer({ offerId: offer.id as any, action, counterAmount: action === 'counter' ? Number(counterAmount || suggested) : undefined }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Teklif işlemi tamamlanamadı.'); }
  };

  if (!thread || (thread.listingKind !== 'classified' && !vehicle)) {
    return <View style={styles.screen}><MarketHeader title="Güvenli Mesajlaşma" compact onBack={() => router.back()} /><View style={styles.missing}>{error ? <Text style={styles.errorText}>{error}</Text> : <Text style={styles.missingText}>Konuşma hazırlanıyor…</Text>}</View></View>;
  }

  const otherName = audience === 'seller' ? thread.buyerName : thread.sellerName;
  const subjectTitle = thread.listingKind === 'classified' ? thread.listingTitle ?? classifiedListing?.title ?? 'İlan' : `${vehicle!.brand} ${vehicle!.model} ${vehicle!.trim}`;
  const subjectMeta = thread.listingKind === 'classified' && classifiedListing ? `${classifiedSections[classifiedListing.section].shortLabel} · ${classifiedListing.location}` : vehicle!.id;

  return <View style={styles.screen}>
    <MarketHeader title={otherName} compact onBack={() => router.back()} />
    <View style={styles.vehicleBar}><View style={styles.vehicleIcon}><AppIcon name={thread.listingKind === 'classified' ? 'document' : 'car'} size={20} color={colors.brandBlue} /></View><View style={styles.subjectCopy}><Text style={styles.vehicleTitle} numberOfLines={1}>{subjectTitle}</Text><Text style={styles.vehicleId}>{subjectMeta}</Text></View><View style={styles.secureBadge}><AppIcon name="lock" size={13} color={colors.success} /><Text style={styles.secureText}>GÜVENLİ</Text></View></View>
    <View style={styles.lockNotice}><Text style={styles.lockNoticeText}>Serbest mesaj kapalıdır. Yalnızca aşağıdaki onaylı hazır cümleler gönderilebilir.</Text></View>
    <ScrollView style={styles.messages} contentContainerStyle={styles.messageContent}>
      {visibleMessages.map((message) => { const mine = message.senderId === player.id; return <View key={message.id} style={[styles.bubble, mine ? styles.mine : styles.theirs]}><Text style={[styles.sender, mine && styles.mineSender]}>{mine ? 'Sen' : message.senderName}</Text><Text style={[styles.messageText, mine && styles.mineText]}>{message.text}</Text><Text style={[styles.time, mine && styles.mineTime]}>{formatMessageTime(message.sentAt)}</Text></View>; })}
      {threadOffer ? <ConversationOfferCard offer={threadOffer} audience={audience} counterAmount={counterAmount} onCounterAmount={setCounterAmount} onRespond={(action) => respond(threadOffer, action)} /> : null}
      {visibleMessages.length === 0 && <View style={styles.emptyMessages}><AppIcon name="document" size={24} color={colors.subtle} /><Text style={styles.emptyTitle}>Henüz mesaj yok</Text><Text style={styles.emptyText}>Aşağıdaki hazır cümlelerden birini seçerek konuşmayı başlat.</Text></View>}
    </ScrollView>
    <View style={styles.composer}>
      <View style={styles.composerTitle}><Text style={styles.composerLabel}>HAZIR MESAJLAR</Text><Text style={styles.roleLabel}>{audience === 'seller' ? 'SATICI' : 'ALICI'}</Text></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.presets}>
        {presets.map((preset) => <Pressable key={preset.id} accessibilityLabel={`Hazır mesaj: ${preset.text}`} onPress={() => send(preset.id)} style={[styles.preset, preset.requiresInspection && styles.expertPreset]}><Text style={styles.presetText}>{preset.text}</Text>{preset.requiresInspection && <Text style={styles.expertLabel}>EKSPERTİZ</Text>}</Pressable>)}
      </ScrollView>
      {canSendOffer ? <View style={styles.offerComposer}><TextInput accessibilityLabel="Sohbet teklif tutarı" value={offerAmount} onChangeText={(value) => setOfferAmount(value.replace(/[^0-9]/g, ''))} keyboardType="number-pad" style={styles.offerInput} /><Pressable accessibilityLabel="Sohbetten teklif gönder" onPress={sendOffer} style={styles.offerSend}><Text style={styles.offerSendText}>{threadOffer?.status === 'rejected' ? 'YENİ TEKLİF GÖNDER' : 'TEKLİF GÖNDER'}</Text></Pressable></View> : null}
      {error ? <Text style={styles.inlineError}>{error}</Text> : null}
    </View>
  </View>;
}

const formatMessageTime = (value: string) => new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit' }).format(new Date(value));

function ConversationOfferCard({ offer, audience, counterAmount, onCounterAmount, onRespond }: { offer: VehicleOffer; audience: 'buyer' | 'seller'; counterAmount: string; onCounterAmount: (value: string) => void; onRespond: (action: 'accept' | 'reject' | 'counter' | 'accept_counter') => void }) {
  const suggested = Math.round(((offer.amount + offer.askingPrice) / 2) / 1000) * 1000;
  const status = { pending: 'YANIT BEKLİYOR', countered: 'KARŞI TEKLİF', accepted: 'ANLAŞMA SAĞLANDI', rejected: 'REDDEDİLDİ' }[offer.status];
  return <View style={[styles.offerCard, offer.status === 'accepted' && styles.offerAccepted]}><View style={styles.offerCardTop}><Text style={styles.offerCardTitle}>FİYAT TEKLİFİ</Text><Text style={styles.offerStatus}>{status}</Text></View><Text style={styles.offerValue}>{formatPrice(offer.amount)}</Text>{offer.counterAmount ? <View style={styles.counterResult}><Text style={styles.counterResultLabel}>Satıcının karşı teklifi</Text><Text style={styles.counterResultValue}>{formatPrice(offer.counterAmount)}</Text></View> : null}{audience === 'seller' && offer.status === 'pending' ? <><TextInput accessibilityLabel="Sohbet karşı teklif tutarı" value={counterAmount || String(suggested)} onChangeText={(value) => onCounterAmount(value.replace(/[^0-9]/g, ''))} keyboardType="number-pad" style={styles.counterInput} /><View style={styles.offerActions}><OfferAction label="Reddet" onPress={() => onRespond('reject')} outline /><OfferAction label="Karşı Teklif" onPress={() => onRespond('counter')} outline /><OfferAction label="Kabul Et" onPress={() => onRespond('accept')} /></View></> : null}{audience === 'buyer' && offer.status === 'countered' ? <View style={styles.offerActions}><OfferAction label="Karşı Teklifi Reddet" onPress={() => onRespond('reject')} outline /><OfferAction label="Karşı Teklifi Kabul Et" onPress={() => onRespond('accept_counter')} /></View> : null}</View>;
}

function OfferAction({ label, onPress, outline = false }: { label: string; onPress: () => void; outline?: boolean }) { return <Pressable accessibilityLabel={label} onPress={onPress} style={[styles.offerAction, outline && styles.offerActionOutline]}><Text style={[styles.offerActionText, outline && styles.offerActionTextOutline]}>{label}</Text></Pressable>; }

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  vehicleBar: { minHeight: 62, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  vehicleIcon: { width: 36, height: 36, marginRight: spacing.md, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA', alignItems: 'center', justifyContent: 'center' },
  subjectCopy: { flex: 1, paddingRight: spacing.sm },
  vehicleTitle: { color: colors.text, fontSize: 11, fontWeight: '700' }, vehicleId: { color: colors.muted, fontSize: 8, marginTop: 3 },
  secureBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, marginLeft: 'auto', paddingHorizontal: 6, paddingVertical: 4, borderWidth: 1, borderColor: '#B8DCCC', backgroundColor: colors.successSoft }, secureText: { color: colors.success, fontSize: 6, fontWeight: '700' },
  lockNotice: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: '#D8E4EA', backgroundColor: '#F3F8FA' }, lockNoticeText: { color: colors.info, fontSize: 8, lineHeight: 12, textAlign: 'center' },
  messages: { flex: 1 }, messageContent: { padding: spacing.lg, gap: spacing.sm },
  bubble: { maxWidth: '82%', padding: spacing.md, borderWidth: 1 }, mine: { alignSelf: 'flex-end', borderColor: colors.brandBlue, backgroundColor: colors.brandBlue }, theirs: { alignSelf: 'flex-start', borderColor: colors.border, backgroundColor: colors.surface },
  sender: { color: colors.brandBlue, fontSize: 7, fontWeight: '700', marginBottom: 4 }, mineSender: { color: '#C9DEE9' }, messageText: { color: colors.text, fontSize: 11, lineHeight: 16 }, mineText: { color: colors.surface }, time: { color: colors.subtle, fontSize: 7, textAlign: 'right', marginTop: 5 }, mineTime: { color: '#C9DEE9' },
  emptyMessages: { alignItems: 'center', padding: spacing.xxxl }, emptyTitle: { color: colors.ink, fontSize: 12, fontWeight: '700', marginTop: spacing.sm }, emptyText: { color: colors.muted, fontSize: 8, lineHeight: 13, textAlign: 'center', marginTop: 4 },
  composer: { padding: spacing.md, paddingBottom: spacing.xl, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface }, composerTitle: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.sm }, composerLabel: { color: colors.muted, fontSize: 8, fontWeight: '700', letterSpacing: 0.6 }, roleLabel: { color: colors.brandBlue, fontSize: 7, fontWeight: '700' }, presets: { gap: 6, paddingRight: spacing.md },
  preset: { width: 154, minHeight: 48, justifyContent: 'center', padding: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FAFAFA' }, expertPreset: { borderColor: '#D4B84F', backgroundColor: '#FFF9E2' }, presetText: { color: colors.text, fontSize: 9, lineHeight: 13, fontWeight: '600' }, expertLabel: { color: colors.primaryDark, fontSize: 6, fontWeight: '700', marginTop: 4 },
  inlineError: { color: colors.danger, fontSize: 8, marginTop: spacing.sm }, missing: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg }, missingText: { color: colors.muted, fontSize: 10 }, errorText: { color: colors.danger, fontSize: 10, textAlign: 'center' },
  offerComposer: { flexDirection: 'row', gap: 6, marginTop: spacing.sm }, offerInput: { flex: 1, height: 44, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, color: colors.ink, fontSize: 12, fontWeight: '800' }, offerSend: { width: 118, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue }, offerSendText: { color: colors.surface, fontSize: 8, fontWeight: '900' },
  offerCard: { alignSelf: 'stretch', marginVertical: spacing.sm, padding: spacing.md, borderWidth: 1, borderTopWidth: 3, borderColor: '#D9BD45', backgroundColor: '#FFF9E2' }, offerAccepted: { borderColor: colors.success, backgroundColor: colors.successSoft }, offerCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, offerCardTitle: { color: colors.muted, fontSize: 7, fontWeight: '900', letterSpacing: 0.6 }, offerStatus: { color: colors.brandBlue, fontSize: 7, fontWeight: '900' }, offerValue: { color: colors.ink, fontSize: 20, fontWeight: '900', marginTop: 7 }, counterResult: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.sm, padding: spacing.sm, backgroundColor: colors.surface }, counterResultLabel: { color: colors.muted, fontSize: 8 }, counterResultValue: { color: colors.brandBlue, fontSize: 10, fontWeight: '900' }, counterInput: { height: 42, marginTop: spacing.sm, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.ink, fontSize: 11, fontWeight: '800' }, offerActions: { flexDirection: 'row', gap: 5, marginTop: spacing.sm }, offerAction: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5, backgroundColor: colors.brandBlue }, offerActionOutline: { borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.surface }, offerActionText: { color: colors.surface, fontSize: 7, fontWeight: '900', textAlign: 'center' }, offerActionTextOutline: { color: colors.brandBlue },
});
