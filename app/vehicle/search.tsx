import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useSafeRouter } from '@/lib/navigation';
import { useEffect } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { colors } from '@/constants/theme';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

export default function VehicleSearchHandler() {
  const { q } = useLocalSearchParams<{ q: string }>();
  const router = useSafeRouter();
  
  const searchResult = useQuery(api.vehicles.resolveSearchId, { searchId: q || '' });

  useEffect(() => {
    if (!searchResult) return; // Loading

    if (searchResult.status === 'not_found') {
      Alert.alert("Bulunamadı", "Girdiğiniz koda ait bir araç bulunamadı.", [
        { text: "Tamam", onPress: () => router.back() }
      ]);
    } else if (searchResult.status === 'listed') {
      router.replace(`/listing/${searchResult.listingGameId}`);
    } else if (searchResult.status === 'owned') {
      router.replace(`/vehicle/${searchResult.vehicleGameId}`);
    } else if (searchResult.status === 'other_player') {
      Alert.alert(
        "Satılık Değil",
        `Bu araç ${searchResult.ownerName} adlı oyuncuya (veya galeriye) ait ve şu anda satılık değil.`,
        [{ text: "Tamam", onPress: () => router.back() }]
      );
    } else if (searchResult.status === 'system') {
       Alert.alert(
        "Sistem Aracı",
        "Bu araç sisteme ait ve şu anda satılık değil.",
        [{ text: "Tamam", onPress: () => router.back() }]
      );
    }
  }, [searchResult, router]);

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Araç Aranıyor..." compact onBack={() => router.back()} />
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.brandBlue} />
        <Text style={styles.loadingText}>Araç durumu sorgulanıyor...</Text>
      </View>
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { marginTop: 16, color: colors.muted, fontSize: 14 }
});
