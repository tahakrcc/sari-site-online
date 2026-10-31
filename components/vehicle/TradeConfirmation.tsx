import { AppModal as Modal } from '@/components/ui/AppModal';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { ActionButton } from '@/components/ui/ActionButton';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { TradeShowroom } from './TradeShowroom';
import { useVehiclesByIdsBatch } from '@/hooks/useMarketData';
import { useVehicleModelUrls } from '@/hooks/useVehicleModel';
import { vehicleModelSlug } from '@/data/catalog';
import { formatPrice } from '@/data/mock';
import { tradeCelebration } from '@/lib/tradeCelebration';
import { useSettings } from '@/store/settings';
import { haptics } from '@/lib/haptics';
import { sfx } from '@/lib/sound';
import type { TradeOffer } from '@/types/trade';

type Props = { offer: TradeOffer; action: 'accept' | 'accept_counter'; playerId: string; error: string; onConfirm: () => Promise<boolean>; onClose: () => void };
export function TradeConfirmation({ offer, action, playerId, error, onConfirm, onClose }: Props) {
  const details = tradeCelebration(offer, playerId, action);
  const focused = useIsFocused();
  const celebration = useSettings((state) => state.celebration);
  const [processing, setProcessing] = useState(false);
  const [active, setActive] = useState(false);
  const submitting = useRef(false);
  const completed = useRef(false);
  const vehicles = useVehiclesByIdsBatch(details ? [details.givenId, details.receivedId] : []);
  const given = vehicles.find((vehicle) => vehicle.id === details?.givenId);
  const received = vehicles.find((vehicle) => vehicle.id === details?.receivedId);
  const urls = useVehicleModelUrls(celebration && focused ? [given ? given.model3d ?? vehicleModelSlug(given.brand, given.model) : undefined, received ? received.model3d ?? vehicleModelSlug(received.brand, received.model) : undefined] : []);
  const confirm = async () => {
    if (submitting.current || completed.current || !details) return;
    submitting.current = true; setProcessing(true);
    try {
      const success = await onConfirm();
      if (success) {
        completed.current = true;
        haptics.success(); sfx.success();
        if (celebration) setActive(true); else onClose();
      }
    } finally { submitting.current = false; setProcessing(false); }
  };
  if (!details) return null;
  return <Modal systemBarStyle={processing || active ? 'light' : 'dark'} visible={focused} animationType="fade" presentationStyle="fullScreen" onRequestClose={() => { if (!submitting.current) onClose(); }}>
    <View style={styles.screen}>
      {celebration ? <TradeShowroom givenUrl={urls[0]} receivedUrl={urls[1]} givenName={details.givenName} receivedName={details.receivedName} cashDelta={details.cashDelta} active={active} processing={processing} focused={focused} onDone={onClose} /> : null}
      <SafeAreaView style={styles.screen}>
        <MarketHeader title="Takası Onayla" compact onBack={() => { if (!submitting.current) onClose(); }} />
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.title}>Anlaşmayı tamamlayalım</Text>
          <View style={styles.card}><Text style={styles.label}>VERDİĞİN ARAÇ</Text><Text style={styles.vehicle}>{details.givenName}</Text></View>
          <View style={styles.card}><Text style={styles.label}>ALDIĞIN ARAÇ</Text><Text style={styles.vehicle}>{details.receivedName}</Text></View>
          <View style={styles.card}><Text style={styles.label}>NAKİT FARKI</Text><Text style={styles.cash}>{details.cashDelta > 0 ? `${formatPrice(details.cashDelta)} alacaksın` : details.cashDelta < 0 ? `${formatPrice(-details.cashDelta)} ödeyeceksin` : 'Nakit farkı yok'}</Text>{details.fee > 0 ? <Text style={styles.note}>Tahmini işlem bedeli: {formatPrice(details.fee)}. Kesin tutar takas sırasında hesaplanır.</Text> : null}</View>
          <Text style={styles.note}>Onayladığında araçlar ve nakit farkı karşılıklı aktarılır.</Text>
          {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}
          <ActionButton label="Takası Tamamla" icon="refresh" busy={processing} disabled={active} onPress={confirm} />
          <ActionButton label="Vazgeç" tone="secondary" disabled={processing || active} onPress={onClose} />
        </ScrollView>
      </SafeAreaView>
    </View>
  </Modal>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F5F5F5' }, content: { padding: 24, gap: 18 }, title: { fontSize: 20, fontWeight: '600', color: '#17191E' },
  card: { padding: 18, gap: 10, borderWidth: 1, borderColor: '#E1E3E6', backgroundColor: '#FFFFFF' }, label: { fontSize: 10, fontWeight: '600', letterSpacing: 1.2, color: '#73777F' }, vehicle: { fontSize: 16, fontWeight: '600', color: '#17191E' }, cash: { fontSize: 17, fontWeight: '600', color: '#087A9C' }, note: { fontSize: 12, lineHeight: 19, color: '#686C74' }, error: { fontSize: 13, color: '#B53434' },
});
