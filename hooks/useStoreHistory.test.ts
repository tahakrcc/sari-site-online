import { expect, it, vi } from 'vitest';
const query = vi.hoisted(() => vi.fn());
vi.mock('convex/react', () => ({ useQuery: query, useMutation: vi.fn(), useAction: vi.fn() }));
import { useStoreHistory } from './api/useStore';
it('requests only the five-item preview and keeps the loading fallback', () => {
 expect(useStoreHistory()).toEqual([]);
 expect(query).toHaveBeenCalledWith(expect.anything(), { previewOnly: true });
 const rows = [{ id: 'purchase' }]; query.mockReturnValue(rows);
 expect(useStoreHistory()).toBe(rows);
});
