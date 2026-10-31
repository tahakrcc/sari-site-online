import { useSafeRouter } from '@/lib/navigation';
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { LocalizedText as Text } from "@/components/ui/LocalizedText";
import { LocalizedTextInput as TextInput } from "@/components/ui/LocalizedTextInput";
import { LocalizedAlert as Alert } from "@/lib/localizedAlert";
import { errorMessage } from '@/lib/errors';

import { AppIcon } from "@/components/ui/AppIcon";
import { ActionButton } from "@/components/ui/ActionButton";
import { MarketHeader } from "@/components/ui/MarketHeader";
import { colors, spacing } from "@/constants/theme";
import { formatPrice } from "@/data/mock";
import { useMyPriceAlertForListing, useWatchlistMutations } from "@/hooks/api";
import { useListingByIdRaw } from "@/hooks/useMarketData";
import { usePlayerStore } from "@/store/player";
import { useListingMutations } from "@/hooks/api";
import { KeyboardSafeForm } from "@/components/ui/keyboard-safe-layout";
import { ListingPriceComparison } from '@/components/listing/ListingPriceComparison';
import { useListingPriceContext } from '@/hooks/api';

export default function PriceAlertScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useSafeRouter();
  const listing = useListingByIdRaw(id);
  const player = usePlayerStore((state) => state.player);
  const previous = useMyPriceAlertForListing(id);
  const { setPriceAlert } = useWatchlistMutations();
  const { updateListingPrice, removeListing } = useListingMutations();
  const isSeller = listing?.sellerId === player.id;
  const priceContext = useListingPriceContext(isSeller && !listing?.isConsignment ? id : undefined);
  const draftKey = `${player.id}:${id}`;
  const [draft, setDraft] = useState<{ key: string; value: string } | null>(null);
  const value = draft?.key === draftKey ? draft.value : String(isSeller
    ? listing?.price ?? 0
    : previous?.targetPrice ?? Math.round(((listing?.price ?? 0) * 0.95) / 1000) * 1000);
  const loading = listing === undefined || (listing !== null && !isSeller && previous === undefined);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const numericValue = Number(value);

  const confirmRemove = () => {
    if (!listing) return;
    const gameId = listing.id;
    Alert.alert(
      "İlanı kaldır",
      "İlan piyasadan kaldırılacak ve favori sahiplerine bildirim gönderilecek.",
      [
        { text: "Vazgeç", style: "cancel" },
        {
          text: "İlanı Kaldır",
          style: "destructive",
          onPress: async () => {
            await removeListing({ gameId });
            if (router.canGoBack()) router.back();
            else router.replace("/my-listings");
          },
        },
      ],
    );
  };

  if (loading || !listing)
    return (
      <View style={styles.screen}>
        <MarketHeader
          title="Fiyat İşlemleri"
          compact
          onBack={() => router.back()}
        />
        <View style={styles.missing}>
          <Text style={styles.missingText}>{loading ? 'Fiyat bilgileri yükleniyor…' : 'İlan artık aktif değil.'}</Text>
        </View>
      </View>
    );

  if (isSeller && listing.isConsignment) {
    return (
      <View style={styles.screen}>
        <MarketHeader title="İlan Fiyatını Yönet" compact onBack={() => router.back()} />
        <KeyboardSafeForm contentPadding={false} contentContainerStyle={styles.content}>
          <View style={styles.vehicle}>
            <Text style={styles.vehicleTitle}>{listing.brand} {listing.model} {listing.trim}</Text>
            <Text style={styles.currentLabel}>MEVCUT FİYAT</Text>
            <Text selectable style={styles.currentPrice}>{formatPrice(listing.price)}</Text>
          </View>
          <View style={styles.security}>
            <AppIcon name="lock" size={18} color={colors.brandBlue} />
            <Text style={styles.securityText}>Konsinye ilanın fiyat değişikliği araç sahibinin açık onayıyla uygulanır. Piyasa değerini ve yeni fiyatı düzenleme ekranında görebilirsin.</Text>
          </View>
          <ActionButton label="İLANI DÜZENLE" onPress={() => router.replace(`/listing/edit/${listing.id}`)} style={styles.primary} />
          <ActionButton accessibilityLabel="İlanı kaldır" label="İlanı Kaldır" tone="danger" onPress={confirmRemove} style={styles.remove} />
        </KeyboardSafeForm>
      </View>
    );
  }

  const save = async () => {
    if (saving || !Number.isSafeInteger(numericValue) || numericValue <= 0) return;
    setMessage("");
    setSaving(true);
    try {
      if (isSeller) {
        await updateListingPrice({
          gameId: listing.id,
          newPrice: numericValue,
        });
        setMessage("İlan fiyatı güncellendi. Fiyat alarmları kontrol edildi.");
      } else {
        await setPriceAlert({
          listingGameId: listing.id,
          targetPrice: numericValue,
        });
        setMessage("Fiyat alarmı kuruldu ve ilan favorilere eklendi.");
      }
    } catch (reason) {
      setMessage(
        errorMessage(reason),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.screen}>
      <MarketHeader
        title={isSeller ? "İlan Fiyatını Yönet" : "Fiyat Alarmı"}
        compact
        onBack={() => router.back()}
      />
      <KeyboardSafeForm contentPadding={false} contentContainerStyle={styles.content} showKeyboardToolbar>
        <View style={styles.vehicle}>
          <Text style={styles.vehicleId}>{listing.vehicleId}</Text>
          <Text style={styles.vehicleTitle}>
            {listing.brand} {listing.model} {listing.trim}
          </Text>
          <Text style={styles.currentLabel}>MEVCUT FİYAT</Text>
          <Text style={styles.currentPrice}>{formatPrice(listing.price)}</Text>
        </View>
        {isSeller ? <ListingPriceComparison
          marketValue={priceContext === undefined ? undefined : priceContext?.marketValue ?? null}
          currentPrice={listing.price} newPrice={numericValue} /> : null}
        <View style={styles.form}>
          <View style={styles.formIcon}>
            <AppIcon
              name={isSeller ? "document" : "bell"}
              size={24}
              color={colors.brandBlue}
            />
          </View>
          <Text style={styles.formTitle}>
            {isSeller ? "Yeni satış fiyatı" : "Hedef fiyatını belirle"}
          </Text>
          <Text style={styles.formText}>
            {isSeller
              ? "Fiyat düştüğünde hedefi karşılanan oyunculara otomatik bildirim gider."
              : "İlan bu tutara veya altına düştüğünde bildirim alırsın."}
          </Text>
          <Text style={styles.label}>
            {isSeller ? "YENİ FİYAT" : "HEDEF FİYAT"}
          </Text>
          <TextInput
            accessibilityLabel={isSeller ? "Yeni ilan fiyatı" : "Hedef fiyat"}
            value={value}
            onChangeText={(text) => setDraft({ key: draftKey, value: text.replace(/[^0-9]/g, "") })}
            keyboardType="number-pad"
            returnKeyType="done"
            onSubmitEditing={() => { void save(); }}
            style={styles.input}
          />
          <Text style={styles.preview}>{formatPrice(numericValue || 0)}</Text>
        </View>
        <View style={styles.security}>
          <AppIcon name="lock" size={18} color={colors.brandBlue} />
          <Text style={styles.securityText}>
            {isSeller
              ? "Fiyat değişikliği kayıt altına alınır."
              : "Alarm yalnızca senin hesabında görünür. Alarm kurmak ilanı otomatik olarak favoriye ekler."}
          </Text>
        </View>
        {message ? <Text style={styles.message}>{message}</Text> : null}
        <ActionButton
          accessibilityLabel={
            isSeller ? "İlan fiyatını güncelle" : "Fiyat alarmını kur"
          }
          label={
            isSeller
              ? "Fiyatı Güncelle"
              : previous
                ? "Alarmı Güncelle"
                : "Alarmı Kur"
          }
          icon={isSeller ? "document" : "bell"}
          busy={saving}
          disabled={!Number.isSafeInteger(numericValue) || numericValue <= 0}
          onPress={save}
          style={styles.primary}
        />
        {isSeller && (
          <ActionButton
            accessibilityLabel="İlanı kaldır"
            label="İlanı Kaldır"
            tone="danger"
            disabled={saving}
            onPress={confirmRemove}
            style={styles.remove}
          />
        )}
      </KeyboardSafeForm>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  vehicle: {
    padding: spacing.lg,
    borderTopWidth: 3,
    borderTopColor: colors.primary,
    backgroundColor: colors.surface,
  },
  vehicleId: { color: colors.brandBlue, fontSize: 8, fontWeight: "700" },
  vehicleTitle: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: "700",
    marginTop: 5,
  },
  currentLabel: {
    color: colors.muted,
    fontSize: 7,
    fontWeight: "700",
    marginTop: spacing.lg,
  },
  currentPrice: {
    color: colors.brandBlue,
    fontSize: 23,
    fontWeight: "800",
    marginTop: 3,
  },
  form: {
    alignItems: "center",
    marginTop: spacing.sm,
    padding: spacing.xl,
    backgroundColor: colors.surface,
  },
  formIcon: {
    width: 50,
    height: 50,
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
    alignItems: "center",
    justifyContent: "center",
  },
  formTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: "700",
    marginTop: spacing.md,
  },
  formText: {
    color: colors.muted,
    fontSize: 9,
    lineHeight: 14,
    textAlign: "center",
    marginTop: 5,
  },
  label: {
    alignSelf: "flex-start",
    color: colors.muted,
    fontSize: 8,
    fontWeight: "700",
    marginTop: spacing.lg,
  },
  input: {
    alignSelf: "stretch",
    minHeight: 48,
    marginTop: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.ink,
    fontSize: 15,
    fontWeight: "700",
  },
  preview: {
    alignSelf: "flex-start",
    color: colors.brandBlue,
    fontSize: 9,
    fontWeight: "700",
    marginTop: 5,
  },
  security: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
  },
  securityText: { flex: 1, color: colors.muted, fontSize: 9, lineHeight: 14 },
  message: {
    color: colors.success,
    fontSize: 9,
    textAlign: "center",
    marginTop: spacing.md,
  },
  primary: { marginTop: spacing.lg },
  remove: { marginTop: spacing.sm },
  missing: { flex: 1, alignItems: "center", justifyContent: "center" },
  missingText: { color: colors.muted, fontSize: 11 },
});
