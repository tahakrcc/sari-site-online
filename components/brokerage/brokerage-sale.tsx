import { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useConvex, useQuery } from 'convex/react';
import { randomUUID } from 'expo-crypto';
import { api } from '@/convex/_generated/api';
import { useNetworkStatusOptional } from '@/providers/NetworkStatusProvider';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { formatPrice } from '@/data/mock';
import { LocalizedAlert } from '@/lib/localizedAlert';
import { remainingServerSeconds, type ServerClockAnchor } from '@/lib/brokerageSearchClient';
import { BrokerageHub } from './brokerage-hub';
import { BrokerageBackdrop } from './brokerage-backdrop';
import { BrokerageSaleDialogue } from './brokerage-sale-dialogue';
import { BrokerageButton as Button, BrokerageCard as Card, brokerageStyles as s } from './brokerage-controls';

export function BrokerageSale({ active, hasActiveBuy, balance, onSkills, onHistory, onExit }: {
  active: boolean; hasActiveBuy: boolean; balance: number; onSkills: () => void; onHistory: () => void;
  onExit?: () => void;
}) {
  const convex = useConvex();
  const online = useNetworkStatusOptional().status !== 'offline';
  const session = useQuery(api.brokerageSales.current, active ? {} : 'skip');
  const availability = useQuery(api.brokerageSales.availability, active ? {} : 'skip');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [anchor, setAnchor] = useState<ServerClockAnchor | null>(null);
  const [tick, setTick] = useState(() => performance.now());
  const pendingStartId = useRef<string | null>(null);
  const pendingCancelId = useRef<string | null>(null);
  const pendingCompleteId = useRef<string | null>(null);
  const lastRefreshed = useRef<string | null>(null);
  const remaining = session?.status === 'traveling'
    ? remainingServerSeconds(session.travelReadyAt, anchor, tick) : null;
  const cooldownSeconds = Math.max(0, Math.ceil(((availability?.cooldownUntil ?? 0) - Date.now()) / 1000));

  useEffect(() => {
    if (!active || !online) { setAnchor(null); return; }
    const update = async () => {
      if (!session || session.status !== 'traveling') return;
      try {
        const result = await convex.mutation(api.brokerageSales.resume, { sessionId: session.id });
        setAnchor({ serverNow: result.serverNow, monotonicAt: performance.now() });
      } catch { setError('Yolculuk durumu alınamadı. Tekrar dene.'); }
    };
    void update();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void update();
      else setAnchor(null);
    });
    const timer = setInterval(() => setTick(performance.now()), 1000);
    return () => { subscription.remove(); clearInterval(timer); };
  }, [active, online, convex, session?.id, session?.status]);

  useEffect(() => {
    if (!active || !online || !session || session.status !== 'traveling' || remaining !== 0) return;
    const key = `${session.id}:${session.revision}`;
    if (lastRefreshed.current === key) return;
    lastRefreshed.current = key;
    void convex.mutation(api.brokerageSales.resume, { sessionId: session.id })
      .then(result => setAnchor({ serverNow: result.serverNow, monotonicAt: performance.now() }))
      .catch(() => setError('Alıcıya varış durumu alınamadı. Tekrar dene.'));
  }, [active, online, convex, session?.id, session?.revision, session?.status, remaining]);

  const begin = async () => {
    if (busy || !online || !availability?.enabled || availability.paused || hasActiveBuy
      || availability.remainingToday < 1 || cooldownSeconds > 0) return;
    setBusy(true); setError('');
    const requestId = pendingStartId.current ?? randomUUID();
    pendingStartId.current = requestId;
    try {
      const result = await convex.mutation(api.brokerageSales.start, { requestId });
      setAnchor({ serverNow: result.serverNow, monotonicAt: performance.now() });
      pendingStartId.current = null;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '';
      setError(message.includes('BROKERAGE_DAILY_SELL_LIMIT')
        ? 'Bugünkü satış hakkın doldu.'
        : message.includes('BROKERAGE_COOLDOWN')
          ? ''
        : message.includes('BROKERAGE_NO_ELIGIBLE_VEHICLE')
          ? 'Garajında satılabilecek araç yok.'
          : 'Alıcı araması başlatılamadı. Tekrar dene.');
    } finally { setBusy(false); }
  };

  const cancel = async () => {
    if (!session || busy || !online) return;
    setBusy(true); setError('');
    const requestId = pendingCancelId.current ?? randomUUID();
    pendingCancelId.current = requestId;
    try {
      await convex.mutation(api.brokerageSales.cancel, {
        sessionId: session.id, expectedRevision: session.revision, requestId,
      });
      pendingCancelId.current = null;
    } catch { setError('İptal doğrulanamadı. Tekrar dene.'); }
    finally { setBusy(false); }
  };

  const confirmSale = () => {
    if (!session || session.status !== 'agreed' || !session.acceptedPrice || busy || !online) return;
    const quotedPrice = session.acceptedPrice;
    const fee = Math.round(quotedPrice * .02);
    const revision = session.revision;
    LocalizedAlert.alert('Araç satışını onayla',
      `${session.vehicle.brand} ${session.vehicle.model} ${formatPrice(quotedPrice)} karşılığında devredilecek. İşlem ücreti ${formatPrice(fee)}, hesabına geçecek tutar ${formatPrice(quotedPrice - fee)}.`,
      [{ text: 'Vazgeç', style: 'cancel' }, { text: 'Satışı tamamla', onPress: () => {
        setBusy(true); setError('');
        const requestId = pendingCompleteId.current ?? randomUUID();
        pendingCompleteId.current = requestId;
        void convex.mutation(api.brokerageSales.complete, {
          sessionId: session.id, expectedRevision: revision, quotedPrice,
          requestId, confirmed: true,
        }).then(() => { pendingCompleteId.current = null; })
          .catch(() => setError('Satış tamamlanamadı. Tekrar dene.'))
          .finally(() => setBusy(false));
      } }], { cancelable: false });
  };

  if (session?.status === 'ready' || session?.status === 'negotiating' || session?.status === 'agreed') {
    const seconds = Math.max(0, Math.ceil((session.conversationExpiresAt - Date.now()) / 1000));
    return <ScreenSafeArea style={styles.encounter}>
      <View style={styles.header}>
        <Button navigation accessibilityLabel="Geri dön" onPress={onExit ?? (() => {})}>‹</Button>
        <View style={styles.headerName}><Text style={styles.headerEyebrow}>SİMSARLIK · ARAÇ SAT</Text>
          <Text style={styles.headerTitle}>{session.npcName}</Text></View>
        <Text style={styles.clock}>{session.status === 'agreed' ? 'Anlaşma' :
          `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`}</Text>
      </View>
      {session.status === 'agreed' ? <View style={styles.agreedRoot}>
        <BrokerageBackdrop seller={session.npcVisualKey} expression="deal-ready"/>
        <View style={styles.agreedStage}><View style={styles.agreedBubble}>
          <Text style={styles.agreedSpeech}>Anlaştık. Satışı onaylıyor musun?</Text>
        </View></View>
        <View style={styles.agreedDock}>
          <View style={styles.agreedVehicle}><Text style={styles.agreedCar}>{session.vehicle.brand} {session.vehicle.model}</Text>
            <Text style={styles.agreedPrice}>{formatPrice(session.acceptedPrice ?? 0)}</Text></View>
          <Button primary disabled={busy || !online} onPress={confirmSale}>
            {busy ? 'Tamamlanıyor…' : 'Satışı onayla'}</Button>
          <Button disabled={busy || !online} onPress={() => void cancel()}>Satıştan vazgeç</Button>
        </View>
      </View> : <BrokerageSaleDialogue sale={session} online={online} fullScreen onCancel={() => void cancel()}/>}
      {!!error && <Text accessibilityRole="alert" style={styles.encounterError}>{error}</Text>}
    </ScreenSafeArea>;
  }

  const hubMode = !session || session.status === 'traveling';
  return <KeyboardAwareScrollView style={styles.scroll}
    contentContainerStyle={hubMode ? styles.hubContent : styles.content}
    keyboardShouldPersistTaps="handled" bottomOffset={20}>
    {session && !hubMode ? <>
      <Card>
        <Text style={s.sectionTitle}>{session.npcName} · {session.locationName}</Text>
        <Text style={s.body}>{session.vehicle.brand} {session.vehicle.model} · {formatPrice(session.askingPrice)}</Text>
      </Card>
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    </> : <BrokerageHub balance={balance} searching={session?.status === 'traveling'}
      loading={session === undefined && availability === undefined}
      remaining={remaining} sessionId={session?.id} searchStartedAt={session?.createdAt}
      searchReadyAt={session?.travelReadyAt} clockAnchor={anchor}
      stageLabel={session ? 'ALICIYA GİDİLİYOR' : 'YENİ BİR FIRSAT'}
      quotaLabel={availability ? `Bugün kalan satış hakkı: ${availability.remainingToday}/${availability.dailyLimit}` : undefined}
      title={session ? 'Alıcıya gidiyorsun.' : 'Sıradaki alıcıyı bul.'}
      subtitle={session ? 'Hangi araç olduğunu buluşmada öğreneceksin.'
        : !availability?.enabled ? 'Araç satışı şu anda kapalı.'
          : hasActiveBuy ? 'Önce açık alım görüşmeni bitir.'
            : cooldownSeconds > 0 ? `Yeni alıcı için ${cooldownSeconds} saniye bekle.`
            : 'Garajından rastgele bir araç için alıcı bul.'}
      actionLabel={session ? busy ? 'İptal ediliyor…' : 'Gidişi iptal et'
        : busy ? 'Başlatılıyor…' : cooldownSeconds > 0 ? `Bekle · ${cooldownSeconds} sn` : 'Alıcıya git'}
      disabled={busy || !online || (session ? false : !availability?.enabled || availability.paused
        || availability.remainingToday < 1 || hasActiveBuy || cooldownSeconds > 0)}
      onAction={session ? () => void cancel() : () => void begin()}
      onSkills={onSkills} onHistory={onHistory} error={error}/>}
  </KeyboardAwareScrollView>;
}

const styles = StyleSheet.create({
  encounter: { flex: 1, backgroundColor: '#14221f' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12,
    paddingVertical: 8, backgroundColor: '#111a17', borderBottomWidth: 2, borderBottomColor: '#ffd21c' },
  headerName: { flex: 1 },
  headerEyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: '#ffd21c' },
  headerTitle: { fontSize: 16, fontWeight: '700', color: '#fff' },
  clock: { fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'], color: '#fff' },
  encounterError: { color: '#fff', backgroundColor: '#a12222', padding: 8 },
  agreedRoot: { flex: 1, backgroundColor: '#14221f' },
  agreedStage: { flex: 1, minHeight: 180, padding: 14 },
  agreedBubble: { alignSelf: 'flex-start', maxWidth: '68%', padding: 12,
    backgroundColor: '#fffffff2', borderRadius: 16, borderBottomLeftRadius: 3 },
  agreedSpeech: { color: '#172421', fontSize: 14, lineHeight: 20 },
  agreedDock: { backgroundColor: '#f6f7f2', padding: 14, gap: 8, borderTopLeftRadius: 22,
    borderTopRightRadius: 22 },
  agreedVehicle: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8,
    paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: '#dbe2db' },
  agreedCar: { flex: 1, minWidth: 130, fontSize: 18, fontWeight: '800', color: '#14221f' },
  agreedPrice: { fontSize: 19, fontWeight: '800', color: '#14221f' },
  scroll: { flex: 1 },
  content: { padding: 16, paddingBottom: 40, gap: 12, width: '100%', maxWidth: 680, alignSelf: 'center' },
  hubContent: { flexGrow: 1, width: '100%', paddingBottom: 12 },
});
