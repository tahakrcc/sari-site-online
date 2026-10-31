import { beforeEach, expect, it, vi } from 'vitest';
const h=vi.hoisted(()=>({slots:[] as any[],cursor:0,quote:{} as any,mutation:vi.fn(),alert:vi.fn()}));
vi.mock('react',()=>({useRef:(v:unknown)=>{const i=h.cursor++;return h.slots[i]??={current:v};},useState:(v:unknown)=>{const i=h.cursor++;h.slots[i]??={value:v};return [h.slots[i].value,(n:unknown)=>{h.slots[i].value=n;}];}}));
vi.mock('react-native',()=>({View:'View'}));
vi.mock('@/components/ui/LocalizedText',()=>({LocalizedText:'Text'}));
vi.mock('./brokerage-controls',()=>({BrokerageButton:'Button',brokerageStyles:{}}));
vi.mock('@/data/mock',()=>({formatPrice:(v:number)=>`${v} ₺`}));
vi.mock('@/lib/localizedAlert',()=>({LocalizedAlert:{alert:h.alert}}));
vi.mock('expo-crypto',()=>({randomUUID:()=> 'inspection_test_id'}));
vi.mock('convex/react',()=>({useConvex:()=>({mutation:h.mutation}),useQuery:(ref:unknown)=>getFunctionName(ref as any).endsWith(':quote')?h.quote:[]}));
import { getFunctionName } from 'convex/server';
import { BrokerageInspection, BrokerageReport } from './brokerage-inspection';
function render(status='negotiating',offline=false){h.cursor=0;return BrokerageInspection({sessionId:'test' as any,sessionStatus:status,offline,busy:false,onAppeal:async()=>{}});}
function nodes(tree:any):any[]{if(!tree||typeof tree!=='object')return [];if(Array.isArray(tree))return tree.flatMap(nodes);return [tree,...nodes(tree.props?.children)];}
function button(tree:any,label:string){return nodes(tree).find(n=>n.type==='Button'&&n.props.children===label)?.props;}
async function flush(){for(let i=0;i<10;i++)await Promise.resolve();}
beforeEach(()=>{h.slots=[];h.cursor=0;h.alert.mockReset();h.mutation.mockReset().mockResolvedValue({});h.quote={revision:2,fee:0,durationMs:0,permitted:true,existing:null};});
it('blocks inspection before negotiation',()=>{expect(button(render('found'),'Ücretsiz kontrol et').disabled).toBe(true);expect(h.mutation).not.toHaveBeenCalled();});
it('shows Turkish part names while preserving unknown and empty states',()=>{
 const report={currentDamageClass:null,worstHistoricalDamageClass:null,hasTotalLossHistory:null,trueMileage:null,enginePercent:null,transmissionPercent:null,bodyPercent:null,repairCost:null,structuralCondition:null,airbagCondition:null,drivability:null,paintedParts:null,replacedParts:['hood'],damagedParts:[],source:'Rapor',disclaimer:''};
 const labels=nodes(BrokerageReport({report:report as any})).filter(n=>n.type==='Text').map(n=>n.props.children);
 expect(labels).toContain('Kaput');expect(labels).not.toContain('hood');expect(labels).toContain('Bilinmiyor');expect(labels).toContain('Yok');
});
it('free inspection starts once without payment confirmation',async()=>{const b=button(render(),'Ücretsiz kontrol et');b.onPress();b.onPress();await flush();expect(h.mutation).toHaveBeenCalledTimes(1);expect(h.alert).not.toHaveBeenCalled();});
it('paid inspection waits for a separate confirmation',async()=>{h.quote.fee=2000;button(render(),'İncelemeyi başlat').onPress();expect(h.mutation).not.toHaveBeenCalled();h.alert.mock.calls[0][2][1].onPress();await flush();expect(h.mutation.mock.calls[0][1].quotedFee).toBe(2000);});
it('confirmation rechecks connectivity',()=>{h.quote.fee=2000;button(render(),'İncelemeyi başlat').onPress();render('negotiating',true);h.alert.mock.calls[0][2][1].onPress();expect(h.mutation).not.toHaveBeenCalled();});
it('unknown failure preserves request for retry and offers a way back',async()=>{h.mutation.mockRejectedValueOnce(new Error('network'));button(render(),'Ücretsiz kontrol et').onPress();await flush();let tree=render();expect(button(tree,'Geri dön')).toBeTruthy();button(tree,'Aynı isteği tekrar dene').onPress();await flush();expect(h.mutation.mock.calls[1][1]).toEqual(h.mutation.mock.calls[0][1]);});
it('stale revision clears failed selection for a fresh quote',async()=>{h.mutation.mockRejectedValueOnce(new Error('BROKERAGE_STALE_REVISION'));button(render(),'Ücretsiz kontrol et').onPress();await flush();const tree=render();expect(button(tree,'Ücretsiz kontrol et').disabled).toBe(false);expect(button(tree,'Aynı isteği tekrar dene')).toBeUndefined();});
