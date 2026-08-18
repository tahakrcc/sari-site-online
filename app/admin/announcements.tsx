import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';

import { AppIcon } from '@/components/ui/AppIcon';
import { AdminSection, AdminShell } from '@/components/admin/AdminShell';
import { colors, spacing } from '@/constants/theme';
import { useAllAnnouncements, useAnnouncementMutations } from '@/hooks/api';

const MAX_OPTIONS = 6;

// Duyuru ve yol haritası oylaması yönetimi. Yayınlanan duyuru her oyuncunun
// ana sayfasının en üstünde görünür ve (istenirse) bildirim olarak da düşer.
export default function AdminAnnouncementsScreen() {
  const items = useAllAnnouncements();
  const { createAnnouncement, setAnnouncementActive } = useAnnouncementMutations();

  const [kind, setKind] = useState<'info' | 'poll'>('info');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);

  if (items === undefined) return <AdminShell title="Duyuru & Oylama" loading />;
  if (items === null) return <AdminShell title="Duyuru & Oylama" denied />;

  const filledOptions = options.map((option) => option.trim()).filter(Boolean);
  const valid = title.trim().length >= 3 && body.trim().length >= 3 && (kind === 'info' || filledOptions.length >= 2);

  const publish = () => {
    if (!valid || busy) return;
    setBusy(true);
    createAnnouncement({
      title: title.trim(),
      body: body.trim(),
      kind,
      options: kind === 'poll' ? filledOptions : undefined,
      notify,
    })
      .then(() => {
        Alert.alert('Yayınlandı', kind === 'poll' ? 'Oylama tüm oyuncuların ana sayfasında görünüyor.' : 'Duyuru tüm oyuncuların ana sayfasında görünüyor.');
        setTitle(''); setBody(''); setOptions(['', '']);
      })
      .catch((error) => Alert.alert('Yayınlanamadı', error instanceof Error ? error.message : 'Hata oluştu.'))
      .finally(() => setBusy(false));
  };

  const toggleActive = (announcementId: string, active: boolean) => {
    setAnnouncementActive({ announcementId: announcementId as never, active })
      .catch((error) => Alert.alert('İşlem yapılamadı', error instanceof Error ? error.message : 'Hata oluştu.'));
  };

  return (
    <AdminShell title="Duyuru & Oylama">
      <AdminSection title="Yeni yayın" hint="Bilgi duyurusu tek kartta görünür; oylamada oyuncular seçenek işaretler ve sonuçlar canlı yüzdelerle gösterilir.">
        <View style={styles.kindRow}>
          {(['info', 'poll'] as const).map((value) => (
            <Pressable
              key={value}
              accessibilityLabel={value === 'info' ? 'Bilgi duyurusu seç' : 'Oylama seç'}
              onPress={() => setKind(value)}
              style={[styles.kindChip, kind === value && styles.kindChipActive]}
            >
              <Text style={[styles.kindText, kind === value && styles.kindTextActive]}>
                {value === 'info' ? 'Bilgi Duyurusu' : 'Özellik Oylaması'}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>BAŞLIK</Text>
        <TextInput
          accessibilityLabel="Duyuru başlığı"
          value={title}
          onChangeText={setTitle}
          maxLength={90}
          placeholder={kind === 'poll' ? 'Örn. Sıradaki özelliği siz seçin' : 'Örn. Yeni sezon başladı'}
          placeholderTextColor={colors.subtle}
          style={styles.input}
        />

        <Text style={styles.label}>METİN</Text>
        <TextInput
          accessibilityLabel="Duyuru metni"
          value={body}
          onChangeText={setBody}
          maxLength={400}
          multiline
          placeholder="Oyunculara gösterilecek açıklama"
          placeholderTextColor={colors.subtle}
          style={[styles.input, styles.textarea]}
        />

        {kind === 'poll' ? (
          <>
            <Text style={styles.label}>SEÇENEKLER (EN AZ 2)</Text>
            {options.map((option, index) => (
              <View key={index} style={styles.optionRow}>
                <TextInput
                  accessibilityLabel={`${index + 1}. seçenek`}
                  value={option}
                  onChangeText={(text) => setOptions((current) => current.map((item, i) => (i === index ? text : item)))}
                  maxLength={80}
                  placeholder={`Seçenek ${index + 1} · örn. Araç modifiye sistemi`}
                  placeholderTextColor={colors.subtle}
                  style={[styles.input, styles.optionInput]}
                />
                {options.length > 2 ? (
                  <Pressable
                    accessibilityLabel={`${index + 1}. seçeneği kaldır`}
                    onPress={() => setOptions((current) => current.filter((_, i) => i !== index))}
                    style={styles.removeOption}
                  >
                    <AppIcon name="close" size={14} color={colors.danger} />
                  </Pressable>
                ) : null}
              </View>
            ))}
            {options.length < MAX_OPTIONS ? (
              <Pressable accessibilityLabel="Seçenek ekle" onPress={() => setOptions((current) => [...current, ''])} style={styles.addOption}>
                <AppIcon name="add" size={14} color={colors.brandBlue} />
                <Text style={styles.addOptionText}>Seçenek ekle</Text>
              </Pressable>
            ) : null}
          </>
        ) : null}

        <Pressable accessibilityLabel="Bildirim gönderimini aç kapat" onPress={() => setNotify((value) => !value)} style={styles.notifyRow}>
          <View style={[styles.checkbox, notify && styles.checkboxOn]}>
            {notify ? <AppIcon name="verified" size={12} color={colors.surface} /> : null}
          </View>
          <Text style={styles.notifyText}>Tüm oyunculara bildirim de gönder</Text>
        </Pressable>

        <Pressable accessibilityLabel="Duyuruyu yayınla" disabled={!valid || busy} onPress={publish} style={[styles.publish, (!valid || busy) && styles.disabled]}>
          <AppIcon name="bell" size={16} color={colors.surface} />
          <Text style={styles.publishText}>{busy ? 'Yayınlanıyor…' : 'Yayınla'}</Text>
        </Pressable>
      </AdminSection>

      <AdminSection title={`Yayınlar · ${items.length}`} hint="Yayından kaldırılan duyurular ana sayfada görünmez; oylar korunur.">
        {items.map((item) => (
          <View key={item.id} style={[styles.card, !item.active && styles.cardInactive]}>
            <View style={styles.cardHead}>
              <Text style={styles.cardTag}>{item.kind === 'poll' ? 'OYLAMA' : 'DUYURU'}</Text>
              <Text style={styles.cardTitle} numberOfLines={1}>{item.title}</Text>
              <Pressable
                accessibilityLabel={item.active ? 'Yayından kaldır' : 'Yeniden yayınla'}
                onPress={() => toggleActive(item.id, !item.active)}
                style={styles.toggle}
              >
                <Text style={[styles.toggleText, item.active && styles.toggleTextActive]}>
                  {item.active ? 'YAYINDA' : 'KAPALI'}
                </Text>
              </Pressable>
            </View>
            <Text style={styles.cardBody} numberOfLines={2}>{item.body}</Text>
            {item.kind === 'poll' ? (
              <View style={styles.results}>
                {item.options.map((option, index) => {
                  const count = item.counts[index] ?? 0;
                  const pct = item.totalVotes > 0 ? Math.round((count / item.totalVotes) * 100) : 0;
                  return (
                    <View key={option} style={styles.resultRow}>
                      <Text style={styles.resultLabel} numberOfLines={1}>{option}</Text>
                      <View style={styles.resultTrack}>
                        <View style={[styles.resultFill, { width: `${pct}%` as `${number}%` }]} />
                      </View>
                      <Text style={styles.resultValue}>{count} · {pct}%</Text>
                    </View>
                  );
                })}
                <Text style={styles.resultTotal}>{item.totalVotes} oy</Text>
              </View>
            ) : null}
          </View>
        ))}
        {items.length === 0 ? <Text style={styles.empty}>Henüz duyuru yayınlanmadı.</Text> : null}
      </AdminSection>
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  kindRow: { flexDirection: 'row', gap: spacing.sm },
  kindChip: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  kindChipActive: { borderColor: colors.brandBlue, backgroundColor: '#EEF5F8' },
  kindText: { color: colors.muted, fontSize: 10, fontWeight: '800' },
  kindTextActive: { color: colors.brandBlue, fontWeight: '900' },
  label: { color: colors.subtle, fontSize: 8, fontWeight: '900', letterSpacing: 0.6, marginTop: spacing.md, marginBottom: 5 },
  input: { minHeight: 44, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, fontSize: 11 },
  textarea: { minHeight: 90, paddingTop: spacing.md, textAlignVertical: 'top' },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  optionInput: { flex: 1 },
  removeOption: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  addOption: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 38, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: '#F2F8FA' },
  addOptionText: { color: colors.brandBlue, fontSize: 10, fontWeight: '900' },
  notifyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md },
  checkbox: { width: 20, height: 20, borderWidth: 1, borderColor: colors.subtle, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  checkboxOn: { borderColor: colors.brandBlue, backgroundColor: colors.brandBlue },
  notifyText: { color: colors.text, fontSize: 10 },
  publish: { minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, marginTop: spacing.md, backgroundColor: colors.brandBlue },
  disabled: { backgroundColor: colors.border },
  publishText: { color: colors.surface, fontSize: 12, fontWeight: '900' },
  card: { padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FAFCFD' },
  cardInactive: { opacity: 0.6 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cardTag: { paddingHorizontal: 6, paddingVertical: 3, overflow: 'hidden', color: colors.surface, fontSize: 6, fontWeight: '900', backgroundColor: colors.brandBlue },
  cardTitle: { flex: 1, color: colors.ink, fontSize: 11, fontWeight: '900' },
  toggle: { paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, borderColor: colors.border },
  toggleText: { color: colors.subtle, fontSize: 7, fontWeight: '900' },
  toggleTextActive: { color: colors.success },
  cardBody: { color: colors.muted, fontSize: 9, lineHeight: 14, marginTop: 6 },
  results: { marginTop: spacing.sm, gap: 5 },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  resultLabel: { width: 120, color: colors.text, fontSize: 9, fontWeight: '700' },
  resultTrack: { flex: 1, height: 8, backgroundColor: '#E4E8EA' },
  resultFill: { height: '100%', backgroundColor: colors.brandBlue },
  resultValue: { width: 62, color: colors.ink, fontSize: 8, fontWeight: '900', textAlign: 'right' },
  resultTotal: { color: colors.subtle, fontSize: 8, marginTop: 3 },
  empty: { color: colors.muted, fontSize: 10, textAlign: 'center', paddingVertical: spacing.lg },
});
