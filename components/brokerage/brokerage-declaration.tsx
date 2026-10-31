import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useConvex, useQuery } from 'convex/react';
import { randomUUID } from 'expo-crypto';
import type { FunctionReturnType } from 'convex/server';
import { api } from '@/convex/_generated/api';
import type { BrokerageSaleClaim } from '@/convex/lib/brokerageSaleClaims';
import { brokerageSalePriceApi } from '@/shared/brokerageSalePriceApi';
import { BodyConditionSelector } from '@/components/vehicle/BodyConditionSelector';
import { useVehicleById } from '@/hooks/useMarketData';
import { createOriginalBodyCondition, type BodyConditionMap } from '@/types/market';
import { vehiclePartLabel } from '@/shared/vehicleParts';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { BrokerageButton as Button, BrokerageCard as Card, brokerageStyles as s } from './brokerage-controls';

type Sale = NonNullable<FunctionReturnType<typeof api.brokerageSales.current>>;
type Field = keyof BrokerageSaleClaim;

function initialClaim(sale: Sale): BrokerageSaleClaim {
  const vehicle = sale.vehicle, known = vehicle.conditionKnown === true;
  return { mileage: vehicle.mileage, damageClass: known ? vehicle.damageClass : null,
    paintedParts: known ? vehicle.paintedParts : null,
    replacedParts: known ? vehicle.replacedParts : null,
    damagedParts: known ? vehicle.damagedParts : null,
    structuralCondition: known ? vehicle.structuralCondition : null,
    airbagStatus: known ? vehicle.airbagStatus : null,
    enginePercent: known ? vehicle.enginePercent : null,
    transmissionPercent: known ? vehicle.transmissionPercent : null };
}

function partsText(parts: string[] | null) {
  return parts === null ? 'Kayıt yok' : parts.length ? parts.map(part => vehiclePartLabel(part)).join(', ') : 'Yok';
}

function claimBodyMap(claim: BrokerageSaleClaim, category?: string): BodyConditionMap {
  const map = createOriginalBodyCondition(category);
  for (const part of claim.paintedParts ?? []) map[part] = 'painted';
  for (const part of claim.replacedParts ?? []) map[part] = 'replaced';
  for (const part of claim.damagedParts ?? []) map[part] = 'damaged';
  return map;
}

function Choice<T extends string | null>({ label, options, value, onChange }:
  { label: string; options: { value: T; label: string }[]; value: T; onChange: (value: T) => void }) {
  return <View style={styles.field}><Text style={s.label}>{label}</Text><View style={styles.choices}>
    {options.map(option => <Pressable key={option.label} accessibilityRole="radio"
      accessibilityLabel={`${label}: ${option.label}`} accessibilityState={{ selected: option.value === value }}
      onPress={() => onChange(option.value)} style={[styles.choice, option.value === value && styles.choiceSelected]}>
      <Text style={[styles.choiceText, option.value === value && styles.choiceTextSelected]}>{option.label}</Text>
    </Pressable>)}
  </View></View>;
}

export function BrokerageDeclaration({ sale, online }: { sale: Sale; online: boolean }) {
  const convex = useConvex();
  const vehicle = useVehicleById(sale.vehicleGameId);
  const category = vehicle?.category;
  const latest = useQuery(api.brokerageSales.currentDeclaration, { sessionId: sale.id });
  const price = useQuery(brokerageSalePriceApi.current, { sessionId: sale.id });
  const [claim, setClaim] = useState<BrokerageSaleClaim>(() => initialClaim(sale));
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(true);
  const [notice, setNotice] = useState('');
  const [truthOpen, setTruthOpen] = useState(false);
  const appliedRevision = useRef<string | null>(null);
  const pendingRequestId = useRef<string | null>(null);
  useEffect(() => {
    if (latest === undefined) return;
    const stamp = `${sale.id}:${latest?.claimRevision ?? 0}`;
    if (appliedRevision.current === stamp) return;
    appliedRevision.current = stamp;
    setClaim(latest?.claim ?? initialClaim(sale));
  }, [sale.id, latest?.claimRevision, latest]);
  const update = <K extends Field>(field: K, value: BrokerageSaleClaim[K]) => {
    pendingRequestId.current = null;
    setNotice('');
    setClaim(current => ({ ...current, [field]: value }));
  };
  const updateBody = (map: BodyConditionMap) => {
    pendingRequestId.current = null;
    setNotice('');
    setClaim(current => ({ ...current,
      paintedParts: Object.keys(map).filter(part => map[part] === 'painted' || map[part] === 'local_paint'),
      replacedParts: Object.keys(map).filter(part => map[part] === 'replaced'),
      damagedParts: Object.keys(map).filter(part => map[part] === 'damaged'),
    }));
  };
  const save = async () => {
    if (busy || !online || latest === undefined || price) return;
    setBusy(true); setNotice('');
    const requestId = pendingRequestId.current ?? randomUUID();
    pendingRequestId.current = requestId;
    try {
      await convex.mutation(api.brokerageSales.saveDeclaration, {
        sessionId: sale.id, expectedRevision: sale.revision, requestId, claim,
      });
      pendingRequestId.current = null;
      setNotice('Beyanın kaydedildi. Görüşmeye döndüğünde burada kalacak.');
      setEditing(false);
    } catch {
      setNotice('Beyan kaydedilemedi. Güncel görüşmeyi kontrol edip tekrar dene.');
    } finally { setBusy(false); }
  };
  const damageOptions = [
    { value: null, label: 'Bilmiyorum' }, { value: 'none', label: 'Hasarsız' },
    { value: 'light', label: 'Hafif' }, { value: 'medium', label: 'Orta' },
    { value: 'heavy', label: 'Ağır' }, { value: 'total_loss', label: 'Pert' },
  ] as { value: BrokerageSaleClaim['damageClass']; label: string }[];
  const structuralOptions = [
    { value: null, label: 'Bilmiyorum' }, { value: 'intact', label: 'Sağlam' },
    { value: 'repaired', label: 'Onarılmış' }, { value: 'damaged', label: 'Hasarlı' },
  ] as { value: BrokerageSaleClaim['structuralCondition']; label: string }[];
  const airbagValues = [null, 'original', 'replaced', 'repaired', 'deployed', sale.vehicle.airbagStatus]
    .filter((value, index, values) => values.indexOf(value) === index);
  const airbagLabels: Record<string, string> = { original: 'Orijinal', replaced: 'Değişmiş', repaired: 'Onarılmış', deployed: 'Açılmış' };
  if ((!editing || price) && latest) return <Card>
    <Text style={s.sectionTitle}>Araç beyanın kaydedildi</Text>
    <Text style={s.muted}>{latest.claim.mileage === null ? 'Kilometre bilinmiyor' : `${latest.claim.mileage.toLocaleString('tr-TR')} km`}
      {' · '}{latest.claim.paintedParts?.length ?? 0} boyalı · {latest.claim.replacedParts?.length ?? 0} değişen · {latest.claim.damagedParts?.length ?? 0} hasarlı parça</Text>
    {!price && <Button disabled={busy || !online} onPress={() => setEditing(true)}>Beyanı düzenle</Button>}
    {!!notice && <Text style={s.body}>{notice}</Text>}
  </Card>;
  return <Card>
    <Text style={s.sectionTitle}>Aracı nasıl anlatacaksın?</Text>
    <Text style={s.muted}>Alıcıya söyleyeceğin durumu seç. Aracın gerçek kaydı değişmez.</Text>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: truthOpen }} onPress={() => setTruthOpen(value => !value)} style={styles.truthToggle}>
      <Text style={s.label}>Gerçek araç kaydını {truthOpen ? 'gizle' : 'gör'}</Text><Text style={s.label}>{truthOpen ? '⌃' : '⌄'}</Text>
    </Pressable>
    {truthOpen && <View style={styles.truth}>
      <Text style={s.label}>ARAÇ KAYDI</Text>
      <Text style={s.body}>Kilometre: {sale.vehicle.mileage.toLocaleString('tr-TR')} km</Text>
      <Text style={s.body}>Hasar: {sale.vehicle.conditionKnown ? damageOptions.find(option => option.value === sale.vehicle.damageClass)?.label ?? 'Kayıt yok' : 'Kayıt yok'}</Text>
      <Text style={s.body}>Boyalı: {sale.vehicle.conditionKnown ? partsText(sale.vehicle.paintedParts) : 'Kayıt yok'}</Text>
      <Text style={s.body}>Değişen: {sale.vehicle.conditionKnown ? partsText(sale.vehicle.replacedParts) : 'Kayıt yok'}</Text>
      <Text style={s.body}>Hasarlı parça: {sale.vehicle.conditionKnown ? partsText(sale.vehicle.damagedParts) : 'Kayıt yok'}</Text>
      <Text style={s.body}>Şasi: {sale.vehicle.conditionKnown ? structuralOptions.find(option => option.value === sale.vehicle.structuralCondition)?.label ?? 'Kayıt yok' : 'Kayıt yok'}</Text>
      <Text style={s.body}>Airbag: {sale.vehicle.conditionKnown ? airbagLabels[sale.vehicle.airbagStatus ?? ''] ?? 'Kayıt yok' : 'Kayıt yok'}</Text>
      <Text style={s.body}>Motor / şanzıman: {sale.vehicle.conditionKnown ? `${sale.vehicle.enginePercent ?? '?'}% / ${sale.vehicle.transmissionPercent ?? '?'}%` : 'Kayıt yok'}</Text>
    </View>}
    <View style={styles.field}><Text style={s.label}>Söyleyeceğin kilometre</Text>
      <TextInput style={s.input} keyboardType="number-pad" inputMode="numeric"
        accessibilityLabel="Alıcıya söyleyeceğin kilometre" placeholder="Bilmiyorsan boş bırak"
        value={claim.mileage === null ? '' : String(claim.mileage)}
        onChangeText={text => update('mileage', text.trim() ? Number(text.replace(/\D/g, '')) : null)}/>
    </View>
    <Choice label="Hasar beyanı" options={damageOptions} value={claim.damageClass}
      onChange={value => update('damageClass', value)}/>
    <View style={styles.field}>
      <Text style={s.label}>Kaporta beyanı</Text>
      <Text style={s.muted}>Parçaya dokunup orijinal, boyalı, değişen veya hasarlı olarak işaretle.</Text>
      <Pressable accessibilityRole="button" onPress={() => {
        pendingRequestId.current = null;
        setClaim(current => ({ ...current, paintedParts: current.paintedParts === null ? [] : null,
          replacedParts: current.paintedParts === null ? [] : null, damagedParts: current.paintedParts === null ? [] : null }));
      }} style={[styles.unknownButton, claim.paintedParts === null && styles.unknownButtonActive]}>
        <Text style={s.label}>{claim.paintedParts === null ? 'Parça durumunu bilmiyorum ✓' : 'Parça durumunu bilmiyorum'}</Text>
      </Pressable>
      {claim.paintedParts !== null && <BodyConditionSelector value={claimBodyMap(claim, category)} onChange={updateBody}
        category={category} selectableStatuses={['original', 'painted', 'replaced', 'damaged']}/>}
    </View>
    <Choice label="Şasi beyanı" options={structuralOptions} value={claim.structuralCondition}
      onChange={value => update('structuralCondition', value)}/>
    <Choice label="Airbag beyanı" value={claim.airbagStatus}
      options={airbagValues.map(value => ({ value, label: value === null ? 'Bilmiyorum' : airbagLabels[value] ?? value }))}
      onChange={value => update('airbagStatus', value)}/>
    {(['enginePercent', 'transmissionPercent'] as const).map(field => <View key={field} style={styles.field}>
      <Text style={s.label}>{field === 'enginePercent' ? 'Motor' : 'Şanzıman'} durumu (%)</Text>
      <TextInput style={s.input} keyboardType="number-pad" inputMode="numeric"
        accessibilityLabel={`Alıcıya söyleyeceğin ${field === 'enginePercent' ? 'motor' : 'şanzıman'} yüzdesi`}
        placeholder="Bilmiyorsan boş bırak" value={claim[field] === null ? '' : String(claim[field])}
        onChangeText={text => update(field, text.trim() ? Number(text.replace(/\D/g, '')) : null)}/>
    </View>)}
    <Button primary disabled={busy || !online || latest === undefined} onPress={() => void save()}>
      {busy ? 'Kaydediliyor…' : 'Beyanı kaydet'}
    </Button>
    {!!notice && <Text accessibilityRole="alert" style={notice.startsWith('Beyanın') ? s.body : s.error}>{notice}</Text>}
  </Card>;
}

const styles = StyleSheet.create({
  truth: { gap: 3, padding: 12, borderRadius: 10, backgroundColor: '#f0f4f1' },
  truthToggle: { flexDirection: 'row', justifyContent: 'space-between', padding: 12, borderRadius: 10, backgroundColor: '#f0f4f1' },
  unknownButton: { padding: 10, borderRadius: 10, alignSelf: 'flex-start', backgroundColor: '#e5ebe7' },
  unknownButtonActive: { backgroundColor: '#fff1bb' },
  field: { gap: 7 }, fieldHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  choice: { minHeight: 42, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10,
    backgroundColor: '#e5ebe7', borderWidth: 1, borderColor: '#cbd5ce', justifyContent: 'center' },
  choiceSelected: { backgroundColor: '#193d32', borderColor: '#193d32' },
  choiceText: { fontSize: 12, fontWeight: '700', color: '#26342d' },
  choiceTextSelected: { color: '#fff' },
  unknown: { color: '#00678a', fontWeight: '700', fontSize: 12, paddingVertical: 8 },
});
