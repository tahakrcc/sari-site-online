import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { useQuery } from 'convex/react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View, Modal, SafeAreaView, FlatList, LayoutAnimation, UIManager } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { colors, spacing } from '@/constants/theme';
import { vehicleColors } from '@/data/catalog';
import { formatPrice } from '@/data/mock';
import { usePlayerStore } from '@/store/player';
import { VehicleFuel, VehicleRarity, VehicleTransmission } from '@/types/vehicle';
import { useAdminMutations } from '@/hooks/api';
import { SystemListingPhotoGenerator, SystemListingPhotoGeneratorHandle } from '@/components/admin/SystemListingPhotoGenerator';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';

if (Platform.OS === 'android') {
  if (UIManager.setLayoutAnimationEnabledExperimental) {
    UIManager.setLayoutAnimationEnabledExperimental(true);
  }
}

type AdminCatalogModel = {
  name: string;
  model3d: string;
  category: string;
  bodyType: string;
  defaultFuel: VehicleFuel;
  defaultTransmission: VehicleTransmission;
  baseMarketValue: number;
  trims: string[];
  photoUrls: string[];
  mediaStorageIds: Id<'_storage'>[];
};

type AdminCatalogBrand = { name: string; models: AdminCatalogModel[] };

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
const bodyTypeOptions = [
  'Sedan', 'Hatchback', 'SUV', 'Coupe', 'Station Wagon', 'Pickup', 'Elektrikli Sedan',
  'Elektrikli SUV', 'Naked', 'Sport', 'Touring', 'Day Cruiser', 'Motoryat', 'RIB',
  'Arazi ATV', 'Sport UTV', 'İş UTV', 'Motokaravan', 'Çekme Karavan',
];
const tractionOptions = ['Önden çekiş', 'Arkadan itiş', '4x4'];

export default function NewAdminVehicleScreen() {
  const router = useRouter();
  const role = usePlayerStore((state) => state.player.role);
  const catalogRows = useQuery(api.catalog.list, role !== 'player' ? {} : 'skip');
  const dynamicCatalog = useMemo<AdminCatalogBrand[]>(() => {
    const grouped = new Map<string, AdminCatalogModel[]>();
    for (const row of catalogRows ?? []) {
      const models = grouped.get(row.brand) ?? [];
      models.push({
        name: row.model,
        model3d: row.model3d,
        category: row.category,
        bodyType: row.bodyType,
        defaultFuel: row.defaultFuel as VehicleFuel,
        defaultTransmission: row.defaultTransmission as VehicleTransmission,
        baseMarketValue: row.baseMarketValue,
        trims: ['Standart'],
        photoUrls: row.photos.flatMap((photo) => photo.url ? [photo.url] : []),
        mediaStorageIds: row.photos.map((photo) => photo.id),
      });
      grouped.set(row.brand, models);
    }
    return [...grouped.entries()].map(([name, models]) => ({ name, models }));
  }, [catalogRows]);
  const { createSystemVehicle } = useAdminMutations();
  
  const [activeSection, setActiveSection] = useState<'design' | 'technical' | 'pricing'>('design');

  const [brandIndex, setBrandIndex] = useState(0);
  const [modelIndex, setModelIndex] = useState(0);
  const [trimIndex, setTrimIndex] = useState(0);
  const [colorIndex, setColorIndex] = useState(0);
  const [fuel, setFuel] = useState<VehicleFuel>('Benzin');
  const [transmission, setTransmission] = useState<VehicleTransmission>('Otomatik');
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
  const [saleMethod, setSaleMethod] = useState<'listing' | 'inventory'>('listing');
  
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const submittingRef = useRef(false);
  const photoGeneratorRef = useRef<SystemListingPhotoGeneratorHandle>(null);

  // Modal states
  const [showBrandModal, setShowBrandModal] = useState(false);
  const [showModelModal, setShowModelModal] = useState(false);

  if (role === 'player') {
    return (
      <View style={styles.screen}>
        <MarketHeader title="Yetkisiz İşlem" compact onBack={() => router.back()} />
        <View style={styles.denied}><AppIcon name="lock" size={28} color={colors.danger} /><Text style={styles.deniedTitle}>Admin yetkisi gerekli</Text><Text style={styles.deniedText}>Bu ekran yalnızca sistem yöneticileri tarafından kullanılabilir.</Text></View>
      </View>
    );
  }

  if (catalogRows === undefined) {
    return <View style={styles.screen}><MarketHeader title="Admin · Araç Üret" compact onBack={() => router.back()} /><View style={styles.denied}><Text style={styles.deniedTitle}>Katalog yükleniyor…</Text></View></View>;
  }

  if (dynamicCatalog.length === 0) {
    return <View style={styles.screen}><MarketHeader title="Admin · Araç Üret" compact onBack={() => router.back()} /><View style={styles.denied}><AppIcon name="warning" size={28} color={colors.primaryDark} /><Text style={styles.deniedTitle}>Katalog boş</Text><Text style={styles.deniedText}>Önce web admin panelinden marka/model ve optimize edilmiş GLB ekleyin.</Text></View></View>;
  }

  const brand = dynamicCatalog[brandIndex] ?? dynamicCatalog[0];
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
  const technicalFieldsValid = numericMotorPower > 0 && (fuel === 'Elektrik' || numericEngineVolume > 0) && Boolean(bodyType && traction);
  const valid = numericYear >= 1980 && numericYear <= 2028 && numericMileage >= 0 && numericMarketValue > 0 && numericSalePrice > 0 && technicalFieldsValid && collectionFieldsValid && editionValid;

  const chooseBrand = (index: number) => {
    setBrandIndex(index);
    setModelIndex(0);
    setTrimIndex(0);
    const firstModel = dynamicCatalog[index].models[0];
    if (firstModel) {
      setFuel(firstModel.defaultFuel);
      setTransmission(firstModel.defaultTransmission);
      setBodyType(firstModel.bodyType);
      setMarketValue(firstModel.baseMarketValue.toString());
      setSalePrice(firstModel.baseMarketValue.toString());
    }
    setShowBrandModal(false);
  };

  const chooseModel = (index: number) => {
    setModelIndex(index);
    setTrimIndex(0);
    setFuel(brand.models[index].defaultFuel);
    setTransmission(brand.models[index].defaultTransmission);
    setBodyType(brand.models[index].bodyType);
    setMarketValue(brand.models[index].baseMarketValue.toString());
    setSalePrice(brand.models[index].baseMarketValue.toString());
    setShowModelModal(false);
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
        model3d: model.model3d,
         
        mediaStorageIds: model.mediaStorageIds,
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

  const toggleSection = (section: 'design' | 'technical' | 'pricing') => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setActiveSection(section);
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <MarketHeader title="Admin · Araç Üret" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <AdminNotice />
        {/* Canlı 3D önizleme */}
        <View style={styles.previewWrap}>
          <View style={styles.previewCanvas}>
            <VehiclePhoto label={model?.name ?? 'Araç'} photoUrls={model?.photoUrls ?? []} resizeMode="contain" />
          </View>
          <View style={styles.previewBadge}>
            <Text style={styles.previewBadgeText}>
              {brand?.name} {model?.name} · {model?.bodyType} · {color.label}
            </Text>
          </View>
        </View>

        {/* 1. ARAÇ & TASARIM SEÇİMİ */}
        <AccordionSection 
          title="1. Araç & Tasarım Seçimi" 
          isOpen={activeSection === 'design'} 
          onToggle={() => toggleSection('design')}
        >
          <FieldSection label="MARKA">
            <Pressable style={styles.modalSelectBtn} onPress={() => setShowBrandModal(true)}>
              <Text style={styles.modalSelectBtnText}>{brand?.name ?? 'Marka Seçin'}</Text>
              <AppIcon name="down" size={16} color={colors.muted} />
            </Pressable>
          </FieldSection>

          <FieldSection label="MODEL">
            <Pressable style={styles.modalSelectBtn} onPress={() => setShowModelModal(true)}>
              <Text style={styles.modalSelectBtnText}>{model?.name ?? 'Model Seçin'}</Text>
              <AppIcon name="down" size={16} color={colors.muted} />
            </Pressable>
          </FieldSection>

          <FieldSection label="PAKET">
            <ChipRow options={model?.trims ?? ['Standart']} selected={trim} onSelect={(_, index) => setTrimIndex(index)} wrap />
          </FieldSection>
          
          <FieldSection label="RENK">
            <View style={styles.colorPalette}>
              {vehicleColors.map((item, index) => (
                <Pressable 
                  key={item.label} 
                  onPress={() => setColorIndex(index)} 
                  style={[styles.colorCircle, { backgroundColor: item.value }, colorIndex === index && styles.colorCircleActive]}
                  accessibilityLabel={item.label}
                />
              ))}
            </View>
            <Text style={styles.selectedColorText}>{color.label}</Text>
          </FieldSection>
        </AccordionSection>

        {/* 2. TEKNİK ÖZELLİKLER */}
        <AccordionSection 
          title="2. Teknik Özellikler" 
          isOpen={activeSection === 'technical'} 
          onToggle={() => toggleSection('technical')}
        >
          <View style={styles.twoColumns}>
            <NumberField label="MODEL YILI" value={year} onChangeText={setYear} />
            <NumberField label="KİLOMETRE" value={mileage} onChangeText={setMileage} />
          </View>
          <FieldSection label="KASA TİPİ"><ChipRow options={bodyTypeOptions} selected={bodyType} onSelect={(value) => setBodyType(value)} wrap /></FieldSection>
          <FieldSection label="YAKIT TİPİ"><ChipRow options={fuelOptions} selected={fuel} onSelect={(value) => setFuel(value as VehicleFuel)} wrap /></FieldSection>
          <FieldSection label="VİTES"><ChipRow options={transmissionOptions} selected={transmission} onSelect={(value) => setTransmission(value as VehicleTransmission)} /></FieldSection>
          <FieldSection label="ÇEKİŞ"><ChipRow options={tractionOptions} selected={traction} onSelect={(value) => setTraction(value)} wrap /></FieldSection>
          <View style={styles.twoColumns}>
            <NumberField label="MOTOR GÜCÜ" accessibilityLabel="Motor gücü" value={motorPower} onChangeText={setMotorPower} suffix={`${numericMotorPower || 0} hp`} />
            <NumberField label="MOTOR HACMİ" accessibilityLabel="Motor hacmi" value={fuel === 'Elektrik' ? '0' : engineVolume} onChangeText={setEngineVolume} suffix={fuel === 'Elektrik' ? 'Elektrik' : `${numericEngineVolume || 0} cc`} />
          </View>
        </AccordionSection>

        {/* 3. FİYATLANDIRMA VE NADİRLİK */}
        <AccordionSection 
          title="3. Fiyatlandırma ve Nadirlik" 
          isOpen={activeSection === 'pricing'} 
          onToggle={() => toggleSection('pricing')}
        >
          <FieldSection label="KONDİSYON"><ChipRow options={conditionPresets.map((item) => item.label)} selected={conditionPresets.find((item) => item.value === condition)?.label ?? ''} onSelect={(_, index) => setCondition(conditionPresets[index].value)} wrap /></FieldSection>
          <FieldSection label="NADİRLİK SEVİYESİ"><ChipRow options={rarityOptions.map((item) => item.label)} selected={rarityOptions.find((item) => item.value === rarity)?.label ?? 'Standart'} onSelect={(_, index) => setRarity(rarityOptions[index].value)} wrap /></FieldSection>
          {rarity !== 'standard' && <TextField label="ÖZEL ARAÇ ADI" accessibilityLabel="Özel araç adı" value={specialName} onChangeText={setSpecialName} placeholder="Örn. Heritage" />}
          {rarity === 'rare' && <NumberField label="LİMİTLİ ÜRETİM ADEDİ" accessibilityLabel="Limitli üretim adedi" value={editionSize} onChangeText={setEditionSize} suffix={`${Number(editionSize) || 0} adetlik seri`} />}
          {(rarity === 'rare' || rarity === 'unique') && <View style={styles.collectionNotice}><AppIcon name="rare" size={18} color={colors.primaryDark} /><Text style={styles.collectionNoticeText}>{rarity === 'unique' ? 'Bu özel adla yalnızca #001 üretilebilir. İkinci üretim engellenir.' : 'Seri numarası otomatik atanır.'}</Text></View>}
          <NumberField label="PİYASA DEĞERİ" value={marketValue} onChangeText={setMarketValue} suffix={numericMarketValue ? formatPrice(numericMarketValue) : undefined} />
          <NumberField label="SATIŞ FİYATI" value={salePrice} onChangeText={setSalePrice} suffix={numericSalePrice ? formatPrice(numericSalePrice) : undefined} />
          <FieldSection label="KAYIT YÖNTEMİ"><ChipRow options={['Sabit İlan', 'Garaj Kaydı']} selected={saleMethod === 'listing' ? 'Sabit İlan' : 'Garaj Kaydı'} onSelect={(_, index) => setSaleMethod(index === 0 ? 'listing' : 'inventory')} wrap /></FieldSection>
        </AccordionSection>

        <View style={styles.summary}>
          <Text style={styles.summaryTitle}>Üretim özeti</Text>
          <Text style={styles.summaryVehicle}>{brand?.name} {model?.name}{rarity !== 'standard' && specialName.trim() ? ` ${specialName.trim()}` : ''} {trim}</Text>
          <Text style={styles.summaryMeta}>{numericYear} · {numericMileage.toLocaleString('tr-TR')} km · {bodyType} · {fuel} · {transmission} · {numericMotorPower} hp{fuel === 'Elektrik' ? '' : ` · ${numericEngineVolume} cc`} · {traction} · %{condition} kondisyon · {rarityOptions.find((item) => item.value === rarity)?.label}{rarity === 'unique' ? ' · #001' : rarity === 'rare' ? ` · 1/${Number(editionSize) || 0}` : ''} · {saleMethod === 'listing' ? 'Sabit ilan' : 'Garaj kaydı'}</Text>
        </View>

        <SystemListingPhotoGenerator ref={photoGeneratorRef} />
        {submitError ? <View style={styles.submitError}><AppIcon name="warning" size={17} color={colors.danger} /><Text style={styles.submitErrorText}>{submitError}</Text></View> : null}
        <Pressable accessibilityLabel="Sistem aracını oluştur" disabled={!valid || submitting} onPress={submit} style={[styles.submit, (!valid || submitting) && styles.submitDisabled]}>
          <Text style={styles.submitText}>{submitting ? 'Oluşturuluyor…' : 'Sistem Aracını Oluştur'}</Text>
        </Pressable>
      </ScrollView>

      {/* Brand Selection Modal */}
      <SelectionModal 
        visible={showBrandModal} 
        onClose={() => setShowBrandModal(false)} 
        title="Marka Seçin" 
        data={dynamicCatalog.map(b => b.name)} 
        selectedIndex={brandIndex} 
        onSelect={chooseBrand} 
      />

      {/* Model Selection Modal */}
      <SelectionModal 
        visible={showModelModal} 
        onClose={() => setShowModelModal(false)} 
        title={`${brand?.name} - Model Seçin`} 
        data={brand?.models.map(m => m.name) ?? []} 
        selectedIndex={modelIndex} 
        onSelect={chooseModel} 
      />
    </KeyboardAvoidingView>
  );
}

function AdminNotice() {
  return <View style={styles.notice}><AppIcon name="shield" size={20} color={colors.brandBlue} /><Text style={styles.noticeText}>Canlı katalog. Web admin panelindeki marka/model ve 3D dosyası kullanılır.</Text></View>;
}

function AccordionSection({ title, isOpen, onToggle, children }: { title: string; isOpen: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <View style={styles.accordionContainer}>
      <Pressable style={styles.accordionHeader} onPress={onToggle}>
        <Text style={styles.accordionTitle}>{title}</Text>
        <AppIcon name={isOpen ? 'up' : 'down'} size={20} color={colors.ink} />
      </Pressable>
      {isOpen && <View style={styles.accordionBody}>{children}</View>}
    </View>
  );
}

function SelectionModal({ visible, onClose, title, data, selectedIndex, onSelect }: { visible: boolean; onClose: () => void; title: string; data: string[]; selectedIndex: number; onSelect: (index: number) => void }) {
  return (
    <Modal visible={visible} animationType="slide" transparent>
      <SafeAreaView style={styles.modalBg}>
        <View style={styles.modalContent}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{title}</Text>
            <Pressable onPress={onClose} style={styles.modalCloseBtn}>
              <AppIcon name="close" size={24} color={colors.ink} />
            </Pressable>
          </View>
          <FlatList 
            data={data}
            keyExtractor={item => item}
            renderItem={({ item, index }) => (
              <Pressable 
                style={[styles.modalItem, selectedIndex === index && styles.modalItemActive]}
                onPress={() => onSelect(index)}
              >
                <Text style={[styles.modalItemText, selectedIndex === index && styles.modalItemTextActive]}>{item}</Text>
              </Pressable>
            )}
            contentContainerStyle={styles.modalList}
          />
        </View>
      </SafeAreaView>
    </Modal>
  );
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
  previewWrap: { height: 240, marginBottom: spacing.md, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: '#E9EBEE', borderRadius: 8 },
  previewCanvas: { width: '100%', height: '100%' },
  previewBadge: { position: 'absolute', left: 8, bottom: 8, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, backgroundColor: 'rgba(20,22,26,0.82)' },
  previewBadgeText: { color: colors.surface, fontSize: 11, fontWeight: '800' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA', borderRadius: 8, marginBottom: spacing.lg },
  noticeText: { flex: 1, color: colors.muted, fontSize: 11, lineHeight: 16 },
  
  accordionContainer: { marginBottom: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface, overflow: 'hidden' },
  accordionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: spacing.lg, backgroundColor: '#F9FAFB' },
  accordionTitle: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  accordionBody: { padding: spacing.lg, paddingTop: 0 },
  
  fieldSection: { marginTop: spacing.xl },
  label: { color: colors.muted, fontSize: 11, fontWeight: '700', letterSpacing: 0.7, marginBottom: 8 },
  
  modalSelectBtn: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', height: 48, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface },
  modalSelectBtnText: { color: colors.text, fontSize: 14, fontWeight: '600' },
  
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: colors.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: '80%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
  modalTitle: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  modalCloseBtn: { padding: 4 },
  modalList: { padding: spacing.md },
  modalItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: spacing.md, paddingHorizontal: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  modalItemActive: { backgroundColor: '#EEF5F8', borderRadius: 8, borderBottomWidth: 0 },
  modalItemText: { color: colors.text, fontSize: 15, fontWeight: '500' },
  modalItemTextActive: { color: colors.brandBlue, fontWeight: '700' },

  colorPalette: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  colorCircle: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: colors.border },
  colorCircleActive: { borderColor: colors.brandBlue, borderWidth: 3 },
  selectedColorText: { color: colors.muted, fontSize: 12, marginTop: 8, fontWeight: '600' },

  chips: { flexDirection: 'row', gap: 8 },
  chipsWrap: { flexWrap: 'wrap' },
  chip: { minHeight: 48, minWidth: 60, flexGrow: 1, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: 8 },
  chipActive: { borderColor: colors.brandBlue, backgroundColor: '#EEF5F8', borderWidth: 2 },
  chipText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  chipTextActive: { color: colors.brandBlue, fontWeight: '700' },
  
  twoColumns: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xl },
  numberField: { flex: 1, marginTop: spacing.xl },
  input: { height: 48, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, fontSize: 14, borderRadius: 8 },
  inputSuffix: { minHeight: 16, color: colors.brandBlue, fontSize: 11, fontWeight: '600', marginTop: 4 },
  
  collectionNotice: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: '#E2CB6E', backgroundColor: '#FFF9E2', borderRadius: 8 },
  collectionNoticeText: { flex: 1, color: '#67591B', fontSize: 11, lineHeight: 16, fontWeight: '600' },
  
  summary: { marginTop: spacing.xl, padding: spacing.lg, borderLeftWidth: 4, borderLeftColor: colors.primary, backgroundColor: colors.surface, borderRadius: 8 },
  summaryTitle: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  summaryVehicle: { color: colors.ink, fontSize: 16, fontWeight: '700', marginTop: 7 },
  summaryMeta: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 5 },
  
  submit: { height: 56, marginTop: spacing.xl, backgroundColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  submitDisabled: { opacity: 0.5 },
  submitText: { color: colors.surface, fontSize: 15, fontWeight: '700' },
  submitError: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: '#E8BABA', backgroundColor: '#FFF5F5', borderRadius: 8 }, 
  submitErrorText: { flex: 1, color: colors.danger, fontSize: 11, lineHeight: 16 },
  
  denied: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  deniedTitle: { color: colors.ink, fontSize: 16, fontWeight: '700', marginTop: spacing.md },
  deniedText: { color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: spacing.sm },
});
