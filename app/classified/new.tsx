import { useMutation } from 'convex/react';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { LocationPicker } from '@/components/ui/LocationPicker';
import { colors, spacing } from '@/constants/theme';
import { api } from '@/convex/_generated/api';
import { classifiedSections, isClassifiedSection } from '@/data/classifieds';
import { formatPrice } from '@/data/mock';

const attributeTemplates = {
  rental: ['Marka', 'Model', 'Yıl', 'Yakıt', 'Vites', 'Günlük KM'],
} as const;

export default function NewClassifiedScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ section?: string }>();
  const section = isClassifiedSection(params.section) ? params.section : 'rental';
  const meta = classifiedSections[section];
  const createListing = useMutation(api.classifieds.create);
  const generateUploadUrl = useMutation(api.classifieds.generateUploadUrl);
  const [category, setCategory] = useState('');
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [attributes, setAttributes] = useState<Record<string, string>>({});
  const [photos, setPhotos] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const numericPrice = Number(price);
  const suffix = section === 'rental' ? '/ gün' : category === 'house-rent' ? '/ ay' : category === 'daily-rent' ? '/ gün' : undefined;
  const fields = attributeTemplates[section];
  const valid = useMemo(() => Boolean(category && title.trim().length >= 8 && numericPrice > 0 && location.trim() && description.trim().length >= 20 && photos.length > 0 && fields.slice(0, 3).every((field) => attributes[field]?.trim())), [attributes, category, description, fields, location, numericPrice, photos.length, title]);

  const pickPhotos = async () => {
    const remaining = 10 - photos.length;
    if (!remaining) return Alert.alert('Fotoğraf sınırı', 'Bir ilana en fazla 10 fotoğraf eklenebilir.');
    if (Platform.OS !== 'web') {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) return Alert.alert('Fotoğraf izni gerekli', 'İlan fotoğraflarını seçebilmek için galeri erişimine izin verin.');
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: remaining, quality: 0.85, orderedSelection: true });
    if (!result.canceled) setPhotos((current) => [...current, ...result.assets].slice(0, 10));
  };

  const uploadPhoto = async (photo: ImagePicker.ImagePickerAsset) => {
    const uploadUrl = await generateUploadUrl({});
    const source = await fetch(photo.uri);
    const blob = await source.blob();
    const response = await fetch(uploadUrl, { method: 'POST', headers: { 'Content-Type': photo.mimeType ?? blob.type ?? 'image/jpeg' }, body: blob });
    if (!response.ok) throw new Error('Fotoğraf sunucuya yüklenemedi.');
    const payload = await response.json();
    return payload.storageId;
  };

  const publish = async () => {
    if (!valid || submitting) return;
    setSubmitting(true);
    setUploadProgress(0);
    try {
      const mediaStorageIds = [];
      for (let index = 0; index < photos.length; index += 1) {
        mediaStorageIds.push(await uploadPhoto(photos[index]));
        setUploadProgress(index + 1);
      }
      const id = await createListing({ section, category, title, price: numericPrice, priceSuffix: suffix, location, description, attributes: fields.map((label) => ({ label, value: attributes[label] ?? '' })).filter((item) => item.value.trim()), mediaStorageIds });
      Alert.alert('İlan yayınlandı', `${meta.shortLabel} ilanınız başarıyla yayına alındı.`);
      router.replace(`/classified/${id}`);
    } catch (error) {
      Alert.alert('İlan yayınlanamadı', error instanceof Error ? error.message : 'Beklenmeyen bir hata oluştu.');
    } finally {
      setSubmitting(false);
      setUploadProgress(0);
    }
  };

  return <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <MarketHeader title={`${meta.shortLabel} İlanı Ver`} compact onBack={() => router.back()} />
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <View style={styles.intro}><Text style={styles.eyebrow}>YENİ İLAN</Text><Text style={styles.introTitle}>{meta.label}</Text><Text style={styles.introText}>Kategoriye uygun bilgileri eksiksiz girin. Doldurduğunuz alanlar ilan detayında ve filtrelerde kullanılır.</Text></View>

      <Step index="1" title="Alt kategori" />
      <View style={styles.categories}>{meta.categories.map((item) => <Pressable accessibilityLabel={`${item.label} kategorisini seç`} key={item.id} onPress={() => setCategory(item.id)} style={[styles.category, category === item.id && styles.categoryActive]}><View style={styles.categoryMark}><Text style={styles.categoryMonogram}>{item.monogram}</Text></View><View style={styles.categoryCopy}><Text style={styles.categoryName}>{item.label}</Text><Text style={styles.categoryMeta}>{item.description}</Text></View>{category === item.id ? <AppIcon name="verified" size={16} color={colors.brandBlue} /> : null}</Pressable>)}</View>

      <Step index="2" title="Temel ilan bilgileri" />
      <Field label="İLAN BAŞLIĞI" accessibilityLabel="İlan başlığı" value={title} onChangeText={setTitle} placeholder="Açık ve açıklayıcı bir başlık yazın" />
      <Field label="FİYAT" accessibilityLabel="İlan fiyatı" value={price} onChangeText={(value) => setPrice(value.replace(/[^0-9]/g, ''))} placeholder="0" keyboardType="number-pad" />
      <Text style={styles.pricePreview}>{numericPrice ? `${formatPrice(numericPrice)}${suffix ?? ''}` : 'Geçerli fiyat girin'}</Text>
      <LocationPicker label="İL, İLÇE" accessibilityLabel="İlan konumu seç" value={location} onChange={setLocation} />

      <Step index="3" title="Kategori özellikleri" />
      {fields.map((field) => <Field key={field} label={field.toLocaleUpperCase('tr-TR')} accessibilityLabel={field} value={attributes[field] ?? ''} onChangeText={(value) => setAttributes((current) => ({ ...current, [field]: value }))} placeholder={`${field} girin`} />)}

      <Step index="4" title="Açıklama ve görseller" />
      <Text style={styles.label}>İLAN AÇIKLAMASI</Text><TextInput accessibilityLabel="İlan açıklaması" value={description} onChangeText={setDescription} multiline maxLength={1000} placeholder="İlanın durumunu ve önemli ayrıntıları yazın" placeholderTextColor={colors.subtle} style={[styles.input, styles.textarea]} />
      <Pressable accessibilityLabel="İlan fotoğraflarını seç" onPress={pickPhotos} style={styles.media}><AppIcon name="gallery" size={23} color={colors.brandBlue} /><View style={styles.mediaCopy}><Text style={styles.mediaTitle}>{photos.length ? 'Başka fotoğraf ekle' : 'Galeriden fotoğraf seç'}</Text><Text style={styles.mediaText}>{photos.length}/10 fotoğraf · İlk görsel kapak fotoğrafıdır.</Text></View><AppIcon name="add" size={18} color={colors.brandBlue} /></Pressable>
      {photos.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoList}>{photos.map((photo, index) => <View key={`${photo.uri}-${index}`} style={styles.photoItem}><Image source={{ uri: photo.uri }} resizeMode="cover" style={styles.photoPreview} />{index === 0 ? <Text style={styles.coverBadge}>KAPAK</Text> : null}<Pressable accessibilityLabel={`${index + 1}. fotoğrafı kaldır`} onPress={() => setPhotos((current) => current.filter((_, photoIndex) => photoIndex !== index))} style={styles.removePhoto}><Text style={styles.removePhotoText}>×</Text></Pressable></View>)}</ScrollView> : <Text style={styles.photoRequirement}>İlanı yayınlamak için en az 1 fotoğraf ekleyin.</Text>}

      <View style={styles.notice}><AppIcon name="shield" size={19} color={colors.brandBlue} /><Text style={styles.noticeText}>İlan bilgilerinin doğruluğundan ilan sahibi sorumludur. Yanıltıcı ilanlar sistemden kaldırılır.</Text></View>
      <Pressable accessibilityLabel="Yeni ilanı yayınla" disabled={!valid || submitting} onPress={publish} style={[styles.publish, (!valid || submitting) && styles.publishDisabled]}><Text style={styles.publishText}>{submitting ? `Fotoğraflar yükleniyor ${uploadProgress}/${photos.length}` : 'İlanı Önizle ve Yayınla'}</Text></Pressable>
    </ScrollView>
  </KeyboardAvoidingView>;
}

function Step({ index, title }: { index: string; title: string }) { return <View style={styles.stepRow}><View style={styles.step}><Text style={styles.stepText}>{index}</Text></View><Text style={styles.stepTitle}>{title}</Text></View>; }
function Field(props: { label: string; accessibilityLabel: string; value: string; onChangeText: (value: string) => void; placeholder: string; keyboardType?: 'default' | 'number-pad' }) { return <><Text style={styles.label}>{props.label}</Text><TextInput accessibilityLabel={props.accessibilityLabel} value={props.value} onChangeText={props.onChangeText} placeholder={props.placeholder} placeholderTextColor={colors.subtle} keyboardType={props.keyboardType} style={styles.input} /></>; }

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, content: { padding: spacing.lg, paddingBottom: 100 }, intro: { padding: spacing.lg, borderWidth: 1, borderTopWidth: 3, borderColor: colors.border, borderTopColor: colors.primary, backgroundColor: colors.surface }, eyebrow: { color: colors.brandBlue, fontSize: 7, fontWeight: '900', letterSpacing: 0.8 }, introTitle: { color: colors.ink, fontSize: 17, fontWeight: '900', marginTop: 4 }, introText: { color: colors.muted, fontSize: 9, lineHeight: 15, marginTop: 5 },
  stepRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.xl, marginBottom: spacing.md }, step: { width: 25, height: 25, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F2F7F9' }, stepText: { color: colors.brandBlue, fontSize: 9, fontWeight: '900' }, stepTitle: { color: colors.ink, fontSize: 13, fontWeight: '900', marginLeft: spacing.sm },
  categories: { borderTopWidth: 1, borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, category: { minHeight: 61, flexDirection: 'row', alignItems: 'center', padding: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border }, categoryActive: { backgroundColor: '#FFF9E2', borderColor: '#D9BD45' }, categoryMark: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' }, categoryMonogram: { color: colors.brandBlue, fontSize: 7, fontWeight: '900' }, categoryCopy: { flex: 1, marginLeft: spacing.sm }, categoryName: { color: colors.text, fontSize: 9, fontWeight: '900' }, categoryMeta: { color: colors.subtle, fontSize: 7, marginTop: 3 },
  label: { color: colors.muted, fontSize: 8, fontWeight: '900', letterSpacing: 0.6, marginTop: spacing.md, marginBottom: 6 }, input: { minHeight: 46, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, fontSize: 11 }, textarea: { height: 110, paddingTop: spacing.md, textAlignVertical: 'top' }, pricePreview: { color: colors.brandBlue, fontSize: 8, fontWeight: '800', marginTop: 4 },
  media: { minHeight: 80, flexDirection: 'row', alignItems: 'center', padding: spacing.md, marginTop: spacing.md, borderWidth: 1, borderStyle: 'dashed', borderColor: '#9EBAC8', backgroundColor: '#F5F9FB' }, mediaCopy: { flex: 1, marginLeft: spacing.md }, mediaTitle: { color: colors.brandBlue, fontSize: 9, fontWeight: '900' }, mediaText: { color: colors.muted, fontSize: 7, marginTop: 4 }, photoList: { gap: spacing.sm, paddingTop: spacing.sm, paddingRight: spacing.md }, photoItem: { width: 112, height: 88, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: '#E9EBEE' }, photoPreview: { width: '100%', height: '100%' }, coverBadge: { position: 'absolute', left: 0, bottom: 0, paddingHorizontal: 6, paddingVertical: 4, color: colors.ink, backgroundColor: colors.primary, fontSize: 5, fontWeight: '900' }, removePhoto: { position: 'absolute', right: 4, top: 4, width: 23, height: 23, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: 'rgba(25,25,25,0.82)' }, removePhotoText: { color: colors.surface, fontSize: 17, lineHeight: 19, fontWeight: '600' }, photoRequirement: { color: colors.danger, fontSize: 7, fontWeight: '700', marginTop: 6 }, notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.xl, padding: spacing.md, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' }, noticeText: { flex: 1, color: colors.muted, fontSize: 8, lineHeight: 13 }, publish: { height: 50, alignItems: 'center', justifyContent: 'center', marginTop: spacing.xl, backgroundColor: colors.brandBlue }, publishDisabled: { opacity: 0.4 }, publishText: { color: colors.surface, fontSize: 10, fontWeight: '900' },
});
