import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Small deterministic hook runner: lifecycle integration only, not a device renderer.
const h = vi.hoisted(() => ({
  slots: [] as any[], cursor: 0, effects: [] as (() => void)[],
  listeners: new Set<(state: string) => void>(), disk: new Map<string,string>(),
  status: 'online', authenticated: true, data: undefined as any,
  mutation: vi.fn(), query: vi.fn(), client: {} as any,
}));
vi.mock('react', () => {
  const same = (a: unknown[] | undefined, b: unknown[] | undefined) => a && b && a.length === b.length && a.every((v,i) => Object.is(v,b[i]));
  return {
    useRef: (initial: unknown) => { const i=h.cursor++; return h.slots[i] ??= { current: initial }; },
    useState: (initial: unknown) => { const i=h.cursor++; h.slots[i] ??= { value: typeof initial === 'function' ? initial() : initial }; return [h.slots[i].value, (next: unknown) => { h.slots[i].value = typeof next === 'function' ? next(h.slots[i].value) : next; }]; },
    useCallback: (callback: unknown, deps: unknown[]) => { const i=h.cursor++; if (!h.slots[i] || !same(h.slots[i].deps,deps)) h.slots[i]={ value:callback,deps }; return h.slots[i].value; },
    useEffect: (effect: () => unknown, deps: unknown[]) => { const i=h.cursor++; if (!h.slots[i] || !same(h.slots[i].deps,deps)) { const old=h.slots[i]; h.slots[i]={ deps }; h.effects.push(()=>{ old?.cleanup?.(); h.slots[i].cleanup=effect(); }); } },
  };
});
vi.mock('react-native', () => ({ AppState: { currentState: 'active', addEventListener: (_: string, fn: (s: string)=>void) => { h.listeners.add(fn); return { remove: ()=>h.listeners.delete(fn) }; } } }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: {
  getItem: async (key: string)=>h.disk.get(key)??null,
  setItem: async (key: string,value: string)=>{h.disk.set(key,value);},
  removeItem: async (key: string)=>{h.disk.delete(key);},
} }));
vi.mock('expo-crypto', () => ({ randomUUID: ()=>'request_123456' }));
vi.mock('convex/react', () => ({ useConvex: ()=>h.client, useConvexAuth: ()=>({ isAuthenticated:h.authenticated }), useQuery: (...args: unknown[])=>{h.query(...args);return args[1]==='skip'?undefined:h.data;} }));
vi.mock('@/providers/NetworkStatusProvider', () => ({ useNetworkStatusOptional: ()=>({status:h.status}) }));

import { useBrokerageSearch } from './useBrokerageSearch';
import { getFunctionName } from 'convex/server';

function render(player: string | null='player-a', enabled=true) {
  h.cursor=0;
  const value=useBrokerageSearch(player,enabled);
  const effects=h.effects.splice(0); effects.forEach(fn=>fn());
  return value;
}
const flush = async () => { for(let i=0;i<12;i++) await Promise.resolve(); };
beforeEach(()=>{
  vi.useFakeTimers(); h.slots=[];h.effects=[];h.listeners.clear();h.disk.clear();h.status='online';h.authenticated=true;h.data=undefined;
  h.query.mockReset();h.mutation.mockReset();h.client={ mutation:h.mutation };
  h.mutation.mockResolvedValue({session:null,serverNow:100000});
});
afterEach(()=>{h.slots.forEach(slot=>slot?.cleanup?.());vi.useRealTimers();});

describe('Simsarlık mobil yaşam döngüsü bağlantısı',()=>{
  it('kapalı özellik sorgu veya eşitleme göndermiyor',async()=>{
    render('player-a',false);await flush(); expect(h.query.mock.lastCall?.[1]).toBe('skip'); expect(h.mutation).not.toHaveBeenCalled();
  });
  it('girişsiz kullanıcı sorgulanmaz',async()=>{
    h.authenticated=false;render();await flush();expect(h.query.mock.lastCall?.[1]).toBe('skip');expect(h.mutation).not.toHaveBeenCalled();
  });
  it('bağlanınca eşitler; arka planda zamanlayıcı durur, öne gelince yeniden eşitler',async()=>{
    render();await flush();expect(h.mutation).toHaveBeenCalledTimes(1);
    expect(getFunctionName(h.mutation.mock.calls[0][0])).toBe('brokerage:resume');
    expect(render().isSynchronized).toBe(true);
    h.listeners.forEach(fn=>fn('background'));render();expect(vi.getTimerCount()).toBe(0);
    expect(render().isSynchronized).toBe(false);
    h.listeners.forEach(fn=>fn('active'));render();await flush();expect(h.mutation).toHaveBeenCalledTimes(2);
  });
  it('çevrimdışı başlangıç göndermez; geri bağlanınca bir kez eşitler',async()=>{
    h.status='offline';const view=render();await flush();expect(h.mutation).not.toHaveBeenCalled();
    await expect(view.start({budgetMin:1,budgetMax:2,vehicleType:'any',condition:'mixed'})).rejects.toThrow('BROKERAGE_OFFLINE');
    h.status='online';render();await flush();expect(h.mutation).toHaveBeenCalledTimes(1);
  });
  it('eski hesaptan geç gelen cevap yeni hesabın saatini kurmaz',async()=>{
    let resolve!: (v: unknown)=>void;
    h.mutation.mockImplementationOnce(()=>new Promise(r=>{resolve=r;}));
    render('player-a');render(null,false);resolve({serverNow:100000,session:null});await flush();expect(render(null,false).isSynchronized).toBe(false);
  });
  it('eşitleme hatasında önbellek korunur ve hata sunulur',async()=>{
    h.data={activeSession:null,lastSession:null,cooldownUntil:0};h.mutation.mockRejectedValueOnce(new Error('network problem'));
    render();await flush();const view=render();expect(view.current).toBe(h.data);expect(view.error).toBe('network problem');expect(view.isSynchronized).toBe(false);
  });
  it('temizlik abonelikleri ve sayacı kaldırır',async()=>{
    render();await flush();expect(h.listeners.size).toBe(1);h.slots.forEach(slot=>slot?.cleanup?.());expect(h.listeners.size).toBe(0);expect(vi.getTimerCount()).toBe(0);
  });
});
