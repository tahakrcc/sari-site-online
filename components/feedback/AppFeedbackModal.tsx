import { KeyboardModalFrame } from '@/components/ui/KeyboardModalFrame';
import { AppModal as Modal } from '@/components/ui/AppModal';
import Constants from 'expo-constants';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { colors, radius, spacing } from '@/constants/theme';
import { useSubmitAppFeedback } from '@/hooks/api';
import { notifyActionError } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { sfx } from '@/lib/sound';

type Category = 'gameplay' | 'market' | 'design' | 'bug';
type Reward = { rewarded: boolean; cash: number; xp: number; rewardedAt: number };

const categories: { id: Category; label: string }[] = [
  { id: 'gameplay', label: 'Oynanış' },
  { id: 'market', label: 'Piyasa' },
  { id: 'design', label: 'Tasarım' },
  { id: 'bug', label: 'Hata' },
];

export function AppFeedbackModal({
  visible,
  submitted,
  onClose,
  onSubmitted,
}: {
  visible: boolean;
  submitted: boolean;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const submitFeedback = useSubmitAppFeedback();
  const [rating, setRating] = useState(0);
  const [category, setCategory] = useState<Category | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [reward, setReward] = useState<Reward | null>(null);

  const complete = submitted || reward !== null;

  const submit = async () => {
    if (!rating || !category || busy) return;
    setBusy(true);
    try {
      const result = await submitFeedback({
        rating,
        category,
        comment: comment.trim() || undefined,
        appVersion: Constants.expoConfig?.version,
      });
      setReward(result);
      onSubmitted();
      haptics.success();
      sfx.success();
    } catch (error) {
      notifyActionError('Geri bildirim gönderilemedi', error, 'Lütfen tekrar dene.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardModalFrame style={styles.overlay}>
        <Pressable accessibilityRole="button" accessibilityLabel="Geri bildirim penceresini kapat" style={StyleSheet.absoluteFill} onPress={onClose} />
        <View accessibilityViewIsModal style={styles.card}>
          <View style={styles.header}>
            <View style={styles.rewardIcon}><AppIcon name={complete ? 'verified' : 'star'} size={22} color={colors.ink} /></View>
            <View style={styles.headerCopy}>
              <Text accessibilityRole="header" style={styles.title}>{complete ? 'Teşekkürler!' : 'Oyunu değerlendir'}</Text>
              <Text style={styles.subtitle}>{complete ? 'Oyun içi geri bildirimin kaydedildi.' : 'Fikrini paylaş, tek seferlik ödülünü al.'}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Kapat" hitSlop={10} onPress={onClose} style={styles.close}>
              <AppIcon name="close" size={19} color={colors.ink} />
            </Pressable>
          </View>

          {complete ? (
            <View style={styles.successBox}>
              {reward?.rewarded ? (
                <Text style={styles.successAmount}>
                  {reward.cash > 0 ? `+${reward.cash.toLocaleString('tr-TR')} ₺ · ` : ''}+{reward.xp} XP
                </Text>
              ) : null}
              <Text style={styles.successText}>{reward?.rewarded === false || submitted ? 'Bu hesabın geri bildirim ödülü daha önce alındı.' : 'Ödül hesabına eklendi.'}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Tamam" onPress={onClose} style={styles.primaryButton}>
                <Text style={styles.primaryButtonText}>TAMAM</Text>
              </Pressable>
            </View>
          ) : (
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Text style={styles.label}>OYUN DENEYİMİN</Text>
              <View accessibilityRole="radiogroup" style={styles.stars}>
                {[1, 2, 3, 4, 5].map((value) => (
                  <Pressable
                    key={value}
                    accessibilityRole="radio"
                    accessibilityLabel={`${value} yıldız`}
                    accessibilityState={{ checked: rating === value }}
                    hitSlop={5}
                    onPress={() => setRating(value)}
                    style={styles.starButton}
                  >
                    <AppIcon name="star" size={29} color={value <= rating ? colors.primaryDark : '#C8D0D5'} />
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>KONU</Text>
              <View style={styles.categories}>
                {categories.map((item) => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: category === item.id }}
                    onPress={() => setCategory(item.id)}
                    style={[styles.category, category === item.id && styles.categorySelected]}
                  >
                    <Text style={[styles.categoryText, category === item.id && styles.categoryTextSelected]}>{item.label}</Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>KISA YORUM · İSTEĞE BAĞLI</Text>
              <TextInput
                value={comment}
                onChangeText={setComment}
                maxLength={500}
                multiline
                placeholder="Neyi sevdin, neyi geliştirelim?"
                placeholderTextColor={colors.subtle}
                style={styles.input}
              />
              <Text style={styles.counter}>{comment.length}/500</Text>
              <View style={styles.rewardStrip}>
                <AppIcon name="gift" size={17} color={colors.ink} />
                <Text style={styles.rewardStripText}>İlk gönderimde 250.000 ₺ + 50 XP</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Geri bildirimi gönder"
                disabled={!rating || !category || busy}
                onPress={() => { void submit(); }}
                style={[styles.primaryButton, (!rating || !category || busy) && styles.buttonDisabled]}
              >
                <Text style={styles.primaryButtonText}>{busy ? 'GÖNDERİLİYOR…' : 'GÖNDER VE ÖDÜLÜ AL'}</Text>
              </Pressable>
              <Text style={styles.policyText}>Bu ödül oyun içi geri bildirim içindir. Mağaza puanından bağımsızdır.</Text>
            </ScrollView>
          )}
        </View>
      </KeyboardModalFrame>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', padding: spacing.lg, backgroundColor: '#071019CC' },
  card: { maxHeight: '88%', borderRadius: radius.lg, borderWidth: 1, borderColor: '#CED8DD', backgroundColor: colors.surface, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderBottomWidth: 3, borderBottomColor: colors.primary },
  rewardIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  headerCopy: { flex: 1 },
  title: { color: colors.ink, fontSize: 20, fontWeight: '900' },
  subtitle: { color: colors.muted, fontSize: 11, lineHeight: 15, marginTop: 2 },
  close: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  label: { color: colors.brandBlue, fontSize: 9, fontWeight: '900', letterSpacing: 0.8, marginHorizontal: spacing.lg, marginTop: spacing.lg, marginBottom: spacing.sm },
  stars: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.xl },
  starButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  categories: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingHorizontal: spacing.lg },
  category: { minWidth: '46%', flexGrow: 1, alignItems: 'center', paddingVertical: 11, borderWidth: 1, borderColor: colors.border, backgroundColor: '#F7F9FA' },
  categorySelected: { borderColor: colors.brandBlue, backgroundColor: '#EAF4F8' },
  categoryText: { color: colors.muted, fontSize: 11, fontWeight: '800' },
  categoryTextSelected: { color: colors.brandBlue },
  input: { minHeight: 90, marginHorizontal: spacing.lg, padding: spacing.md, borderWidth: 1, borderColor: colors.border, color: colors.ink, backgroundColor: '#FAFBFC', fontSize: 13, textAlignVertical: 'top' },
  counter: { color: colors.subtle, fontSize: 9, textAlign: 'right', marginHorizontal: spacing.lg, marginTop: 4 },
  rewardStrip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, margin: spacing.lg, marginBottom: spacing.md, padding: spacing.md, backgroundColor: '#FFF5C4', borderWidth: 1, borderColor: colors.primary },
  rewardStripText: { color: colors.ink, fontSize: 11, fontWeight: '900' },
  primaryButton: { minHeight: 50, marginHorizontal: spacing.lg, marginBottom: spacing.lg, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue },
  primaryButtonText: { color: colors.surface, fontSize: 11, fontWeight: '900', letterSpacing: 0.4 },
  buttonDisabled: { opacity: 0.42 },
  policyText: { color: colors.muted, fontSize: 9, lineHeight: 13, textAlign: 'center', marginHorizontal: spacing.xl, marginTop: -spacing.sm, marginBottom: spacing.lg },
  successBox: { padding: spacing.xl, alignItems: 'center' },
  successAmount: { color: colors.success, fontSize: 22, fontWeight: '900' },
  successText: { color: colors.muted, fontSize: 11, textAlign: 'center', marginTop: spacing.sm, marginBottom: spacing.xl },
});
