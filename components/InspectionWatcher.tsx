import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'expo-router';

import { useSafeRouter, isRouteActive } from '@/lib/navigation';
import { isCurrentInspection, useInspectionTimers } from '@/store/inspection';
import { useInspectionMutations } from '@/hooks/api';
import { logBackgroundError } from '@/lib/errors';
import { LocalizedAlert } from '@/lib/localizedAlert';
import { handleInspectionFailure, pruneInspectionRetries } from '@/lib/inspectionCompletion';
import type { Id } from '@/convex/_generated/dataModel';

// Ekspertiz süresi biten aracın raporunu, kullanıcı hangi ekranda olursa olsun (hatta
// ekspertiz ekranından çıkmış olsa bile) arka planda üretir. Rapor hazır olduğunda
// modal göstermez: ilgili ekran açıksa reaktif veri onu rapora dönüştürür, kullanıcı
// başka yerdeyse doğrudan rapor ekranına gider.
export function InspectionWatcher() {
  const router = useSafeRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const active = useInspectionTimers((s) => s.active);
  const clear = useInspectionTimers((s) => s.clear);
  const { runInspection } = useInspectionMutations();
  const firing = useRef<Set<string>>(new Set());
  const retryAfter = useRef<Map<string, number>>(new Map());
  const [clockTick, setClockTick] = useState(0);
  const hasActiveTimers = Object.keys(active).length > 0;
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!hasActiveTimers) return;
    const t = setInterval(() => setClockTick((n) => (n + 1) % 1_000_000), 1000);
    return () => clearInterval(t);
  }, [hasActiveTimers]);

  useEffect(() => {
    pruneInspectionRetries(retryAfter.current, active);
    const now = Date.now();
    for (const [id, timer] of Object.entries(active)) {
      if (
        now - timer.startAt >= timer.durationMs
        && !firing.current.has(id)
        && (retryAfter.current.get(id) ?? 0) <= now
      ) {
        firing.current.add(id);
        runInspection({
          listingGameId: id,
          ...(timer.requestId ? { requestId: timer.requestId as Id<'inspectionRequests'> } : {}),
        })
          .then(() => {
            if (!mounted.current || !isCurrentInspection(id, timer)) return;
            clear(id);
            retryAfter.current.delete(id);
            const reportPath = `/inspection/${id}`;
            if (!isRouteActive(pathnameRef.current, reportPath)) {
              router.navigate({ pathname: '/inspection/[id]', params: { id } });
            }
          })
          .catch((error) => {
            if (!mounted.current || !isCurrentInspection(id, timer)) return;
            handleInspectionFailure(error, {
              cancel: (message) => {
                clear(id);
                retryAfter.current.delete(id);
                LocalizedAlert.alert('Ekspertiz iptal edildi', message);
              },
              retry: () => {
                retryAfter.current.set(id, Date.now() + 10_000);
                logBackgroundError('inspection-complete', error);
              },
            });
          })
          .finally(() => {
            firing.current.delete(id);
          });
      }
    }
  }, [active, clear, clockTick, router, runInspection]);

  return null;
}
