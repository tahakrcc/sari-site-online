import { AppModal as Modal } from '@/components/ui/AppModal';
import { KeyboardSafeForm } from '@/components/ui/keyboard-safe-layout';
import { KeyboardModalFrame } from '@/components/ui/KeyboardModalFrame';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useMutation, useQuery } from 'convex/react';
import { useSafeRouter } from '@/lib/navigation';
import { api } from '@/convex/_generated/api';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { colors, spacing } from '@/constants/theme';
import { vehicleCatalog } from '@/data/catalog';
import { formatPrice } from '@/data/mock';
import { usePlayerStore } from '@/store/player';
import { errorMessage } from '@/lib/errors';
import { wantedPriceRange } from '@/shared/wantedPricing';

export default function NewWantedScreen() {
  const router = useSafeRouter();
  const player = usePlayerStore(state => state.player);
  const create = useMutation(api.wantedRequests.create);
  const [brand, setBrand] = useState('');
  const [brandPickerOpen, setBrandPickerOpen] = useState(false);
  const [brandSearch, setBrandSearch] = useState('');
  const [model, setModel] = useState('');
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState('');
  const [price, setPrice] = useState('');
  const [maxMileage, setMaxMileage] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const chosen = vehicleCatalog.find(row => row.name === brand);
  const chosenModel = chosen?.models.find(row => row.name === model);
  const serverRange = useQuery(api.wantedRequests.priceRange, brand && model ? { brand, model } : 'skip');
  const range = serverRange ?? (chosenModel ? { marketValue: chosenModel.baseMarketValue, ...wantedPriceRange(chosenModel.baseMarketValue) } : null);
  const filteredBrands = vehicleCatalog.filter(row => row.name.toLocaleLowerCase('tr-TR').includes(brandSearch.trim().toLocaleLowerCase('tr-TR')));
  const filteredModels = (chosen?.models ?? []).filter(row => row.name.toLocaleLowerCase('tr-TR').includes(modelSearch.trim().toLocaleLowerCase('tr-TR')));
  const amount = Number(price);
  const publish = async () => {
    if (!brand || !model) { setError('Marka ve model seç.'); return; }
    if (!Number.isSafeInteger(amount) || amount <= 0) { setError('Geçerli bir alım fiyatı gir.'); return; }
    if (!range || serverRange === undefined) { setError('Piyasa değeri doğrulanıyor. Birazdan tekrar dene.'); return; }
    if (amount < range.min || amount > range.max) { setError(`Fiyat ${formatPrice(range.min)}–${formatPrice(range.max)} arasında olmalı.`); return; }
    if (maxMileage && (!Number.isInteger(Number(maxMileage)) || Number(maxMileage) < 0)) { setError('Geçerli bir kilometre sınırı gir veya alanı boş bırak.'); return; }
    setBusy(true); setError('');
    try {
      await create({ brand, model, price: amount, priceRangeVersion: 1,
        maxMileage: maxMileage ? Number(maxMileage) : undefined,
        note: note.trim() || undefined });
      router.replace('/wanted' as any);
    } catch (e) { setError(errorMessage(e, 'Talep yayınlanamadı.')); }
    finally { setBusy(false); }
  };
  return <View style={s.screen}>
    <MarketHeader title="Araç Arıyorum" compact onBack={() => router.back()} />
    <KeyboardSafeForm contentPadding={false} contentContainerStyle={s.content} showKeyboardToolbar>
      <Text style={s.title}>Hangi aracı arıyorsun?</Text>
      <Text style={s.desc}>Tek dokunuşla satış fiyatını belirle. Bu tutar talep açıkken bakiyenden ayrılır.</Text>
      <Text style={s.label}>MARKA</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`Marka seçimi, ${brand || 'seçilmedi'}`} onPress={() => { setBrandSearch(''); setBrandPickerOpen(true); }} style={s.brandSelector}><Text style={[s.brandValue, !brand && s.placeholder]}>{brand || 'Marka seç'}</Text><Text style={s.brandAction}>Değiştir ›</Text></Pressable>
      {chosen ? <><Text style={s.label}>MODEL</Text><Pressable accessibilityRole="button" accessibilityLabel={`Model seçimi, ${model || 'seçilmedi'}`} onPress={() => { setModelSearch(''); setModelPickerOpen(true); }} style={s.brandSelector}><Text style={[s.brandValue, !model && s.placeholder]}>{model || 'Model seç'}</Text><Text style={s.brandAction}>Değiştir ›</Text></Pressable></> : null}
      <Text style={s.label}>KİLOMETRE SINIRI · İSTEĞE BAĞLI</Text>
      <TextInput accessibilityLabel="İsteğe bağlı en fazla kilometre" placeholder="Boş bırakırsan kilometre sınırı olmaz" keyboardType="number-pad" value={maxMileage} onChangeText={setMaxMileage} style={s.input} />
      <Text style={s.label}>TEK DOKUNUŞLA ALIM FİYATI</Text>
      {range ? <Text style={s.desc}>Piyasa değeri {formatPrice(range.marketValue)} · İzin verilen aralık %80–%120: {formatPrice(range.min)}–{formatPrice(range.max)}</Text> : null}
      <TextInput accessibilityLabel="Alım fiyatı" placeholder="Örn. 950000" keyboardType="number-pad" value={price} onChangeText={setPrice} style={s.input} />
      <TextInput accessibilityLabel="Talep notu" placeholder="İsteğe bağlı kısa not" value={note} onChangeText={setNote} maxLength={200} style={s.input} />
      <View style={s.summary}><Text style={s.summaryText}>Kullanılabilir para: {formatPrice(player.balance)}</Text><Text style={s.summaryText}>Blokeye alınacak: {amount > 0 ? formatPrice(amount) : '—'}</Text><Text style={s.summaryText}>Talep süresi: 7 gün</Text></View>
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      <Pressable accessibilityRole="button" accessibilityLabel="Alım talebini yayınla" disabled={busy} onPress={publish} style={[s.button, busy && { opacity: 0.6 }]}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={s.buttonText}>Parayı Bloke Et ve Yayınla</Text>}</Pressable>
    </KeyboardSafeForm>
    <Modal visible={brandPickerOpen} transparent animationType="fade" onRequestClose={() => setBrandPickerOpen(false)}><KeyboardModalFrame style={s.overlay}><View style={s.brandPicker}><View style={s.pickerHeader}><View><Text style={s.pickerTitle}>Marka seç</Text><Text style={s.pickerDesc}>Aradığın aracın markasını belirle.</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Marka seçimini kapat" onPress={() => setBrandPickerOpen(false)} style={s.pickerClose}><Text style={s.pickerCloseText}>×</Text></Pressable></View><TextInput accessibilityLabel="Marka ara" placeholder="Marka ara" value={brandSearch} onChangeText={setBrandSearch} style={s.searchInput} /><ScrollView style={s.brandList} keyboardShouldPersistTaps="handled">{filteredBrands.map(row => <Pressable key={row.name} onPress={() => { setBrand(row.name); setModel(''); setBrandPickerOpen(false); }} style={[s.brandOption, brand === row.name && s.brandOptionActive]}><Text style={[s.brandOptionText, brand === row.name && s.brandOptionTextActive]}>{row.name}</Text>{brand === row.name ? <Text style={s.check}>✓</Text> : null}</Pressable>)}{filteredBrands.length === 0 ? <Text style={s.emptySearch}>Aramana uyan marka yok.</Text> : null}</ScrollView></View></KeyboardModalFrame></Modal>
    <Modal visible={modelPickerOpen} transparent animationType="fade" onRequestClose={() => setModelPickerOpen(false)}><KeyboardModalFrame style={s.overlay}><View style={s.brandPicker}><View style={s.pickerHeader}><View><Text style={s.pickerTitle}>Model seç</Text><Text style={s.pickerDesc}>{brand} modellerinden birini seç.</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Model seçimini kapat" onPress={() => setModelPickerOpen(false)} style={s.pickerClose}><Text style={s.pickerCloseText}>×</Text></Pressable></View><TextInput accessibilityLabel="Model ara" placeholder="Model ara" value={modelSearch} onChangeText={setModelSearch} style={s.searchInput} /><ScrollView style={s.brandList} keyboardShouldPersistTaps="handled">{filteredModels.map(row => <Pressable key={row.name} onPress={() => { setModel(row.name); setPrice(String(row.baseMarketValue)); setModelPickerOpen(false); }} style={[s.brandOption, model === row.name && s.brandOptionActive]}><Text style={[s.brandOptionText, model === row.name && s.brandOptionTextActive]}>{row.name}</Text>{model === row.name ? <Text style={s.check}>✓</Text> : null}</Pressable>)}{filteredModels.length === 0 ? <Text style={s.emptySearch}>Aramana uyan model yok.</Text> : null}</ScrollView></View></KeyboardModalFrame></Modal>
  </View>;
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, content: { padding: spacing.lg, paddingBottom: spacing.lg },
  title: { fontSize: 16, fontWeight: '900', color: colors.ink }, desc: { marginTop: 6, color: colors.muted, fontSize: 10, lineHeight: 15 },
  label: { color: colors.brandBlue, fontSize: 9, fontWeight: '900', letterSpacing: 0.8, marginTop: 20, marginBottom: 8 },
  brandSelector: { minHeight: 52, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, brandValue: { color: colors.ink, fontWeight: '800', fontSize: 11 }, placeholder: { color: colors.muted }, brandAction: { color: colors.brandBlue, fontSize: 10, fontWeight: '900' },
  input: { minHeight: 46, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 12, marginBottom: 8, color: colors.ink, fontSize: 12 },
  summary: { backgroundColor: '#EAF4F9', padding: 14, marginTop: 12, gap: 6 }, summaryText: { color: colors.ink, fontSize: 10, fontWeight: '700' },
  error: { color: '#B3261E', fontSize: 10, marginTop: 12 }, button: { minHeight: 50, backgroundColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center', marginTop: 16 }, buttonText: { color: '#fff', fontSize: 10, fontWeight: '900' },
  overlay: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.6)' }, brandPicker: { backgroundColor: colors.surface, padding: 18, maxHeight: '78%' }, pickerHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }, pickerTitle: { fontSize: 16, fontWeight: '900', color: colors.ink }, pickerDesc: { color: colors.muted, fontSize: 10, lineHeight: 15, marginTop: 5 }, pickerClose: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }, pickerCloseText: { color: colors.ink, fontSize: 22, lineHeight: 24 }, searchInput: { minHeight: 46, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 12, marginTop: 16, color: colors.ink, fontSize: 12 }, brandList: { marginTop: 10 }, brandOption: { minHeight: 46, paddingHorizontal: 13, borderBottomWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, brandOptionActive: { backgroundColor: '#EAF4F9' }, brandOptionText: { color: colors.ink, fontSize: 11, fontWeight: '700' }, brandOptionTextActive: { color: colors.brandBlue, fontWeight: '900' }, check: { color: colors.brandBlue, fontSize: 16, fontWeight: '900' }, emptySearch: { color: colors.muted, fontSize: 10, textAlign: 'center', paddingVertical: 24 },
});
