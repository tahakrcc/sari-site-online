import { useAnimationFrameCallback } from '@/hooks/useAnimationFrameCallback';
import { useSafeRouter } from '@/lib/navigation';
import { runtimeLocaleTag } from '@/lib/runtimeLocale';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, NativeScrollEvent, NativeSyntheticEvent, Pressable, StyleSheet, View } from 'react-native';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { usePlayerStore } from '@/store/player';
import { useSupportMessages, useSupportMutations, useSupportThread } from '@/hooks/api';
import { isSupportChatNearEnd, shouldFollowSupportMessages } from '@/lib/supportChatScroll';
import { errorMessage } from '@/lib/errors';

export default function SupportScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useSafeRouter();
  const insets = useSafeAreaInsets();
  const player = usePlayerStore((state) => state.player);
  
  const [inputText, setInputText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [ensureTried, setEnsureTried] = useState(false);
  const listRef = useRef<FlatList>(null);
  const isNearEndRef = useRef(true);
  const previousMessageCountRef = useRef(0);
  const initialScrollDoneRef = useRef(false);
  const loadingOlderRef = useRef(false);
  
  const thread = useSupportThread(id);
  const messageHistory = useSupportMessages(thread?._id);
  const { sendMessage, markRead, ensureThread, closeThread, hideClosedThread } = useSupportMutations();

  useEffect(() => {
    if (id !== 'new' || ensureTried) return;
    setEnsureTried(true);
    ensureThread({}).then(threadId => {
      router.replace(`/support/${threadId}`);
    }).catch((reason) => setError(errorMessage(reason, 'Destek talebi açılamadı. Lütfen tekrar dene.')));
  }, [thread, ensureTried, ensureThread, id, router]);

  useEffect(() => {
    if (thread?._id) markRead({ threadId: thread._id as any });
  }, [markRead, thread?._id]);

  const isAdmin = Boolean(player && player.role !== 'player');
  const otherName = isAdmin ? thread?.playerName : 'Yönetici (Sistem Destek)';
  const visibleMessages = messageHistory.items;
  const isClosed = thread?.status === 'closed';
  const remainingMessages = thread?.playerMessagesRemaining ?? 3;
  const canCompose = Boolean(thread && !isClosed && (isAdmin || remainingMessages > 0));

  const scrollToLatest = useAnimationFrameCallback((animated: boolean) => {
    listRef.current?.scrollToEnd({ animated });
  });

  const handleMessageScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    isNearEndRef.current = isSupportChatNearEnd({
      contentOffsetY: contentOffset.y,
      contentHeight: contentSize.height,
      viewportHeight: layoutMeasurement.height,
    });
  }, []);

  useEffect(() => {
    const nextCount = visibleMessages.length;
    if (loadingOlderRef.current && nextCount > previousMessageCountRef.current) {
      loadingOlderRef.current = false;
      previousMessageCountRef.current = nextCount;
      return;
    }
    const shouldFollow = shouldFollowSupportMessages({
      previousCount: previousMessageCountRef.current,
      nextCount,
      wasNearEnd: isNearEndRef.current,
    });
    previousMessageCountRef.current = nextCount;
    if (shouldFollow) scrollToLatest(true);
  }, [scrollToLatest, visibleMessages.length]);

  const loadOlderMessages = () => {
    if (!messageHistory.canLoadMore || messageHistory.isLoadingMore) return;
    loadingOlderRef.current = true;
    messageHistory.loadMore();
  };

  const send = async () => {
    if (!thread || thread.status === 'closed' || !inputText.trim()) return;
    setError('');
    setBusy(true);
    try {
      await sendMessage({ threadId: thread._id as any, text: inputText.trim() });
      setInputText('');
    } catch (reason) {
      setError(errorMessage(reason, 'Mesaj gönderilemedi. Lütfen tekrar dene.'));
    } finally {
      setBusy(false);
    }
  };

  if (!thread && id !== 'new') {
    return <View style={styles.screen}><MarketHeader title="Destek / Sıkıntı Bildir" compact onBack={() => router.back()} /><View style={styles.missing}><Text style={styles.missingText}>Konuşma yükleniyor…</Text></View></View>;
  }

  const confirmClose = () => {
    if (!thread || !isAdmin || isClosed) return;
    Alert.alert('Talebi kapat', 'Bu destek talebini kapatmak istiyor musun?', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Talebi Kapat',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          setError('');
          try {
            await closeThread({ threadId: thread._id as any });
          } catch (reason) {
            setError(errorMessage(reason, 'Talep kapatılamadı. Lütfen tekrar dene.'));
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const removeClosedThread = async () => {
    if (!thread || isAdmin || !isClosed) return;
    setBusy(true);
    setError('');
    try {
      await hideClosedThread({ threadId: thread._id as any });
      router.replace({ pathname: '/(tabs)/messages', params: { tab: 'support' } });
    } catch (reason) {
      setError(errorMessage(reason, 'Talep silinemedi. Lütfen tekrar dene.'));
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior="padding" automaticOffset>
      <MarketHeader title={otherName || 'Destek Talebi'} compact onBack={() => router.back()} />
      <View style={styles.infoBar}>
        <View style={styles.infoIcon}><AppIcon name="shield" size={20} color={colors.surface} /></View>
        <View style={styles.infoCopy}>
          <Text style={styles.infoTitle}>Güvenli Destek Hattı</Text>
          <Text style={styles.infoDesc}>Bu konuşmayı yalnızca siz ve site yöneticileri görebilir.</Text>
        </View>
      </View>
      {isClosed ? (
        <View style={styles.closedBanner}>
          <AppIcon name="lock" size={17} color={colors.danger} />
          <Text style={styles.closedText}>Sohbet admin tarafından kapatıldı.</Text>
        </View>
      ) : !isAdmin ? (
        <View style={[styles.allowanceBanner, remainingMessages === 0 && styles.allowanceBlocked]}>
          <Text style={styles.allowanceText}>{remainingMessages > 0 ? `Yönetici yanıtından önce ${remainingMessages} mesaj daha gönderebilirsin.` : '3 mesaj hakkını kullandın. Yönetici yanıtını bekle.'}</Text>
        </View>
      ) : null}
      <FlatList
          ref={listRef}
          style={styles.messages}
          contentContainerStyle={styles.messageContent}
          data={visibleMessages}
          keyExtractor={(message) => message.id}
          initialNumToRender={16}
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          renderItem={({ item: message }) => { 
            const mine = (isAdmin && message.senderRole === 'admin') || (!isAdmin && message.senderRole === 'player'); 
            return (
              <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
                <Text style={[styles.sender, mine && styles.mineSender]}>{mine ? 'Sen' : otherName}</Text>
                <Text style={[styles.messageText, mine && styles.mineText]}>{message.text}</Text>
                <Text style={[styles.time, mine && styles.mineTime]}>{formatMessageTime(message.sentAt)}</Text>
              </View>
            ); 
          }}
          ListHeaderComponent={messageHistory.isLoadingMore ? <View style={styles.olderMessages}><ActivityIndicator color={colors.brandBlue} /></View> : messageHistory.canLoadMore ? <Pressable accessibilityLabel="Daha eski destek mesajlarını yükle" onPress={loadOlderMessages} style={styles.olderMessages}><Text style={styles.olderMessagesText}>DAHA ESKİ MESAJLARI YÜKLE</Text></Pressable> : null}
          ListFooterComponent={visibleMessages.length === 0 ? messageHistory.isLoading ? <View style={styles.empty}><ActivityIndicator color={colors.brandBlue} /></View> : <View style={styles.empty}><AppIcon name="message" size={40} color={colors.border} /><Text style={styles.emptyText}>Henüz mesaj yok. Talebinizi detaylıca açıklayabilirsiniz.</Text></View> : null}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          onScroll={handleMessageScroll}
          scrollEventThrottle={32}
          onContentSizeChange={() => {
            if (!initialScrollDoneRef.current) {
              initialScrollDoneRef.current = true;
              isNearEndRef.current = true;
              scrollToLatest(false);
            }
          }}
          onLayout={() => {
            if (isNearEndRef.current) scrollToLatest(false);
          }}
        />
        <View style={[styles.compose, { paddingBottom: Math.max(spacing.md, insets.bottom) }]}>
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          {canCompose ? <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              value={inputText}
              onChangeText={setInputText}
              placeholder="Mesajınızı yazın..."
              placeholderTextColor={colors.subtle}
              multiline
              maxLength={500}
              onFocus={() => {
                isNearEndRef.current = true;
                scrollToLatest(true);
              }}
            />
            <Pressable onPress={send} disabled={busy || !inputText.trim()} style={[styles.sendButton, (!inputText.trim() || busy) && styles.sendButtonDisabled]}>
              <AppIcon name="right" size={20} color={colors.surface} />
            </Pressable>
          </View> : null}
          {isAdmin && !isClosed ? <Pressable disabled={busy} onPress={confirmClose} style={styles.closeButton}><Text style={styles.closeButtonText}>TALEBİ KAPAT</Text></Pressable> : null}
          {!isAdmin && isClosed ? <Pressable disabled={busy} onPress={removeClosedThread} style={styles.deleteButton}><Text style={styles.deleteButtonText}>SİL</Text></Pressable> : null}
        </View>
    </KeyboardAvoidingView>
  );
}

const formatMessageTime = (value: number) => new Intl.DateTimeFormat(runtimeLocaleTag(), { hour: '2-digit', minute: '2-digit' }).format(new Date(value));

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  infoBar: { flexDirection: 'row', alignItems: 'center', padding: spacing.md, backgroundColor: colors.brandBlue },
  infoIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  infoCopy: { flex: 1, minWidth: 0, marginLeft: spacing.md },
  infoTitle: { color: colors.surface, fontSize: 13, fontWeight: '700' },
  infoDesc: { color: 'rgba(255,255,255,0.8)', fontSize: 11, marginTop: 2 },
  closedBanner: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, backgroundColor: '#FFF1F1', borderBottomWidth: 1, borderBottomColor: '#F3C6C6' },
  closedText: { color: colors.danger, fontSize: 12, fontWeight: '800' },
  allowanceBanner: { minHeight: 34, justifyContent: 'center', paddingHorizontal: spacing.lg, backgroundColor: '#EFF7FC', borderBottomWidth: 1, borderBottomColor: '#D4E8F4' },
  allowanceBlocked: { backgroundColor: '#FFF7E2', borderBottomColor: '#F2D98C' },
  allowanceText: { color: colors.brandBlueDark, fontSize: 10, fontWeight: '700', textAlign: 'center' },
  messages: { flex: 1 },
  olderMessages: { minHeight: 42, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  olderMessagesText: { color: colors.brandBlue, fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  messageContent: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  bubble: { padding: spacing.md, borderRadius: 12, maxWidth: '85%' },
  theirs: { backgroundColor: colors.surface, alignSelf: 'flex-start', borderTopLeftRadius: 4, borderWidth: 1, borderColor: colors.border },
  mine: { backgroundColor: '#E2F0F9', alignSelf: 'flex-end', borderTopRightRadius: 4, borderWidth: 1, borderColor: '#C8E1F1' },
  sender: { color: colors.muted, fontSize: 10, fontWeight: '800', marginBottom: 4 },
  mineSender: { color: colors.brandBlue, textAlign: 'right' },
  messageText: { color: colors.ink, fontSize: 13, lineHeight: 18 },
  mineText: { color: colors.brandBlueDark },
  time: { color: colors.subtle, fontSize: 9, marginTop: 4, alignSelf: 'flex-end' },
  mineTime: { color: '#97BED6' },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  missingText: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40, opacity: 0.5 },
  emptyText: { color: colors.ink, fontSize: 12, marginTop: spacing.md, textAlign: 'center' },
  compose: { padding: spacing.md, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  input: { flex: 1, minHeight: 44, maxHeight: 120, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 12, fontSize: 13, color: colors.ink },
  sendButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center' },
  sendButtonDisabled: { opacity: 0.5 },
  closeButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.danger, backgroundColor: '#FFF7F7' },
  closeButtonText: { color: colors.danger, fontSize: 12, fontWeight: '900', letterSpacing: 0.5 },
  deleteButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink },
  deleteButtonText: { color: colors.surface, fontSize: 12, fontWeight: '900', letterSpacing: 0.5 },
  errorText: { color: colors.danger, fontSize: 11, fontWeight: '600', marginBottom: spacing.sm, textAlign: 'center' },
});
