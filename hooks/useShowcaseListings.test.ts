import { beforeEach, expect, it, vi } from 'vitest';
const s = vi.hoisted(() => ({ now: 60_000, refs: [] as any[], refIndex: 0, query: vi.fn(), more: vi.fn() }));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(),
  useRef: (value: unknown) => s.refs[s.refIndex++] ??= { current: value }, useEffect: (fn: () => void) => fn(),
}));
vi.mock('convex/react', () => ({ usePaginatedQuery: s.query }));
vi.mock('convex-helpers/react', () => ({ usePaginatedQuery: vi.fn() }));
vi.mock('@/hooks/useClockRefresh', () => ({ useMinuteNow: () => s.now }));
beforeEach(() => { vi.stubGlobal('__DEV__', false); vi.clearAllMocks(); s.now = 60_000; s.refs = []; s.refIndex = 0; });
it('expires rows without changing cursor query arguments or losing later pages', async () => {
  const rows = Array.from({ length: 25 }, (_, i) => ({ id: String(i), featured: true }));
  s.query.mockReturnValue({ results: [...rows, { id: 'expires', promotionExpiresAt: new Date(90_000).toISOString() }], status: 'Exhausted', loadMore: s.more });
  const { useShowcaseListings } = await import('./useMarketData');
  expect(useShowcaseListings('promoted').items).toHaveLength(26);
  const firstArgs = s.query.mock.calls[0][1];
  s.now = 120_000;
  s.refIndex = 0;
  expect(useShowcaseListings('promoted').items).toEqual(rows);
  expect(s.query.mock.calls[1][1]).toEqual(firstArgs);
  expect(s.more).not.toHaveBeenCalled();
});
it('fills empty blocked pages instead of declaring an empty showcase', async () => {
  s.query.mockReturnValue({ results: [], status: 'CanLoadMore', loadMore: s.more });
  const { useShowcaseListings } = await import('./useMarketData');
  expect(useShowcaseListings('promoted').isLoading).toBe(true);
  expect(s.more).toHaveBeenCalledWith(12);
});
it('stops automatic scanning after two extra pages and leaves manual pagination available', async () => {
  s.query.mockReturnValue({ results: [], status: 'CanLoadMore', loadMore: s.more });
  const { useShowcaseListings } = await import('./useMarketData');
  for (let page = 0; page < 3; page++) {
    s.refIndex = 0;
    const feed = useShowcaseListings('promoted');
    expect(feed.canLoadMore).toBe(true);
    if (page === 2) expect(feed.isLoading).toBe(false);
  }
  expect(s.more).toHaveBeenCalledTimes(2);
});
