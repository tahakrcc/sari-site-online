export type SearchPreferences = {
  budgetMin: number;
  budgetMax: number;
  vehicleType: 'any' | 'car' | 'suv';
  condition: 'normal' | 'needs_work' | 'mixed';
};
export type PendingSearch = { requestId: string; preferences: SearchPreferences };
type Storage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void>; removeItem(key: string): Promise<void> };

export function preferencesKey(value: SearchPreferences) {
  return JSON.stringify([value.budgetMin, value.budgetMax, value.vehicleType, value.condition]);
}

function validPreferences(value: unknown): value is SearchPreferences {
  if (!value || typeof value !== 'object') return false;
  const p = value as SearchPreferences;
  return Number.isSafeInteger(p.budgetMin) && p.budgetMin >= 0
    && Number.isSafeInteger(p.budgetMax) && p.budgetMax > 0 && p.budgetMax >= p.budgetMin
    && ['any', 'car', 'suv'].includes(p.vehicleType)
    && ['normal', 'needs_work', 'mixed'].includes(p.condition);
}

/** Only request identity/preferences are persisted. Session and hidden truth stay on the server. */
export function createBrokerageSearchQueue<Result>(options: {
  accountKey: string;
  storage: Storage;
  makeRequestId: () => string;
  send: (request: PendingSearch) => Promise<Result>;
  online: () => boolean;
}) {
  const key = `brokerage-search-request:v1:${encodeURIComponent(options.accountKey)}`;
  let inFlight: { fingerprint: string; promise: Promise<Result> } | null = null;
  let disposed = false;
  async function pending(): Promise<PendingSearch | null> {
    const raw = await options.storage.getItem(key);
    if (!raw) return null;
    let value: PendingSearch;
    try { value = JSON.parse(raw); } catch { throw new Error('BROKERAGE_LOCAL_REQUEST_INVALID'); }
    if (!value || !/^[A-Za-z0-9_-]{8,128}$/.test(value.requestId) || !validPreferences(value.preferences)) {
      throw new Error('BROKERAGE_LOCAL_REQUEST_INVALID');
    }
    return value;
  }
  function start(preferences: SearchPreferences): Promise<Result> {
    if (disposed) return Promise.reject(new Error('BROKERAGE_CLIENT_CLOSED'));
    if (!options.online()) return Promise.reject(new Error('BROKERAGE_OFFLINE'));
    if (!validPreferences(preferences)) return Promise.reject(new Error('BROKERAGE_INVALID_PREFERENCES'));
    const snapshot = { ...preferences };
    const fingerprint = preferencesKey(snapshot);
    if (inFlight) return inFlight.fingerprint === fingerprint ? inFlight.promise : Promise.reject(new Error('BROKERAGE_REQUEST_IN_FLIGHT'));
    const promise = (async () => {
      const previous = await pending();
      if (disposed) throw new Error('BROKERAGE_CLIENT_CLOSED');
      if (previous && preferencesKey(previous.preferences) !== fingerprint) throw new Error('BROKERAGE_PENDING_REQUEST');
      const request = previous ?? { requestId: options.makeRequestId(), preferences: snapshot };
      if (!/^[A-Za-z0-9_-]{8,128}$/.test(request.requestId)) throw new Error('BROKERAGE_INVALID_REQUEST_ID');
      await options.storage.setItem(key, JSON.stringify(request));
      if (disposed) throw new Error('BROKERAGE_CLIENT_CLOSED');
      if (!options.online()) throw new Error('BROKERAGE_OFFLINE');
      // A thrown transport error leaves the SAME request on disk for explicit retry.
      // Business rejections are returned, not thrown, by the server.
      const result = await options.send(request);
      await options.storage.removeItem(key);
      return result;
    })().finally(() => { inFlight = null; });
    inFlight = { fingerprint, promise };
    return promise;
  }
  return { start, pending, dispose: () => { disposed = true; } };
}

export type ServerClockAnchor = { serverNow: number; monotonicAt: number };
export function estimatedServerNow(anchor: ServerClockAnchor | null, monotonicNow: number): number | null {
  if (!anchor || !Number.isFinite(monotonicNow) || monotonicNow < anchor.monotonicAt) return null;
  return anchor.serverNow + monotonicNow - anchor.monotonicAt;
}
export function remainingServerSeconds(deadline: number | null, anchor: ServerClockAnchor | null, monotonicNow: number): number | null {
  const now = estimatedServerNow(anchor, monotonicNow);
  return deadline === null || now === null ? null : Math.max(0, Math.ceil((deadline - now) / 1000));
}
