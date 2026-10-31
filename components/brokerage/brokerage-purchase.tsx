import { useRef,useState } from 'react';
import { View } from 'react-native';
import { useConvex,useQuery } from 'convex/react';
import type { FunctionArgs } from 'convex/server';
import { randomUUID } from 'expo-crypto';
import type { Id } from '@/convex/_generated/dataModel';
import { brokeragePurchaseApi } from '@/shared/brokeragePurchaseApi';
import { brokerageInspectionApi } from '@/shared/brokerageInspectionApi';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { formatPrice } from '@/data/mock';
import { BrokerageButton,brokerageStyles as s } from './brokerage-controls';
import { LocalizedAlert } from '@/lib/localizedAlert';

export function BrokeragePurchase({sessionId,offline,onPurchased}:{sessionId:Id<'brokerageSessions'>;offline:boolean;onPurchased:(vehicleId:string)=>void}){
 const convex=useConvex(),ready=useQuery(brokeragePurchaseApi.readiness,{sessionId});
 const reports=useQuery(brokerageInspectionApi.reports,{sessionId});
 const knownTotalLoss=reports?.some(row=>row.status==='completed'&&row.report?.hasTotalLossHistory===true)??false;
 const warning=knownTotalLoss?'Ekspertizde pert geçmişi doğrulandı. Onarım bu kaydı silmez.':'Satıcı beyanı garanti değildir. Kontrol edilmeyen bilgiler bilinmiyor; pert riski olabilir.';
 const request=useRef<FunctionArgs<typeof brokeragePurchaseApi.purchase>|null>(null),lock=useRef(false);
 const [confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const latest=useRef({offline});latest.current={offline};
 const buy=async()=>{
  if(!request.current||lock.current)return;
  if(latest.current.offline){setError('Çevrimdışısın. Bağlanınca aynı alımı tekrar deneyebilirsin.');return;}
  lock.current=true;setBusy(true);setError('');
  try{const result=await convex.mutation(brokeragePurchaseApi.purchase,request.current);onPurchased(result.receipt.vehicleGameId);}
  catch(cause){
   const message=cause instanceof Error?cause.message:String(cause);
   if(/BROKERAGE_(STALE_REVISION|PRICE_CHANGED|NOT_AGREED|EXPIRED|INSPECTION_PENDING|PLAYER_UNAVAILABLE|ACTIVE_POINTER_MISMATCH|INSUFFICIENT_BALANCE|GALLERY_FULL|DAILY_BUY_LIMIT)\b/.test(message)){
    request.current=null;setConfirm(false);setError('Alım gerçekleşmedi. Güncel koşulları kontrol edip yeniden onayla.');
   }else setError('Alım sonucu doğrulanamadı. Aynı isteği tekrar dene; ikinci ödeme yapılmaz.');
  }
  finally{lock.current=false;setBusy(false);}
 };
 if(!ready)return <Text>Alım koşulları kontrol ediliyor…</Text>;
 const reasons:Record<string,string>={purchased:'Araç daha önce alındı.',player_unavailable:'Hesabın şu anda işlem yapamıyor.',not_agreed:'Önce satıcıyla fiyat üzerinde anlaşmalısın.',expired:'Görüşmenin süresi doldu.',inspection_pending:'Ekspertiz sonucu bekleniyor.',daily_limit:'Bugünkü Simsarlık araç alım hakkın doldu.',gallery_full:'Galerinde boş yer yok.',insufficient_balance:'Kullanılabilir bakiyen yetersiz.'};
 return <View style={s.card}><Text style={s.sectionTitle}>{ready.receipt?'Satın alma tamamlandı':'Alımı tamamla'}</Text>
  <View style={s.summary}><Text style={s.summaryLabel}>ANLAŞILAN FİYAT</Text><Text selectable style={s.summaryValue}>{ready.price===null?'Henüz belirlenmedi':formatPrice(ready.price)}</Text></View>
  <View style={s.detailRow}><Text style={s.detailLabel}>Kullanılabilir bakiye</Text><Text style={s.detailValue}>{formatPrice(ready.balance)}</Text></View>
  {!ready.receipt&&ready.price!==null&&<View style={s.detailRow}><Text style={s.detailLabel}>{ready.balance>=ready.price?'Alım sonrası bakiye':'Eksik bakiye'}</Text><Text style={s.detailValue}>{formatPrice(Math.abs(ready.balance-ready.price))}</Text></View>}
  <View style={s.warning}><Text style={s.muted}>{warning}</Text></View>
  {ready.receipt?<BrokerageButton onPress={()=>onPurchased(ready.receipt!.vehicleGameId)}>Alınan aracı aç</BrokerageButton>:<>
   {ready.reason&&<Text style={s.body}>{reasons[ready.reason]??'Alım şu anda kullanılamıyor.'}</Text>}
   {!confirm?<BrokerageButton primary disabled={!ready.canPurchase||offline||reports===undefined} onPress={()=>{if(ready.price!==null){request.current={sessionId,expectedRevision:ready.revision,quotedPrice:ready.price,requestId:randomUUID(),confirmed:true};setConfirm(true);LocalizedAlert.alert('Aracı satın al?',`${formatPrice(ready.price)} oyun bakiyenden düşülecek.${knownTotalLoss?'\n\nBu aracın pert geçmişi var. Onarım bu kaydı silmez.':''}`,[{text:'Vazgeç',style:'cancel',onPress:()=>{setConfirm(false);request.current=null;}},{text:'Satın al',onPress:()=>void buy()}],{cancelable:false});}}}>Satın al · {ready.price===null?'—':formatPrice(ready.price)}</BrokerageButton>:<>
    {busy&&<Text style={s.body}>Alım doğrulanıyor…</Text>}
    {!!error&&<BrokerageButton primary disabled={busy||offline} onPress={()=>void buy()}>Aynı alımı tekrar dene</BrokerageButton>}
   </>}
  </>}
  {!!error&&<Text accessibilityRole="alert" style={s.error}>{error}</Text>}
 </View>;
}
