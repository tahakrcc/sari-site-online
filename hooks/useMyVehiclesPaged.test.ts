import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const s = vi.hoisted(() => ({ value: undefined as unknown, initialized: false, effect: undefined as any,
  query: vi.fn(), page: vi.fn((..._args: unknown[]) => ({ results: [], status: 'LoadingFirstPage', loadMore: vi.fn() })),
}));
vi.mock('react', () => ({ useRef: vi.fn(), useMemo: vi.fn(),
  useState: (initial: unknown) => { if (!s.initialized) { s.value = initial; s.initialized = true; } return [s.value, (v: unknown) => { s.value = v; }]; },
  useEffect: (effect: unknown) => { s.effect = effect; },
}));
vi.mock('convex/react', () => ({ usePaginatedQuery: s.page, useQuery: s.query, useConvexAuth: vi.fn() }));
vi.mock('@/store/player', () => ({ usePlayerStore: vi.fn() }));
beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('__DEV__', false); s.initialized = false; s.value = undefined; vi.clearAllMocks(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
it.each([false, true])('garage query enabled=%s sends the correct query arguments', async enabled => {
  const { useMyVehiclesPaged } = await import('./useMarketData');
  useMyVehiclesPaged('Car', 40, enabled);
  expect(s.page).toHaveBeenLastCalledWith(expect.anything(), enabled ? { query: 'Car' } : 'skip', { initialNumItems: 40 });
});
it.each(['garage', 'gallery'])('%s search keeps query arguments stable while typing and clears its timer', async kind => {
  const { useMyVehiclesPaged, useGallerySaleCandidatesPaged } = await import('./useMarketData');
  const render = (query: string) => kind === 'garage' ? useMyVehiclesPaged(query) : useGallerySaleCandidatesPaged(query, 'request-id');
  render(''); let cleanup = s.effect();
  for (const value of ['A', 'Au', 'Aur', 'Auri', 'Aurin']) {
    cleanup(); render(value); cleanup = s.effect(); vi.advanceTimersByTime(50);
    expect(s.page.mock.lastCall?.[1]).toMatchObject({ query: undefined });
  }
  vi.advanceTimersByTime(250); render('Aurin');
  expect(s.page.mock.lastCall?.[1]).toMatchObject({ query: 'Aurin' });
  if (kind === 'gallery') expect(s.page.mock.lastCall?.[1]).toMatchObject({ buyRequestId: 'request-id' });
  cleanup(); render('next'); cleanup = s.effect(); cleanup();
  expect(vi.getTimerCount()).toBe(0);
});

it.each([false, true])('gallery candidates enabled=%s preserve automatic selection or skip a closed picker', async enabled => {
  const { useGallerySaleCandidatesPaged } = await import('./useMarketData');
  useGallerySaleCandidatesPaged('Car', 'request-id', 40, enabled);
  expect(s.page).toHaveBeenLastCalledWith(expect.anything(), enabled ? { query: 'Car', buyRequestId: 'request-id' } : 'skip', { initialNumItems: 40 });
});

it.each(['showcase', 'batch'])('skips empty %s vehicle requests and retains nonempty IDs', async kind => {
  const { useVehiclesByIds, useVehiclesByIdsBatch } = await import('./useMarketData');
  const hook = kind === 'showcase' ? useVehiclesByIds : useVehiclesByIdsBatch;
  hook([]); expect(s.query).toHaveBeenLastCalledWith(expect.anything(), 'skip');
  hook(['car']); expect(s.query).toHaveBeenLastCalledWith(expect.anything(), { gameIds: ['car'] });
});
