import { getFunctionName, type FunctionReference } from 'convex/server';
import { vi } from 'vitest';

type Ref = FunctionReference<'query' | 'mutation' | 'action'>;
export const data: Record<string, unknown> = {};
export const pages: Record<string, { results: unknown[]; status?: string }> = {};
export const operations = new Map<string, ReturnType<typeof vi.fn>>();
export const more = vi.fn();
export const query = vi.fn();
export const reads = vi.fn();
export const connection = { isWebSocketConnected: true };

export function reset() {
  for (const bucket of [data, pages]) for (const key of Object.keys(bucket)) delete bucket[key];
  operations.clear();
  for (const mock of [query, more, reads]) mock.mockReset();
  connection.isWebSocketConnected = true;
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Beklenmeyen ağ isteği')));
  vi.spyOn(window, 'confirm').mockReturnValue(false);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
}

export function operation(name: string) {
  if (!operations.has(name)) operations.set(name, vi.fn().mockResolvedValue(null));
  return operations.get(name)!;
}

export function useQuery(ref: Ref, args?: unknown) {
  if (args === 'skip') return undefined;
  const name = getFunctionName(ref);
  reads(name, args);
  return data[name];
}

export function usePaginatedQuery(ref: Ref, args: { buyerId?: string; sellerId?: string; source?: string }) {
  const name = getFunctionName(ref);
  reads(name, args);
  const suffix = args?.buyerId ? 'buy' : args?.sellerId ? 'sell' : args?.source;
  const page = pages[name + '/' + suffix] ?? pages[name];
  return { results: page?.results ?? [], status: page?.status ?? 'Exhausted', loadMore: more };
}

export const useMutation = (ref: Ref) => operation(getFunctionName(ref));
export const useAction = useMutation;
export const useConvex = () => ({ query });
export const useConvexConnectionState = () => connection;
