// Local, bounded diagnostics. No account data, image URLs or network reporting.
type Sample = { name: string; durationMs: number; outcome: 'ok' | 'error'; at: number };
const samples: Sample[] = [];
export function startTiming(name: string) {
  const started = performance.now();
  let ended = false;
  return (outcome: Sample['outcome'] = 'ok') => {
    if (ended) return;
    ended = true;
    samples.push({ name, durationMs: Math.round(performance.now() - started), outcome, at: Date.now() });
    if (samples.length > 100) samples.shift();
  };
}
export function getPerformanceSamples() { return samples.map((sample) => ({ ...sample })); }
export function performanceReport() {
  return JSON.stringify({ capturedAt: new Date().toISOString(), samples: getPerformanceSamples() }, null, 2);
}
export async function timeOperation<T>(name: string, operation: () => Promise<T>): Promise<T> {
  const end = startTiming(name);
  try { const result = await operation(); end(); return result; }
  catch (error) { end('error'); throw error; }
}
