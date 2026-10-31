import { beforeEach, expect, it, vi } from 'vitest';
import { getFunctionName } from 'convex/server';
const s = vi.hoisted(() => ({ paged: vi.fn(), query: vi.fn(), loadMore: vi.fn() }));
vi.mock('convex/react', () => ({ usePaginatedQuery: s.paged, useQuery: s.query }));
import { usePlayerDirectoryState } from './api/usePlayers';
beforeEach(() => { s.query.mockReset(); s.paged.mockReset().mockReturnValue({ results: ['old result'], status: 'CanLoadMore', loadMore: s.loadMore }); s.loadMore.mockReset(); });
it('does not subscribe to browse/count or expose cached results on an empty normal search', () => {
  const result = usePlayerDirectoryState('', false);
  expect(s.paged.mock.calls.every(call => call[1] === 'skip')).toBe(true);
  expect(s.query.mock.calls[0][1]).toBe('skip');
  expect(result.items).toEqual([]); expect(result.canLoadMore).toBe(false);
  result.loadMore(); expect(s.loadMore).not.toHaveBeenCalled();
});
it('searches friends without requesting the full directory', () => {
  usePlayerDirectoryState('ali', false);
  expect(s.paged.mock.calls.map(([ref, args]) => [getFunctionName(ref), args])).toEqual([
    ['players:directoryPaged', 'skip'], ['players:directorySearchPaged', { text: 'ali' }],
  ]);
  expect(s.query.mock.calls[0][1]).toBe('skip');
});
it('lets admins browse and see totals', () => {
  usePlayerDirectoryState('', true);
  expect(s.paged.mock.calls[0][1]).toEqual({});
  expect(s.query.mock.calls[0][1]).toEqual({});
});
