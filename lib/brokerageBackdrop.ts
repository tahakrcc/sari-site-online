/** An unavailable expression must fall back to this seller, never another NPC. */
export function selectBrokerageScene<T>(base: T | undefined, variant: T | undefined, fallback: T, failed: ReadonlySet<T>): T {
  if (variant !== undefined && !failed.has(variant)) return variant;
  if (base !== undefined && !failed.has(base)) return base;
  return fallback;
}
