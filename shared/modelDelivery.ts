export type ModelDeliveryConfig = {
  enabled?: string;
  convexUrl?: string;
  r2BaseUrl?: string;
  storageIds?: string;
  /** JSON mapping from Convex download URL tokens (not _storage IDs) to R2 keys. */
  objectMap?: string;
};

/** Immutable storage IDs keep CDN objects, quiz snapshots and device cache in sync. */
export function modelDownloadSources(original: string, config: ModelDeliveryConfig): string[] {
  if (config.enabled !== 'true') return [original];
  try {
    const origin = new URL(config.convexUrl ?? '');
    const source = new URL(original);
    const cdn = new URL(config.r2BaseUrl ?? '');
    if (origin.protocol !== 'https:' || source.origin !== origin.origin
      || source.username || source.password || cdn.protocol !== 'https:'
      || cdn.username || cdn.password || cdn.search || cdn.hash
      || cdn.hostname.endsWith('.r2.dev') || cdn.origin === origin.origin) return [original];
    const id = /^\/api\/storage\/([a-z0-9]{16,64}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.exec(source.pathname)?.[1];
    if (!id) return [original];
    if (config.objectMap !== undefined) {
      const mapping: unknown = JSON.parse(config.objectMap);
      if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)
        || !Object.prototype.hasOwnProperty.call(mapping, id)) return [original];
      const key = (mapping as Record<string, unknown>)[id];
      if (typeof key !== 'string' || !/^models\/[a-z0-9][a-z0-9._-]*\.glb$/.test(key)
        || key.includes('..')) return [original];
      return [`${cdn.href.replace(/\/$/, '')}/${key}`, original];
    }
    const selected = new Set((config.storageIds ?? '').split(',').map(s => s.trim()).filter(Boolean));
    if (!id || !selected.has(id)) return [original];
    const base = cdn.href.replace(/\/$/, '');
    return [`${base}/models/${id}.glb`, original];
  } catch { return [original]; }
}
