import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { AdminSection, AdminShell } from '@/components/admin/AdminShell';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useAdminTransactions } from '@/hooks/api';

export default function AdminTransactionsScreen() {
  const router = useRouter();
  const [listing, setListing] = useState('');
  const [vehicle, setVehicle] = useState('');
  const history = useAdminTransactions({ listingGameId: listing.trim() || undefined, vehicleGameId: vehicle.trim() || undefined });
  return (
    <AdminShell title="İşlem Geçmişi">
      <AdminSection title="Filtreler" hint="İlan veya araç numarasıyla defter kaydını daraltın.">
        <TextInput value={listing} onChangeText={setListing} placeholder="İlan no" style={styles.input} />
        <TextInput value={vehicle} onChangeText={setVehicle} placeholder="Araç no" style={styles.input} />
      </AdminSection>
      <AdminSection title="En yeni işlemler">
        {history.results.map((tx) => (
          <View key={tx.id} style={styles.row}>
            <View style={styles.parties}>
              <Pressable disabled={!tx.seller.id} onPress={() => tx.seller.id && router.push(`/admin/player/${tx.seller.id}`)}><Text style={[styles.party, !tx.seller.id && styles.disabled]}>{tx.seller.name}</Text></Pressable>
              <Text style={styles.arrow}> → </Text>
              <Pressable disabled={!tx.buyer.id} onPress={() => tx.buyer.id && router.push(`/admin/player/${tx.buyer.id}`)}><Text style={[styles.party, !tx.buyer.id && styles.disabled]}>{tx.buyer.name}</Text></Pressable>
            </View>
            <Text style={styles.meta}>{tx.listingGameId} · {tx.vehicleGameId} · {tx.source}</Text>
            <Text style={styles.price}>{formatPrice(tx.price)} · {new Date(tx.completedAt).toLocaleString('tr-TR')}</Text>
          </View>
        ))}
        {history.status === 'CanLoadMore' ? <Pressable onPress={() => history.loadMore(30)} style={styles.more}><Text style={styles.moreText}>DAHA FAZLA</Text></Pressable> : null}
      </AdminSection>
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 44, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text },
  row: { padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  parties: { flexDirection: 'row', alignItems: 'center' }, party: { color: colors.brandBlue, fontSize: 11, fontWeight: '900' }, disabled: { color: colors.muted }, arrow: { color: colors.subtle },
  meta: { marginTop: 4, color: colors.muted, fontSize: 8 }, price: { marginTop: 4, color: colors.ink, fontSize: 9, fontWeight: '800' },
  more: { minHeight: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.brandBlue }, moreText: { color: colors.brandBlue, fontWeight: '900', fontSize: 9 },
});
