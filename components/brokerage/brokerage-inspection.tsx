import { useRef,useState } from 'react';
import { View } from 'react-native';
import { useConvex,useQuery } from 'convex/react';
import { randomUUID } from 'expo-crypto';
import type { FunctionArgs,FunctionReturnType } from 'convex/server';
import type { Id } from '@/convex/_generated/dataModel';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { brokerageInspectionApi, type BrokerageInspectionKind } from '@/shared/brokerageInspectionApi';
import { BrokerageButton,brokerageStyles as s } from './brokerage-controls';
import { formatPrice } from '@/data/mock';
import { LocalizedAlert } from '@/lib/localizedAlert';
import { vehiclePartLabel } from '@/shared/vehicleParts';

const labels={visual:'Gözle kontrol',records:'Kayıt sorgusu',comprehensive:'Kapsamlı ekspertiz'};
type Report=NonNullable<FunctionReturnType<typeof brokerageInspectionApi.reports>[number]['report']>;
const damage={none:'Hasarsız',light:'Hafif',medium:'Orta',heavy:'Ağır',total_loss:'Pert'};
export function BrokerageReport({report:r}:{report:Report}){
 const rows=[['Mevcut hasar',r.currentDamageClass===null?'Bilinmiyor':damage[r.currentDamageClass]],
  ['En ağır geçmiş hasar',r.worstHistoricalDamageClass===null?'Bilinmiyor':damage[r.worstHistoricalDamageClass]],
  ['Pert geçmişi',r.hasTotalLossHistory===null?'Bilinmiyor':r.hasTotalLossHistory?'Var':'Yok'],
  ['Gerçek kilometre',r.trueMileage===null?'Bilinmiyor':`${r.trueMileage.toLocaleString('tr-TR')} km`],
  ['Motor',r.enginePercent===null?'Bilinmiyor':`%${r.enginePercent}`],
  ['Şanzıman',r.transmissionPercent===null?'Bilinmiyor':`%${r.transmissionPercent}`],
  ['Gövde',r.bodyPercent===null?'Bilinmiyor':`%${r.bodyPercent}`],
  ['Onarım maliyeti',r.repairCost===null?'Bilinmiyor':formatPrice(r.repairCost)],
  ['Şasi',r.structuralCondition===null?'Bilinmiyor':{intact:'Sağlam',repaired:'Onarılmış',damaged:'Hasarlı'}[r.structuralCondition]],
  ['Airbag',r.airbagCondition===null?'Bilinmiyor':{intact:'Sağlam',replaced:'Değişmiş',faulty:'Arızalı'}[r.airbagCondition]],
  ['Kullanım',r.drivability===null?'Bilinmiyor':{drivable:'Kullanılabilir',requires_repair:'Onarım gerekli',scrap:'Hurda'}[r.drivability]],
  ['Boya',r.paintedParts===null?'Bilinmiyor':r.paintedParts.map(part=>vehiclePartLabel(part)).join(', ')||'Yok'],
  ['Değişen',r.replacedParts===null?'Bilinmiyor':r.replacedParts.map(part=>vehiclePartLabel(part)).join(', ')||'Yok'],
  ['Hasarlı parçalar',r.damagedParts===null?'Bilinmiyor':r.damagedParts.map(part=>vehiclePartLabel(part)).join(', ')||'Yok']];
 return <View style={s.card}><Text style={s.sectionTitle}>{r.source}</Text>{rows.map(([key,value])=><View key={key} style={s.detailRow}><Text style={s.detailLabel}>{key}</Text><Text selectable style={s.detailValue}>{value}</Text></View>)}<View style={s.warning}><Text style={s.muted}>{r.disclaimer}</Text><Text style={s.muted}>Onarım, pert geçmişini silmez.</Text></View></View>;
}
export function BrokerageInspection({sessionId,sessionStatus,offline,onAppeal,busy:externalBusy}:{sessionId:Id<'brokerageSessions'>;sessionStatus?:string;offline:boolean;onAppeal:(revision:number)=>Promise<unknown>;busy:boolean}){
 const convex=useConvex();
 const [kind,setKind]=useState<BrokerageInspectionKind>('visual');
 const quote=useQuery(brokerageInspectionApi.quote,{sessionId,kind});
 const reports=useQuery(brokerageInspectionApi.reports,{sessionId});
 const [request,setRequest]=useState<FunctionArgs<typeof brokerageInspectionApi.start>|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[details,setDetails]=useState(false);const lock=useRef(false);
 const canInspect=sessionStatus==='negotiating'||sessionStatus==='agreed';
 const current=useRef({offline,externalBusy,canInspect});current.current={offline,externalBusy,canInspect};
 const run=async(action:()=>Promise<unknown>)=>{if(lock.current||current.current.offline||current.current.externalBusy||!current.current.canInspect)return;lock.current=true;setBusy(true);setError('');try{await action();setRequest(null);}catch(cause){const message=String(cause);const known=[['BROKERAGE_STALE_REVISION','Görüşme değişti. Güncel bilgilerle yeniden seç.'],['BROKERAGE_INSPECTION_UNAVAILABLE','Önce görüşmeyi başlat. Süre bittiyse yeni araç ara.'],['BROKERAGE_INSUFFICIENT_BALANCE','Bakiyen bu inceleme için yetersiz.'],['BROKERAGE_INSPECTION_REFUSED','Satıcı bu incelemeye izin vermiyor.'],['BROKERAGE_FEE_CHANGED','Ücret değişti. Güncel fiyatı kontrol et.'],['BROKERAGE_INSUFFICIENT_TIME','Bu inceleme için yeterli süre kalmadı.'],['BROKERAGE_INSPECTION_PENDING','Başka bir inceleme hazırlanıyor.']].find(([code])=>message.includes(code));setError(known?.[1]??'Sonuç doğrulanamadı. Aynı isteği tekrar dene veya geri dön.');if(known)setRequest(null);}finally{lock.current=false;setBusy(false);}};
 const select=()=>{if(!quote||!canInspect||offline||externalBusy||lock.current||request)return;const next={sessionId,kind,expectedRevision:quote.revision,quotedFee:quote.fee,requestId:randomUUID(),confirmed:true as const};
  const submit=()=>{if(current.current.offline||current.current.externalBusy||!current.current.canInspect){setError('İşlem şu anda başlatılamıyor. Güncel durumu kontrol et.');return;}setRequest(next);void run(()=>convex.mutation(brokerageInspectionApi.start,next));};
  if(quote.fee===0){submit();return;}
  LocalizedAlert.alert(`${labels[kind]} başlatılsın mı?`,`${formatPrice(quote.fee)}, rapor hazır olduğunda alınır. Tamamlanan raporun ücreti iade edilmez.`,[{text:'Vazgeç',style:'cancel'},{text:'Onayla ve başlat',onPress:submit}],{cancelable:false});
 };
 return <View style={{gap:12}}>
  <View style={s.card}><Text style={s.sectionTitle}>Ekspertiz</Text>
  <Text style={s.muted}>{!canInspect?(sessionStatus==='found'?'Önce pazarlığı başlat.':'Bu görüşmede yeni inceleme yapılamaz.'):'Almadan önce aracın durumunu öğren.'}</Text>
  <View style={{flexDirection:'row',gap:6}}>{(Object.keys(labels) as BrokerageInspectionKind[]).map(key=><View key={key} style={{flex:1}}><BrokerageButton compact primary={kind===key} disabled={busy||!!request} onPress={()=>setKind(key)}>{key==='visual'?'Gözle':key==='records'?'Kayıt':'Kapsamlı'}</BrokerageButton></View>)}</View></View>
  {quote&&<View style={s.card}>
   <Text style={s.sectionTitle}>{labels[kind]}</Text><Text style={s.body}>{kind==='visual'?'Görünür kusurlar. Gizli hasarı göstermez.':kind==='records'?'Kayıtlara geçen hasar geçmişi.':'Mekanik durum, hasar ve onarım tahmini.'}</Text><Text style={s.heading}>{quote.existing?.status==='completed'?'Rapor hazır':quote.fee===0?'Ücretsiz':formatPrice(quote.fee)}</Text>
   <Text style={s.label}>{quote.durationMs===0?'Anında sonuç':`${quote.durationMs/1000} saniye`}</Text>
   <BrokerageButton compact onPress={()=>setDetails(!details)}>{details?'Detayları gizle':'Detaylar'}</BrokerageButton>
   {details&&<><Text style={s.body}>{quote.scope}</Text>{quote.fee>0&&<><Text style={s.body}>{quote.feeBasis}</Text><Text style={s.body}>{quote.refundPolicy}</Text></>}</>}
   {!quote.permitted&&<Text style={s.body}>{quote.refusalNote}</Text>}
   {quote.appealAvailable&&<BrokerageButton disabled={busy||externalBusy||offline||!!request} onPress={()=>void run(()=>onAppeal(quote.revision))}>Bir konuşma hakkıyla izin istemeyi dene</BrokerageButton>}
   {quote.existing?.status==='pending'?<><Text style={s.body}>Rapor hazırlanıyor. Ücret henüz alınmadı.</Text><BrokerageButton disabled={busy||offline} onPress={()=>void run(()=>convex.mutation(brokerageInspectionApi.resume,{sessionId,kind}))}>Durumu kontrol et</BrokerageButton></>:
    quote.existing?.status==='completed'?<Text style={s.body}>Bu rapor hazır; yeniden ücret alınmaz.</Text>:
    <BrokerageButton primary disabled={!canInspect||!quote.permitted||busy||externalBusy||offline||!!request} onPress={select}>{busy?'Kontrol ediliyor…':quote.fee===0?'Ücretsiz kontrol et':'İncelemeyi başlat'}</BrokerageButton>}
  </View>}
  {request&&!!error&&<View style={s.card}>
   <BrokerageButton primary disabled={!canInspect||busy||externalBusy||offline} onPress={()=>void run(()=>convex.mutation(brokerageInspectionApi.start,request))}>Aynı isteği tekrar dene</BrokerageButton>
   <Text style={s.body}>Geri dönmek başlamış incelemeyi iptal etmez.</Text>
   <BrokerageButton disabled={busy} onPress={()=>{setRequest(null);setError('');}}>Geri dön</BrokerageButton>
  </View>}
  {!!error&&<Text accessibilityRole="alert" style={s.error}>{error}</Text>}
  {reports?.filter(row=>row.report).map(row=><BrokerageReport key={row.id} report={row.report!}/>)}
 </View>;
}
