import { acquireModelFile } from './modelFileSource';

/** Delay speculative work; closing/backgrounding before the delay starts no download. */
export function scheduleModelPrefetch(url: string, delay = 300): () => void {
  let cancelled = false;
  let release: (() => void) | undefined;
  const timer = setTimeout(() => {
    void acquireModelFile(url).then(source => {
      if (cancelled) source.release();
      else release = source.release;
    }).catch(() => { /* The visible viewer can retry; no question/right is consumed. */ });
  }, delay);
  return () => { cancelled = true; clearTimeout(timer); release?.(); release = undefined; };
}
