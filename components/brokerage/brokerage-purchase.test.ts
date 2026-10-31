import { beforeEach,expect,it,vi } from 'vitest';
const h=vi.hoisted(()=>({slots:[] as any[],cursor:0,ready:{} as any,reports:[] as any[]|undefined,mutation:vi.fn(),alert:vi.fn(),purchased:vi.fn(),uuid:0}));
vi.mock('react',()=>({useRef:(v:unknown)=>{const i=h.cursor++;return h.slots[i]??={current:v};},useState:(v:unknown)=>{const i=h.cursor++;h.slots[i]??={value:v};return [h.slots[i].value,(n:unknown)=>{h.slots[i].value=n;}];}}));
vi.mock('react-native',()=>({View:'View'}));
vi.mock('@/components/ui/LocalizedText',()=>({LocalizedText:'Text'}));
vi.mock('./brokerage-controls',()=>({BrokerageButton:'Button',brokerageStyles:{}}));
vi.mock('@/data/mock',()=>({formatPrice:(v:number)=>`${v} ₺`}));
vi.mock('@/lib/localizedAlert',()=>({LocalizedAlert:{alert:h.alert}}));
vi.mock('expo-crypto',()=>({randomUUID:()=>`purchase-${++h.uuid}`}));
vi.mock('convex/react',()=>({useConvex:()=>({mutation:h.mutation}),useQuery:(ref:any)=>getFunctionName(ref).endsWith(':reports')?h.reports:h.ready}));
import { getFunctionName } from 'convex/server';
import { BrokeragePurchase } from './brokerage-purchase';
function render(offline=false){h.cursor=0;return BrokeragePurchase({sessionId:'test' as any,offline,onPurchased:h.purchased});}
function nodes(tree:any):any[]{if(!tree||typeof tree!=='object')return [];if(Array.isArray(tree))return tree.flatMap(nodes);return [tree,...nodes(tree.props?.children)];}
function buttons(tree:any){return nodes(tree).filter(n=>n.type==='Button').map(n=>n.props);}
async function flush(){for(let i=0;i<10;i++)await Promise.resolve();}
function confirm(){h.alert.mock.calls.at(-1)![2][1].onPress();}
beforeEach(()=>{h.slots=[];h.cursor=0;h.uuid=0;h.reports=[];h.alert.mockReset();h.purchased.mockReset();h.mutation.mockReset().mockResolvedValue({receipt:{vehicleGameId:'car'}});h.ready={price:100,revision:2,canPurchase:true,balance:200,receipt:null};});
it('warns about confirmed total loss in the final confirmation',()=>{h.reports=[{status:'completed',report:{hasTotalLossHistory:true}}];buttons(render())[0].onPress();expect(h.alert.mock.calls[0][1]).toContain('pert geçmişi var');});
it('waits for reports before enabling purchase',()=>{h.reports=undefined;expect(buttons(render())[0].disabled).toBe(true);});
it('does not claim total loss for an unknown report',()=>{h.reports=[{status:'completed',report:{hasTotalLossHistory:null}}];buttons(render())[0].onPress();expect(h.alert.mock.calls[0][1]).not.toContain('pert geçmişi var');});
it('requires confirmation and only submits once',async()=>{buttons(render())[0].onPress();expect(h.mutation).not.toHaveBeenCalled();confirm();confirm();await flush();expect(h.mutation).toHaveBeenCalledTimes(1);expect(h.purchased).toHaveBeenCalledWith('car');});
it('cancel never spends',()=>{buttons(render())[0].onPress();h.alert.mock.calls[0][2][0].onPress();expect(h.mutation).not.toHaveBeenCalled();expect(buttons(render())[0].disabled).toBe(false);});
it('rechecks offline state after opening confirmation',async()=>{buttons(render())[0].onPress();render(true);confirm();await flush();expect(h.mutation).not.toHaveBeenCalled();expect(buttons(render())[0].children).toBe('Aynı alımı tekrar dene');});
it('unknown failure retries identical request',async()=>{h.mutation.mockRejectedValueOnce(new Error('network'));buttons(render())[0].onPress();confirm();await flush();buttons(render())[0].onPress();await flush();expect(h.mutation.mock.calls[1][1]).toEqual(h.mutation.mock.calls[0][1]);});
it('known rejection allows fresh confirmation',async()=>{h.mutation.mockRejectedValueOnce(new Error('BROKERAGE_STALE_REVISION'));buttons(render())[0].onPress();confirm();await flush();h.ready.revision=3;buttons(render())[0].onPress();confirm();await flush();expect(h.mutation.mock.calls[1][1].expectedRevision).toBe(3);expect(h.mutation.mock.calls[1][1].requestId).not.toBe(h.mutation.mock.calls[0][1].requestId);});
