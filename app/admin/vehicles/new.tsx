import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { colors, spacing } from '@/constants/theme';
import { vehicleCatalog, vehicleColors } from '@/data/catalog';
import { formatPrice } from '@/data/mock';
import { usePlayerStore } from '@/store/player';
import { VehicleFuel, VehicleRarity, VehicleTransmission } from '@/types/vehicle';
import { useAdminMutations } from '@/hooks/api';
import { SystemListingPhotoGenerator, SystemListingPhotoGeneratorHandle } from '@/components/admin/SystemListingPhotoGenerator';

const conditionPresets = [
  { label: 'Çok iyi', value: 92 },
  { label: 'İyi', value: 82 },
  { label: 'Orta', value: 68 },
  { label: 'Masraflı', value: 52 },
];

const rarityOptions: { label: string; value: VehicleRarity }[] = [
  { label: 'Standart', value: 'standard' },
  { label: 'Özel', value: 'special' },
  { label: 'Nadir', value: 'rare' },
  { label: 'Tekil', value: 'unique' },
];

const fuelOptions: VehicleFuel[] = ['Benzin', 'Dizel', 'Hibrit', 'Elektrik'];
const transmissionOptions: VehicleTransmission[] = ['Otomatik', 'Manuel'];
const bodyTypeOptions = ['Sedan', 'Hatchback', 'SUV', 'Coupe', 'Station Wagon', 'Pickup'];
const tractionOptions = ['Önden çekiş', 'Arkadan itiş', '4x4'];

const toLocalDateTimeInput = (value: Date) => new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const initialAuctionStart = toLocalDateTimeInput(new Date(Date.now() - 60_000));
const initialAuctionEnd = toLocalDateTimeInput(new Date(Date.now() + 10 * 60_000));

export default function NewAdminVehicleScreen() {
  const router = useRouter();
  const role = usePlayerStore((state) => state.player.role);
  const { createSystemVehicle } = useAdminMutations();
  const [brandIndex, setBrandIndex] = useState(0);
  const [modelIndex, setModelIndex] = useState(0);
  const [trimIndex, setTrimIndex] = useState(0);
  const [colorIndex, setColorIndex] = useState(0);
  const [fuel, setFuel] = useState<VehicleFuel>(vehicleCatalog[0].models[0].defaultFuel);
  const [transmission, setTransmission] = useState<VehicleTransmission>(vehicleCatalog[0].models[0].defaultTransmission);
  const [bodyType, setBodyType] = useState('Sedan');
  const [motorPower, setMotorPower] = useState('150');
  const [engineVolume, setEngineVolume] = useState('1598');
  const [traction, setTraction] = useState('Önden çekiş');
  const [year, setYear] = useState('2023');
  const [mileage, setMileage] = useState('25000');
  const [marketValue, setMarketValue] = useState('2250000');
  const [salePrice, setSalePrice] = useState('2295000');
  const [condition, setCondition] = useState(82);
  const [rarity, setRarity] = useState<VehicleRarity>('standard');
  const [specialName, setSpecialName] = useState('Heritage');
  const [editionSize, setEditionSize] = useState('25');
  const [saleMethod, setSaleMethod] = useState<'listing' | 'auction' | 'inventory'>('listing');
  const [auctionStart, setAuctionStart] = useState(initialAuctionStart);
  const [auctionEnd, setAuctionEnd] = useState(initialAuctionEnd);
  const [minimumIncrement, setMinimumIncrement] = useState('50000');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const submittingRef = useRef(false);
  const photoGeneratorRef = useRef<SystemListingPhotoGeneratorHandle>(null);

  const brand = vehicleCatalog[brandIndex];
  const model = brand.models[modelIndex] ?? brand.models[0];
  const trim = model.trims[trimIndex] ?? model.trims[0];
  const color = vehicleColors[colorIndex];
  const numericYear = Number(year);
  const numericMileage = Number(mileage);
  const numericMarketValue = Number(marketValue);
  const numericSalePrice = Number(salePrice);
  const numericMotorPower = Number(motorPower);
  const numericEngineVolume = Number(engineVolume);
  const collectionFieldsValid = (rarity !== 'rare' && rarity !== 'unique') || specialName.trim().length >= 3;
  const editionValid = rarity !== 'rare' || (Number(editionSize) >= 2 && Number(editionSize) <= 999);
  const auctionValid = saleMethod !== 'auction' || (rarity !== 'standard' && Number.isFinite(Date.parse(auctionStart)) && Date.parse(auctionEnd) > Date.parse(auctionStart) && Number(minimumIncrement) > 0);
  const technicalFieldsValid = numericMotorPower > 0 && (fuel === 'Elektrik' || numericEngineVolume > 0) && Boolean(bodyType && traction);
  const valid = useMemo(() => numericYear >= 1980 && numericYear <= 2027 && numericMileage >= 0 && numericMarketValue > 0 && numericSalePrice > 0 && technicalFieldsValid && collectionFieldsValid && editionValid && auctionValid, [auctionValid, collectionFieldsValid, editionValid, numericMileage, numericMarketValue, numericMotorPower, numericEngineVolume, numericSalePrice, numericYear, technicalFieldsValid]);

  if (role !== 'admin') {
    return (
      <View style={styles.screen}>
        <MarketHeader title="Yetkisiz İşlem" compact onBack={() => router.back()} />
        <View style={styles.denied}><AppIcon name="lock" size={28} color={colors.danger} /><Text style={styles.deniedTitle}>Admin yetkisi gerekli</Text><Text style={styles.deniedText}>Bu ekran yalnızca sistem yöneticileri tarafından kullanılabilir.</Text></View>
      </View>
    );
  }

  const chooseBrand = (index: number) => {
    setBrandIndex(index);
    setModelIndex(0);
    setTrimIndex(0);
    setFuel(vehicleCatalog[index].models[0].defaultFuel);
    setTransmission(vehicleCatalog[index].models[0].defaultTransmission);
    setMarketValue(vehicleCatalog[index].models[0].baseMarketValue.toString());
    setSalePrice(vehicleCatalog[index].models[0].baseMarketValue.toString());
  };

  const chooseModel = (index: number) => {
    setModelIndex(index);
    setTrimIndex(0);
    setFuel(brand.models[index].defaultFuel);
    setTransmission(brand.models[index].defaultTransmission);
    setMarketValue(brand.models[index].baseMarketValue.toString());
    setSalePrice(brand.models[index].baseMarketValue.toString());
  };

  const submit = async () => {
    if (!valid || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError('');
    try {
      const result = await createSystemVehicle({ draft: {
        brand: brand.name,
        model: model.name,
        trim,
        year: numericYear,
        mileage: numericMileage,
        color: color.value,
        colorName: color.label,
        fuel,
        transmission,
        bodyType,
        motorPower: numericMotorPower,
        engineVolume: fuel === 'Elektrik' ? 0 : numericEngineVolume,
        traction,
        marketValue: numericMarketValue,
        salePrice: numericSalePrice,
        rarity,
        specialName: rarity === 'standard' ? undefined : specialName.trim() || undefined,
        editionSize: rarity === 'rare' ? Number(editionSize) : undefined,
        publishAsListing: saleMethod === 'listing',
        auction: saleMethod === 'auction' ? { startingPrice: numericSalePrice, minimumIncrement: Number(minimumIncrement), startsAt: auctionStart, endsAt: auctionEnd } : undefined,
        condition: {
          enginePercent: condition,
          transmissionPercent: Math.min(100, condition + 3),
          bodyPercent: Math.max(35, condition - 4),
          paintedParts: condition < 75 ? ['left_front_fender'] : [],
          replacedParts: condition < 60 ? ['right_front_door'] : [],
          damageRecord: condition < 75 ? 48_000 : 0,
          airbagStatus: condition < 60 ? 'repaired' : 'original',
          mileageVerified: true,
          overallPercent: condition,
        },
      } });
      if (result.listingId) await photoGeneratorRef.current?.generateMissing([result.listingId]);
      router.replace(`/vehicle/${result.vehicleId}`);
    } catch (error) {
      submittingRef.current = false;
      setSubmitting(false);
      setSubmitError(error instanceof Error ? error.message : 'Araç oluşturulamadı. Lütfen alanları kontrol edip tekrar deneyin.');
    }
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <MarketHeader title="Admin · Araç Üret" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <AdminNotice />
        {/* Canlı 3D önizleme: seçilen marka/model/renk anında gövdeye yansır. */}
        <View style={styles.previewWrap}>
          <View style={styles.previewCanvas}>
            <VehiclePhoto label={model.name} />
          </View>
          <View style={styles.previewBadge}>
            <Text style={styles.previewBadgeText}>
              {brand.name} {model.name} · {model.bodyType} · {color.label}
            </Text>
          </View>
        </View>
        <FieldSection label="MARKA"><ChipRow options={vehicleCatalog.map((item) => item.name)} selected={brand.name} onSelect={(_, index) => chooseBrand(index)} /></FieldSection>
        <FieldSection label="MODEL"><ChipRow options={brand.models.map((item) => item.name)} selected={model.name} onSelect={(_, index) => chooseModel(index)} /></FieldSection>
        <FieldSection label="PAKET"><ChipRow options={model.trims} selected={trim} onSelect={(_, index) => setTrimIndex(index)} /></FieldSection>
        <View style={styles.twoColumns}>
          <NumberField label="MODEL YILI" value={year} onChangeText={setYear} />
          <NumberField label="KİLOMETRE" value={mileage} onChangeText={setMileage} />
        </View>
        <FieldSection label="RENK"><ChipRow options={vehicleColors.map((item) => item.label)} selected={color.label} onSelect={(_, index) => setColorIndex(index)} wrap /></FieldSection>
        <FieldSection label="KASA TİPİ"><ChipRow options={bodyTypeOptions} selected={bodyType} onSelect={(value) => setBodyType(value)} wrap /></FieldSection>
        <FieldSection label="YAKIT TİPİ"><ChipRow options={fuelOptions} selected={fuel} onSelect={(value) => setFuel(value as VehicleFuel)} wrap /></FieldSection>
        <FieldSection label="VİTES"><ChipRow options={transmissionOptions} selected={transmission} onSelect={(value) => setTransmission(value as VehicleTransmission)} /></FieldSection>
        <FieldSection label="ÇEKİŞ"><ChipRow options={tractionOptions} selected={traction} onSelect={(value) => setTraction(value)} wrap /></FieldSection>
        <View style={styles.twoColumns}>
          <NumberField label="MOTOR GÜCÜ" accessibilityLabel="Motor gücü" value={motorPower} onChangeText={setMotorPower} suffix={`${numericMotorPower || 0} hp`} />
          <NumberField label="MOTOR HACMİ" accessibilityLabel="Motor hacmi" value={fuel === 'Elektrik' ? '0' : engineVolume} onChangeText={setEngineVolume} suffix={fuel === 'Elektrik' ? 'Elektrikli motor' : `${numericEngineVolume || 0} cc`} />
        </View>
        <FieldSection label="KONDİSYON"><ChipRow options={conditionPresets.map((item) => item.label)} selected={conditionPresets.find((item) => item.value === condition)?.label ?? ''} onSelect={(_, index) => setCondition(conditionPresets[index].value)} /></FieldSection>
        <FieldSection label="NADİRLİK SEVİYESİ"><ChipRow options={rarityOptions.map((item) => item.label)} selected={rarityOptions.find((item) => item.value === rarity)?.label ?? 'Standart'} onSelect={(_, index) => setRarity(rarityOptions[index].value)} wrap /></FieldSection>
        {rarity !== 'standard' && <TextField label="ÖZEL ARAÇ ADI" accessibilityLabel="Özel araç adı" value={specialName} onChangeText={setSpecialName} placeholder="Örn. Heritage" />}
        {rarity === 'rare' && <NumberField label="LİMİTLİ ÜRETİM ADEDİ" accessibilityLabel="Limitli üretim adedi" value={editionSize} onChangeText={setEditionSize} suffix={`${Number(editionSize) || 0} adetlik seri`} />}
        {(rarity === 'rare' || rarity === 'unique') && <View style={styles.collectionNotice}><AppIcon name="rare" size={18} color={colors.primaryDark} /><Text style={styles.collectionNoticeText}>{rarity === 'unique' ? 'Bu özel adla yalnızca #001 üretilebilir. İkinci üretim veri katmanında engellenir.' : 'Seri numarası koleksiyondaki ilk boş sıradan otomatik atanır.'}</Text></View>}
        <NumberField label="PİYASA DEĞERİ" value={marketValue} onChangeText={setMarketValue} suffix={numericMarketValue ? formatPrice(numericMarketValue) : undefined} />
        <NumberField label="SATIŞ FİYATI" value={salePrice} onChangeText={setSalePrice} suffix={numericSalePrice ? formatPrice(numericSalePrice) : undefined} />
        <FieldSection label="SATIŞ YÖNTEMİ"><ChipRow options={['Sabit İlan', 'Açık Artırma', 'Garaj Kaydı']} selected={saleMethod === 'listing' ? 'Sabit İlan' : saleMethod === 'auction' ? 'Açık Artırma' : 'Garaj Kaydı'} onSelect={(_, index) => setSaleMethod(index === 0 ? 'listing' : index === 1 ? 'auction' : 'inventory')} wrap /></FieldSection>
        {saleMethod === 'auction' && <View style={styles.auctionSettings}><View style={styles.auctionHeading}><AppIcon name="bell" size={18} color={colors.primaryDark} /><Text style={styles.auctionHeadingText}>Açık artırma ayarları</Text></View><TextField label="BAŞLANGIÇ ZAMANI" accessibilityLabel="Açık artırma başlangıç zamanı" value={auctionStart} onChangeText={setAuctionStart} placeholder="2026-08-12T12:00" helperText="Cihazın yerel saatinde YYYY-AA-GGTHH:DD" /><TextField label="BİTİŞ ZAMANI" accessibilityLabel="Açık artırma bitiş zamanı" value={auctionEnd} onChangeText={setAuctionEnd} placeholder="2026-08-12T12:10" helperText="Başlangıç zamanından sonra olmalıdır." /><NumberField label="MİNİMUM TEKLİF ARTIŞI" accessibilityLabel="Minimum teklif artışı" value={minimumIncrement} onChangeText={setMinimumIncrement} suffix={formatPrice(Number(minimumIncrement) || 0)} /></View>}

        <View style={styles.summary}>
          <Text style={styles.summaryTitle}>Üretim özeti</Text>
          <Text style={styles.summaryVehicle}>{brand.name} {model.name}{rarity !== 'standard' && specialName.trim() ? ` ${specialName.trim()}` : ''} {trim}</Text>
          <Text style={styles.summaryMeta}>{numericYear} · {numericMileage.toLocaleString('tr-TR')} km · {bodyType} · {fuel} · {transmission} · {numericMotorPower} hp{fuel === 'Elektrik' ? '' : ` · ${numericEngineVolume} cc`} · {traction} · %{condition} kondisyon · {rarityOptions.find((item) => item.value === rarity)?.label}{rarity === 'unique' ? ' · #001' : rarity === 'rare' ? ` · 1/${Number(editionSize) || 0} başlangıcı` : ''} · {saleMethod === 'auction' ? 'Açık artırma' : saleMethod === 'listing' ? 'Sabit ilan' : 'Garaj kaydı'}</Text>
        </View>

        <SystemListingPhotoGenerator ref={photoGeneratorRef} />
        {submitError ? <View style={styles.submitError}><AppIcon name="warning" size={17} color={colors.danger} /><Text style={styles.submitErrorText}>{submitError}</Text></View> : null}
        <Pressable accessibilityLabel="Sistem aracını oluştur" disabled={!valid || submitting} onPress={submit} style={[styles.submit, (!valid || submitting) && styles.submitDisabled]}>
          <Text style={styles.submitText}>{submitting ? 'Oluşturuluyor…' : 'Sistem Aracını Oluştur'}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function AdminNotice() {
  return <View style={styles.notice}><AppIcon name="shield" size={20} color={colors.brandBlue} /><Text style={styles.noticeText}>Demo admin oturumu. Üretim ve rol doğrulaması canlı sürümde yalnızca backend tarafından yapılacak.</Text></View>;
}

function FieldSection({ label, children }: { label: string; children: React.ReactNode }) {
  return <View style={styles.fieldSection}><Text style={styles.label}>{label}</Text>{children}</View>;
}

function ChipRow({ options, selected, onSelect, wrap = false }: { options: string[]; selected: string; onSelect: (value: string, index: number) => void; wrap?: boolean }) {
  return <View style={[styles.chips, wrap && styles.chipsWrap]}>{options.map((option, index) => <Pressable key={option} onPress={() => onSelect(option, index)} style={[styles.chip, option === selected && styles.chipActive]}><Text style={[styles.chipText, option === selected && styles.chipTextActive]}>{option}</Text></Pressable>)}</View>;
}

function NumberField({ label, value, onChangeText, suffix, accessibilityLabel }: { label: string; value: string; onChangeText: (value: string) => void; suffix?: string; accessibilityLabel?: string }) {
  return <View style={styles.numberField}><Text style={styles.label}>{label}</Text><TextInput accessibilityLabel={accessibilityLabel ?? label} value={value} onChangeText={(text) => onChangeText(text.replace(/[^0-9]/g, ''))} keyboardType="number-pad" style={styles.input} /><Text style={styles.inputSuffix}>{suffix ?? ' '}</Text></View>;
}

function TextField({ label, accessibilityLabel, value, onChangeText, placeholder, helperText = 'Koleksiyon kimliğinde kullanılır.' }: { label: string; accessibilityLabel: string; value: string; onChangeText: (value: string) => void; placeholder: string; helperText?: string }) {
  return <View style={styles.numberField}><Text style={styles.label}>{label}</Text><TextInput accessibilityLabel={accessibilityLabel} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={colors.subtle} style={styles.input} /><Text style={styles.inputSuffix}>{helperText}</Text></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  previewWrap: { height: 240, marginBottom: spacing.md, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: '#E9EBEE' },
  previewCanvas: { width: '100%', height: '100%' },
  previewBadge: { position: 'absolute', left: 8, bottom: 8, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, backgroundColor: 'rgba(20,22,26,0.82)' },
  previewBadgeText: { color: colors.surface, fontSize: 9, fontWeight: '800' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' },
  noticeText: { flex: 1, color: colors.muted, fontSize: 9, lineHeight: 14 },
  fieldSection: { marginTop: spacing.xl },
  label: { color: colors.muted, fontSize: 9, fontWeight: '700', letterSpacing: 0.7, marginBottom: 7 },
  chips: { flexDirection: 'row', gap: 6 },
  chipsWrap: { flexWrap: 'wrap' },
  chip: { minHeight: 36, flex: 1, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipActive: { borderColor: colors.brandBlue, backgroundColor: '#EEF5F8' },
  chipText: { color: colors.muted, fontSize: 10, fontWeight: '600' },
  chipTextActive: { color: colors.brandBlue, fontWeight: '700' },
  twoColumns: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xl },
  numberField: { flex: 1, marginTop: spacing.xl },
  input: { height: 44, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, fontSize: 12 },
  inputSuffix: { minHeight: 14, color: colors.brandBlue, fontSize: 9, fontWeight: '600', marginTop: 4 },
  collectionNotice: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: '#E2CB6E', backgroundColor: '#FFF9E2' },
  collectionNoticeText: { flex: 1, color: '#67591B', fontSize: 8, lineHeight: 13, fontWeight: '600' },
  auctionSettings: { marginTop: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: '#E2CB6E', backgroundColor: '#FFFCF0' },
  auctionHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  auctionHeadingText: { color: colors.ink, fontSize: 11, fontWeight: '800' },
  toggleRow: { minHeight: 66, flexDirection: 'row', alignItems: 'center', marginTop: spacing.xl, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  toggleCopy: { flex: 1 },
  toggleTitle: { color: colors.text, fontSize: 11, fontWeight: '700' },
  toggleText: { color: colors.muted, fontSize: 9, marginTop: 4 },
  toggle: { width: 40, height: 22, padding: 2, borderRadius: 11, backgroundColor: '#CFCFCF' },
  toggleActive: { backgroundColor: colors.brandBlue },
  toggleThumb: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.surface },
  toggleThumbActive: { alignSelf: 'flex-end' },
  summary: { marginTop: spacing.xl, padding: spacing.lg, borderLeftWidth: 3, borderLeftColor: colors.primary, backgroundColor: colors.surface },
  summaryTitle: { color: colors.muted, fontSize: 9, fontWeight: '700' },
  summaryVehicle: { color: colors.ink, fontSize: 14, fontWeight: '700', marginTop: 7 },
  summaryMeta: { color: colors.muted, fontSize: 9, lineHeight: 14, marginTop: 5 },
  submit: { height: 50, marginTop: spacing.xl, backgroundColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center' },
  submitDisabled: { opacity: 0.4 },
  submitText: { color: colors.surface, fontSize: 12, fontWeight: '700' },
  submitError: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: '#E8BABA', backgroundColor: '#FFF5F5' }, submitErrorText: { flex: 1, color: colors.danger, fontSize: 9, lineHeight: 13 },
  denied: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  deniedTitle: { color: colors.ink, fontSize: 15, fontWeight: '700', marginTop: spacing.md },
  deniedText: { color: colors.muted, fontSize: 10, textAlign: 'center', marginTop: spacing.sm },
});
