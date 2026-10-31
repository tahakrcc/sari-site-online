import { useSafeRouter } from '@/lib/navigation';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  Switch,
  TextInput as NativeTextInput,
  View,
} from 'react-native';

import { ActionButton } from '@/components/ui/ActionButton';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { ScreenState } from '@/components/ui/ScreenState';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useAnyListing, useListingEditMutations, useListingPriceContext } from '@/hooks/api';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { KeyboardSafeForm } from '@/components/ui/keyboard-safe-layout';
import { ListingPriceComparison } from '@/components/listing/ListingPriceComparison';
import { errorMessage } from '@/lib/errors';

export default function ListingEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useSafeRouter();
  const listing = useAnyListing(id);
  const { submitListingEdit } = useListingEditMutations();
  const priceContext = useListingPriceContext(id);
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [inspectionShared, setInspectionShared] = useState(false);
  const [initializedFor, setInitializedFor] = useState('');
  const [busy, setBusy] = useState(false);
  const priceRef = useRef<NativeTextInput>(null);
  const locationRef = useRef<NativeTextInput>(null);
  const descriptionRef = useRef<NativeTextInput>(null);

  useEffect(() => {
    if (!listing || initializedFor === listing.id) return;
    setTitle(listing.title ?? `${listing.brand} ${listing.model} ${listing.trim}`);
    setPrice(String(listing.price));
    setLocation(listing.location);
    setDescription(listing.description ?? listing.sellerDeclaration?.description ?? '');
    setInspectionShared(Boolean(listing.inspectionShared));
    setInitializedFor(listing.id);
  }, [initializedFor, listing]);

  if (listing === undefined) {
    return <View style={styles.screen}><MarketHeader title="İlanı Düzenle" compact onBack={() => router.back()} /><ScreenState kind="loading" title="İlan hazırlanıyor" description="Güncel ilan bilgileri getiriliyor." /></View>;
  }
  if (listing === null || !id) {
    return <View style={styles.screen}><MarketHeader title="İlanı Düzenle" compact onBack={() => router.back()} /><ScreenState kind="empty" title="İlan bulunamadı" description="İlan kaldırılmış veya artık erişilemiyor olabilir." /></View>;
  }

  const numericPrice = Number(price.replace(/[^0-9]/g, ''));
  const priceChanged = numericPrice !== listing.price;
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await submitListingEdit({
        listingGameId: listing.id,
        proposed: {
          title,
          price: numericPrice,
          location,
          description,
          inspectionShared,
        },
      });
      if (result.mode === 'pending') {
        Alert.alert('Onaya gönderildi', priceChanged
          ? 'Fiyat değişikliği için araç sahibinin açık onayı gerekir. 24 saat içinde onaylanmazsa istek iptal edilir.'
          : 'Araç sahibinin 24 saat içinde reddetmediği diğer değişiklikler otomatik uygulanır.');
        router.replace(`/listing/edit-request/${result.requestId}`);
      } else {
        Alert.alert('İlan güncellendi', 'Değişiklikler hemen uygulandı.');
        router.replace(`/listing/${listing.id}`);
      }
    } catch (error) {
      Alert.alert('İlan güncellenemedi', errorMessage(error, 'İlan güncellenemedi. Lütfen tekrar dene.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <MarketHeader title="İlanı Düzenle" compact onBack={() => router.back()} />
      <KeyboardSafeForm contentPadding={false} contentContainerStyle={styles.content} showKeyboardToolbar>
        <View style={styles.summary}>
          <Text style={styles.summaryTitle}>{listing.brand} {listing.model} {listing.trim}</Text>
          <Text style={styles.summaryMeta}>{formatPrice(listing.price)} · {listing.location}</Text>
        </View>

        {listing.isConsignment ? (
          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>Araç sahibinin onayı gerekir</Text>
            <Text style={styles.noticeText}>{priceChanged
              ? 'Fiyat değişikliği araç sahibinin açık onayıyla uygulanır. 24 saat içinde onaylanmazsa istek iptal edilir.'
              : 'Diğer değişiklikler araç sahibine gönderilir. Sahibi 24 saat içinde reddetmezse otomatik onaylanır.'}</Text>
          </View>
        ) : null}

        <Field label="İlan başlığı">
          <TextInput value={title} onChangeText={setTitle} maxLength={80} returnKeyType="next" onSubmitEditing={() => priceRef.current?.focus()} style={styles.input} />
        </Field>
        <Field label="Fiyat">
          <TextInput ref={priceRef} value={price} onChangeText={(value) => setPrice(value.replace(/[^0-9]/g, ''))} keyboardType="number-pad" returnKeyType="next" onSubmitEditing={() => locationRef.current?.focus()} style={styles.input} />
        </Field>
        <ListingPriceComparison marketValue={priceContext === undefined ? undefined : priceContext?.marketValue ?? null}
          currentPrice={listing.price} newPrice={numericPrice} />
        <Field label="Konum">
          <TextInput ref={locationRef} value={location} onChangeText={setLocation} maxLength={80} returnKeyType="next" onSubmitEditing={() => descriptionRef.current?.focus()} style={styles.input} />
        </Field>
        <Field label="İlan açıklaması">
          <TextInput ref={descriptionRef} value={description} onChangeText={setDescription} maxLength={2000} multiline returnKeyType="default" style={[styles.input, styles.textarea]} />
        </Field>
        <View style={styles.switchRow}>
          <View style={styles.switchCopy}>
            <Text style={styles.label}>Ekspertiz raporunu paylaş</Text>
            <Text style={styles.hint}>Açık olduğunda alıcılar mevcut raporu ilanda görebilir.</Text>
          </View>
          <Switch value={inspectionShared} onValueChange={setInspectionShared} trackColor={{ true: colors.brandBlue }} />
        </View>
        <ActionButton label={listing.isConsignment ? 'ARAÇ SAHİBİNİN ONAYINA GÖNDER' : 'DEĞİŞİKLİKLERİ KAYDET'} onPress={submit} busy={busy} disabled={!title.trim() || !location.trim() || numericPrice <= 0} />
      </KeyboardSafeForm>
    </View>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text>{children}</View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.md },
  summary: { padding: spacing.lg, backgroundColor: colors.brandBlue },
  summaryTitle: { color: colors.surface, fontSize: 16, fontWeight: '900' },
  summaryMeta: { color: '#D7E3E9', fontSize: 12, marginTop: 4 },
  notice: { padding: spacing.md, borderWidth: 1, borderColor: '#E2C45A', backgroundColor: '#FFF9E2' },
  noticeTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  noticeText: { color: colors.muted, fontSize: 11, lineHeight: 17, marginTop: 4 },
  field: { gap: spacing.sm },
  label: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  input: { minHeight: 48, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.ink, fontSize: 14 },
  textarea: { minHeight: 120, paddingTop: spacing.md, textAlignVertical: 'top' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  switchCopy: { flex: 1 },
  hint: { color: colors.muted, fontSize: 10, lineHeight: 15, marginTop: 3 },
});
