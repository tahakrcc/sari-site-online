import { useIsFocused } from './useIsFocused';
import { useClockNow } from './useClockRefresh';

/** UI-only clocks pause on navigation blur and catch up immediately on focus. */
export function useScreenNow(intervalMs: number, enabled = true) {
  const focused = useIsFocused();
  return useClockNow(intervalMs, focused && enabled);
}
