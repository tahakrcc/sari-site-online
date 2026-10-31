import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useConvex, useQuery } from 'convex/react';
import { randomUUID } from 'expo-crypto';
import type { FunctionReturnType } from 'convex/server';
import { api } from '@/convex/_generated/api';
import { formatPrice } from '@/data/mock';
import { LocalizedAlert } from '@/lib/localizedAlert';
import { brokerageSaleReportApi } from '@/shared/brokerageSaleReportApi';
import { brokerageSalePriceApi } from '@/shared/brokerageSalePriceApi';
import { salePlayerText, saleTopicQuestion, type SaleTopic } from '@/convex/lib/brokerageSaleDialogue';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { BrokerageBackdrop } from './brokerage-backdrop';
import { BrokerageSpeech } from './brokerage-speech';
import { BrokerageSalePrice } from './brokerage-sale-price';
import { BrokerageDeclaration } from './brokerage-declaration';
import { BrokerageButton as Button, BrokerageCard as Card, brokerageStyles as s } from './brokerage-controls';

type Sale = NonNullable<FunctionReturnType<typeof api.brokerageSales.current>>;
const topics: { id: SaleTopic; title: string }[] = [
  { id: 'opening', title: 'Tanışma' }, { id: 'mileage', title: 'Kilometre' },
  { id: 'body', title: 'Kaporta' }, { id: 'damage', title: 'Kaza ve hasar' },
  { id: 'mechanical', title: 'Mekanik' }, { id: 'evidence', title: 'Kayıtlar' },
];

export function BrokerageSaleDialogue({ sale, online, readOnly = false, fullScreen = false, onCancel }:
  { sale: Sale; online: boolean; readOnly?: boolean; fullScreen?: boolean; onCancel?: () => void }) {
  const convex = useConvex();
  const dialogue = useQuery(api.brokerageSales.currentDialogue, { sessionId: sale.id });
  const declaration = useQuery(api.brokerageSales.currentDeclaration, { sessionId: sale.id });
  const inspection = useQuery(api.brokerageSales.currentInspection, { sessionId: sale.id });
  const price = useQuery(brokerageSalePriceApi.current, { sessionId: sale.id });
  const reportQuote = useQuery(brokerageSaleReportApi.quote, { sessionId: sale.id });
  const [topic, setTopic] = useState<SaleTopic>('opening');
  const [panel, setPanel] = useState<'chat' | 'declaration' | 'price' | 'history'>('chat');
  const [busy, setBusy] = useState(false);
  const [waitingRevision, setWaitingRevision] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [animateTurn, setAnimateTurn] = useState<number | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const seenTurn = useRef<number | null>(null);
  const requestId = useRef<string | null>(null);
  const inspectionRequestId = useRef<string | null>(null);
  const reportRequestId = useRef<string | null>(null);
  const currentAvailability = useRef({ online, readOnly });
  currentAvailability.current = { online, readOnly };
  const latest = dialogue?.turns.at(-1);
  useEffect(() => {
    if (waitingRevision !== null && dialogue && dialogue.sessionRevision >= waitingRevision)
      setWaitingRevision(null);
  }, [dialogue?.sessionRevision, waitingRevision]);
  useEffect(() => {
    if (!dialogue) return;
    const last = dialogue.turns.length;
    if (seenTurn.current !== null && last > seenTurn.current) setAnimateTurn(last);
    seenTurn.current = last;
  }, [dialogue?.turns.length, sale.id]);
  useEffect(() => {
    if (fullScreen && sale.status === 'negotiating' && declaration) setPanel('chat');
  }, [fullScreen, sale.status, declaration?.claimRevision]);
  useEffect(() => {
    if (!fullScreen && dialogue?.topic) setTopic(dialogue.topic);
  }, [fullScreen, dialogue?.topic, dialogue?.turns.length]);
  const choose = async (choice: 'honest' | 'selective' | 'deny' | 'show_record') => {
    if (readOnly || busy || waitingRevision !== null || !online || !dialogue || !declaration || price
      || inspection?.status === 'requested' || dialogue.turns.length >= dialogue.maxTurns) return;
    setBusy(true); setError('');
    const id = requestId.current ?? randomUUID();
    requestId.current = id;
    try {
      await convex.mutation(api.brokerageSales.reply, {
        sessionId: sale.id, expectedRevision: dialogue.sessionRevision, requestId: id,
        topic: fullScreen ? dialogue.topic : topic, choice,
      });
      setWaitingRevision(dialogue.sessionRevision + 1);
      requestId.current = null;
    } catch {
      setError('Yanıt gönderilemedi. Görüşme durumunu kontrol edip tekrar dene.');
    } finally { setBusy(false); }
  };
  const decideInspection = async (choice: 'accept' | 'decline' | 'persuade') => {
    if (readOnly || busy || waitingRevision !== null || !online || !dialogue
      || inspection?.status !== 'requested') return;
    setBusy(true); setError('');
    const id = inspectionRequestId.current ?? randomUUID();
    inspectionRequestId.current = id;
    try {
      await convex.mutation(api.brokerageSales.decideInspection, {
        sessionId: sale.id, expectedRevision: dialogue.sessionRevision, requestId: id, choice,
      });
      setWaitingRevision(dialogue.sessionRevision + 1);
      inspectionRequestId.current = null;
    } catch {
      setError('Ekspertiz kararı kaydedilemedi. Görüşmeyi yenileyip tekrar dene.');
    } finally { setBusy(false); }
  };
  const prepareReport = () => {
    if (readOnly || busy || waitingRevision !== null || !online || !reportQuote?.available
      || reportQuote.report || inspection?.status === 'requested') return;
    const revision = reportQuote.sessionRevision;
    const fee = reportQuote.fee;
    LocalizedAlert.alert('Kendi ekspertiz raporunu hazırlat',
      `${formatPrice(fee)} ücret yalnız rapor hazırlanırsa alınır. Satış gerçekleşmese de hazır raporun ücreti iade edilmez.`,
      [{ text: 'Vazgeç', style: 'cancel' }, { text: 'Onayla ve hazırla', onPress: () => {
        if (busy || !currentAvailability.current.online || currentAvailability.current.readOnly) return;
        setBusy(true); setError('');
        const id = reportRequestId.current ?? randomUUID();
        reportRequestId.current = id;
        void convex.mutation(brokerageSaleReportApi.prepare, {
          sessionId: sale.id, expectedRevision: revision, requestId: id, quotedFee: fee, confirmed: true,
        }).then(result => {
          setWaitingRevision(result.sessionRevision);
          reportRequestId.current = null;
        }).catch(() => {
          setError('Rapor hazırlanamadı. Bakiye ve görüşme durumunu kontrol edip tekrar dene.');
        }).finally(() => setBusy(false));
      } }], { cancelable: false });
  };
  if (fullScreen) {
    const activeTopic = topics.find(option => option.id === dialogue?.topic);
    const responseDisabled = busy || waitingRevision !== null || !online || !declaration || !dialogue
      || inspection?.status === 'requested' || dialogue.turns.length >= dialogue.maxTurns;
    return <View style={styles.fullRoot}>
      <BrokerageBackdrop key={sale.id} seller={sale.npcVisualKey}
        expression={latest?.expression ?? 'neutral'}/>
      {panel === 'chat' ? <>
        <View style={styles.fullStage}>
          <View style={styles.speechBubble}>
            <Text style={s.label}>{sale.npcName}</Text>
            {latest ? <BrokerageSpeech text={latest.buyerText}
              animate={animateTurn === latest.turn} onComplete={() => setAnimateTurn(null)}/>
              : <Text style={s.body}>{dialogue?.opening ?? 'Görüşme yükleniyor…'}</Text>}
          </View>
        </View>
        <ScrollView style={styles.fullDockScroll} contentContainerStyle={styles.fullDock}
          keyboardShouldPersistTaps="handled" bounces={false}>
          <View style={styles.vehicleRow}>
            <Text style={styles.vehicleName}>{sale.vehicle.brand} {sale.vehicle.model}</Text>
            <Text style={styles.askingPrice}>{formatPrice(sale.askingPrice)}</Text>
          </View>
          <View style={styles.toolRow}>
            <View style={styles.tool}><Button compact onPress={() => setPanel('declaration')}>Beyan</Button></View>
            <View style={styles.tool}><Button compact onPress={() => setPanel('price')}>Fiyat</Button></View>
            <View style={styles.tool}><Button compact onPress={() => setPanel('history')}>Geçmiş</Button></View>
          </View>
          {inspection?.status === 'requested' && <View style={styles.inspection}>
            <Text style={s.sectionTitle}>{sale.npcName} kontrol istiyor</Text>
            <Text style={s.body}>{inspection.kind === 'visual' ? 'Aracı görmek istiyor.'
              : inspection.kind === 'records' ? 'Kayıtları görmek istiyor.' : 'Ekspertiz istiyor.'}</Text>
            <Button primary disabled={busy || waitingRevision !== null || !online}
              onPress={() => void decideInspection('accept')}>Kabul et</Button>
            {!inspection.appealTried && <Button disabled={busy || waitingRevision !== null || !online}
              onPress={() => void decideInspection('persuade')}>İkna et</Button>}
            <Button disabled={busy || waitingRevision !== null || !online}
              onPress={() => void decideInspection('decline')}>Reddet</Button>
          </View>}
          {!declaration ? <Button primary onPress={() => setPanel('declaration')}>Önce beyanını hazırla</Button>
            : !price && inspection?.status !== 'requested' && <>
              <Text style={styles.topicName}>{activeTopic?.title ?? 'Görüşme'} · {dialogue?.turns.length ?? 0}/{dialogue?.maxTurns ?? 12}</Text>
              <Text style={styles.question}>{dialogue?.question ?? 'Soru yükleniyor…'}</Text>
              <Button primary disabled={responseDisabled} onPress={() => void choose('honest')}>
                {busy ? 'Gönderiliyor…' : declaration?.claim && dialogue ? salePlayerText(dialogue.topic, 'honest', declaration.claim) : 'Yanıtla'}</Button>
              <Button disabled={responseDisabled} onPress={() => void choose('selective')}>
                {declaration?.claim && dialogue ? salePlayerText(dialogue.topic, 'selective', declaration.claim) : 'Kısa geç'}</Button>
              <Button disabled={responseDisabled} onPress={() => void choose('deny')}>
                {declaration?.claim && dialogue ? salePlayerText(dialogue.topic, 'deny', declaration.claim) : 'Yanıtlamak istemiyorum'}</Button>
              {(reportQuote?.report || (inspection?.status === 'completed' && inspection.kind !== 'visual'))
                && <Button disabled={responseDisabled} onPress={() => void choose('show_record')}>
                  {declaration?.claim && dialogue ? salePlayerText(dialogue.topic, 'show_record', declaration.claim) : 'Kaydı göster'}</Button>}
            </>}
          {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
          {onCancel && <Button compact onPress={onCancel}>Görüşmeyi bitir</Button>}
        </ScrollView>
      </> : <View style={styles.detailScreen}>
        <Button compact onPress={() => setPanel('chat')}>‹ Görüşmeye dön</Button>
        <ScrollView contentContainerStyle={styles.detailContent} keyboardShouldPersistTaps="handled">
          {panel === 'declaration' && <>
            <BrokerageDeclaration sale={sale} online={online}/>
            {reportQuote?.report ? <Text style={s.body}>Rapor hazır · {formatPrice(reportQuote.report.fee)}</Text>
              : reportQuote?.available && <Button disabled={busy || !online} onPress={prepareReport}>
                Kendi raporumu hazırla · {formatPrice(reportQuote.fee)}</Button>}
          </>}
          {panel === 'price' && <BrokerageSalePrice sale={sale} online={online}
            canOpen={!!declaration && (dialogue?.turns.length ?? 0) >= 2
              && inspection?.status !== 'requested' && waitingRevision === null && !busy}/>}
          {panel === 'history' && <View style={styles.history}>
            <Text style={s.sectionTitle}>Konuşma geçmişi</Text>
            <Text style={s.body}>{dialogue?.opening}</Text>
            {dialogue?.turns.map(turn => <View key={turn.turn} style={styles.turn}>
              <Text style={styles.player}>Sen: {turn.playerText}</Text>
              <Text style={s.body}>{sale.npcName}: {turn.buyerText}</Text>
            </View>)}
          </View>}
        </ScrollView>
      </View>}
    </View>;
  }
  return <>
    <View style={styles.scene}>
      <BrokerageBackdrop key={sale.id} seller={sale.npcVisualKey}
        expression={latest?.expression ?? 'neutral'}/>
      <View style={styles.speechBubble}>
        <Text style={s.label}>{sale.npcName}</Text>
        {latest ? <BrokerageSpeech text={latest.buyerText}
          animate={animateTurn === latest.turn} onComplete={() => setAnimateTurn(null)}/>
          : <Text style={s.body}>{dialogue?.opening ?? 'Görüşme yükleniyor…'}</Text>}
      </View>
      <View style={styles.sceneCaption}><Text style={styles.sceneName}>{sale.npcName}</Text>
        <Text style={styles.sceneSubtitle}>{sale.locationName}</Text></View>
    </View>
    <Card>
      <View style={styles.vehicleRow}><View style={styles.vehicleInfo}>
        <Text style={styles.vehicleName}>{sale.vehicle.brand} {sale.vehicle.model}</Text>
        <Text style={s.muted}>{sale.npcName} ile görüşme</Text>
      </View><Text style={styles.askingPrice}>{formatPrice(sale.askingPrice)}</Text></View>
      {latest && <Text style={styles.lastReply}>Sen: {latest.playerText}</Text>}
      <View style={styles.historyRow}>
        <Text style={s.label}>{readOnly ? 'SON GÖRÜŞME' : 'YANITINI SEÇ'} · {dialogue?.turns.length ?? 0}/{dialogue?.maxTurns ?? 12}</Text>
        {!!dialogue?.turns.length && <Pressable accessibilityRole="button" accessibilityState={{ expanded: showHistory }}
          onPress={() => setShowHistory(value => !value)}><Text style={styles.historyLink}>{showHistory ? 'Geçmişi gizle' : 'Konuşma geçmişi'}</Text></Pressable>}
      </View>
      {showHistory && <View style={styles.history}>
        <Text style={s.body}>{dialogue?.opening}</Text>
        {dialogue?.turns.map(turn => <View key={turn.turn} style={styles.turn}>
          <Text style={styles.player}>Sen: {turn.playerText}</Text>
          <Text style={s.body}>{sale.npcName}: {turn.buyerText}</Text>
        </View>)}
      </View>}
      {reportQuote?.report ? <View style={styles.inspection}>
        <Text style={s.sectionTitle}>Kendi ekspertiz raporun hazır</Text>
        <Text style={s.body}>{reportQuote.report.observed.length} alan incelendi; {reportQuote.report.contradictions.length} beyan çelişkisi var.</Text>
        <Text style={s.muted}>Ödenen ücret: {formatPrice(reportQuote.report.fee)}. Kaydı konuşmada alıcıyla paylaşabilirsin.</Text>
      </View> : !readOnly && reportQuote?.available && <Button disabled={busy || waitingRevision !== null || !online
        || inspection?.status === 'requested'} onPress={prepareReport}>
        Kendi raporumu hazırlat · {formatPrice(reportQuote.fee)}
      </Button>}
      {inspection?.status === 'requested' && <View style={styles.inspection}>
        <Text style={s.sectionTitle}>{sale.npcName} kontrol istiyor</Text>
        <Text style={s.body}>{inspection.kind === 'visual' ? 'Aracı gözle kontrol etmek istiyor.'
          : inspection.kind === 'records' ? 'Kilometre ve hasar kayıtlarını görmek istiyor.'
            : 'Kapsamlı ekspertiz yaptırmak istiyor.'}</Text>
        <Text style={s.muted}>Alıcının istediği kontrol için senden ücret alınmaz.</Text>
        {inspection.appealTried && <Text style={s.muted}>İkna olmadı; kontrol konusunda ısrar ediyor.</Text>}
        {!readOnly && <><Button primary disabled={busy || waitingRevision !== null || !online}
          onPress={() => void decideInspection('accept')}>Kontrolü kabul et</Button>
        {!inspection.appealTried && <Button disabled={busy || waitingRevision !== null || !online}
          onPress={() => void decideInspection('persuade')}>Kontrol gerekmediğine ikna et</Button>}
        <Button disabled={busy || waitingRevision !== null || !online}
          onPress={() => void decideInspection('decline')}>Kontrolü reddet</Button></>}
      </View>}
      {inspection?.status === 'completed' && <View style={styles.inspection}>
        <Text style={s.sectionTitle}>Kontrol sonucu</Text>
        <Text style={s.body}>{inspection.contradictions.length
          ? `${inspection.contradictions.length} beyan kontrol edilen bilgilerle uyuşmadı.`
          : 'Kontrol edilen bilgilerde beyanınla çelişki bulunmadı.'}</Text>
        {!!inspection.unresolved.length && <Text style={s.muted}>Kontrol edilmeyen alanlar kesinleşmedi.</Text>}
      </View>}
      {inspection?.status === 'waived' && <Text style={s.muted}>Alıcı kontrol istemekten vazgeçti.</Text>}
      {!readOnly && !price && <><Text style={s.label}>Konuşma konusu</Text>
      <View style={styles.topics}>
        {topics.map(option => <Button key={option.id} compact disabled={busy || waitingRevision !== null || inspection?.status === 'requested'}
          onPress={() => { setTopic(option.id); requestId.current = null; }}>
          {option.id === topic ? '● ' : ''}{option.title}
        </Button>)}
      </View>
      <Text style={styles.question}>{dialogue?.topic === topic ? dialogue.question : saleTopicQuestion(topic, sale.id)}</Text>
      <Button primary disabled={busy || waitingRevision !== null || !online || !declaration || !dialogue || inspection?.status === 'requested'
        || dialogue.turns.length >= dialogue.maxTurns} onPress={() => void choose('honest')}>
        {busy ? 'Gönderiliyor…' : declaration?.claim ? salePlayerText(topic, 'honest', declaration.claim) : 'Yanıtla'}
      </Button>
      <Button disabled={busy || waitingRevision !== null || !online || !declaration || !dialogue || inspection?.status === 'requested'
        || dialogue.turns.length >= dialogue.maxTurns} onPress={() => void choose('selective')}>
        {declaration?.claim ? salePlayerText(topic, 'selective', declaration.claim) : 'Kısa geç'}
      </Button>
      <Button disabled={busy || waitingRevision !== null || !online || !declaration || !dialogue || inspection?.status === 'requested'
        || dialogue.turns.length >= dialogue.maxTurns} onPress={() => void choose('deny')}>
        {declaration?.claim ? salePlayerText(topic, 'deny', declaration.claim) : 'Yanıtlamak istemiyorum'}
      </Button>
      {(reportQuote?.report || (inspection?.status === 'completed' && inspection.kind !== 'visual')) &&
        <Button disabled={busy || waitingRevision !== null || !online || !declaration || !dialogue
          || dialogue.turns.length >= dialogue.maxTurns} onPress={() => void choose('show_record')}>
          {declaration?.claim ? salePlayerText(topic, 'show_record', declaration.claim) : 'Kaydı göster'}
        </Button>}</>}
      {!readOnly && !declaration && <Text style={s.muted}>Konuşmak için önce yukarıdaki beyanı kaydet.</Text>}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    </Card>
    {!readOnly && <BrokerageSalePrice sale={sale} online={online}
      canOpen={!!declaration && (dialogue?.turns.length ?? 0) >= 2 && inspection?.status !== 'requested'
        && waitingRevision === null && !busy}/>}
  </>;
}

const styles = StyleSheet.create({
  fullRoot: { flex: 1, backgroundColor: '#14221f' },
  fullStage: { flex: 1, minHeight: 170, padding: 14 },
  fullDockScroll: { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '64%',
    backgroundColor: '#f6f7f2', borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  fullDock: { padding: 14, gap: 8, paddingBottom: 22 },
  toolRow: { flexDirection: 'row', gap: 6 }, tool: { flex: 1 },
  topicRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  topicName: { flex: 1, textAlign: 'center', color: '#172421', fontWeight: '800' },
  detailScreen: { flex: 1, backgroundColor: '#f3f4f1', padding: 14, gap: 10 },
  detailContent: { gap: 12, paddingBottom: 24 },
  scene: { height: 270, overflow: 'hidden', borderRadius: 18, backgroundColor: '#1e3029' },
  speechBubble: { position: 'absolute', top: 14, left: 14, maxWidth: '70%', padding: 12,
    gap: 6, backgroundColor: '#fffffff2', borderRadius: 16, borderBottomLeftRadius: 3 },
  sceneCaption: { position: 'absolute', left: 12, bottom: 12, backgroundColor: '#10261fdc',
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  sceneName: { color: '#fff', fontSize: 16, fontWeight: '800' },
  sceneSubtitle: { color: '#d3e0d8', fontSize: 12 },
  vehicleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8,
    paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: '#dbe2db' },
  vehicleInfo: { flex: 1, minWidth: 130 },
  vehicleName: { color: '#14221f', fontSize: 18, fontWeight: '800' },
  askingPrice: { color: '#14221f', fontSize: 19, fontWeight: '800' },
  lastReply: { color: '#163b30', fontSize: 13, lineHeight: 19, fontWeight: '700' },
  historyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  historyLink: { color: '#216b93', fontSize: 13, fontWeight: '700' },
  history: { gap: 8, padding: 10, borderRadius: 10, backgroundColor: '#f0f4f1' },
  turn: { borderRadius: 10, padding: 10, gap: 4, backgroundColor: '#f0f4f1' },
  player: { color: '#163b30', fontSize: 13, lineHeight: 19, fontWeight: '700' },
  topics: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  question: { color: '#1a3028', fontSize: 14, fontWeight: '700', lineHeight: 20 },
  inspection: { padding: 12, gap: 8, borderRadius: 12, backgroundColor: '#fff4d6',
    borderWidth: 1, borderColor: '#dba900' },
});
