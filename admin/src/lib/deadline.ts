// One timer per deadline, not a one-second render loop. Recheck the wall clock
// in case a timer fires early or the device clock moves backwards.
export function scheduleDeadline(deadline: number, onReached: () => void): () => void {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout>;
  const check = () => {
    if (cancelled) return;
    const remaining = deadline - Date.now();
    if (remaining <= 0) { onReached(); return; }
    timer = setTimeout(check, Math.min(remaining, 2_147_483_647));
  };
  check();
  return () => { cancelled = true; clearTimeout(timer); };
}
