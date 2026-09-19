import { useEffect, useRef } from 'react';
import { startTiming } from '@/lib/performance';

export function useLoadTiming(name: string, loading: boolean, enabled = true, failed = false) {
  const finish = useRef<ReturnType<typeof startTiming> | undefined>(undefined);
  useEffect(() => {
    if (!enabled) { finish.current = undefined; return; }
    if (loading) finish.current ??= startTiming(name);
    else { finish.current?.(failed ? 'error' : 'ok'); finish.current = undefined; }
  }, [name, loading, enabled, failed]);
}
