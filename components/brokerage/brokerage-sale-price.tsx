import { useRef, useState } from 'react';
import { View } from 'react-native';
import { useConvex, useQuery } from 'convex/react';
import { randomUUID } from 'expo-crypto';
import type { FunctionReturnType } from 'convex/server';
import { api } from '@/convex/_generated/api';
import { brokerageSalePriceApi } from '@/shared/brokerageSalePriceApi';
import { formatPrice } from '@/data/mock';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { BrokerageButton as Button, BrokerageCard as Card, brokerageStyles as s } from './brokerage-controls';

type Sale = NonNullable<FunctionReturnType<typeof api.brokerageSales.current>>;

export function BrokerageSalePrice({ sale, online, canOpen, readOnly = false }:
  { sale: Sale; online: boolean; canOpen: boolean; readOnly?: boolean }) {
  const convex = useConvex();
  const offer = useQuery(brokerageSalePriceApi.current, { sessionId: sale.id });
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pendingRequest = useRef<{ key: string; id: string } | null>(null);
  const submit = async (action: 'open' | 'counter' | 'accept') => {
    if (!online || busy) return;
    const sellerPrice = Number(amount.replace(/[^0-9]/g, ''));
    if (action === 'counter' && (!Number.isSafeInteger(sellerPrice) || sellerPrice <= (offer?.buyerPrice ?? 0)
      || sellerPrice > sale.askingPrice)) {
      setError(`Karşı teklif, mevcut tekliften yüksek ve ${formatPrice(sale.askingPrice)} tutarını aşmamalı.`);
      return;
    }
    setBusy(true); setError('');
    const key = `${action}:${sale.revision}:${action === 'counter' ? sellerPrice : ''}`;
    const id = pendingRequest.current?.key === key ? pendingRequest.current.id : randomUUID();
    pendingRequest.current = { key, id };
    const args = { sessionId: sale.id, expectedRevision: sale.revision, requestId: id };
    try {
      if (action === 'open') await convex.mutation(brokerageSalePriceApi.open, args);
      else if (action === 'accept') await convex.mutation(brokerageSalePriceApi.accept, args);
      else await convex.mutation(brokerageSalePriceApi.counter, { ...args, sellerPrice });
      pendingRequest.current = null;
      setAmount('');
    } catch {
      setError('Teklif kaydedilemedi. Görüşme durumunu kontrol edip tekrar dene.');
    } finally { setBusy(false); }
  };
  if (readOnly && !offer) return null;
  return <Card>
    <Text style={s.sectionTitle}>Fiyat pazarlığı</Text>
    {offer === undefined && <Text style={s.muted}>Teklifler yükleniyor…</Text>}
    {offer === null && !readOnly && <>
      <Text style={s.muted}>Araç konuşmasının ve alıcının kontrol kararının ardından fiyatı sorabilirsin.</Text>
      <Button primary disabled={!canOpen || !online || busy} onPress={() => void submit('open')}>
        {busy ? 'Bekleniyor…' : 'Alıcının teklifini sor'}
      </Button>
    </>}
    {offer && <View style={{ gap: 8 }}>
      <Text style={s.body}>{offer.buyerText}</Text>
      <Text style={s.sectionTitle}>{formatPrice(offer.buyerPrice)}</Text>
      {!readOnly && (offer.outcome === 'open' || offer.outcome === 'countered') && <>
        <Button primary disabled={!online || busy} onPress={() => void submit('accept')}>Teklifi kabul et</Button>
        <Text style={s.label}>Karşı teklifin</Text>
        <TextInput value={amount} onChangeText={text => { setAmount(text); pendingRequest.current = null; }}
          keyboardType="number-pad" placeholder="Tutar (₺)" accessibilityLabel="Karşı teklif tutarı"
          style={{ borderWidth: 1, borderColor: '#aebdb5', backgroundColor: '#fff', color: '#173a30',
            borderRadius: 9, padding: 12, minHeight: 48 }}/>
        <Button disabled={!online || busy} onPress={() => void submit('counter')}>Karşı teklif ver</Button>
      </>}
      {offer.outcome === 'agreed' && <Text style={s.body}>Fiyat üzerinde anlaştınız. Satışı onaylayabilirsin.</Text>}
      {offer.outcome === 'buyer_left' && <Text style={s.muted}>Alıcı ayrıldı. Araç ve günlük satım hakkın sende kaldı.</Text>}
    </View>}
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
  </Card>;
}
