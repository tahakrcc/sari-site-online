import { useRef,useState } from 'react';
import { View } from 'react-native';
import { useConvex,useQuery } from 'convex/react';
import { randomUUID } from 'expo-crypto';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { brokerageSkillsApi } from '@/shared/brokerageSkillsApi';
import { BROKERAGE_SKILL_LABELS } from '@/constants/brokerage';
import { BrokerageButton,brokerageStyles as s } from './brokerage-controls';
import { formatPrice } from '@/data/mock';
import type { FunctionArgs } from 'convex/server';
import { LocalizedAlert } from '@/lib/localizedAlert';

const skillSummaries = {
 bargaining:'Daha iyi fiyat.', persuasion:'Daha güçlü ikna.',
 peopleReading:'Satıcıyı daha iyi tanı.', vehicleKnowledge:'Aracı daha iyi değerlendir.',
 marketKnowledge:'Piyasanın nabzını tut.', connections:'Daha hızlı araç bul.',
} as const;

export function BrokerageSkills({offline}:{offline:boolean}) {
 const convex=useConvex(),data=useQuery(brokerageSkillsApi.current,{});
 const [selected,setSelected]=useState<FunctionArgs<typeof brokerageSkillsApi.upgrade>|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const lock=useRef(false);
 const upgrade=async(request=selected)=>{
  if(!request||offline||lock.current)return;lock.current=true;setBusy(true);setError('');
  try{await convex.mutation(brokerageSkillsApi.upgrade,request);setSelected(null);}
  catch{setError('Yükseltme doğrulanamadı. Aynı işlemi tekrar dene; güncel seviye ve bakiye sunucuda kontrol edilir.');}
  finally{lock.current=false;setBusy(false);}
 };
 if(!data)return <Text>Yetenekler yükleniyor…</Text>;
 return <View style={{gap:14}}>
  <View style={s.summary}><Text style={s.summaryLabel}>KULLANILABİLİR BAKİYE</Text><Text selectable style={s.summaryValue}>{formatPrice(data.balance)}</Text></View>
  <Text style={s.sectionTitle}>Simsarlık yeteneklerin</Text>
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:10}}>{data.rows.map(row=><View key={row.skill} style={{width:'48%',flexGrow:1,padding:12,gap:9,backgroundColor:'#fff',borderRadius:14,borderWidth:1,borderColor:'#e1e5e2'}}>
   <Text style={{fontSize:16,fontWeight:'700'}}>{BROKERAGE_SKILL_LABELS[row.skill]}</Text><Text style={s.label}>Seviye {row.level} / 10</Text>
   <View accessibilityLabel={`Seviye ${row.level}, en fazla 10`} style={{height:4,borderRadius:2,backgroundColor:'#ecefeb',overflow:'hidden'}}><View style={{height:4,width:`${row.level*10}%`,backgroundColor:'#d1a400'}}/></View>
   <Text style={[s.muted,{flexGrow:1}]}>{skillSummaries[row.skill]}</Text>
   <BrokerageButton compact primary disabled={!data.enabled||row.cost===null||offline||!!selected} onPress={()=>{if(row.cost!==null&&data.settingsVersionId){const request={skill:row.skill,expectedLevel:row.level,expectedRevision:data.revision,settingsVersionId:data.settingsVersionId,quotedCost:row.cost,requestId:randomUUID(),confirmed:true as const};setSelected(request);LocalizedAlert.alert('Yeteneği yükselt?',`${BROKERAGE_SKILL_LABELS[row.skill]} · Seviye ${row.level+1}\n${formatPrice(row.cost)} bakiyenden düşülecek.`,[{text:'Vazgeç',style:'cancel',onPress:()=>setSelected(null)},{text:'Yükselt',onPress:()=>void upgrade(request)}],{cancelable:false});}}}>
    {row.cost===null?'En yüksek seviye':`Yükselt · ${formatPrice(row.cost)}`}
   </BrokerageButton>
  </View>)}</View>
  {selected&&(busy||error)&&<View style={[s.card,{borderWidth:1,borderColor:'#d6ac17'}]}>
   <Text style={s.label}>{BROKERAGE_SKILL_LABELS[selected.skill]} · Seviye {selected.expectedLevel + 1}</Text>
   <Text style={s.body}>{formatPrice(selected.quotedCost)} bakiyenden düşülecek.</Text>
   <Text style={s.body}>{data.rows.find(row=>row.skill===selected.skill)?.effect}</Text>
   <Text style={s.body}>{data.snapshotNote}</Text>
   <BrokerageButton primary disabled={busy||offline} onPress={()=>void upgrade()}>{busy?'Doğrulanıyor…':error?'Aynı yükseltmeyi tekrar dene':'Yükseltmeyi onayla'}</BrokerageButton>
   {!error&&<BrokerageButton disabled={busy} onPress={()=>setSelected(null)}>Vazgeç</BrokerageButton>}
   {!!error&&<Text accessibilityRole="alert" style={s.error}>{error}</Text>}
  </View>}
 </View>;
}
