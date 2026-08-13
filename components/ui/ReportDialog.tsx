import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery } from 'convex/react';

import { AppIcon } from '@/components/ui/AppIcon';
import { colors, spacing } from '@/constants/theme';
import { api } from '@/convex/_generated/api';

const REASONS = ['Yanıltıcı bilgi / sahte ilan', 'Yanlış kategori veya konum', 'Uygunsuz içerik', 'Fiyat gerçekçi değil', 'Dolandırıcılık şüphesi', 'Diğer'];

export function ReportButton({ listingGameId, listingKind, style, textStyle }: { listingGameId: string; listingKind: 'vehicle' | 'classified'; style?: any; textStyle?: any }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = useMutation(api.reports.submit);
  const already = useQuery(api.reports.didReport, { listingGameId }) ?? false;

  const send = async () => {
    if (!reason) { setError('Bir neden seçin.'); return; }
    setBusy(true); setError('');
    try { await submit({ listingGameId, listingKind, reason, note: note.trim() || undefined }); setOpen(false); setReason(''); setNote(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Şikâyet gönderilemedi.'); }
    finally { setBusy(false); }
  };

  return (
    <>
      <Pressable accessibilityLabel="İlanı şikâyet et" onPress={() => setOpen(true)} disabled={already} style={style}>
        <AppIcon name="warning" size={18} color={already ? colors.subtle : colors.danger} />
        <Text style={textStyle}>{already ? 'Şikâyet Edildi' : 'Şikâyet Et'}</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <Text style={styles.title}>İlanı Şikâyet Et</Text>
            <Text style={styles.subtitle}>Neden seç, istersen açıklama ekle. İnceleme ekibine iletilir.</Text>
            {REASONS.map((r) => <Pressable key={r} accessibilityLabel={r} onPress={() => setReason(r)} style={[styles.reason, reason === r && styles.reasonActive]}><View style={[styles.radio, reason === r && styles.radioOn]}>{reason === r ? <View style={styles.dot} /> : null}</View><Text style={styles.reasonText}>{r}</Text></Pressable>)}
            <TextInput accessibilityLabel="Şikâyet açıklaması" value={note} onChangeText={setNote} placeholder="Ek açıklama (isteğe bağlı)" placeholderTextColor={colors.subtle} multiline style={styles.note} />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <View style={styles.actions}>
              <Pressable accessibilityLabel="Vazgeç" onPress={() => setOpen(false)} style={[styles.button, styles.cancel]}><Text style={styles.cancelText}>Vazgeç</Text></Pressable>
              <Pressable accessibilityLabel="Şikâyeti gönder" disabled={busy} onPress={send} style={[styles.button, styles.send]}><Text style={styles.sendText}>{busy ? 'Gönderiliyor…' : 'Gönder'}</Text></Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, backgroundColor: 'rgba(0,0,0,0.5)' },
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
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  button: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
  cancel: { borderWidth: 1, borderColor: colors.border },
  cancelText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  send: { backgroundColor: colors.danger },
  sendText: { color: colors.surface, fontSize: 11, fontWeight: '900' },
});
