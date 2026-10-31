import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { formatPrice } from '@/data/mock';
import { useSecondNow } from '@/hooks/useClockRefresh';
import { errorMessage } from '@/lib/errors';
import { colors } from '@/constants/theme';

export function SystemBuyoutCard({ listingGameId, onSold }: { listingGameId: string; onSold: () => void }) {
  const quote = useQuery(api.systemBuyout.quote, { listingGameId });
  const accept = useMutation(api.systemBuyout.accept);
  const now = useSecondNow();
  const [busy, setBusy] = useState(false);
  if (!quote) return null;
  const ready = now >= quote.availableAt;
  const minutes = Math.max(1, Math.ceil((quote.availableAt - now) / 60_000));
  const confirm = () => Alert.alert(
    'Hemen satış teklifi',
    `Sistem Bayi aracını ${formatPrice(quote.amount)} karşılığında hemen satın alacak. Bu tutar ${formatPrice(quote.marketValue)} piyasa değeri ve aracın durumuna göre hesaplandı; ilan fiyatın tutarı yükseltmez. İstersen ilanını açık bırakıp diğer alıcıları bekleyebilirsin.`,
    [
      { text: 'İlanı açık tut', style: 'cancel' },
      { text: 'Hemen sat', onPress: () => {
        if (busy) return;
        setBusy(true);
        void accept({ listingGameId, expectedAmount: quote.amount })
          .then(onSold)
          .catch((error) => Alert.alert('Satış tamamlanamadı', errorMessage(error, 'Lütfen tekrar dene.')))
          .finally(() => setBusy(false));
      } },
    ],
  );
  return <View style={styles.card}>
    <Text style={styles.eyebrow}>SİSTEM BAYİ TEKLİFİ</Text>
    <Text style={styles.title}>Bekle veya hemen sat</Text>
    <Text style={styles.description}>İlanın açık kalabilir. Hemen satış istersen sistem, piyasa değeri ve araç durumuna göre teklif verir.</Text>
    <View style={styles.values}>
      <Text style={styles.label}>Tahmini piyasa değeri</Text><Text style={styles.value}>{formatPrice(quote.marketValue)}</Text>
      <Text style={styles.label}>Hemen satış tutarı</Text><Text style={styles.offer}>{formatPrice(quote.amount)}</Text>
    </View>
    <Text style={styles.note}>İlan fiyatı {formatPrice(quote.askingPrice)} olsa da sistem teklifini artırmaz.</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Sistem teklifini incele" disabled={!ready || busy} onPress={confirm} style={[styles.button, (!ready || busy) && styles.disabled]}>
      <Text style={styles.buttonText}>{busy ? 'İşleniyor…' : ready ? 'Teklifi incele' : `${minutes} dk sonra açılır`}</Text>
    </Pressable>
  </View>;
}

export function SystemBuyerOfferCard({ listingGameId, onSold }: { listingGameId: string; onSold: () => void }) {
  const offer = useQuery(api.systemBuyer.offerForMyListing, { listingGameId });
  const respond = useMutation(api.systemBuyer.respondToOffer);
  const now = useSecondNow();
  const [busy, setBusy] = useState(false);
  const [counterDraft, setCounterDraft] = useState('');
  const [counterError, setCounterError] = useState('');
  if (!offer || offer.expiresAt <= now) return null;
  const act = (action: 'accept' | 'decline') => {
    if (busy) return;
    Alert.alert('Sistem Alıcısı teklifi', action === 'accept'
      ? `${formatPrice(offer.amount)} teklifini kabul edersen aracın sisteme satılacak ve ilan kapanacak.`
      : 'Teklifi reddetmek istiyor musun?', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: action === 'accept' ? 'Satışı onayla' : 'Reddet', onPress: () => {
        setBusy(true);
        void respond({ listingGameId, action }).then(() => { if (action === 'accept') onSold(); })
          .catch(error => Alert.alert('Teklif işlenemedi', errorMessage(error, 'Lütfen tekrar dene.')))
          .finally(() => setBusy(false));
      } },
    ]);
  };
  const hours = Math.max(1, Math.ceil((offer.expiresAt - now) / 3600_000));
  const sendCounter = () => {
    const counterPrice = Number(counterDraft.replace(/[^0-9]/g, ''));
    if (!Number.isSafeInteger(counterPrice) || counterPrice <= offer.amount) {
      setCounterError('Karşı teklifin sistem teklifinden yüksek olmalı.');
      return;
    }
    setCounterError('');
    Alert.alert('Karşı teklifi gönder', `${formatPrice(counterPrice)} karşı teklifini Sistem Alıcısı değerlendirecek. Uygun bulursa araç bu tutara satılır.`, [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Gönder', onPress: () => {
        setBusy(true);
        void respond({ listingGameId, action: 'counter', counterPrice })
          .then(result => {
            if (result) onSold();
            else Alert.alert('Karşı teklif kabul edilmedi', 'Sistem Alıcısı güvenli fiyat veya bütçe sınırı nedeniyle karşı teklifini kabul etmedi.');
          })
          .catch(error => Alert.alert('Karşı teklif gönderilemedi', errorMessage(error, 'Lütfen tekrar dene.')))
          .finally(() => setBusy(false));
      } },
    ]);
  };
  return <View style={styles.card}>
    <Text style={styles.eyebrow}>SİSTEM ALICISI TEKLİFİ</Text>
    <Text style={styles.title}>{formatPrice(offer.amount)} teklif geldi</Text>
    <Text style={styles.description}>İlanın bir süre satılmadığı için sistem teklif verdi. Kabul etmek zorunda değilsin; ilanı açık tutabilirsin. Teklif yaklaşık {hours} saat daha geçerli.</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Sistem Alıcısı teklifini kabul et" disabled={busy} onPress={() => act('accept')} style={[styles.button, busy && styles.disabled]}>
      <Text style={styles.buttonText}>{busy ? 'İşleniyor…' : 'Teklifi kabul et'}</Text>
    </Pressable>
    <Text style={styles.note}>Daha yüksek bir tutar istiyorsan karşı teklif gönder. Sistem uygun bulursa satış hemen tamamlanır.</Text>
    <TextInput accessibilityLabel="Sistem Alıcısına karşı teklif tutarı" keyboardType="number-pad"
      placeholder="Karşı teklif tutarı (₺)" value={counterDraft} onChangeText={setCounterDraft}
      style={styles.counterInput} />
    {counterError ? <Text style={styles.counterError}>{counterError}</Text> : null}
    <Pressable accessibilityRole="button" accessibilityLabel="Sistem Alıcısına karşı teklif gönder" disabled={busy}
      onPress={sendCounter} style={[styles.counterButton, busy && styles.disabled]}>
      <Text style={styles.counterButtonText}>Karşı teklif gönder</Text>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="Sistem Alıcısı teklifini reddet" disabled={busy} onPress={() => act('decline')} style={{ alignItems: 'center', padding: 12 }}>
      <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '700' }}>Teklifi reddet</Text>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, marginTop: 16, padding: 16, backgroundColor: '#F6F9FB', borderColor: '#BED4DF', borderWidth: 1, borderRadius: 10 },
  eyebrow: { color: colors.brandBlue, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  title: { color: colors.ink, fontSize: 17, fontWeight: '800', marginTop: 6 },
  description: { color: colors.muted, fontSize: 11, lineHeight: 17, marginTop: 6 },
  values: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 14, rowGap: 10 },
  label: { color: colors.muted, fontSize: 11, width: '55%' },
  value: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  offer: { color: colors.brandBlue, fontSize: 15, fontWeight: '800' },
  note: { color: colors.muted, fontSize: 10, lineHeight: 15, marginTop: 12 },
  counterInput: { marginTop: 10, borderWidth: 1, borderColor: '#BED4DF', borderRadius: 6,
    backgroundColor: colors.surface, color: colors.ink, paddingHorizontal: 12, paddingVertical: 10 },
  counterError: { color: colors.danger, fontSize: 11, marginTop: 6 },
  counterButton: { marginTop: 8, padding: 12, borderRadius: 6, borderWidth: 1,
    borderColor: colors.brandBlue, alignItems: 'center' },
  counterButtonText: { color: colors.brandBlue, fontSize: 12, fontWeight: '800' },
  button: { backgroundColor: colors.brandBlue, borderRadius: 6, alignItems: 'center', padding: 13, marginTop: 14 },
  disabled: { opacity: 0.5 },
  buttonText: { color: colors.surface, fontSize: 12, fontWeight: '800' },
});
