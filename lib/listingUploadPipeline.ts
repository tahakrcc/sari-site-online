import { parallelMap } from './parallelMap';

type Prepared = { uri: string; contentType: string };
// Unclaimed verified media is retained for 24 hours; leave a one-hour margin.
export const MAX_UPLOAD_CACHE_ENTRIES = 32;
const VERIFIED_REUSE_MS = 23 * 60 * 60_000;
export type PhotoUploadStatus = 'waiting' | 'uploading' | 'ready' | 'error';
type Dependencies<Id extends string> = {
  prepare: (uri: string) => Promise<Prepared>;
  upload: (image: Prepared) => Promise<Id>;
};

/** One instance per account/vehicle draft; background and publish share uploads. */
export class ListingUploadPipeline<Id extends string> {
  private prepared = new Map<string, Promise<Prepared>>();
  private verified = new Map<string, { id: Id; at: number }>();
  private uploading = new Map<string, Promise<Id>>();
  private retained: Set<string> | undefined;
  private active = 0;
  private waiting: Array<() => void> = [];
  private failures = new Set<string>();
  private listeners = new Set<() => void>();
  constructor(private dependencies: Dependencies<Id>) {}

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  retain(uris: readonly string[]) {
    this.retained = new Set(uris);
    this.prune();
  }

  private prune() {
    for (const [uri, entry] of this.verified) {
      if (Date.now() - entry.at >= VERIFIED_REUSE_MS) this.verified.delete(uri);
    }
    for (const cache of [this.prepared, this.verified, this.failures]) {
      for (const uri of cache.keys()) {
        if (this.retained && !this.retained.has(uri) && !this.uploading.has(uri)) cache.delete(uri);
      }
      for (const uri of cache.keys()) {
        if (cache.size <= MAX_UPLOAD_CACHE_ENTRIES) break;
        if (!this.uploading.has(uri)) cache.delete(uri);
      }
    }
  }

  private notify() { for (const listener of this.listeners) listener(); }

  status(uri: string): PhotoUploadStatus {
    const cached = this.verified.get(uri);
    if (cached && Date.now() - cached.at < VERIFIED_REUSE_MS) return 'ready';
    if (this.uploading.has(uri)) return 'uploading';
    return this.failures.has(uri) ? 'error' : 'waiting';
  }

  private prepare(uri: string) {
    let pending = this.prepared.get(uri);
    if (!pending) {
      pending = this.dependencies.prepare(uri).catch((error) => {
        this.prepared.delete(uri);
        throw error;
      });
      this.prepared.set(uri, pending);
    }
    this.prune();
    return pending;
  }

  async warm(uris: readonly string[]) {
    for (const uri of this.prepared.keys()) if (!uris.includes(uri)) this.prepared.delete(uri);
    for (const uri of this.verified.keys()) if (!uris.includes(uri)) this.verified.delete(uri);
    await parallelMap(uris, 2, (uri) => this.prepare(uri));
  }

  clearUploaded() { this.retained = new Set(); this.prepared.clear(); this.verified.clear(); this.failures.clear(); this.notify(); }

  private upload(uri: string): Promise<Id> {
    const cached = this.verified.get(uri);
    if (cached && Date.now() - cached.at < VERIFIED_REUSE_MS) return Promise.resolve(cached.id);
    const pending = this.uploading.get(uri);
    if (pending) return pending;
    const task = (async () => {
      if (this.active >= 2) await new Promise<void>((resolve) => this.waiting.push(resolve));
      else this.active++;
      try {
        const id = await this.dependencies.upload(await this.prepare(uri));
        this.verified.set(uri, { id, at: Date.now() });
        return id;
      } catch (error) {
        this.failures.add(uri);
        throw error;
      } finally {
        const next = this.waiting.shift();
        if (next) next();
        else this.active--;
      }
    })().finally(() => { this.uploading.delete(uri); this.prune(); this.notify(); });
    this.failures.delete(uri);
    this.uploading.set(uri, task);
    this.notify();
    return task;
  }

  async preload(uris: readonly string[]) {
    await this.publish(uris, () => {});
  }

  async publish(uris: readonly string[], progress: (completed: number, total: number) => void) {
    if (this.retained?.size === 0 && uris.length) this.retained = new Set(uris);
    this.prune();
    const ready = new Set(uris.filter((uri) => this.status(uri) === 'ready'));
    let completed = ready.size;
    progress(completed, uris.length);
    return parallelMap(uris, 2, async (uri) => {
      const id = await this.upload(uri);
      if (!ready.has(uri)) progress(++completed, uris.length);
      return id;
    });
  }
}
