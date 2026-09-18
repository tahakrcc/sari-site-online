import { runtimeLocaleTag } from '@/lib/runtimeLocale';

import { useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';

import { AppIcon } from '@/components/ui/AppIcon';
import { colors, spacing } from '@/constants/theme';
import { districtsFor, formatLocation, provinces } from '@/data/locations';

type Props = {
  value?: string;
  onChange: (location: string) => void;
  label?: string;
  accessibilityLabel?: string;
  provinceOnly?: boolean;
  placeholder?: string;
};

export function LocationPicker({ value, onChange, label = 'KONUM', accessibilityLabel = 'Konum seç', provinceOnly = false, placeholder = 'İl ve ilçe seç' }: Props) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<'province' | 'district'>('province');
  const [province, setProvince] = useState('');
  const [query, setQuery] = useState('');

  const districts = useMemo(() => districtsFor(province), [province]);
  const filteredProvinces = useMemo(() => {
    const q = query.trim().toLocaleLowerCase(runtimeLocaleTag());
    return q ? provinces.filter((p) => p.toLocaleLowerCase(runtimeLocaleTag()).includes(q)) : provinces;
  }, [query]);
  const filteredDistricts = useMemo(() => {
    const q = query.trim().toLocaleLowerCase(runtimeLocaleTag());
    return q ? districts.filter((district) => district.toLocaleLowerCase(runtimeLocaleTag()).includes(q)) : districts;
  }, [districts, query]);

  const openPicker = () => { setStep('province'); setProvince(''); setQuery(''); setOpen(true); };
  const pickProvince = (p: string) => {
    setProvince(p);
    if (provinceOnly) {
      onChange(formatLocation(p));
      setOpen(false);
      return;
    }
    const list = districtsFor(p);
    if (list.length) { setStep('district'); setQuery(''); }
    else { onChange(formatLocation(p)); setOpen(false); }
  };
  const pickDistrict = (d?: string) => { onChange(formatLocation(province, d)); setOpen(false); };

  return (
    <View>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={openPicker} style={styles.field}>
        <AppIcon name="location" size={16} color={colors.brandBlue} />
        <Text style={[styles.fieldText, !value && styles.placeholder]}>{value || placeholder}</Text>
        <AppIcon name="right" size={14} color={colors.subtle} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior="padding" automaticOffset style={styles.overlay}>
          <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
            <View style={styles.header}>
              {step === 'district' ? <Pressable accessibilityRole="button" accessibilityLabel="İl seçimine dön" onPress={() => setStep('province')} style={styles.back}><AppIcon name="back" size={18} color={colors.surface} /></Pressable> : null}
              <Text style={styles.headerTitle}>{step === 'province' ? 'İl Seç' : `${province} · İlçe Seç`}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Kapat" onPress={() => setOpen(false)}><Text style={styles.close}>Kapat</Text></Pressable>
            </View>
            <View style={styles.search}><AppIcon name="search" size={15} color={colors.muted} /><TextInput accessibilityLabel={step === 'province' ? 'İl ara' : 'İlçe ara'} value={query} onChangeText={setQuery} returnKeyType="done" placeholder={step === 'province' ? 'İl ara' : 'İlçe ara'} placeholderTextColor={colors.subtle} style={styles.searchInput} /></View>
            <ScrollView contentContainerStyle={styles.list} keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} keyboardShouldPersistTaps="handled">
              {step === 'province'
                ? filteredProvinces.map((p) => <Pressable accessibilityRole="button" key={p} accessibilityLabel={`${p} ili`} onPress={() => pickProvince(p)} style={styles.row}><Text style={styles.rowText}>{p}</Text><AppIcon name="right" size={13} color={colors.subtle} /></Pressable>)
                : [<Pressable accessibilityRole="button" key="__all" accessibilityLabel={`${province} tümü`} onPress={() => pickDistrict(undefined)} style={styles.row}><Text style={[styles.rowText, styles.allText]}>Tüm {province}</Text></Pressable>,
                   ...filteredDistricts.map((d) => <Pressable accessibilityRole="button" key={d} accessibilityLabel={`${d} ilçesi`} onPress={() => pickDistrict(d)} style={styles.row}><Text style={styles.rowText}>{d}</Text></Pressable>)]}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.muted, fontSize: 9, fontWeight: '700', letterSpacing: 0.7, marginTop: spacing.md, marginBottom: 6 },
  field: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  fieldText: { flex: 1, color: colors.ink, fontSize: 12, fontWeight: '700' },
  placeholder: { color: colors.subtle, fontWeight: '400' },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { maxHeight: '80%', backgroundColor: colors.background },
  header: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, borderBottomWidth: 3, borderBottomColor: colors.primary, backgroundColor: '#2D2D2D' },
  back: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, color: colors.surface, fontSize: 14, fontWeight: '900' },
  close: { color: '#BDBDBD', fontSize: 11, fontWeight: '700' },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, margin: spacing.md, marginBottom: 0, paddingHorizontal: spacing.md, minHeight: 44, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  searchInput: { flex: 1, height: '100%', color: colors.text, fontSize: 12 },
  list: { padding: spacing.md },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, borderBottomWidth: 1, borderBottomColor: '#EEEEEE' },
  rowText: { color: colors.text, fontSize: 12, fontWeight: '600' },
  allText: { color: colors.brandBlue, fontWeight: '800' },
});
