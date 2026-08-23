import { runtimeLocaleTag } from '@/lib/runtimeLocale';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View, KeyboardAvoidingView, Platform, Keyboard } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { usePlayerStore } from '@/store/player';
import { useSupportMutations, useSupportThread } from '@/hooks/api';

export default function SupportScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  
  const [inputText, setInputText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [ensureTried, setEnsureTried] = useState(false);
  
  const thread = useSupportThread(id);
  const { sendMessage, markRead, ensureThread } = useSupportMutations();

  useEffect(() => {
    if (id !== 'new' || ensureTried) return;
    setEnsureTried(true);
    ensureThread({}).then(threadId => {
      router.replace(`/support/${threadId}`);
    }).catch((reason) => setError(reason instanceof Error ? reason.message : 'Destek talebi açılamadı.'));
  }, [thread, ensureTried, ensureThread, id, router]);

  useEffect(() => {
    if (thread?._id) markRead({ threadId: thread._id as any });
  }, [markRead, thread?._id]);

  const send = async () => {
    if (!thread || !inputText.trim()) return;
    setError('');
    setBusy(true);
    try {
      await sendMessage({ threadId: thread._id as any, text: inputText.trim() });
      setInputText('');
      Keyboard.dismiss();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Mesaj gönderilemedi.');
    } finally {
      setBusy(false);
    }
  };

  if (!thread && id !== 'new') {
    return <View style={styles.screen}><MarketHeader title="Destek / Sıkıntı Bildir" compact onBack={() => router.back()} /><View style={styles.missing}><Text style={styles.missingText}>Konuşma yükleniyor…</Text></View></View>;
  }

  const isAdmin = player?.role !== 'player';
  const otherName = isAdmin ? thread?.playerName : 'Yönetici (Sistem Destek)';
  const visibleMessages = thread?.messages || [];

  return (
    <View style={styles.screen}>
      <MarketHeader title={otherName || 'Destek Talebi'} compact onBack={() => router.back()} />
      <View style={styles.infoBar}>
        <View style={styles.infoIcon}><AppIcon name="shield" size={20} color={colors.surface} /></View>
        <View style={styles.infoCopy}>
          <Text style={styles.infoTitle}>Güvenli Destek Hattı</Text>
          <Text style={styles.infoDesc}>Bu konuşmayı yalnızca siz ve site yöneticileri görebilir.</Text>
        </View>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <FlatList
          style={styles.messages}
          contentContainerStyle={styles.messageContent}
          data={visibleMessages}
          keyExtractor={(message) => message.id}
          initialNumToRender={16}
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
          ListFooterComponent={visibleMessages.length === 0 ? <View style={styles.empty}><AppIcon name="message" size={40} color={colors.border} /><Text style={styles.emptyText}>Henüz mesaj yok. Talebinizi detaylıca açıklayabilirsiniz.</Text></View> : null}
          inverted={false}
        />
        <View style={styles.compose}>
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              value={inputText}
              onChangeText={setInputText}
              placeholder="Mesajınızı yazın..."
              placeholderTextColor={colors.subtle}
              multiline
              maxLength={500}
            />
            <Pressable onPress={send} disabled={busy || !inputText.trim()} style={[styles.sendButton, (!inputText.trim() || busy) && styles.sendButtonDisabled]}>
              <AppIcon name="right" size={20} color={colors.surface} />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const formatMessageTime = (value: number) => new Intl.DateTimeFormat(runtimeLocaleTag(), { hour: '2-digit', minute: '2-digit' }).format(new Date(value));

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  infoBar: { flexDirection: 'row', alignItems: 'center', padding: spacing.md, backgroundColor: colors.brandBlue },
  infoIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  infoCopy: { flex: 1, marginLeft: spacing.md },
  infoTitle: { color: colors.surface, fontSize: 13, fontWeight: '700' },
  infoDesc: { color: 'rgba(255,255,255,0.8)', fontSize: 11, marginTop: 2 },
  messages: { flex: 1 },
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
  errorText: { color: colors.danger, fontSize: 11, fontWeight: '600', marginBottom: spacing.sm, textAlign: 'center' },
});
