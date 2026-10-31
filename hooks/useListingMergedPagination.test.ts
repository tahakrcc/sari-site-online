import { beforeEach, expect, it, vi } from 'vitest';
const s = vi.hoisted(() => ({ merged: vi.fn(), native: vi.fn() }));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(), useRef: (value: unknown) => ({ current: value }) }));
vi.mock('convex-helpers/react', () => ({ usePaginatedQuery: s.merged }));
vi.mock('convex/react', () => ({ usePaginatedQuery: s.native, useConvexAuth: () => ({ isAuthenticated: false }) }));
vi.mock('@/store/player', () => ({ usePlayerStore: (read: any) => read({ player: { id: 'me' } }) }));
// The real snapshot ref is required by the hook, initialized in this override.
vi.mock('@/lib/querySnapshot', () => ({ QuerySnapshot: class { selectScope() {} get() {} set() {} } }));
beforeEach(() => { vi.stubGlobal('__DEV__', false); vi.clearAllMocks(); s.merged.mockReturnValue({ results: [], status: 'CanLoadMore', loadMore: vi.fn() }); });
it('uses the boundary-pinning pagination hook for merged filters', async () => {
 const { usePaginatedListings } = await import('./useMarketData');
 usePaginatedListings({ brands: ['A', 'B'] }, 12);
 expect(s.merged).toHaveBeenCalledWith(expect.anything(), { brands: ['A', 'B'], mergeFilters: true }, { initialNumItems: 12 });
 expect(s.native).not.toHaveBeenCalled();
});
