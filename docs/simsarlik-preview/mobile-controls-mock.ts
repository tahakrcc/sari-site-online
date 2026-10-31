import { useSyncExternalStore } from 'react';
import { getFunctionName } from 'convex/server';
export { Text as LocalizedText } from 'react-native';
export const formatPrice=(value:number)=>`${value.toLocaleString('tr-TR')} ₺`;
export const randomUUID=()=>crypto.randomUUID();
const listeners=new Set<()=>void>();let version=0;let balance=1000000;
const levels:Record<string,number>={bargaining:1,persuasion:1,peopleReading:1,vehicleKnowledge:1,marketKnowledge:1,connections:1};
const reports:any[]=[];let receipt:any=null;
const changed=()=>{version++;listeners.forEach(fn=>fn());};
function subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};}
// Isolated rendering adapter: never authenticates, connects or sends requests.
export function useQuery(ref:any,args:any){
 useSyncExternalStore(subscribe,()=>version);
 if(args==='skip')return undefined;
 const name=getFunctionName(ref);
 if(name==='brokerageSkills:current')return {skills:levels,revision:version,balance,enabled:true,settingsVersionId:'fixture-settings',snapshotNote:'Devam eden görüşme değişmez.',rows:Object.entries(levels).map(([skill,level])=>({skill,level,nextLevel:level+1,cost:10000,effect:'Örnek seviye etkisi.',nextEffect:'Bir sonraki örnek etki.'}))};
 if(name==='brokerageInspections:quote')return {revision:version,fee:args.kind==='visual'?0:args.kind==='records'?2000:10000,durationMs:args.kind==='visual'?0:args.kind==='records'?5000:15000,scope:'Örnek kapsam. Gizli hasar kapsam dışında kalabilir.',permitted:true,refusalNote:null,refundPolicy:'Ücret yalnız rapor hazır olduğunda alınır.',feeBasis:'Herkese açık başlangıç fiyatının sabit dilimi.',appealAvailable:false,appealResult:null,existing:reports.find(row=>row.kind===args.kind)??null};
 if(name==='brokerageInspections:reports')return reports;
 if(name==='brokeragePurchases:readiness')return {revision:version,price:710000,balance,canPurchase:!receipt,reason:receipt?'purchased':null,receipt};
 throw Error(`Unexpected fixture query ${name}`);
}
const client={mutation:async(ref:any,args:any)=>{
 const name=getFunctionName(ref);
 if(name==='brokerageSkills:upgrade'){levels[args.skill]++;balance-=args.quotedCost;changed();return {};}
 if(name==='brokerageInspections:start'){reports.push({id:'fixture-report',kind:args.kind,status:'pending',readyAt:Date.now()+15000,fee:args.quotedFee,chargedFee:0,failure:null,report:null});changed();return {};}
 if(name==='brokerageInspections:resume'){const row=reports.find(r=>r.kind===args.kind);if(row&&row.status==='pending'){row.status='completed';row.chargedFee=row.fee;balance-=row.fee;row.report={scope:row.kind,source:'Örnek rapor',disclaimer:'Test verisi; gerçek araç değildir.',currentDamageClass:null,worstHistoricalDamageClass:'heavy',hasTotalLossHistory:null,structuralCondition:null,airbagCondition:null,trueMileage:null,enginePercent:null,transmissionPercent:null,bodyPercent:null,paintedParts:null,replacedParts:null,damagedParts:null,repairCost:null,drivability:null};changed();}return {};}
 if(name==='brokeragePurchases:purchase'){receipt={vehicleGameId:'fixture-vehicle',price:args.quotedPrice};balance-=args.quotedPrice;changed();return {receipt,replayed:false};}
 throw Error(`Unexpected fixture mutation ${name}`);
}};
export const useConvex=()=>client;
