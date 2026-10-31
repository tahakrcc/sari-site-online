import { beforeEach,afterEach,it,expect,vi } from 'vitest';
import { getFunctionName } from 'convex/server';
import type { Id } from '@/convex/_generated/dataModel';
const h=vi.hoisted(()=>({slots:[] as any[],cursor:0,effects:[] as (()=>void)[],authenticated:true,status:'online',mutation:vi.fn(),query:vi.fn(),client:{} as any,history:[] as unknown[]}));
vi.mock('react',()=>{
 const same=(a:unknown[],b:unknown[])=>a&&b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
 return {
  useRef:(initial:unknown)=>{const i=h.cursor++;return h.slots[i]??={current:initial};},
  useState:(initial:unknown)=>{const i=h.cursor++;h.slots[i]??={value:initial};return [h.slots[i].value,(next:unknown)=>{h.slots[i].value=next;}];},
  useCallback:(fn:unknown,deps:unknown[])=>{const i=h.cursor++;if(!h.slots[i]||!same(h.slots[i].deps,deps))h.slots[i]={value:fn,deps};return h.slots[i].value;},
  useEffect:(fn:()=>unknown,deps:unknown[])=>{const i=h.cursor++;if(!h.slots[i]||!same(h.slots[i].deps,deps)){const old=h.slots[i];h.slots[i]={deps};h.effects.push(()=>{old?.cleanup?.();h.slots[i].cleanup=fn();});}},
 };
});
vi.mock('convex/react',()=>({useConvex:()=>h.client,useConvexAuth:()=>({isAuthenticated:h.authenticated}),useQuery:(...args:unknown[])=>{h.query(...args);return args[1]==='skip'?undefined:h.history;}}));
vi.mock('expo-crypto',()=>({randomUUID:()=> 'request_123456'}));
vi.mock('@/providers/NetworkStatusProvider',()=>({useNetworkStatusOptional:()=>({status:h.status})}));
import { useBrokerageConversation } from './useBrokerageConversation';
function render(player:string|null='player-a',enabled=true){h.cursor=0;const result=useBrokerageConversation(player,'session-a' as Id<'brokerageSessions'>,enabled);h.effects.splice(0).forEach(fn=>fn());return result;}
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
beforeEach(()=>{h.slots=[];h.effects=[];h.authenticated=true;h.status='online';h.mutation.mockReset();h.query.mockReset();h.client={mutation:h.mutation};h.history=[];h.mutation.mockResolvedValue({session:{revision:3},serverNow:10,replayed:false});});
afterEach(()=>{h.slots.forEach(slot=>slot?.cleanup?.());});
it('does not query or mutate while disabled/unauthenticated',()=>{render('player-a',false);expect(h.query.mock.lastCall?.[1]).toBe('skip');h.authenticated=false;render();expect(h.query.mock.lastCall?.[1]).toBe('skip');expect(h.mutation).not.toHaveBeenCalled();});
it('dispatches begin, choice and offer without identity from client',async()=>{
 await render().begin(1);await render().choose(2,'direct');await render().offer(3,710000);
 expect(h.mutation.mock.calls.map(call=>getFunctionName(call[0]))).toEqual(['brokerageNegotiation:beginConversation','brokerageNegotiation:selectChoice','brokerageNegotiation:offer']);
 expect(h.mutation.mock.calls[2][1]).toEqual({sessionId:'session-a',expectedRevision:3,requestId:'request_123456',amount:710000});
});
it('keeps failed draft/request for explicit same-identity retry',async()=>{
 h.mutation.mockRejectedValueOnce(Error('network'));await expect(render().offer(2,710000)).rejects.toThrow('network');
 const view=render();expect(view.pendingRequest).toMatchObject({amount:710000});expect(view.error).toBe('network');
 await view.retryPending();expect(h.mutation.mock.calls[0][1]).toEqual(h.mutation.mock.calls[1][1]);expect(render().pendingRequest).toBeNull();
});
it('prevents offline mutation',async()=>{h.status='offline';await expect(render().begin(1)).rejects.toThrow('OFFLINE');expect(h.mutation).not.toHaveBeenCalled();});
it('ignores late error after account change',async()=>{
 let reject!:(cause:Error)=>void;h.mutation.mockImplementationOnce(()=>new Promise((_,r)=>reject=r));
 const promise=render().offer(2,710000);await flush();render('player-b');reject(Error('old account'));await expect(promise).rejects.toThrow('old account');expect(render('player-b').error).toBeNull();expect(render('player-b').pendingRequest).toBeNull();
});
it('reconciles server before clearing failed pending action',async()=>{
 h.mutation.mockRejectedValueOnce(Error('network'));await expect(render().offer(2,710000)).rejects.toThrow();
 await render().reconcile();expect(getFunctionName(h.mutation.mock.lastCall![0])).toBe('brokerage:resume');expect(render().pendingRequest).toBeNull();
});
it('sends the single inspection appeal through the same guarded queue',async()=>{
 await render().appeal(5);expect(getFunctionName(h.mutation.mock.lastCall![0])).toBe('brokerageNegotiation:appealInspection');
 expect(h.mutation.mock.lastCall![1]).toMatchObject({expectedRevision:5,requestId:'request_123456'});
});
it('keeps busy while another in-flight command is rejected',async()=>{
 let resolve!:(value:unknown)=>void;h.mutation.mockImplementationOnce(()=>new Promise(r=>resolve=r));
 const first=render().offer(2,710000);await flush();
 await expect(render().choose(2,'direct')).rejects.toThrow('PENDING_ACTION');
 expect(render().busy).toBe(true);resolve({session:{revision:3}});await first;expect(render().busy).toBe(false);
});
