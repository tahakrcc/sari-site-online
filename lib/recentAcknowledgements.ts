/** Suppress stale subscription results without retaining an entire session history. */
export class RecentAcknowledgements {
  private ids = new Set<string>();
  constructor(private readonly limit = 128) {}
  has(id: string) { return this.ids.has(id); }
  add(id: string) {
    this.ids.delete(id);
    this.ids.add(id);
    while (this.ids.size > this.limit) this.ids.delete(this.ids.values().next().value!);
  }
  reconcile(pendingIds: readonly string[]) {
    const pending = new Set(pendingIds);
    for (const id of this.ids) if (!pending.has(id)) this.ids.delete(id);
  }
}
