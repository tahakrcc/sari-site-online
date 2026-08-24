import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';

import { AppIcon } from '@/components/ui/AppIcon';
import { AdminSection, AdminShell } from '@/components/admin/AdminShell';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useAdminOverview, useAdminPanelMutations } from '@/hooks/api';

// Tüm oyunculara duyuru; istenirse etkinlik hediyesi (nakit / XP) ile birlikte.
export default function AdminBroadcastScreen() {
  const overview = useAdminOverview();
  const { broadcast } = useAdminPanelMutations();
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [cash, setCash] = useState('');
  const [xp, setXp] = useState('');
  const [busy, setBusy] = useState(false);

  if (overview === undefined) return <AdminShell title="Toplu Duyuru" loading />;
  if (overview === null) return <AdminShell title="Toplu Duyuru" denied />;

  const cashAmount = Number(cash) || 0;
  const xpAmount = Number(xp) || 0;
  const valid = title.trim().length >= 3 && message.trim().length >= 3;
  const reach = overview.players.total;

  const send = () => {
    if (!valid || busy) return;
    const rewardLine = cashAmount > 0 || xpAmount > 0
      ? `\nHer oyuncuya${cashAmount > 0 ? ` ${formatPrice(cashAmount)}` : ''}${xpAmount > 0 ? ` ${xpAmount} XP` : ''} verilecek.\nToplam dağıtım: ${formatPrice(cashAmount * reach)}.`
      : '\nHediye verilmeyecek, yalnızca bildirim gönderilecek.';
    Alert.alert(
      'Duyuruyu gönder',
      `${reach} oyuncuya ulaşacak.${rewardLine}\n\nBu işlem geri alınamaz. Onaylıyor musun?`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Gönder',
          onPress: () => {
            setBusy(true);
            broadcast({
              title: title.trim(),
              message: message.trim(),
              cash: cashAmount > 0 ? cashAmount : undefined,
              xp: xpAmount > 0 ? xpAmount : undefined,
            })
              .then((result) => {
                Alert.alert(
                  'Duyuru sıraya alındı',
                  result.queued
                    ? 'Duyuru ve varsa ödüller tüm oyunculara güvenli partiler halinde gönderilecek.'
                    : `${result.reached} oyuncuya ulaştı.`,
                );
                setTitle(''); setMessage(''); setCash(''); setXp('');
              })
              .catch((error) => Alert.alert('Gönderilemedi', error instanceof Error ? error.message : 'Hata oluştu.'))
              .finally(() => setBusy(false));
          },
        },
      ],
    );
  };

  return (
    <AdminShell title="Toplu Duyuru">
      <AdminSection
        title="Duyuru"
        hint={`Bildirim ${reach} oyuncuya gönderilir. Hediye alanlarını boş bırakırsan yalnızca mesaj iletilir.`}
      >
        <Text style={styles.label}>BAŞLIK</Text>
        <TextInput
          accessibilityLabel="Duyuru başlığı"
          value={title}
          onChangeText={setTitle}
          maxLength={80}
          placeholder="Örn. Hafta sonu etkinliği"
          placeholderTextColor={colors.subtle}
          style={styles.input}
        />
        <Text style={styles.label}>MESAJ</Text>
        <TextInput
          accessibilityLabel="Duyuru mesajı"
          value={message}
          onChangeText={setMessage}
          maxLength={300}
          multiline
          placeholder="Oyunculara iletilecek mesaj"
          placeholderTextColor={colors.subtle}
          style={[styles.input, styles.textarea]}
        />
      </AdminSection>

      <AdminSection title="Etkinlik hediyesi" hint="Doğrudan para arzını artırır; dikkatli kullan.">
        <Text style={styles.label}>KİŞİ BAŞI NAKİT</Text>
        <TextInput
          accessibilityLabel="Kişi başı nakit"
          value={cash}
          onChangeText={(text) => setCash(text.replace(/[^0-9]/g, ''))}
          keyboardType="number-pad"
          placeholder="0"
          placeholderTextColor={colors.subtle}
          style={styles.input}
        />
        <Text style={styles.label}>KİŞİ BAŞI XP</Text>
        <TextInput
          accessibilityLabel="Kişi başı XP"
          value={xp}
          onChangeText={(text) => setXp(text.replace(/[^0-9]/g, ''))}
          keyboardType="number-pad"
          placeholder="0"
          placeholderTextColor={colors.subtle}
          style={styles.input}
        />
        {cashAmount > 0 ? (
          <View style={styles.warning}>
            <AppIcon name="warning" size={16} color={colors.primaryDark} />
            <Text style={styles.warningText}>
              Toplam {formatPrice(cashAmount * reach)} yeni para basılacak. Mevcut arz: {formatPrice(overview.economy.moneySupply)}.
            </Text>
          </View>
        ) : null}
      </AdminSection>

      <Pressable
        accessibilityLabel="Duyuruyu gönder"
        disabled={!valid || busy}
        onPress={send}
        style={[styles.sendButton, (!valid || busy) && styles.disabled]}
      >
        <AppIcon name="bell" size={17} color={colors.surface} />
        <Text style={styles.sendText}>{busy ? 'Gönderiliyor…' : `${reach} Oyuncuya Gönder`}</Text>
      </Pressable>
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.subtle, fontSize: 8, fontWeight: '900', letterSpacing: 0.6, marginTop: spacing.sm, marginBottom: 5 },
  input: { minHeight: 44, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, fontSize: 11 },
  textarea: { minHeight: 96, paddingTop: spacing.md, textAlignVertical: 'top' },
  warning: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: '#E8DFC0', backgroundColor: '#FFFCF1' },
  warningText: { flex: 1, color: '#6E612A', fontSize: 9, lineHeight: 14 },
  sendButton: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, backgroundColor: colors.brandBlue },
  disabled: { backgroundColor: colors.border },
  sendText: { color: colors.surface, fontSize: 12, fontWeight: '900' },
});
