import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import { useConvex, useConvexAuth, useQuery } from 'convex/react';
import { brokeragePlayerApi, type BrokerageStartResult } from '@/shared/brokeragePlayerApi';
import { createBrokerageSearchQueue, remainingServerSeconds, type PendingSearch, type SearchPreferences, type ServerClockAnchor } from '@/lib/brokerageSearchClient';
import { useNetworkStatusOptional } from '@/providers/NetworkStatusProvider';
import type { Id } from '@/convex/_generated/dataModel';

/** Prepared for Step 12's screen wiring; does not activate or mount itself. */
export function useBrokerageSearch(playerId: string | null, enabled = false) {
  const convex = useConvex();
  const auth = useConvexAuth();
  const { status } = useNetworkStatusOptional();
  const active = enabled && auth.isAuthenticated && Boolean(playerId);
  const current = useQuery(brokeragePlayerApi.current, active ? {} : 'skip');
  const online = useRef(status !== 'offline');
  online.current = status !== 'offline';
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingSearch | null>(null);
  const [clock, setClock] = useState<{ owner: string; anchor: ServerClockAnchor } | null>(null);
  const [tick, setTick] = useState(() => performance.now());
  const queue = useRef<ReturnType<typeof createBrokerageSearchQueue<BrokerageStartResult>> | null>(null);
  const scope = useRef<object | null>(null);
  const syncing = useRef<object | null>(null);
  const cancelling = useRef(false);
  const lastDeadline = useRef<string | null>(null);

  const anchorTime = useCallback((serverNow: number) => {
    const monotonicAt = performance.now();
    setClock({ owner: playerId!, anchor: { serverNow, monotonicAt } });
    setTick(monotonicAt);
  }, [playerId]);

  const refresh = useCallback(async () => {
    const token = scope.current;
    if (!token || !active || !online.current || syncing.current === token) return;
    syncing.current = token;
    try {
      const result = await convex.mutation(brokeragePlayerApi.resume, {});
      if (scope.current === token) { anchorTime(result.serverNow); setError(null); }
    } catch (cause) {
      if (scope.current === token) setError(cause instanceof Error ? cause.message : 'Arama durumu yenilenemedi.');
    } finally { if (syncing.current === token) syncing.current = null; }
  }, [active, convex, anchorTime]);

  useEffect(() => {
    setClock(null); setError(null); setBusy(false); setPending(null); lastDeadline.current = null;
    if (!active || !playerId) return;
    const token = {};
    scope.current = token;
    const localQueue = createBrokerageSearchQueue<BrokerageStartResult>({
      accountKey: playerId, storage: AsyncStorage, makeRequestId: randomUUID,
      online: () => online.current,
      send: request => convex.mutation(brokeragePlayerApi.start, request),
    });
    queue.current = localQueue;
    void localQueue.pending().then(value => { if (scope.current === token) setPending(value); }).catch(cause => { if (scope.current === token) setError(String(cause)); });
    return () => { localQueue.dispose(); if (scope.current === token) { scope.current = null; queue.current = null; } };
  }, [active, playerId, convex]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      setForeground(state === 'active');
      if (state !== 'active') setClock(null);
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!active || !foreground || status === 'offline') { setClock(null); return; }
    void refresh();
    const timer = setInterval(() => setTick(performance.now()), 1000);
    return () => clearInterval(timer);
  }, [active, foreground, status, refresh]);

  const session = active ? current?.activeSession ?? null : null;
  const deadline = session?.status === 'searching' ? session.searchReadyAt
    : session ? Math.min(session.opportunityExpiresAt, session.conversationExpiresAt ?? session.opportunityExpiresAt)
      : current?.cooldownUntil || null;
  const anchor = active && foreground && status !== 'offline' && clock?.owner === playerId ? clock.anchor : null;
  const remainingSeconds = remainingServerSeconds(deadline, anchor, tick);
  useEffect(() => {
    if (!active || !foreground || status === 'offline' || remainingSeconds !== 0 || deadline === null) return;
    const key = `${playerId}:${session?.sessionId ?? 'cooldown'}:${session?.revision ?? 0}:${deadline}`;
    if (lastDeadline.current === key) return;
    lastDeadline.current = key;
    void refresh();
  }, [active, foreground, status, remainingSeconds, deadline, playerId, session?.sessionId, session?.revision, refresh]);

  const start = useCallback(async (preferences: SearchPreferences) => {
    const token = scope.current, localQueue = queue.current;
    if (!active || !token || !localQueue) throw new Error('BROKERAGE_NOT_READY');
    setBusy(true); setError(null);
    try {
      const result = await localQueue.start(preferences);
      if (scope.current === token) {
        anchorTime(result.serverNow);
        setPending(null);
        if (!result.ok) setError(result.reason);
      }
      return result;
    } catch (cause) {
      if (scope.current === token) {
        setError(cause instanceof Error ? cause.message : 'Arama başlatılamadı.');
        try { const saved = await localQueue.pending(); if (scope.current === token) setPending(saved); } catch { /* Preserve the original error. */ }
      }
      throw cause;
    } finally { if (scope.current === token) setBusy(false); }
  }, [active, anchorTime]);

  const cancel = useCallback(async (sessionId: Id<'brokerageSessions'>, expectedRevision: number, requestId: string) => {
    const token = scope.current;
    if (!active || !token || !online.current || cancelling.current) throw new Error('BROKERAGE_NOT_READY');
    cancelling.current = true; setBusy(true); setError(null);
    try {
      const result = await convex.mutation(brokeragePlayerApi.cancel, { sessionId, expectedRevision, requestId });
      if (scope.current === token) anchorTime(result.serverNow);
      return result;
    } catch (cause) {
      if (scope.current === token) setError(cause instanceof Error ? cause.message : 'Arama iptal edilemedi.');
      throw cause;
    } finally { cancelling.current = false; if (scope.current === token) setBusy(false); }
  }, [active, convex, anchorTime]);

  return {
    current: active ? current : undefined,
    session,
    isLoading: active && current === undefined,
    isOffline: status === 'offline',
    isSynchronized: anchor !== null,
    clockAnchor: anchor,
    busy, error, pendingRequest: active ? pending : null, remainingSeconds,
    start, cancel, refresh,
    retryPending: () => pending ? start(pending.preferences) : Promise.reject(new Error('BROKERAGE_NO_PENDING_REQUEST')),
  };
}
