/** Small in-memory cache owned by one mounted hook, not a source of authority. */
export class QuerySnapshot<T> {
  private scope = '';
  private entries = new Map<string, { value: T; at: number }>();
  constructor(private maxEntries = 4, private ttlMs = 30_000) {}
  selectScope(scope: string) {
    if (scope !== this.scope) { this.entries.clear(); this.scope = scope; }
  }
  set(key: string, value: T, now = Date.now()) {
    this.entries.delete(key);
    this.entries.set(key, { value, at: now });
    while (this.entries.size > this.maxEntries) this.entries.delete(this.entries.keys().next().value!);
  }
  get(key: string, now = Date.now()): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (now - entry.at >= this.ttlMs) { this.entries.delete(key); return undefined; }
    return entry.value;
  }
}
