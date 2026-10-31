/** Spread jobs sharing a deadline without changing the deadline shown to players. */
export function scheduledDelayMs(key: string, windowMs: number): number {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % windowMs;
}
