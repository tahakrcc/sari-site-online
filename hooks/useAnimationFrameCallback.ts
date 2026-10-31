import { useCallback, useEffect, useRef } from 'react';

/** Keep only the latest UI request for a frame and release it on effect cleanup. */
export function useAnimationFrameCallback<Args extends unknown[]>(callback: (...args: Args) => void) {
  const latest = useRef(callback);
  latest.current = callback;
  const frame = useRef<number | undefined>(undefined);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      if (frame.current !== undefined) cancelAnimationFrame(frame.current);
      frame.current = undefined;
    };
  }, []);
  return useCallback((...args: Args) => {
    if (!active.current) return;
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = undefined;
      if (active.current) latest.current(...args);
    });
  }, []);
}
