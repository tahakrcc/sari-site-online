import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useMutation } from 'convex/react';
import * as Haptics from 'expo-haptics';

import { api } from '@/convex/_generated/api';
import { AppModal as Modal } from '@/components/ui/AppModal';
import { KeyboardSafeForm } from '@/components/ui/keyboard-safe-layout';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { errorMessage } from '@/lib/errors';
import { TK_TOKENS_PER_SEAL } from '@/shared/tkSealExchange';

const sealIcon = require('@/assets/images/currencies/tk-weekly-seal.png');
const tokenIcon = require('@/assets/images/currencies/tk-token.png');

type Props = {
  visible: boolean;
  seals: number;
  balance: number;
  neededTokens?: number;
  onClose: () => void;
  onFindMissions?: () => void;
};

export function SealExchangeModal({ visible, seals, balance, neededTokens, onClose, onFindMissions }: Props) {
  const exchangeSeal = useMutation(api.weeklyBrandMissions.exchangeSeal);
  const [input, setInput] = useState('1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const wasVisible = useRef(false);
  const locked = useRef(false);
  const count = Number(input);
  const valid = /^[1-9]\d*$/.test(input) && Number.isSafeInteger(count) && count <= seals;
  const tokens = valid ? count * TK_TOKENS_PER_SEAL : 0;
  const remaining = neededTokens === undefined ? 0 : Math.max(0, neededTokens - balance - tokens);
  const validationMessage = seals < 1 ? 'Çevrilecek mühürün yok.'
    : input && !valid ? `1 ile ${seals} arasında tam sayı gir.` : '';

  useEffect(() => {
    if (visible && !wasVisible.current) {
      const shortage = Math.max(0, (neededTokens ?? 0) - balance);
      const suggested = shortage ? Math.ceil(shortage / TK_TOKENS_PER_SEAL) : 1;
      setInput(String(Math.max(1, Math.min(seals, suggested))));
      setError('');
    }
    wasVisible.current = visible;
  }, [visible, seals, balance, neededTokens]);

  const close = () => { if (!locked.current) onClose(); };
  const submit = async () => {
    if (locked.current) return;
    if (!valid || !Number.isSafeInteger(tokens)) {
      setError(seals < 1 ? 'Çevrilecek mühürün yok.' : `1 ile ${seals} arasında tam sayı gir.`);
      return;
    }
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await exchangeSeal({ count });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      onClose();
      Alert.alert('Dönüşüm tamamlandı', `${count} mühür → ${result.tokens} TK Jetonu. Kalan mühür: ${result.seals}.`);
    } catch (cause) {
      setError(errorMessage(cause, 'Mühürler çevrilemedi. Tekrar dene.'));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  return <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
    <View style={styles.overlay}>
      <KeyboardSafeForm contentPadding={false} containerStyle={styles.safe} contentContainerStyle={styles.content}
        safeAreaEdges={['top', 'left', 'right', 'bottom']} showKeyboardToolbar>
        <View accessibilityViewIsModal style={styles.card}>
          <Text style={styles.eyebrow}>TK JETONU</Text>
          <Text style={styles.title}>Mühürlerini çevir</Text>
          <Text style={styles.description}>Kaç mühür çevireceğini seç. Bazı koleksiyon araçları mühür ister; dönüşüm geri alınamaz.</Text>
          {neededTokens !== undefined ? <View style={styles.shortage}>
            <Text style={styles.shortageLabel}>Sandık fiyatı {neededTokens} · Bakiyen {balance}</Text>
            <Text style={styles.shortageValue}>{Math.max(0, neededTokens - balance)} jeton eksik</Text>
          </View> : null}
          <View style={styles.rate}><Image source={sealIcon} style={styles.sealIcon} resizeMode="contain" />
            <Text style={styles.rateText}>1 mühür</Text><Text style={styles.rateArrow}>→</Text>
            <Image source={tokenIcon} style={styles.tokenIcon} /><Text style={styles.rateText}>{TK_TOKENS_PER_SEAL} jeton</Text></View>
          <Text style={styles.inputLabel}>ÇEVRİLECEK MÜHÜR · ELİNDE {seals}</Text>
          <View style={styles.counter}>
            <Pressable accessibilityRole="button" accessibilityLabel="Mühür sayısını azalt" disabled={busy || count <= 1}
              onPress={() => setInput(String(Math.max(1, (valid ? count : 1) - 1)))} style={styles.step}><Text style={styles.stepText}>−</Text></Pressable>
            <TextInput accessibilityLabel="Çevrilecek mühür sayısı" value={input}
              onChangeText={value => { setInput(value.replace(/[^0-9]/g, '')); setError(''); }}
              keyboardType="number-pad" returnKeyType="done" onSubmitEditing={() => void submit()}
              maxLength={8} selectTextOnFocus style={styles.input} />
            <Pressable accessibilityRole="button" accessibilityLabel="Mühür sayısını artır" disabled={busy || count >= seals}
              onPress={() => setInput(String(Math.min(seals, (valid ? count : 0) + 1)))} style={styles.step}><Text style={styles.stepText}>+</Text></Pressable>
          </View>
          <View style={styles.result}><Text style={styles.resultLabel}>KAZANACAĞIN</Text>
            <View style={styles.resultAmount}><Image source={tokenIcon} style={styles.resultIcon} /><Text style={styles.resultValue}>{tokens}</Text></View></View>
          {neededTokens !== undefined && valid ? <Text style={styles.remaining}>{remaining > 0 ? `Dönüşümden sonra ${remaining} jeton daha gerekecek.` : 'Dönüşümden sonra bu sandığa jetonun yetecek.'}</Text> : null}
          {error || validationMessage ? <Text style={styles.error}>{error || validationMessage}</Text> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={`${count || 0} mührü ${tokens} TK Jetonuna çevir`}
            disabled={!valid || busy} onPress={() => void submit()} style={[styles.confirm, (!valid || busy) && styles.disabled]}>
            <Text style={styles.confirmText}>{busy ? 'ÇEVRİLİYOR…' : `${tokens} JETON KAZAN`}</Text>
          </Pressable>
          {seals < 1 && onFindMissions ? <Pressable accessibilityRole="button" onPress={() => { close(); onFindMissions(); }} style={styles.cancel}>
            <Text style={styles.cancelText}>Mühür görevlerine git</Text></Pressable> : null}
          <Pressable accessibilityRole="button" onPress={close} style={styles.cancel}><Text style={styles.cancelText}>Vazgeç</Text></Pressable>
        </View>
      </KeyboardSafeForm>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: '#07110FCC' }, safe: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', padding: 18 },
  card: { width: '100%', maxWidth: 420, alignSelf: 'center', borderRadius: 14, backgroundColor: '#F8F5EB', padding: 20, gap: 10 },
  eyebrow: { color: '#9B7125', fontSize: 10, fontWeight: '900', letterSpacing: 1.6 },
  title: { color: '#142C27', fontSize: 23, fontWeight: '900' },
  description: { color: '#66716B', fontSize: 12, lineHeight: 18 },
  shortage: { backgroundColor: '#EFE5CC', borderRadius: 8, padding: 10, gap: 3 },
  shortageLabel: { color: '#5A625D', fontSize: 11 }, shortageValue: { color: '#7B5618', fontSize: 13, fontWeight: '900' },
  rate: { marginTop: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 8,
    backgroundColor: '#EDE9DC', borderRadius: 8 },
  sealIcon: { width: 27, height: 27 }, tokenIcon: { width: 26, height: 26 },
  rateText: { color: '#183E34', fontSize: 12, fontWeight: '800' }, rateArrow: { color: '#A77A2D', fontSize: 16, fontWeight: '900', marginHorizontal: 3 },
  inputLabel: { color: '#687069', fontSize: 10, fontWeight: '900', letterSpacing: 0.8, marginTop: 7 },
  counter: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  step: { width: 48, height: 48, borderWidth: 1, borderColor: '#CBBE9D', borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  stepText: { color: '#193F33', fontSize: 25, fontWeight: '700' },
  input: { flex: 1, minWidth: 0, height: 48, borderWidth: 1, borderColor: '#CBBE9D', borderRadius: 8,
    backgroundColor: '#FFFFFF', textAlign: 'center', fontSize: 20, fontWeight: '900', color: '#173A32' },
  result: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#DDD4C0', paddingTop: 12 },
  resultLabel: { color: '#64716A', fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  resultAmount: { flexDirection: 'row', alignItems: 'center', gap: 4 }, resultIcon: { width: 27, height: 27 },
  resultValue: { color: '#12583F', fontSize: 20, fontWeight: '900' }, remaining: { color: '#5D6A60', fontSize: 11, lineHeight: 16 },
  error: { color: '#B53F3F', fontSize: 11, fontWeight: '800' },
  confirm: { minHeight: 48, backgroundColor: '#143E32', borderRadius: 7, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  disabled: { opacity: 0.42 }, confirmText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  cancel: { minHeight: 36, alignItems: 'center', justifyContent: 'center' }, cancelText: { color: '#5A6760', fontSize: 12, fontWeight: '800' },
});
