import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { AppModal as Modal } from '@/components/ui/AppModal';
import { ModalScrollArea } from '@/components/ui/ModalScrollArea';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors } from '@/constants/theme';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { AppIcon } from '@/components/ui/AppIcon';
import { targetPricePercent } from '@/shared/brandMarketDynamics';

const priceText = (value: number) => new Intl.NumberFormat('tr-TR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
}).format(value);

const parsePrice = (value: string) => {
  const compact = value.trim().replace(/\s/g, '');
  const lastDot = compact.lastIndexOf('.');
  const dotLooksDecimal = !compact.includes(',') && lastDot >= 0 && compact.length - lastDot - 1 <= 2;
  const normalized = compact.includes(',')
    ? compact.replace(/\./g, '').replace(',', '.')
    : dotLooksDecimal
      ? compact
      : compact.replace(/\./g, '');
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : NaN;
};

export function BrandPriceAlertModal({
  visible,
  brand,
  currentPrice,
  initialTarget,
  busy,
  onClose,
  onSave,
}: {
  visible: boolean;
  brand: string;
  currentPrice: number;
  initialTarget?: number | null;
  busy: boolean;
  onClose: () => void;
  onSave: (targetPrice: number) => void;
}) {
  const [value, setValue] = useState('');
  useEffect(() => {
    if (visible) setValue(priceText(initialTarget ?? currentPrice));
  }, [visible, initialTarget, currentPrice]);
  const target = useMemo(() => parsePrice(value), [value]);
  const difference = targetPricePercent(currentPrice, target);
  const valid = difference !== null && target > 0 && Math.abs(difference) >= 0.001;
  const direction = (difference ?? 0) >= 0 ? 'yükseldiğinde' : 'düştüğünde';
  const differenceText = difference === null ? '—' : `${difference >= 0 ? '+' : ''}${difference.toFixed(2).replace('.', ',')}%`;

  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
    <ModalScrollArea keyboard style={styles.backdrop}>
      <Pressable accessibilityLabel="Fiyat alarmını kapat" onPress={onClose} style={StyleSheet.absoluteFill} />
      <View style={styles.sheet} accessibilityViewIsModal>
        <View style={styles.handle} />
        <View style={styles.heading}>
          <View style={styles.icon}><AppIcon name="bell" size={21} color={colors.ink} /></View>
          <View style={styles.headingCopy}><Text accessibilityRole="header" style={styles.title}>Fiyat alarmı</Text><Text style={styles.subtitle}>{brand} için hedef fiyat belirle.</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Kapat" onPress={onClose} style={styles.close}><AppIcon name="close" size={19} color={colors.ink} /></Pressable>
        </View>
        <View style={styles.current}><Text style={styles.currentLabel}>GÜNCEL FİYAT</Text><Text style={styles.currentValue}>{priceText(currentPrice)} ₺</Text></View>
        <Text style={styles.label}>HEDEF FİYAT</Text>
        <TextInput accessibilityLabel="Bildirim hedef fiyatı" keyboardType="decimal-pad" value={value} onChangeText={setValue} selectTextOnFocus style={styles.input} />
        <View style={[styles.percentCard, difference !== null && difference < 0 ? styles.percentDown : styles.percentUp]}>
          <Text style={styles.percentLabel}>Güncel fiyata göre</Text>
          <Text style={[styles.percentValue, { color: (difference ?? 0) >= 0 ? colors.success : colors.danger }]}>{differenceText}</Text>
        </View>
        <Text style={styles.explanation}>{valid ? `Fiyat ${priceText(target)} ₺ seviyesine ${direction} bir kez bildirim gönderilir.` : 'Hedef fiyat güncel fiyattan farklı olmalı.'}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Fiyat alarmını kaydet" disabled={!valid || busy} onPress={() => onSave(target)} style={[styles.save, (!valid || busy) && styles.disabled]}><Text style={styles.saveText}>{busy ? 'KAYDEDİLİYOR…' : 'ALARMI KAYDET'}</Text></Pressable>
      </View>
    </ModalScrollArea>
  </Modal>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#071019B8' },
  dismiss: { flex: 1 },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 30 },
  handle: { width: 38, height: 4, borderRadius: 2, backgroundColor: '#CBD5DA', alignSelf: 'center', marginBottom: 14 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  icon: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  headingCopy: { flex: 1 }, title: { color: colors.ink, fontSize: 21, fontWeight: '900' }, subtitle: { color: colors.muted, fontSize: 11, marginTop: 2 },
  close: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#F0F3F5', alignItems: 'center', justifyContent: 'center' },
  current: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, padding: 14, borderRadius: 10, backgroundColor: '#F2F6F7' },
  currentLabel: { color: colors.muted, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 }, currentValue: { color: colors.ink, fontSize: 17, fontWeight: '900' },
  label: { color: colors.brandBlue, fontSize: 9, fontWeight: '900', letterSpacing: 0.8, marginTop: 19, marginBottom: 7 },
  input: { minHeight: 54, borderWidth: 1, borderColor: '#C9D1D6', borderRadius: 9, paddingHorizontal: 14, color: colors.ink, fontSize: 22, fontWeight: '900' },
  percentCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 9, paddingHorizontal: 13, paddingVertical: 11, borderRadius: 9 },
  percentUp: { backgroundColor: '#E8F7F1' }, percentDown: { backgroundColor: '#FFF0F1' },
  percentLabel: { color: colors.muted, fontSize: 11, fontWeight: '700' }, percentValue: { fontSize: 16, fontWeight: '900' },
  explanation: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 11 },
  save: { minHeight: 52, backgroundColor: colors.brandBlue, borderRadius: 9, alignItems: 'center', justifyContent: 'center', marginTop: 19 },
  saveText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' }, disabled: { opacity: 0.42 },
});
