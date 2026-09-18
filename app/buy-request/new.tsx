import { runtimeLocaleTag } from '@/lib/runtimeLocale';

import { useSafeRouter } from '@/lib/navigation';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { colors, radius, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { vehicleCatalog, vehicleColors } from '@/data/catalog';
import { VehicleColor } from '@/types/vehicle';
import { useBuyRequestMutations } from '@/hooks/api';
import { GuideKeyboardSafeForm, GuideTarget } from '@/components/tutorial/GuideTargets';
import { KeyboardSafeFooter } from '@/components/ui/keyboard-safe-layout';
import { errorMessage } from '@/lib/errors';

export default function NewBuyRequestScreen() {
  const router = useSafeRouter();
  const { createBuyRequest: create } = useBuyRequestMutations();

  const [open, setOpen] = useState<'brand' | 'model' | null>('brand');
  const [brand, setBrand] = useState<string | undefined>();
  const [model, setModel] = useState<string | undefined>();
  const [minYear, setMinYear] = useState('');
  const [maxYear, setMaxYear] = useState('');
  const [maxMileage, setMaxMileage] = useState('');
  const [budget, setBudget] = useState('');
  const [note, setNote] = useState('');
  const [color, setColor] = useState<VehicleColor>('graphite');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const brandObj = vehicleCatalog.find((b) => b.name === brand);
  const models = brandObj?.models ?? [];
  const modelObj = models.find((m) => m.name === model);
  const category = modelObj?.category ?? 'automobile';

  const submit = async () => {
    setError(null);
    const b = Number(budget);
    if (!b || b <= 0) { setError('Geçerli bir bütçe girin.'); return; }
    if ((minYear && maxYear) && Number(minYear) > Number(maxYear)) { setError('Yıl aralığı geçersiz.'); return; }
    setBusy(true);
    try {
      await create({
        brand: brand || undefined,
        model: model || undefined,
        minYear: minYear ? Number(minYear) : undefined,
        maxYear: maxYear ? Number(maxYear) : undefined,
        maxMileage: maxMileage ? Number(maxMileage) : undefined,
        maxPrice: b,
        note: note.trim() || undefined,
      });
      router.back();
    } catch (e) {
      setError(errorMessage(e, 'Talep yayınlanamadı. Lütfen tekrar dene.'));
    } finally {
      setBusy(false);
    }
  };

  const criteria = [
    brand ? (model ? `${brand} ${model}` : `${brand} · tüm modeller`) : 'Marka/model farketmez',
    minYear || maxYear ? `${minYear || '…'}–${maxYear || '…'} model` : null,
    maxMileage ? `≤ ${new Intl.NumberFormat(runtimeLocaleTag()).format(Number(maxMileage))} km` : null,
  ].filter(Boolean) as string[];

  return (
    <View style={styles.screen}>
      <MarketHeader title="Alım Talebi Oluştur" compact onBack={() => router.back()} />
      <GuideKeyboardSafeForm contentPadding={false} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.intro}>Aramak istediğin aracı seç. Talebini yayınlayınca uygun araç sahibi oyuncular sana teklif verebilir.</Text>

        {/* Marka */}
        <GuideTarget id="buy-request.criteria"><Accordion title="Marka" summary={brand ?? 'Marka seç'} open={open === 'brand'} onToggle={() => setOpen(open === 'brand' ? null : 'brand')}>
          <Options options={vehicleCatalog.map((b) => b.name)} value={brand} onChange={(v) => { setBrand(v); setModel(undefined); setOpen('model'); }} />
        </Accordion></GuideTarget>

        {/* Model */}
        <Accordion title="Model" summary={model ?? (brand ? 'Model seç' : 'Önce marka seç')} open={open === 'model'} onToggle={() => setOpen(open === 'model' ? null : 'model')}>
          {models.length ? (
            <Options options={models.map((m) => m.name)} value={model} onChange={(v) => { setModel(v); setOpen(null); }} />
          ) : (
            <Text style={styles.optionEmpty}>Model için önce marka seçin.</Text>
          )}
        </Accordion>

        {/* Kriterler */}
        <Text style={styles.groupLabel}>KRİTERLER</Text>
        <View style={styles.rangeRow}>
          <Field label="MIN YIL" value={minYear} onChange={setMinYear} placeholder="2016" />
          <Field label="MAX YIL" value={maxYear} onChange={setMaxYear} placeholder="2025" />
        </View>
        <Field label="MAX KİLOMETRE" value={maxMileage} onChange={setMaxMileage} placeholder="150000" />
        <Field label="BÜTÇE (max fiyat)" value={budget} onChange={setBudget} placeholder="0" big />
        <Text style={styles.groupLabel}>NOT (opsiyonel)</Text>
        <TextInput value={note} onChangeText={setNote} placeholder="Aradığın araç hakkında kısa not" placeholderTextColor={colors.subtle} style={styles.noteInput} multiline />

        {/* Önizleme rengi */}
        <Text style={styles.groupLabel}>ÖNİZLEME RENGİ</Text>
        <View style={styles.colorRow}>
          {vehicleColors.map((c) => (
            <Pressable key={c.value} accessibilityLabel={c.label} onPress={() => setColor(c.value)} style={[styles.colorChip, color === c.value && styles.colorChipActive]}>
              <Text style={[styles.colorChipText, color === c.value && styles.colorChipTextActive]}>{c.label}</Text>
            </Pressable>
          ))}
        </View>

        {/* İlan Önizleme */}
        <Text style={styles.groupLabel}>İLAN ÖNİZLEME</Text>
        <View style={styles.previewCard}>
          <View style={styles.previewMedia}>
            {brand ? (
              <VehiclePhoto label={model || brand} />
            ) : (
              <View style={styles.previewPlaceholder}><AppIcon name="rare" size={26} color={colors.subtle} /><Text style={styles.previewPlaceholderText}>Marka seç, önizleme burada</Text></View>
            )}
            <View style={styles.wantedBadge}><Text style={styles.wantedBadgeText}>ARANIYOR</Text></View>
          </View>
          <View style={styles.previewBody}>
            <Text style={styles.previewTitle} numberOfLines={1}>{brand ? (model ? `${brand} ${model}` : brand) : 'Araç seçilmedi'}</Text>
            {criteria.slice(1).length ? <Text style={styles.previewMeta}>{criteria.slice(1).join(' · ')}</Text> : <Text style={styles.previewMeta}>Kriter belirtilmedi</Text>}
            <View style={styles.previewFooter}>
              <Text style={styles.previewBudgetLabel}>BÜTÇE</Text>
              <Text style={styles.previewBudget}>{budget ? formatPrice(Number(budget)) : '—'}</Text>
            </View>
            {note.trim() ? <Text style={styles.previewNote}>“{note.trim()}”</Text> : null}
          </View>
        </View>

      </GuideKeyboardSafeForm>

      <KeyboardSafeFooter style={styles.bottomBar} contentStyle={styles.bottomBarContent}>
        {error ? <Text accessibilityRole="alert" style={styles.footerError}>{error}</Text> : null}
        <GuideTarget id="buy-request.publish"><Pressable accessibilityLabel="Talebi yayınla" disabled={busy} onPress={submit} style={[styles.publish, busy && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.publishText}>Talebi Yayınla</Text>}
        </Pressable></GuideTarget>
      </KeyboardSafeFooter>
    </View>
  );
}

function Accordion({ title, summary, open, onToggle, children }: { title: string; summary: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <View style={styles.accordion}>
      <Pressable accessibilityLabel={`${title} seçimini aç/kapat`} onPress={onToggle} style={styles.accHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.accTitle}>{title.toLocaleUpperCase(runtimeLocaleTag())}</Text>
          <Text style={styles.accSummary}>{summary}</Text>
        </View>
        <Text style={styles.caret}>{open ? '▴' : '▾'}</Text>
      </Pressable>
      {open ? <View style={styles.accBody}>{children}</View> : null}
    </View>
  );
}

function Options({ options, value, onChange }: { options: string[]; value?: string; onChange: (v: string) => void }) {
  return (
    <View style={styles.optionList}>
      {options.map((o) => (
        <Pressable key={o} accessibilityLabel={o} onPress={() => onChange(o)} style={styles.optionRow}>
          <View style={styles.radio}>{value === o ? <View style={styles.radioDot} /> : null}</View>
          <Text style={styles.optionLabel}>{o}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Field({ label, value, onChange, placeholder, big }: { label: string; value: string; onChange: (v: string) => void; placeholder: string; big?: boolean }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={(t) => onChange(t.replace(/[^0-9]/g, ''))}
        keyboardType="number-pad"
        returnKeyType="done"
        placeholder={placeholder}
        placeholderTextColor={colors.subtle}
        style={[styles.input, big && styles.inputBig]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 120 },
  intro: { color: colors.muted, fontSize: 10, lineHeight: 15, marginBottom: spacing.md },
  accordion: { marginTop: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  accHeader: { minHeight: 54, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg },
  accTitle: { color: colors.ink, fontSize: 9, fontWeight: '900', letterSpacing: 0.6 },
  accSummary: { color: colors.muted, fontSize: 10, marginTop: 4, fontWeight: '700' },
  caret: { color: colors.brandBlue, fontSize: 14, fontWeight: '900', paddingLeft: spacing.md },
  accBody: { borderTopWidth: 1, borderTopColor: '#EEEEEE' },
  optionList: {},
  optionRow: { minHeight: 42, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderBottomColor: '#EEEEEE' },
  radio: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brandBlue },
  optionLabel: { flex: 1, color: colors.text, fontSize: 11, fontWeight: '700', marginLeft: spacing.sm },
  optionEmpty: { color: colors.muted, fontSize: 9, padding: spacing.lg, textAlign: 'center' },
  groupLabel: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 0.6, marginTop: spacing.xl, marginBottom: spacing.sm },
  rangeRow: { flexDirection: 'row', gap: spacing.sm },
  fieldLabel: { color: colors.muted, fontSize: 8, fontWeight: '900', letterSpacing: 0.4, marginBottom: 4 },
  input: { minHeight: 46, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.ink, fontSize: 13, fontWeight: '700', marginBottom: spacing.sm },
  inputBig: { minHeight: 52, fontSize: 18, fontWeight: '900' },
  noteInput: { minHeight: 60, paddingHorizontal: spacing.md, paddingTop: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.ink, fontSize: 12, textAlignVertical: 'top' },
  colorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  colorChip: { paddingHorizontal: 10, height: 32, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  colorChipActive: { borderColor: colors.brandBlue, backgroundColor: '#EEF5F8' },
  colorChipText: { color: colors.muted, fontSize: 8, fontWeight: '700' },
  colorChipTextActive: { color: colors.brandBlue, fontWeight: '900' },
  previewCard: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  previewMedia: { height: 200, backgroundColor: '#E9EBEE', position: 'relative' },
  previewPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  previewPlaceholderText: { color: colors.subtle, fontSize: 9, fontWeight: '700' },
  wantedBadge: { position: 'absolute', left: spacing.md, top: spacing.md, paddingHorizontal: 8, paddingVertical: 5, backgroundColor: colors.brandBlue },
  wantedBadgeText: { color: colors.surface, fontSize: 8, fontWeight: '900', letterSpacing: 0.6 },
  previewBody: { padding: spacing.md },
  previewTitle: { color: colors.ink, fontSize: 15, fontWeight: '900' },
  previewMeta: { color: colors.muted, fontSize: 10, marginTop: 4, fontWeight: '600' },
  previewFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.md, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
  previewBudgetLabel: { color: colors.subtle, fontSize: 8, fontWeight: '900', letterSpacing: 0.5 },
  previewBudget: { color: colors.brandBlue, fontSize: 18, fontWeight: '900' },
  previewNote: { color: colors.muted, fontSize: 10, fontStyle: 'italic', marginTop: spacing.sm },
  footerError: { color: colors.danger, fontSize: 11, lineHeight: 16, fontWeight: '700', paddingBottom: spacing.sm },
  bottomBar: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
  bottomBarContent: { paddingHorizontal: spacing.md, paddingTop: spacing.md },
  publish: { minHeight: 52, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue },
  publishText: { color: colors.surface, fontSize: 13, fontWeight: '900', letterSpacing: 0.5 },
});
