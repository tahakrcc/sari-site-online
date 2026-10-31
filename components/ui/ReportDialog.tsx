import { AppModal as Modal } from '@/components/ui/AppModal';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { KeyboardSafeForm } from '@/components/ui/keyboard-safe-layout';

import { AppIcon } from '@/components/ui/AppIcon';
import { colors, spacing } from '@/constants/theme';
import { useDidReport, useDidReportContent, useReportMutations } from '@/hooks/api';
import { errorMessage } from '@/lib/errors';

const REASONS = ['Yanıltıcı bilgi / sahte ilan', 'Yanlış kategori veya konum', 'Uygunsuz içerik', 'Fiyat gerçekçi değil', 'Dolandırıcılık şüphesi', 'Diğer'];
const CONTENT_REASONS = ['Uygunsuz ad veya açıklama', 'Taklit / yanıltıcı profil', 'Taciz veya kötüye kullanım', 'Dolandırıcılık şüphesi', 'Diğer'];

export function ReportButton({ listingGameId, style, textStyle }: { listingGameId: string; style?: any; textStyle?: any }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { submitReport: submit } = useReportMutations();
  const already = useDidReport(listingGameId) ?? false;

  const send = async () => {
    if (!reason) { setError('Bir neden seçin.'); return; }
    setBusy(true); setError('');
    try { await submit({ listingGameId, reason, note: note.trim() || undefined }); setOpen(false); setReason(''); setNote(''); }
    catch (e) { setError(errorMessage(e, 'Şikâyet gönderilemedi. Lütfen tekrar dene.')); }
    finally { setBusy(false); }
  };

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="İlanı şikâyet et" onPress={() => setOpen(true)} disabled={already} style={style}>
        <AppIcon name="warning" size={18} color={already ? colors.subtle : colors.danger} />
        <Text style={textStyle}>{already ? 'Şikâyet Edildi' : 'Şikâyet Et'}</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.overlay}>
          <KeyboardSafeForm contentPadding={false} containerStyle={styles.modalSafe} contentContainerStyle={styles.modalContent} safeAreaEdges={['top', 'left', 'right', 'bottom']} showKeyboardToolbar>
          <View style={styles.sheet}>
            <Text style={styles.title}>İlanı Şikâyet Et</Text>
            <Text style={styles.subtitle}>Neden seç, istersen açıklama ekle. İnceleme ekibine iletilir.</Text>
            {REASONS.map((r) => <Pressable accessibilityRole="radio" accessibilityState={{ checked: reason === r }} key={r} accessibilityLabel={r} onPress={() => setReason(r)} style={[styles.reason, reason === r && styles.reasonActive]}><View style={[styles.radio, reason === r && styles.radioOn]}>{reason === r ? <View style={styles.dot} /> : null}</View><Text style={styles.reasonText}>{r}</Text></Pressable>)}
            <TextInput accessibilityLabel="Şikâyet açıklaması" value={note} onChangeText={setNote} placeholder="Ek açıklama (isteğe bağlı)" placeholderTextColor={colors.subtle} multiline returnKeyType="done" blurOnSubmit style={styles.note} />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" accessibilityLabel="Vazgeç" onPress={() => setOpen(false)} style={[styles.button, styles.cancel]}><Text style={styles.cancelText}>Vazgeç</Text></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Şikâyeti gönder" disabled={busy} onPress={send} style={[styles.button, styles.send]}><Text style={styles.sendText}>{busy ? 'Gönderiliyor…' : 'Gönder'}</Text></Pressable>
            </View>
          </View>
          </KeyboardSafeForm>
        </View>
      </Modal>
    </>
  );
}

export function ContentReportButton({ targetType, targetPlayerId, style, textStyle }: { targetType: 'profile' | 'gallery'; targetPlayerId: string; style?: any; textStyle?: any }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const already = useDidReportContent(targetType, targetPlayerId) ?? false;
  const { submitContentReport } = useReportMutations();
  const label = targetType === 'gallery' ? 'Galeriyi' : 'Profili';
  const send = async () => {
    if (!reason) { setError('Bir neden seçin.'); return; }
    setBusy(true); setError('');
    try {
      await submitContentReport({ targetType, targetPlayerId: targetPlayerId as any, reason, note: note.trim() || undefined });
      setOpen(false); setReason(''); setNote('');
    } catch (cause) { setError(errorMessage(cause, 'Şikâyet gönderilemedi. Lütfen tekrar dene.')); }
    finally { setBusy(false); }
  };
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={`${label} şikâyet et`} onPress={() => setOpen(true)} disabled={already} style={style}>
      <AppIcon name="warning" size={16} color={already ? colors.subtle : colors.danger} />
      <Text style={textStyle}>{already ? 'Şikâyet Edildi' : `${label} Şikâyet Et`}</Text>
    </Pressable>
    <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
      <View style={styles.overlay}><KeyboardSafeForm contentPadding={false} containerStyle={styles.modalSafe} contentContainerStyle={styles.modalContent} safeAreaEdges={['top', 'left', 'right', 'bottom']} showKeyboardToolbar><View style={styles.sheet}>
        <Text style={styles.title}>{label} Şikâyet Et</Text>
        <Text style={styles.subtitle}>Neden seç, istersen açıklama ekle. İnceleme ekibine iletilir.</Text>
        {CONTENT_REASONS.map((item) => <Pressable accessibilityRole="radio" accessibilityState={{ checked: reason === item }} key={item} accessibilityLabel={item} onPress={() => setReason(item)} style={styles.reason}><View style={[styles.radio, reason === item && styles.radioOn]}>{reason === item ? <View style={styles.dot} /> : null}</View><Text style={styles.reasonText}>{item}</Text></Pressable>)}
        <TextInput accessibilityLabel="Şikâyet açıklaması" value={note} onChangeText={setNote} placeholder="Ek açıklama (isteğe bağlı)" placeholderTextColor={colors.subtle} multiline returnKeyType="done" blurOnSubmit style={styles.note} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.actions}><Pressable accessibilityRole="button" accessibilityLabel="Vazgeç" onPress={() => setOpen(false)} style={[styles.button, styles.cancel]}><Text style={styles.cancelText}>Vazgeç</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Şikâyeti gönder" disabled={busy} onPress={send} style={[styles.button, styles.send]}><Text style={styles.sendText}>{busy ? 'Gönderiliyor…' : 'Gönder'}</Text></Pressable></View>
      </View></KeyboardSafeForm></View>
    </Modal>
  </>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  modalSafe: { flex: 1 },
  modalContent: { flexGrow: 1, justifyContent: 'center', padding: spacing.lg },
  sheet: { width: '100%', maxWidth: 420, padding: spacing.lg, borderTopWidth: 3, borderTopColor: colors.danger, backgroundColor: colors.surface },
  title: { color: colors.ink, fontSize: 15, fontWeight: '900' },
  subtitle: { color: colors.muted, fontSize: 9, lineHeight: 14, marginTop: 4, marginBottom: spacing.md },
  reason: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderBottomWidth: 1, borderBottomColor: '#EEEEEE' },
  reasonActive: {},
  radio: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: colors.subtle, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.brandBlue },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brandBlue },
  reasonText: { flex: 1, color: colors.text, fontSize: 11, fontWeight: '600' },
  note: { minHeight: 54, marginTop: spacing.md, padding: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FAFAFA', color: colors.text, fontSize: 11, textAlignVertical: 'top' },
  error: { color: colors.danger, fontSize: 9, marginTop: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.md },
  button: { flex: 1, flexBasis: 140, minWidth: 0, minHeight: 44, paddingVertical: spacing.sm, alignItems: 'center', justifyContent: 'center' },
  cancel: { borderWidth: 1, borderColor: colors.border },
  cancelText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  send: { backgroundColor: colors.danger },
  sendText: { color: colors.surface, fontSize: 11, fontWeight: '900' },
});
