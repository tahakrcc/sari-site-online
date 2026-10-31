import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const s = vi.hoisted(() => ({ search: '', effects: [] as Array<() => void>, page: vi.fn(), more: vi.fn() }));
vi.mock('react', () => ({ useEffect: (effect: () => void) => s.effects.push(effect), useMemo: (read: () => unknown) => read() }));
vi.mock('convex/react', () => ({ usePaginatedQuery: s.page, useQuery: vi.fn() }));
vi.mock('@/hooks/useOnlineMutation', () => ({ useOnlineMutation: vi.fn() }));
vi.mock('@/hooks/useDebouncedValue', () => ({ useDebouncedValue: () => s.search }));
import { useTradeVehicleCandidates } from './api/useTradeOffers';
beforeEach(() => { vi.clearAllMocks(); s.effects = []; s.search = ''; s.page.mockReturnValue({ results: [{ id: 'car', tradeValue: 100 }], status: 'CanLoadMore', loadMore: s.more }); });
afterEach(() => vi.restoreAllMocks());
it('skips disabled candidates and stops automatic paging even with a sort selected', () => {
 useTradeVehicleCandidates('listing', '', 'valueHigh', false); s.effects.forEach(effect => effect());
 expect(s.page.mock.calls[0][1]).toBe('skip'); expect(s.more).not.toHaveBeenCalled();
});
it('does not scan the previous search while a new search is being debounced', () => {
 s.search = 'old'; useTradeVehicleCandidates('listing', 'new', 'valueHigh'); s.effects.forEach(effect => effect());
 expect(s.page.mock.calls[0][1]).toEqual({ listingGameId: 'listing', query: 'old', sort: 'newest' }); expect(s.more).not.toHaveBeenCalled();
});
it('uses indexed search without automatically downloading remaining pages', () => {
 s.search = 'new'; useTradeVehicleCandidates('listing', 'new', 'valueHigh'); s.effects.forEach(effect => effect());
 expect(s.page.mock.calls[0][1]).toEqual({ listingGameId: 'listing', query: 'new', sort: 'newest' });
 expect(s.more).not.toHaveBeenCalled();
});
it('does not auto-load nonempty newest pages and retains explicit pagination', () => {
 const result = useTradeVehicleCandidates('listing'); s.effects.forEach(effect => effect());
 expect(s.more).not.toHaveBeenCalled(); result.loadMore(); expect(s.more).toHaveBeenCalledWith(24);
});

it.each(['newest', 'valueHigh', 'valueLow'] as const)('keeps server %s order and requires explicit paging even for empty pages', sort => {
 s.page.mockReturnValue({ results: [], status: 'CanLoadMore', loadMore: s.more });
 const result = useTradeVehicleCandidates('listing', '', sort); s.effects.forEach(effect => effect());
 expect(s.page.mock.calls[0][1]).toEqual({ listingGameId: 'listing', query: undefined, sort });
 expect(s.more).not.toHaveBeenCalled(); result.loadMore(); expect(s.more).toHaveBeenCalledExactlyOnceWith(24);
});
it('preserves the server order without sorting loaded pages locally', () => {
 s.page.mockReturnValue({ results: [{ tradeValue: 1 }, { tradeValue: 9 }], status: 'Exhausted', loadMore: s.more });
 const result = useTradeVehicleCandidates('listing', '', 'valueHigh');
 expect(result.items.map(v => v.tradeValue)).toEqual([1, 9]);
 result.loadMore(); expect(s.more).not.toHaveBeenCalled();
});
